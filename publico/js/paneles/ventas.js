/**
- =============================================================================
- PANEL: VENTAS  (CU07, RF09)
- HTML: paneles/ventas.html   ·   CSS: css/paneles/ventas.css
- Roles que lo ven: Gerente Comercial y Analista de Mercados.
- =============================================================================
-   - 4 KPIs: ingresos, fino vendido, precio realizado/internacional y contratos.
-   - Ingresos por mineral (barras apiladas de 12 meses).
-   - Ventas por tipo de cliente (rosa).
-   - Precio realizado vs. internacional (RN11) con pestañas por mineral.
-   - Destinos de venta, principales clientes con NPS y contratos del mes.
- RN12: las ventas intercompañía no suman en el consolidado.
- Datos: GET /api/tableros/ventas
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, pintarPestanas, ponerTexto, esc } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, paleta, tema } from '../comun/graficos.js';
import { num, usd, usdM, mes, toneladas, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'ventas',
  filtros: ['periodo', 'pais', 'unidad', 'mineral'],
  cargar: cargarVentas
});

async function cargarVentas(ctx) {
  const d = await ctx.api.obtener('/api/tableros/ventas', ctx.filtrosApi());
  const k = d.kpis;
  const t = tema();

  /* ---------- 1. Tarjetas KPI ---------- */
  pintarKpi('kpi-ingresos', k.COM_INGRESO, { decimales: 1, detalle: `Presupuesto ${usdM(k.COM_INGRESO.meta)}` });
  pintarKpi(
    'kpi-fino-vendido',
    { valor: (d.resumen.fino || 0) / 1000, unidad: 'kt' },
    { decimales: 2, detalle: 'Sin ventas intercompañía (RN12)' }
  );
  pintarKpi('kpi-precio', k.COM_PRECIO, { decimales: 1, detalle: 'Referencia: promedio mensual Banco Mundial (RN11)' });
  pintarKpi('kpi-contratos', { valor: d.resumen.contratos, unidad: '' }, { decimales: 0, detalle: mes(d.periodo) });
  ponerTexto('texto-mes', mes(d.periodo));

  /* ---------- 2. Gráfico: ingresos por mineral (apilado) ---------- */
  const periodos = [...new Set(d.ingresosMineral.map((x) => x.periodo))];
  const minerales = [...new Map(d.ingresosMineral.map((x) => [x.mineral, x.color])).entries()];

  crear('grafico-minerales', base({
    legend: { ...base().legend, data: minerales.map(([m]) => m) },
    xAxis: ejeMeses(periodos),
    yAxis: ejeValor(),
    series: minerales.map(([m, color]) => ({
      name: m,
      type: 'bar',
      stack: 'ingresos',
      barWidth: '58%',
      itemStyle: { color },
      data: periodos.map((p) => (d.ingresosMineral.find((x) => x.periodo === p && x.mineral === m) || {}).ingreso || 0)
    }))
  }));

  /* ---------- 3. Gráfico: ventas por tipo de cliente ---------- */
  crear('grafico-tipo-cliente', base({
    tooltip: { trigger: 'item', formatter: (p) => `${p.name}: <b>${usdM(p.value)}</b> (${num(p.percent, 1)} %)` },
    legend: { bottom: 0, left: 'center', textStyle: { color: t.suave } },
    series: [{
      type: 'pie',
      radius: ['46%', '72%'],
      center: ['50%', '44%'],
      roseType: 'radius',
      itemStyle: { borderColor: t.fondo, borderWidth: 3, borderRadius: 6 },
      label: { color: t.fuerte, formatter: (p) => num(p.percent, 0) + ' %' },
      data: d.tipoCliente.map((x) => ({ name: nombre(x.tipo), value: x.ingreso }))
    }]
  }));

  /* ---------- 4. Gráfico: precio realizado vs. internacional ---------- */
  const mineralesPrecio = [...new Set(d.precioVs.map((p) => p.mineral))];
  const verMineral = mineralesPrecio.includes(ctx.parametros.precio) ? ctx.parametros.precio : mineralesPrecio[0];
  pintarPestanas('pestanas-precio', mineralesPrecio.map((m) => [m, m]), verMineral, (m) => ctx.irA('ventas', { precio: m }));

  const serie = d.precioVs.filter((p) => p.mineral === verMineral);
  const unidad = serie[0] && serie[0].codigo === 'Ag' ? 'USD/oz' : 'USD/t';

  crear('grafico-precio', base({
    legend: { ...base().legend, data: ['Internacional', 'Realizado', 'Brecha'] },
    xAxis: ejeMeses(serie.map((s) => s.periodo)),
    yAxis: [
      ejeValor({ scale: true, name: unidad, nameTextStyle: { color: t.tenue } }),
      ejeValor({ min: 70, max: 100, splitLine: { show: false }, axisLabel: { formatter: '{value} %', color: t.tenue } })
    ],
    series: [
      {
        name: 'Internacional',
        type: 'line',
        data: serie.map((s) => s.internacional),
        symbol: 'none',
        lineStyle: { width: 2, color: t.fuerte },
        itemStyle: { color: t.fuerte }
      },
      {
        name: 'Realizado',
        type: 'line',
        data: serie.map((s) => s.realizado),
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { width: 2.5 }
      },
      // Brecha = realizado / internacional × 100 (eje derecho).
      {
        name: 'Brecha',
        type: 'bar',
        yAxisIndex: 1,
        barWidth: '40%',
        itemStyle: { color: t.azul },
        data: serie.map((s) => (s.realizado ? Math.round((s.realizado / s.internacional) * 1000) / 10 : null))
      }
    ]
  }));

  /* ---------- 5. Gráfico: destinos de venta ---------- */
  crear('grafico-destinos', base({
    grid: { left: 8, right: 60, top: 10, bottom: 8, containLabel: true },
    tooltip: { ...base().tooltip, formatter: (p) => `${p[0].name}: <b>${usdM(p[0].value)}</b>` },
    yAxis: ejeCategoria(d.destinos.map((x) => x.pais_destino), { inverse: true }),
    xAxis: ejeValor(),
    series: [{
      type: 'bar',
      data: d.destinos.map((x) => x.ingreso),
      barWidth: 14,
      itemStyle: {
        borderRadius: 4,
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 1,
          y2: 0,
          colorStops: [
            { offset: 0, color: paleta()[0] + '55' },
            { offset: 1, color: paleta()[0] }
          ]
        }
      },
      label: { show: true, position: 'right', color: t.fuerte, formatter: (p) => usdM(p.value, 0) }
    }]
  }));

  /* ---------- 6. Tablas: clientes y contratos del mes ---------- */
  pintarTabla('tabla-clientes', [
    { clave: 'cliente', titulo: 'Cliente' },
    { clave: 'tipo', titulo: 'Tipo', formato: (v) => nombre(v) },
    { clave: 'pais_destino', titulo: 'Destino' },
    { clave: 'ingreso', titulo: 'Ingresos', numero: true, formato: (v) => usdM(v) },
    { clave: 'nps', titulo: 'NPS', numero: true }
  ], d.clientes);

  pintarTabla('tabla-contratos', [
    { clave: 'numero_contrato', titulo: 'Contrato' },
    { clave: 'fecha', titulo: 'Fecha' },
    { clave: 'unidad', titulo: 'Unidad' },
    { clave: 'mineral', titulo: 'Mineral' },
    {
      clave: 'cliente',
      titulo: 'Cliente',
      formato: (v, f) => esc(v) + (f.es_intercompania ? ' <span class="pastilla">intercompañía</span>' : '')
    },
    { clave: 'contenido_fino', titulo: 'Fino', numero: true, formato: (v) => toneladas(v, 2) },
    { clave: 'monto_usd', titulo: 'Monto', numero: true, formato: (v) => usd(v) }
  ], d.contratos, { alta: true });

  ctx.exportable = {
    titulo: 'Contratos del mes',
    columnas: [
      { clave: 'numero_contrato', titulo: 'Contrato' },
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'mineral', titulo: 'Mineral' },
      { clave: 'cliente', titulo: 'Cliente' },
      { clave: 'pais_destino', titulo: 'Destino' },
      { clave: 'contenido_fino', titulo: 'Fino t' },
      { clave: 'precio_realizado', titulo: 'Precio realizado' },
      { clave: 'monto_usd', titulo: 'Monto USD' },
      { clave: 'es_intercompania', titulo: 'Intercompañía' }
    ],
    filas: d.contratos
  };
}