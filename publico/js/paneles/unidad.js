/**
- =============================================================================
- PANEL: TABLERO DE LA UNIDAD MINERA  («Mi unidad» / «Detalle por unidad»)
- HTML: paneles/unidad.html   ·   CSS: css/paneles/unidad.css
- Roles que lo ven: Gerente de Unidad (solo la suya, RN04) y Gerente de
-                   Operaciones (elige la unidad en un selector).
- =============================================================================
-   - Encabezado: nombre de la unidad, avance del mes en curso y fino acumulado.
-   - 4 KPIs: cumplimiento, contenido fino, cash cost e índice de frecuencia.
-   - Avance diario acumulado vs. plan prorrateado.
-   - Cumplimiento por área (3 velocímetros).
-   - Proyección de la IA, comparativo con la corporación, leyes de cabeza,
-     ventas por cliente y costos vs. presupuesto.
- Datos: GET /api/tableros/unidad?unidad=ID
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, ponerHtml, ponerTexto, mostrar, esc, textoFichaModelo } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, opcionPronostico, paleta, tema } from '../comun/graficos.js';
import { num, mes, mesCorto, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'unidad',
  filtros: ['periodo'],
  preparar: prepararSelector,
  cargar: cargarUnidad
});

/** Una sola vez: el selector de unidad (solo para quien NO es gerente de unidad). */
function prepararSelector(ctx) {
  const selector = document.getElementById('selector-unidad');
  if (ctx.usuario.tipo === 'GERENTE_UNIDAD') {
    selector.closest('label').hidden = true;
    return;
  }

  const mineras = ctx.catalogos.unidades.filter((u) => u.tipo_operacion === 'UNIDAD_MINERA');
  selector.innerHTML = mineras
    .map((m) => `<option value="${m.id_unidad}">${esc(m.codigo)} · ${esc(m.nombre)}</option>`)
    .join('');
  selector.value = ctx.parametros.unidad || (mineras[0] && mineras[0].id_unidad);
  selector.addEventListener('change', () => ctx.irA('unidad', { unidad: selector.value }));
}

async function cargarUnidad(ctx) {
  const esGerenteUnidad = ctx.usuario.tipo === 'GERENTE_UNIDAD';
  const elegida = document.getElementById('selector-unidad').value;
  const d = await ctx.api.obtener('/api/tableros/unidad', {
    periodo: ctx.filtros.periodo,
    unidad: esGerenteUnidad ? '' : elegida
  });
  const k = d.kpis;
  const u = d.unidad;
  const t = tema();

  /* ---------- 1. Avance del mes en curso (acumulado vs. plan prorrateado) ---------- */
  const diasDelMes = new Date(Number(d.mesCurso.slice(0, 4)), Number(d.mesCurso.slice(5, 7)), 0).getDate();
  let acumulado = 0;
  const real = d.diario.map((x) => (acumulado += x.fino));
  const plan = d.diario.map((_, i) => d.planMes * (i + 1) / diasDelMes);
  const avance = d.planMes ? acumulado / (d.planMes * d.diario.length / diasDelMes) * 100 : null;

  /* ---------- 2. Encabezado ---------- */
  ponerTexto('nombre-unidad', u.nombre);
  ponerTexto('detalle-unidad', `${u.codigo} · ${u.pais} · ${u.minerales} · capacidad ${num(u.toneladas_dia)} t/día`);
  ponerTexto('avance-mes', `${num(avance, 1)} %`);
  ponerTexto('texto-mes-curso', mes(d.mesCurso));
  ponerTexto('fino-acumulado', `${num(acumulado, 0)} t`);

  /* ---------- 3. Tarjetas KPI ---------- */
  pintarKpi('kpi-cumplimiento', k.PROD_CUMPL, { titulo: `Cumplimiento ${mes(d.periodo)}`, decimales: 1 });
  pintarKpi('kpi-fino', k.PROD_FINO, { decimales: 2, detalle: `Plan ${num(k.PROD_FINO.meta, 2)} kt` });
  pintarKpi('kpi-cash-cost', k.FIN_CASHCOST, { decimales: 1, detalle: `Presupuesto ${num(k.FIN_CASHCOST.meta, 1)} USD/t` });
  pintarKpi('kpi-frecuencia', k.RRHH_IF, { decimales: 2, detalle: 'Accidentes con baja × 10⁶ / HH (RN19)' });
  document.querySelectorAll('.texto-mes-curso').forEach((el) => {
    el.textContent = mes(d.mesCurso);
  });
  document.querySelectorAll('.texto-periodo').forEach((el) => {
    el.textContent = mes(d.periodo);
  });

  /* ---------- 4. Gráfico: avance diario acumulado ---------- */
  crear('grafico-avance', base({
    legend: { ...base().legend, data: ['Acumulado real', 'Plan prorrateado'] },
    xAxis: ejeCategoria(d.diario.map((x) => x.fecha.slice(8)), { boundaryGap: false }),
    yAxis: ejeValor({ name: 't', nameTextStyle: { color: t.tenue } }),
    series: [
      {
        name: 'Acumulado real',
        type: 'line',
        data: real,
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 3 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: paleta()[0] + '66' },
              { offset: 1, color: paleta()[0] + '00' }
            ]
          }
        }
      },
      {
        name: 'Plan prorrateado',
        type: 'line',
        data: plan,
        symbol: 'none',
        lineStyle: { type: 'dashed', color: t.suave }
      }
    ]
  }));

  /* ---------- 5. Gráfico: cumplimiento por área (tres velocímetros) ---------- */
  const areas = [['Mina', d.areas.mina], ['Planta', d.areas.planta], ['Laboratorio', d.areas.laboratorio]];
  crear('grafico-areas', base({
    tooltip: { show: false },
    series: areas.map(([nombreArea, valor], i) => ({
      type: 'gauge',
      center: [`${17 + i * 33}%`, '55%'],
      radius: '30%',
      startAngle: 210,
      endAngle: -30,
      min: 70,
      max: 110,
      // Escala de 70 % a 110 %: rojo hasta 90, amarillo hasta 100, verde después.
      axisLine: { lineStyle: { width: 8, color: [[0.5, t.rojo], [0.75, t.amarillo], [1, t.verde]] } },
      pointer: { width: 3, length: '60%', itemStyle: { color: t.fuerte } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
      title: { offsetCenter: [0, '78%'], color: t.suave, fontSize: 12 },
      detail: { offsetCenter: [0, '42%'], formatter: (x) => num(x, 1) + ' %', color: t.fuerte, fontSize: 13 },
      data: [{ value: valor ? Math.round(valor * 10) / 10 : 0, name: nombreArea }]
    }))
  }));

  /* ---------- 6. Gráfico: contenido fino y proyección de la unidad ---------- */
  const porPeriodo = {};
  d.leyes.forEach((l) => {
    porPeriodo[l.periodo] = (porPeriodo[l.periodo] || 0) + l.fino;
  });
  mostrar('etiqueta-proyeccion', Boolean(d.pronostico));
  ponerHtml('ficha-modelo', textoFichaModelo(d.pronostico));
  crear('grafico-proyeccion', opcionPronostico({
    historia: Object.entries(porPeriodo).map(([periodo, valor]) => ({ periodo, valor })),
    pronostico: d.pronostico,
    escala: 1,
    decimales: 0,
    unidad: 't'
  }));

  /* ---------- 7. Gráfico: comparativo con la corporación ---------- */
  crear('grafico-comparativo', base({
    legend: { ...base().legend, data: ['Su unidad', 'Promedio corporativo', 'Mejor resultado'] },
    xAxis: ejeMeses(d.comparativo.map((x) => x.periodo)),
    yAxis: ejeValor({ min: (v) => Math.floor(v.min - 3), axisLabel: { formatter: '{value} %', color: t.suave } }),
    series: [
      {
        name: 'Su unidad',
        type: 'line',
        data: d.comparativo.map((x) => x.unidad),
        smooth: true,
        lineStyle: { width: 3 },
        symbolSize: 6
      },
      {
        name: 'Promedio corporativo',
        type: 'line',
        data: d.comparativo.map((x) => x.corporativo),
        smooth: true,
        symbol: 'none',
        lineStyle: { type: 'dashed', color: t.suave },
        itemStyle: { color: t.suave }
      },
      {
        name: 'Mejor resultado',
        type: 'line',
        data: d.comparativo.map((x) => x.mejor),
        smooth: true,
        symbol: 'none',
        lineStyle: { type: 'dotted', color: t.verde },
        itemStyle: { color: t.verde }
      }
    ]
  }));

  /* ---------- 8. Gráfico: leyes de cabeza ---------- */
  const minerales = [...new Set(d.leyes.map((l) => l.mineral))];
  crear('grafico-leyes', base({
    legend: { ...base().legend, data: minerales },
    xAxis: ejeCategoria([...new Set(d.leyes.map((l) => l.periodo))], {
      axisLabel: { formatter: mesCorto, color: t.suave, fontSize: 10 }
    }),
    yAxis: ejeValor({ scale: true, axisLabel: { formatter: (v) => num(v, 3), color: t.suave } }),
    series: minerales.map((m) => ({
      name: m,
      type: 'line',
      smooth: true,
      symbol: 'none',
      data: d.leyes.filter((l) => l.mineral === m).map((l) => l.ley_pct),
      itemStyle: { color: d.leyes.find((l) => l.mineral === m).color }
    }))
  }));

  /* ---------- 9. Gráfico: ventas por cliente (dona) ---------- */
  crear('grafico-clientes', base({
    legend: { show: false },
    tooltip: { trigger: 'item', formatter: (p) => `${esc(p.name)}<br><b>USD ${num(p.value, 1)} M</b> (${num(p.percent, 1)} %)` },
    series: [{
      type: 'pie',
      radius: ['40%', '70%'],
      itemStyle: { borderColor: t.fondo, borderWidth: 2 },
      label: { color: t.suave, fontSize: 11, formatter: (p) => p.name.split(' ')[0] },
      data: d.ventasClientes.map((v) => ({ name: v.cliente, value: Math.round(v.ingreso * 10) / 10 }))
    }]
  }));

  /* ---------- 10. Tabla: costos vs. presupuesto ---------- */
  pintarTabla('tabla-costos', [
    { clave: 'cuenta', titulo: 'Cuenta', formato: (v) => nombre(v) },
    { clave: 'real', titulo: 'Real (M)', numero: true, formato: (v) => num(v / 1e6, 2) },
    { clave: 'ppto', titulo: 'Ppto. (M)', numero: true, formato: (v) => num(v / 1e6, 2) },
    {
      clave: 'variacion',
      titulo: 'Var.',
      numero: true,
      formato: (v, f) => {
        const x = f.ppto ? (f.real / f.ppto - 1) * 100 : null;
        return x === null
          ? '—'
          : `<span class="${x > 2 ? 'baja' : 'sube'}">${x > 0 ? '+' : ''}${num(x, 1)} %</span>`;
      }
    }
  ], d.costos);

  ctx.exportable = {
    titulo: `Costos ${u.codigo}`,
    columnas: [
      { clave: 'cuenta', titulo: 'Cuenta' },
      { clave: 'real', titulo: 'Real USD' },
      { clave: 'ppto', titulo: 'Presupuesto USD' }
    ],
    filas: d.costos
  };
}