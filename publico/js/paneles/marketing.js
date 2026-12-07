/**
- =============================================================================
- PANEL: CAMPAÑAS Y FERIAS (MARKETING)  (CU19, RF23)
- HTML: paneles/marketing.html   ·   CSS: css/paneles/marketing.css
- Roles que lo ven: Gerente de Marketing y Gerente Comercial.
- =============================================================================
-   - 4 KPIs: inversión, ROI de marketing (RN22), NPS y contratos atribuidos.
-   - Embudo prospecto → reunión → oferta → contrato.
-   - ROI por campaña, NPS trimestral, inversión por canal y participación
-     de mercado por país de destino; tabla de campañas.
- Datos: GET /api/tableros/marketing
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, esc } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, paleta, tema } from '../comun/graficos.js';
import { num, usd, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'marketing',
  filtros: ['periodo', 'pais'],
  cargar: cargarMarketing
});

async function cargarMarketing(ctx) {
  const d = await ctx.api.obtener('/api/tableros/marketing', ctx.filtrosApi(['periodo', 'pais']));
  const k = d.kpis;
  const t = tema();
  const inversion = d.canal.reduce((a, x) => a + x.gasto, 0);

  /* ---------- 1. Tarjetas KPI ---------- */
  pintarKpi('kpi-inversion', { valor: inversion / 1e6, unidad: 'MUSD' }, { decimales: 2, detalle: 'Últimos 12 meses' });
  pintarKpi('kpi-roi', k.MKT_ROI, { decimales: 1, detalle: 'Ingreso atribuido / gasto · ventana de 6 meses (RN22)' });
  pintarKpi('kpi-nps', k.MKT_NPS, { decimales: 1, detalle: '% promotores − % detractores' });
  pintarKpi('kpi-contratos', { valor: d.embudo.contratos, unidad: '' }, { decimales: 0, detalle: `Ingreso atribuido ${usd(d.embudo.ingreso)}` });

  /* ---------- 2. Gráfico: embudo comercial ---------- */
  const e = d.embudo;
  crear('grafico-embudo', base({
    legend: { show: false },
    tooltip: { trigger: 'item', formatter: (p) => `${p.name}: <b>${num(p.value)}</b>` },
    series: [{
      type: 'funnel',
      left: '6%',
      width: '88%',
      top: 10,
      bottom: 10,
      sort: 'descending',
      gap: 4,
      label: { show: true, position: 'inside', color: t.fondo, fontWeight: 700, formatter: (p) => `${p.name}\n${num(p.value)}` },
      itemStyle: { borderWidth: 0 },
      // Cada escalón es un poco más transparente que el anterior.
      data: [['Prospectos', e.prospectos], ['Reuniones', e.reuniones], ['Ofertas', e.ofertas], ['Contratos', e.contratos]]
        .map(([n, v], i) => ({ name: n, value: v, itemStyle: { color: paleta()[0], opacity: 1 - i * 0.18 } }))
    }]
  }));

  /* ---------- 3. Gráfico: ROI por campaña (las 10 mejores) ---------- */
  const mejores = [...d.campanias].sort((a, b) => b.roi - a.roi).slice(0, 10);
  crear('grafico-roi', base({
    grid: { left: 8, right: 50, top: 10, bottom: 8, containLabel: true },
    tooltip: { ...base().tooltip, formatter: (p) => `${esc(p[0].name)}<br>ROI <b>${num(p[0].value, 1)} x</b>` },
    yAxis: ejeCategoria(mejores.map((x) => (x.nombre.length > 34 ? x.nombre.slice(0, 33) + '…' : x.nombre)), { inverse: true }),
    xAxis: ejeValor(),
    series: [{
      type: 'bar',
      barWidth: 12,
      itemStyle: { borderRadius: 4 },
      // Verde ≥ 8 veces, amarillo ≥ 5 veces, rojo menos.
      data: mejores.map((x) => ({
        value: Math.round(x.roi * 10) / 10,
        itemStyle: { color: x.roi >= 8 ? t.verde : x.roi >= 5 ? t.amarillo : t.rojo }
      })),
      label: { show: true, position: 'right', color: t.fuerte, formatter: (p) => num(p.value, 1) + ' x' }
    }]
  }));

  /* ---------- 4. Gráfico: NPS por trimestre ---------- */
  const nps = d.nps.slice(-8);
  crear('grafico-nps', base({
    xAxis: ejeCategoria(nps.map((x) => x.trimestre)),
    yAxis: ejeValor(),
    series: [{
      type: 'line',
      smooth: true,
      data: nps.map((x) => x.nps),
      symbolSize: 7,
      lineStyle: { width: 3 },
      areaStyle: { opacity: 0.12 },
      markLine: {
        silent: true,
        symbol: 'none',
        data: [{ yAxis: 45 }],
        lineStyle: { type: 'dashed', color: t.suave },
        label: { color: t.suave, formatter: 'Meta' }
      }
    }]
  }));

  /* ---------- 5. Gráfico: inversión por canal ---------- */
  crear('grafico-canal', base({
    tooltip: { trigger: 'item', formatter: (p) => `${p.name}: <b>${usd(p.value)}</b>` },
    legend: { bottom: 0, left: 'center', textStyle: { color: t.suave } },
    series: [{
      type: 'pie',
      radius: ['42%', '68%'],
      center: ['50%', '42%'],
      itemStyle: { borderColor: t.fondo, borderWidth: 3 },
      label: { color: t.fuerte, formatter: (p) => num(p.percent, 0) + ' %' },
      data: d.canal.map((x) => ({ name: nombre(x.canal), value: x.gasto }))
    }]
  }));

  /* ---------- 6. Gráfico: participación de mercado ---------- */
  crear('grafico-participacion', base({
    grid: { left: 8, right: 44, top: 6, bottom: 8, containLabel: true },
    tooltip: { ...base().tooltip, formatter: (p) => `${p[0].name}: <b>${num(p[0].value, 2)} %</b>` },
    yAxis: ejeCategoria(d.participacion.map((x) => x.pais_destino), { inverse: true }),
    xAxis: ejeValor(),
    series: [{
      type: 'bar',
      barWidth: 10,
      data: d.participacion.map((x) => Math.round(x.participacion * 100) / 100),
      itemStyle: { borderRadius: 4 },
      label: { show: true, position: 'right', color: t.fuerte, formatter: (p) => num(p.value, 1) + ' %' }
    }]
  }));

  /* ---------- 7. Tabla: campañas y ferias ---------- */
  pintarTabla('tabla-campanias', [
    { clave: 'inicio', titulo: 'Inicio' },
    { clave: 'nombre', titulo: 'Campaña' },
    { clave: 'canal', titulo: 'Canal', formato: (v) => nombre(v) },
    { clave: 'codigo_iso', titulo: 'Oficina' },
    { clave: 'mercado_objetivo', titulo: 'Mercado objetivo' },
    { clave: 'gasto_usd', titulo: 'Gasto', numero: true, formato: (v) => usd(v) },
    { clave: 'prospectos', titulo: 'Prospectos', numero: true },
    { clave: 'contratos', titulo: 'Contratos', numero: true },
    { clave: 'ingreso', titulo: 'Ingreso atribuido', numero: true, formato: (v) => usd(v) },
    { clave: 'roi', titulo: 'ROI', numero: true, formato: (v) => `${num(v, 1)} x` }
  ], d.campanias);

  ctx.exportable = {
    titulo: 'Campañas de marketing',
    columnas: [
      { clave: 'inicio', titulo: 'Inicio' },
      { clave: 'nombre', titulo: 'Campaña' },
      { clave: 'canal', titulo: 'Canal' },
      { clave: 'gasto_usd', titulo: 'Gasto USD' },
      { clave: 'prospectos', titulo: 'Prospectos' },
      { clave: 'contratos', titulo: 'Contratos' },
      { clave: 'ingreso', titulo: 'Ingreso atribuido USD' },
      { clave: 'roi', titulo: 'ROI' }
    ],
    filas: d.campanias
  };
}