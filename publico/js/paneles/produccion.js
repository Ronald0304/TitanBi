/**
- =============================================================================
- PANEL: PRODUCCIÓN VS. PLAN  (CU17, RF20)
- HTML: paneles/produccion.html   ·   CSS: css/paneles/produccion.css
- Roles que lo ven: Gerente de Operaciones (también Alta Gerencia y Analista BI por API).
- =============================================================================
-   - 4 KPIs: contenido fino, cumplimiento, recuperación y productividad.
-   - Real vs. plan por país (barras con color de semáforo).
-   - Mapa de calor del cumplimiento por unidad y área (mina, planta, laboratorio).
-   - Contenido fino mensual con la proyección de la IA.
-   - Producción por mineral y tabla de leyes y recuperación.
- Datos: GET /api/tableros/produccion
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, ponerHtml, ponerTexto, mostrar, textoFichaModelo } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, opcionPronostico, tema, colorSemaforo } from '../comun/graficos.js';
import { num, mes, conSigno, variacion, toneladas } from '../comun/formato.js';

iniciarPanel({
  id: 'produccion',
  filtros: ['periodo', 'pais', 'unidad', 'mineral'],
  cargar: cargarProduccion
});

/** Semáforo de un porcentaje de cumplimiento (RN08). */
const estadoDe = (v) => (v >= 100 ? 'VERDE' : v >= 90 ? 'AMARILLO' : 'ROJO');
const textoSemaforo = (v) => ({ VERDE: 'En meta', AMARILLO: 'Observación', ROJO: 'Fuera de rango' }[estadoDe(v)]);

async function cargarProduccion(ctx) {
  const d = await ctx.api.obtener('/api/tableros/produccion', ctx.filtrosApi());
  const k = d.kpis;
  const t = tema();

  /* ---------- 1. Tarjetas KPI ---------- */
  pintarKpi('kpi-fino', k.PROD_FINO, {
    decimales: 1,
    detalle: `${conSigno(variacion(k.PROD_FINO.valor, d.finoAnterior))} vs. mes anterior`,
    extra: `Plan ${num(k.PROD_FINO.meta, 1)} kt`
  });
  pintarKpi('kpi-cumplimiento', k.PROD_CUMPL, { decimales: 1, detalle: 'Verde ≥ 100 % · amarillo 90–99,9 % (RN08)' });
  pintarKpi('kpi-recuperacion', k.PROD_REC, { decimales: 1 });
  pintarKpi('kpi-productividad', k.RRHH_PROD, { decimales: 2, detalle: 'Toneladas tratadas por hora-hombre (RN20)' });
  ponerTexto('texto-mes', mes(d.periodo));
  ponerTexto('texto-alcance', d.alcancePronostico);

  /* ---------- 2. Gráfico: real vs. plan por país ---------- */
  crear('grafico-paises', base({
    legend: { ...base().legend, data: ['Plan', 'Real'] },
    xAxis: ejeCategoria(d.realVsPlanPais.map((p) => p.pais)),
    yAxis: ejeValor(),
    series: [
      {
        name: 'Plan',
        type: 'bar',
        data: d.realVsPlanPais.map((p) => p.plan),
        itemStyle: { color: t.gris, borderRadius: [4, 4, 0, 0] }
      },
      {
        name: 'Real',
        type: 'bar',
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        data: d.realVsPlanPais.map((p) => ({
          value: p.real,
          itemStyle: { color: colorSemaforo(estadoDe(p.real / p.plan * 100)) }
        })),
        // Sobre cada barra real se escribe el % de cumplimiento.
        label: {
          show: true,
          position: 'top',
          color: t.fuerte,
          formatter: (v) => num(v.value / d.realVsPlanPais[v.dataIndex].plan * 100, 0) + ' %'
        }
      }
    ]
  }));

  /* ---------- 3. Gráfico: mapa de calor del cumplimiento por área ---------- */
  const AREAS = ['mina', 'planta', 'laboratorio'];
  const celdas = [];
  d.cumplimientoAreas.forEach((u, y) => AREAS.forEach((a, x) => {
    celdas.push([x, y, u[a] === null ? null : Math.round(u[a] * 10) / 10]);
  }));

  crear('grafico-calor', base({
    tooltip: {
      trigger: 'item',
      formatter: (p) => `${d.cumplimientoAreas[p.value[1]].unidad} · ${['Mina', 'Planta concentradora', 'Laboratorio'][p.value[0]]}: <b>${num(p.value[2], 1)} %</b>`
    },
    grid: { left: 8, right: 8, top: 8, bottom: 8, containLabel: true },
    xAxis: ejeCategoria(['Mina', 'Planta concentradora', 'Laboratorio*'], { position: 'bottom', splitArea: { show: false } }),
    yAxis: ejeCategoria(d.cumplimientoAreas.map((u) => u.unidad), { inverse: true }),
    // Rojo < 90 %, amarillo 90–99,9 %, verde ≥ 100 %.
    visualMap: {
      show: false,
      type: 'piecewise',
      dimension: 2,
      pieces: [
        { lt: 90, color: '#B9412C' },
        { gte: 90, lt: 100, color: '#b8902e' },
        { gte: 100, color: '#2f8f6c' }
      ]
    },
    series: [{
      type: 'heatmap',
      data: celdas,
      itemStyle: { borderColor: t.fondo, borderWidth: 4, borderRadius: 6 },
      label: {
        show: true,
        color: '#fff',
        fontWeight: 700,
        fontSize: 14,
        formatter: (p) => `${num(p.value[2], 1)} %\n{s|${textoSemaforo(p.value[2])}}`,
        rich: { s: { fontSize: 10, fontWeight: 500, color: 'rgba(255,255,255,.85)' } }
      }
    }]
  }));

  /* ---------- 4. Gráfico: contenido fino mensual y proyección ---------- */
  mostrar('etiqueta-proyeccion', Boolean(d.pronostico));
  ponerHtml('ficha-modelo', textoFichaModelo(d.pronostico));
  crear('grafico-tendencia', opcionPronostico({
    historia: d.tendencia.map((x) => ({ periodo: x.periodo, valor: x.real })),
    pronostico: d.pronostico,
    nombre: 'Real',
    escala: 1000,
    decimales: 2,
    unidad: 'kt',
    extraSeries: [{
      name: 'Plan',
      type: 'line',
      data: [...d.tendencia.map((x) => x.plan / 1000), ...(d.pronostico ? d.pronostico.puntos.map(() => null) : [])],
      symbol: 'none',
      lineStyle: { type: 'dotted', color: t.suave }
    }]
  }));

  /* ---------- 5. Gráfico: producción por mineral ---------- */
  crear('grafico-minerales', base({
    legend: { ...base().legend, data: ['Real', 'Plan'] },
    grid: { left: 8, right: 40, top: 30, bottom: 8, containLabel: true },
    yAxis: ejeCategoria(d.porMineral.map((m) => m.mineral), { inverse: true }),
    xAxis: ejeValor(),
    series: [
      {
        name: 'Real',
        type: 'bar',
        data: d.porMineral.map((m) => ({ value: m.real, itemStyle: { color: m.color } })),
        barWidth: 14,
        itemStyle: { borderRadius: 4 },
        label: { show: true, position: 'right', color: t.fuerte, formatter: (p) => toneladas(p.value) }
      },
      {
        name: 'Plan',
        type: 'bar',
        data: d.porMineral.map((m) => m.plan),
        barWidth: 4,
        itemStyle: { color: t.gris }
      }
    ]
  }));

  /* ---------- 6. Tabla: leyes y recuperación ---------- */
  pintarTabla('tabla-leyes', [
    { clave: 'unidad', titulo: 'Unidad' },
    { clave: 'mineral', titulo: 'Mineral' },
    { clave: 'tratadas', titulo: 'Toneladas tratadas', numero: true },
    { clave: 'ley_pct', titulo: 'Ley (%)', numero: true, decimales: 3 },
    { clave: 'recuperacion_pct', titulo: 'Recuperación (%)', numero: true, decimales: 2 },
    { clave: 'fino', titulo: 'Contenido fino (t)', numero: true, decimales: 1 }
  ], d.leyes);

  ctx.exportable = {
    titulo: 'Leyes y recuperación por unidad',
    columnas: [
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'mineral', titulo: 'Mineral' },
      { clave: 'tratadas', titulo: 'Toneladas tratadas' },
      { clave: 'ley_pct', titulo: 'Ley %' },
      { clave: 'recuperacion_pct', titulo: 'Recuperación %' },
      { clave: 'fino', titulo: 'Contenido fino t' }
    ],
    filas: d.leyes
  };
}