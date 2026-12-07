/**
- =============================================================================
- PANEL: PERSONAL Y SEGURIDAD (RRHH)  (CU18, RF22)
- HTML: paneles/rrhh.html   ·   CSS: css/paneles/rrhh.css
- Rol que lo ve: Gerente de Recursos Humanos.
- =============================================================================
- Solo datos AGREGADOS por unidad, área y mes (RN15); los grupos de menos de
- 5 personas no se muestran (RNF14).
-   - 4 KPIs: dotación, índice de frecuencia, ausentismo y productividad.
-   - Índice de frecuencia de accidentes por unidad (24 meses, meta 2,0).
-   - Dotación por unidad y área, ausentismo y rotación, productividad y
-     capacitación, y la tabla de detalle por área.
- Datos: GET /api/tableros/rrhh
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, ponerTexto } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, tema } from '../comun/graficos.js';
import { num, mes, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'rrhh',
  filtros: ['periodo', 'pais', 'unidad'],
  cargar: cargarRrhh
});

async function cargarRrhh(ctx) {
  const d = await ctx.api.obtener('/api/tableros/rrhh', ctx.filtrosApi(['periodo', 'pais', 'unidad']));
  const k = d.kpis;
  const t = tema();
  const dotacion = d.porUnidad.reduce((a, u) => a + u.dotacion, 0);
  const accidentes = d.porUnidad.reduce((a, u) => a + u.accidentes, 0);
  const horasHombre = d.porUnidad.reduce((a, u) => a + u.hh, 0);

  /* ---------- 1. Tarjetas KPI ---------- */
  pintarKpi(
    'kpi-dotacion',
    { valor: dotacion, unidad: 'personas' },
    { decimales: 0, detalle: `${num(horasHombre)} horas-hombre en el mes` }
  );
  pintarKpi('kpi-frecuencia', k.RRHH_IF, { decimales: 2, detalle: `${accidentes} accidentes con baja · RN19` });
  pintarKpi('kpi-ausentismo', k.RRHH_AUS, { decimales: 2 });
  pintarKpi('kpi-productividad', k.RRHH_PROD, { decimales: 2, detalle: 'Toneladas tratadas por HH (RN20)' });
  ponerTexto('texto-mes', mes(d.periodo));

  /* ---------- 2. Gráfico: índice de frecuencia por unidad ---------- */
  const unidades = [...new Set(d.frecuencia.map((x) => x.unidad))];
  const periodos = [...new Set(d.frecuencia.map((x) => x.periodo))];

  crear('grafico-frecuencia', base({
    legend: { ...base().legend, data: unidades },
    xAxis: ejeMeses(periodos),
    yAxis: ejeValor(),
    series: unidades.map((u, i) => ({
      name: u,
      type: 'line',
      smooth: true,
      symbol: 'none',
      lineStyle: { width: i === 0 ? 2.6 : 1.8 },
      data: periodos.map((p) => {
        const f = d.frecuencia.find((x) => x.unidad === u && x.periodo === p);
        return f ? Math.round(f.indice * 100) / 100 : null;
      }),
      // Línea roja punteada de la meta corporativa (2,0).
      ...(i === 0
        ? {
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: t.rojo, type: 'dashed' },
            label: { color: t.rojo, formatter: 'Meta 2,0' },
            data: [{ yAxis: 2 }]
          }
        }
        : {})
    }))
  }));

  /* ---------- 3. Gráfico: dotación por unidad y área ---------- */
  const AREAS = ['MINA', 'PLANTA_CONCENTRADORA', 'LABORATORIO'];
  const unidadesDotacion = [...new Set(d.dotacion.map((x) => x.unidad))];

  crear('grafico-dotacion', base({
    legend: { ...base().legend, data: AREAS.map(nombre) },
    grid: { left: 8, right: 16, top: 40, bottom: 8, containLabel: true },
    yAxis: ejeCategoria(unidadesDotacion, { inverse: true }),
    xAxis: ejeValor(),
    series: AREAS.map((a) => ({
      name: nombre(a),
      type: 'bar',
      stack: 'dotacion',
      barWidth: 16,
      data: unidadesDotacion.map((u) => (d.dotacion.find((x) => x.unidad === u && x.tipo_area === a) || {}).dotacion || 0)
    }))
  }));

  /* ---------- 4. Gráfico: ausentismo y rotación ---------- */
  crear('grafico-ausentismo', base({
    legend: { ...base().legend, data: ['Ausentismo', 'Rotación'] },
    xAxis: ejeMeses(d.ausentismo.map((x) => x.periodo), { boundaryGap: false }),
    yAxis: ejeValor({ axisLabel: { formatter: '{value} %', color: t.suave } }),
    series: [
      {
        name: 'Ausentismo',
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: d.ausentismo.map((x) => Math.round(x.ausentismo * 100) / 100),
        areaStyle: { opacity: 0.15 }
      },
      {
        name: 'Rotación',
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: d.ausentismo.map((x) => Math.round(x.rotacion * 100) / 100)
      }
    ]
  }));

  /* ---------- 5. Gráfico: productividad y capacitación ---------- */
  crear('grafico-productividad', base({
    legend: { ...base().legend, data: ['Productividad (t/HH)', 'Capacitación (h/trabajador)'] },
    xAxis: ejeCategoria(d.porUnidad.map((u) => u.unidad)),
    yAxis: [ejeValor(), ejeValor({ splitLine: { show: false } })],
    series: [
      {
        name: 'Productividad (t/HH)',
        type: 'bar',
        barWidth: '34%',
        data: d.porUnidad.map((u) => Math.round(u.productividad * 100) / 100),
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        label: { show: true, position: 'top', color: t.fuerte }
      },
      {
        name: 'Capacitación (h/trabajador)',
        type: 'line',
        yAxisIndex: 1,
        data: d.porUnidad.map((u) => Math.round(u.capacitacion_por_trabajador * 10) / 10),
        symbolSize: 8
      }
    ]
  }));

  /* ---------- 6. Tabla: detalle por área operativa ---------- */
  pintarTabla('tabla-detalle', [
    { clave: 'unidad', titulo: 'Unidad' },
    { clave: 'tipo_area', titulo: 'Área', formato: (v) => nombre(v) },
    { clave: 'dotacion', titulo: 'Dotación', numero: true },
    { clave: 'horas_hombre', titulo: 'Horas-hombre', numero: true },
    { clave: 'ausentismo_pct', titulo: 'Ausentismo %', numero: true, decimales: 2 },
    { clave: 'rotacion_pct', titulo: 'Rotación %', numero: true, decimales: 2 },
    { clave: 'accidentes_con_baja', titulo: 'Accidentes', numero: true },
    {
      clave: 'indice',
      titulo: 'Índice de frecuencia',
      numero: true,
      formato: (v, f) => num(f.accidentes_con_baja * 1e6 / f.horas_hombre, 2)
    },
    { clave: 'horas_capacitacion', titulo: 'Horas de capacitación', numero: true }
  ], d.detalle);

  ctx.exportable = {
    titulo: 'Indicadores de RRHH por área',
    columnas: [
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'tipo_area', titulo: 'Área' },
      { clave: 'dotacion', titulo: 'Dotación' },
      { clave: 'horas_hombre', titulo: 'HH' },
      { clave: 'ausentismo_pct', titulo: 'Ausentismo %' },
      { clave: 'rotacion_pct', titulo: 'Rotación %' },
      { clave: 'accidentes_con_baja', titulo: 'Accidentes' },
      { clave: 'horas_capacitacion', titulo: 'Capacitación h' }
    ],
    filas: d.detalle
  };
}