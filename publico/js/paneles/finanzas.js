/**
- =============================================================================
- PANEL: FINANZAS  (CU08, RF10)
- HTML: paneles/finanzas.html   ·   CSS: css/paneles/finanzas.css
- Rol que lo ve: Gerente Financiero (CFO).
- =============================================================================
-   - 4 KPIs: EBITDA del mes, margen EBITDA, cash cost e ingresos.
-   - Cascada de ingresos a EBITDA del mes.
-   - Cash cost por unidad: real contra presupuesto (en costos el semáforo se invierte, RN08).
-   - EBITDA real vs. presupuesto de 24 meses con el margen.
-   - Estructura de costos por unidad y tabla de variaciones.
- Datos: GET /api/tableros/finanzas
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, ponerTexto } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, paleta, tema } from '../comun/graficos.js';
import { num, usd, usdM, mes, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'finanzas',
  filtros: ['periodo', 'pais', 'unidad'],
  cargar: cargarFinanzas
});

/** Semáforo «más es mejor» para el EBITDA del mes. */
function estadoDe(relacion) {
  if (relacion >= 1) return { estado: 'VERDE', texto: 'En meta' };
  if (relacion >= 0.9) return { estado: 'AMARILLO', texto: 'En observación' };
  return { estado: 'ROJO', texto: 'Fuera de rango' };
}

async function cargarFinanzas(ctx) {
  const d = await ctx.api.obtener('/api/tableros/finanzas', ctx.filtrosApi(['periodo', 'pais', 'unidad']));
  const k = d.kpis;
  const e = k._extra;
  const t = tema();
  const cuenta = (n, escenario = 'real') => (d.cuentas.find((x) => x.cuenta === n) || {})[escenario] || 0;
  const varEbitda = e.ebitda_ppto ? (e.ebitda_real / e.ebitda_ppto - 1) * 100 : null;

  /* ---------- 1. Tarjetas KPI ---------- */
  pintarKpi(
    'kpi-ebitda',
    {
      valor: e.ebitda_real / 1e6,
      unidad: 'MUSD',
      meta: e.ebitda_ppto / 1e6,
      semaforo: estadoDe(e.ebitda_real / e.ebitda_ppto)
    },
    {
      decimales: 1,
      detalle: `Presupuesto ${usd(e.ebitda_ppto)} (${varEbitda > 0 ? '+' : ''}${num(varEbitda, 1)} %)`
    }
  );
  pintarKpi('kpi-margen', k.FIN_EBITDA, { decimales: 1 });
  pintarKpi('kpi-cash-cost', k.FIN_CASHCOST, {
    decimales: 1,
    detalle: `Presupuesto ${num(k.FIN_CASHCOST.meta, 1)} USD/t · en costos el semáforo se invierte (RN08)`
  });
  pintarKpi('kpi-ingresos', k.COM_INGRESO, { decimales: 1 });
  document.querySelectorAll('.texto-mes').forEach((el) => {
    el.textContent = mes(d.periodo);
  });

  /* ---------- 2. Gráfico: cascada de ingresos a EBITDA ---------- */
  // Cada paso resta un costo. Se dibuja con una barra invisible de «apoyo» y otra visible encima.
  const pasos = [
    ['Ingresos', cuenta('INGRESOS')],
    ['Costo mina', -cuenta('COSTO_MINA')],
    ['Costo planta', -cuenta('COSTO_PLANTA')],
    ['Administración', -cuenta('COSTO_ADMINISTRATIVO')],
    ['Transporte', -cuenta('TRANSPORTE_REALIZACION')],
    ['Regalías', -cuenta('REGALIAS')]
  ].map(([n, v]) => [n, v / 1e6]);

  let acumulado = 0;
  const apoyo = [];
  const visibles = [];
  pasos.forEach(([, v], i) => {
    if (i === 0) {
      apoyo.push(0);
      visibles.push(v);
      acumulado = v;
      return;
    }
    acumulado += v;
    apoyo.push(acumulado);
    visibles.push(-v);
  });
  apoyo.push(0);
  visibles.push(acumulado); // última barra: EBITDA

  crear('grafico-cascada', base({
    tooltip: { ...base().tooltip, formatter: (p) => `${p[1].name}: <b>${usdM(p[1].value)}</b>` },
    xAxis: ejeCategoria([...pasos.map((p) => p[0]), 'EBITDA'], {
      axisLabel: { interval: 0, color: t.suave, fontSize: 11 }
    }),
    yAxis: ejeValor(),
    series: [
      { type: 'bar', stack: 'cascada', data: apoyo, itemStyle: { color: 'transparent' }, emphasis: { disabled: true } },
      {
        type: 'bar',
        stack: 'cascada',
        barWidth: '52%',
        data: visibles.map((v, i) => ({
          value: v,
          itemStyle: {
            color: i === 0 ? t.secundario : i === visibles.length - 1 ? paleta()[0] : t.rojo,
            borderRadius: 4
          }
        })),
        label: { show: true, position: 'top', color: t.fuerte, formatter: (p) => num(p.value, 1) }
      }
    ]
  }));

  /* ---------- 3. Gráfico: cash cost por unidad ---------- */
  crear('grafico-cash-cost', base({
    legend: { ...base().legend, data: ['Real', 'Presupuesto'] },
    xAxis: ejeCategoria(d.cashCostUnidad.map((u) => u.unidad)),
    yAxis: ejeValor({ name: 'USD/t', nameTextStyle: { color: t.tenue } }),
    series: [
      {
        name: 'Real',
        type: 'bar',
        barWidth: '30%',
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        // Verde si el real <= presupuesto; amarillo hasta +10 %; rojo por encima (RN08 invertido).
        data: d.cashCostUnidad.map((u) => {
          const real = u.costo_real / u.t_real;
          const ppto = u.costo_ppto / u.t_plan;
          return {
            value: Math.round(real * 10) / 10,
            itemStyle: { color: real <= ppto ? t.verde : real <= ppto * 1.1 ? t.amarillo : t.rojo }
          };
        }),
        label: { show: true, position: 'top', color: t.fuerte, formatter: (p) => num(p.value, 1) }
      },
      {
        name: 'Presupuesto',
        type: 'bar',
        barWidth: '30%',
        itemStyle: { color: t.gris, borderRadius: [4, 4, 0, 0] },
        data: d.cashCostUnidad.map((u) => Math.round(u.costo_ppto / u.t_plan * 10) / 10)
      }
    ]
  }));

  /* ---------- 4. Gráfico: EBITDA real vs. presupuesto ---------- */
  crear('grafico-ebitda', base({
    legend: { ...base().legend, data: ['EBITDA real', 'EBITDA presupuesto', 'Margen'] },
    xAxis: ejeMeses(d.ebitda24.map((x) => x.periodo)),
    yAxis: [
      ejeValor(),
      ejeValor({ splitLine: { show: false }, axisLabel: { formatter: '{value} %', color: t.tenue } })
    ],
    series: [
      {
        name: 'EBITDA real',
        type: 'bar',
        data: d.ebitda24.map((x) => x.real),
        barWidth: '50%',
        itemStyle: { borderRadius: [3, 3, 0, 0] }
      },
      {
        name: 'EBITDA presupuesto',
        type: 'line',
        data: d.ebitda24.map((x) => x.ppto),
        symbol: 'none',
        lineStyle: { type: 'dashed', color: t.fuerte },
        itemStyle: { color: t.fuerte }
      },
      {
        name: 'Margen',
        type: 'line',
        yAxisIndex: 1,
        data: d.ebitda24.map((x) => (x.ingreso ? Math.round(x.real / x.ingreso * 1000) / 10 : null)),
        smooth: true,
        symbol: 'none',
        lineStyle: { color: t.secundario },
        itemStyle: { color: t.secundario }
      }
    ]
  }));

  /* ---------- 5. Gráfico: estructura de costos por unidad ---------- */
  const unidades = [...new Set(d.costosUnidad.map((x) => x.unidad))];
  const cuentas = [...new Set(d.costosUnidad.map((x) => x.cuenta))];

  crear('grafico-costos', base({
    legend: { ...base().legend, type: 'scroll', data: cuentas.map(nombre) },
    grid: { left: 8, right: 16, top: 40, bottom: 8, containLabel: true },
    xAxis: ejeCategoria(unidades, { axisLabel: { interval: 0, color: t.suave, fontSize: 10 } }),
    yAxis: ejeValor(),
    series: cuentas.map((cta) => ({
      name: nombre(cta),
      type: 'bar',
      stack: 'costos',
      barWidth: '50%',
      data: unidades.map((u) => (d.costosUnidad.find((x) => x.unidad === u && x.cuenta === cta) || {}).monto || 0)
    }))
  }));

  /* ---------- 6. Tabla: variación real vs. presupuesto ---------- */
  pintarTabla('tabla-varianza', [
    { clave: 'unidad', titulo: 'Unidad' },
    { clave: 'nombre', titulo: 'Nombre' },
    { clave: 'ingreso_real', titulo: 'Ingreso real', numero: true, formato: (v) => usdM(v) },
    { clave: 'ingreso_ppto', titulo: 'Ingreso ppto.', numero: true, formato: (v) => usdM(v) },
    { clave: 'costo_real', titulo: 'Costo real', numero: true, formato: (v) => usdM(v) },
    { clave: 'costo_ppto', titulo: 'Costo ppto.', numero: true, formato: (v) => usdM(v) },
    {
      clave: 'ebitda',
      titulo: 'EBITDA real',
      numero: true,
      formato: (v, f) => usdM((f.ingreso_real || 0) - f.costo_real)
    },
    {
      clave: 'variacion',
      titulo: 'Var. costo',
      numero: true,
      formato: (v, f) => {
        const x = (f.costo_real / f.costo_ppto - 1) * 100;
        return `<span class="${x > 3 ? 'baja' : 'sube'}">${x > 0 ? '+' : ''}${num(x, 1)} %</span>`;
      }
    }
  ], d.varianza);
  ponerTexto('texto-mes', mes(d.periodo));

  ctx.exportable = {
    titulo: 'Real vs presupuesto por unidad',
    columnas: [
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'ingreso_real', titulo: 'Ingreso real MUSD' },
      { clave: 'ingreso_ppto', titulo: 'Ingreso ppto MUSD' },
      { clave: 'costo_real', titulo: 'Costo real MUSD' },
      { clave: 'costo_ppto', titulo: 'Costo ppto MUSD' }
    ],
    filas: d.varianza
  };
}