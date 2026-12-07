/**
- =============================================================================
- PANEL: TABLERO EJECUTIVO  (CU05, RF08)
- HTML: paneles/ejecutivo.html   ·   CSS: css/paneles/ejecutivo.css
- Roles que lo ven: Alta Gerencia y Analista BI.
- =============================================================================
- Muestra la visión global de la corporación:
-   - 4 tarjetas KPI: cumplimiento del plan, ingresos, margen EBITDA y cash cost.
-   - Mapa de presencia global (burbujas = ingresos de 12 meses por país).
-   - Producción por país contra el plan (barras con color de semáforo).
-   - Ingresos y EBITDA de 24 meses.
-   - Ingresos por mineral (dona).
-   - Tabla del semáforo corporativo, alertas abiertas y novedades de las unidades.
- Datos: GET /api/tableros/ejecutivo  (servidor/rutas/tableros.js)
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, ponerHtml, ponerTexto, semaforo, esc, icono } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, prepararMapa, paleta, tema, colorSemaforo } from '../comun/graficos.js';
import { num, usdM, mes, pct, nombre, usd } from '../comun/formato.js';
import { MINERALES } from '../comun/minerales.js';

iniciarPanel({
  id: 'ejecutivo',
  filtros: ['periodo', 'pais'],
  cargar: cargarEjecutivo
});

async function cargarEjecutivo(ctx) {
  /* ---------- 1. Datos del servidor ---------- */
  const [d] = await Promise.all([
    ctx.api.obtener('/api/tableros/ejecutivo', ctx.filtrosApi(['periodo', 'pais'])),
    prepararMapa()
  ]);
  const k = d.kpis;
  const finoPlan = d.produccionPais.reduce((a, p) => a + (p.plan || 0), 0);

  /* ---------- 2. Tarjetas KPI (fila superior) ---------- */
  pintarKpi('kpi-cumplimiento', k.PROD_CUMPL, {
    decimales: 1,
    detalle: `${num(k.PROD_FINO.valor, 1)} de ${num(finoPlan, 1)} kt planificadas`
  });
  pintarKpi('kpi-ingresos', k.COM_INGRESO, {
    decimales: 1,
    detalle: `Presupuesto ${usdM(k.COM_INGRESO.meta)}`
  });
  pintarKpi('kpi-margen-ebitda', k.FIN_EBITDA, {
    decimales: 1,
    detalle: `EBITDA ${usd(k._extra.ebitda_real)}`
  });
  pintarKpi('kpi-cash-cost', k.FIN_CASHCOST, {
    decimales: 1,
    detalle: `Presupuesto ${num(k.FIN_CASHCOST.meta, 1)} USD/t`
  });
  ponerTexto('texto-mes', mes(d.periodo));

  /* ---------- 3. Gráfico: mapa de presencia global ---------- */
  const t = tema();
  const maximo = Math.max(...d.mapa.map((p) => p.ingreso_12m || 0), 1);

  crear('grafico-presencia', base({
    tooltip: {
      trigger: 'item',
      backgroundColor: t.tooltipFondo,
      borderColor: t.tooltipBorde,
      textStyle: { color: t.fuerte },
      formatter: (p) => {
        const x = p.data && p.data.info;
        if (!x) return p.name;
        return `<b>${esc(x.pais)}</b> · ${esc(x.sede)}<br>${x.unidades.map((u) => esc(u.codigo)).join(', ')}<br>
          Fino 12 m: <b>${num(x.fino_12m || 0, 1)} kt</b><br>Ingresos 12 m: <b>${usdM(x.ingreso_12m || 0)}</b><br>Trabajadores: <b>${num(x.dotacion || 0)}</b>`;
      }
    },
    geo: {
      map: 'mundo',
      roam: true,
      zoom: 1.15,
      center: [10, 5],
      itemStyle: { areaColor: t.mapa, borderColor: t.mapaBorde },
      emphasis: { itemStyle: { areaColor: t.gris }, label: { show: false } }
    },
    series: [{
      type: 'effectScatter',
      coordinateSystem: 'geo',
      rippleEffect: { scale: 3, brushType: 'stroke' },
      // El tamaño de cada burbuja es proporcional a la raíz de los ingresos del país.
      symbolSize: (v, p) => 10 + 26 * Math.sqrt((p.data.info.ingreso_12m || 0) / maximo) + (p.data.info.ingreso_12m ? 0 : 6),
      itemStyle: { color: paleta()[0], shadowBlur: 10, shadowColor: paleta()[0] },
      label: { show: true, position: 'right', formatter: (p) => p.data.info.pais, color: t.fuerte, fontSize: 12 },
      data: d.mapa.map((p) => ({ name: p.pais, value: [p.longitud, p.latitud], info: p }))
    }]
  }));

  /* ---------- 4. Gráfico: producción por país vs. plan ---------- */
  crear('grafico-paises', base({
    legend: { ...base().legend, data: ['Real', 'Plan'] },
    xAxis: ejeCategoria(d.produccionPais.map((p) => p.pais)),
    yAxis: ejeValor({ name: 'kt', nameTextStyle: { color: t.tenue } }),
    series: [
      // Barra ancha gris = plan; barra delgada de color = real (verde, amarillo o rojo según RN08).
      {
        name: 'Plan',
        type: 'bar',
        data: d.produccionPais.map((p) => p.plan),
        itemStyle: { color: t.gris, borderRadius: [4, 4, 0, 0] },
        barGap: '-100%',
        barWidth: '46%'
      },
      {
        name: 'Real',
        type: 'bar',
        barWidth: '30%',
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        data: d.produccionPais.map((p) => ({
          value: p.real,
          itemStyle: { color: colorSemaforo(p.semaforo.estado) }
        })),
        label: { show: true, position: 'top', color: t.fuerte, formatter: (v) => num(v.value, 1) }
      }
    ]
  }));
  ponerHtml(
    'semaforos-paises',
    d.produccionPais.map((p) => `<span>${esc(p.pais)} ${semaforo(p.semaforo.estado, pct(p.cumplimiento))}</span>`).join('')
  );

  /* ---------- 5. Gráfico: ingresos y EBITDA (24 meses) ---------- */
  crear('grafico-ingresos', base({
    legend: { ...base().legend, data: ['Ingresos', 'Presupuesto de ingresos', 'EBITDA'] },
    xAxis: ejeMeses(d.ingresosEbitda.map((x) => x.periodo)),
    yAxis: ejeValor(),
    series: [
      {
        name: 'Ingresos',
        type: 'bar',
        data: d.ingresosEbitda.map((x) => x.ingreso),
        itemStyle: { color: t.azul, borderRadius: [3, 3, 0, 0] },
        barWidth: '55%'
      },
      {
        name: 'Presupuesto de ingresos',
        type: 'line',
        data: d.ingresosEbitda.map((x) => x.ingreso_ppto),
        symbol: 'none',
        lineStyle: { type: 'dashed', color: t.suave }
      },
      {
        name: 'EBITDA',
        type: 'line',
        data: d.ingresosEbitda.map((x) => x.ebitda),
        smooth: true,
        symbol: 'circle',
        symbolSize: 5,
        lineStyle: { width: 3 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: paleta()[0] + '55' },
              { offset: 1, color: paleta()[0] + '00' }
            ]
          }
        }
      }
    ]
  }));

  /* ---------- 6. Gráfico: ingresos por mineral (dona) ---------- */
  crear('grafico-mezcla', base({
    tooltip: {
      trigger: 'item',
      formatter: (p) => `${p.name}: <b>${usdM(p.value)}</b> (${num(p.percent, 1)} %)`
    },
    legend: { bottom: 0, left: 'center', textStyle: { color: t.suave } },
    series: [{
      type: 'pie',
      radius: ['48%', '74%'],
      center: ['50%', '44%'],
      itemStyle: { borderColor: t.fondo, borderWidth: 3 },
      label: { color: t.fuerte, formatter: (p) => num(p.percent, 1) + ' %' },
      // Cada mineral usa su color propio (js/comun/minerales.js) o el de la base de datos.
      data: d.mezclaMineral.map((m) => ({
        name: m.mineral,
        value: m.ingreso,
        itemStyle: { color: MINERALES.find((x) => x.nombre === m.mineral)?.color || m.color }
      }))
    }]
  }));

  /* ---------- 7. Tabla: semáforo corporativo de KPIs ---------- */
  const listaKpis = Object.values(k).filter((x) => x.codigo);
  pintarTabla('tabla-semaforo', [
    { clave: 'nombre', titulo: 'Indicador' },
    { clave: 'area', titulo: 'Área', formato: (v) => nombre(v) },
    { clave: 'valor', titulo: 'Valor', numero: true, formato: (v, f) => `${num(v, 2)} ${esc(f.unidad)}` },
    { clave: 'meta', titulo: 'Meta', numero: true, formato: (v, f) => `${num(v, 2)} ${esc(f.unidad)}` },
    { clave: 'estado', titulo: 'Estado', formato: (v, f) => semaforo(f.semaforo.estado, f.semaforo.texto) }
  ], listaKpis, { alta: true });

  /* ---------- 8. Listas: alertas abiertas y novedades ---------- */
  ponerHtml('lista-alertas', listaAlertas(d.alertas));
  ponerHtml('lista-novedades', listaNovedades(d.novedades));

  /* ---------- 9. Lo que descarga el botón «Excel» ---------- */
  ctx.exportable = {
    titulo: 'Semáforo corporativo de KPIs',
    columnas: [
      { clave: 'nombre', titulo: 'Indicador' },
      { clave: 'valor', titulo: 'Valor' },
      { clave: 'meta', titulo: 'Meta' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'estado', titulo: 'Semáforo' }
    ],
    filas: listaKpis.map((x) => ({
      ...x,
      valor: x.valor && Math.round(x.valor * 100) / 100,
      estado: x.semaforo.texto
    }))
  };
}

/** HTML de la lista de alertas abiertas (máximo 4). */
function listaAlertas(alertas) {
  if (!alertas.length) return '<p class="vacio">Sin alertas abiertas.</p>';
  return `<div class="lista">${alertas.slice(0, 4).map((a) => `
    <div class="item">
      <span class="marca-icono">${icono('campana')}</span>
      <div><h3>${esc(a.kpi)}</h3><p>${esc(a.detalle)}</p></div>
      <span class="pastilla ${a.estado}">${esc(a.estado)}</span>
    </div>
  `).join('')}</div>`;
}

/** HTML de la lista de novedades compartidas por las unidades (máximo 3). */
function listaNovedades(notas) {
  if (!notas.length) return '<p class="vacio">Sin novedades.</p>';
  return `<div class="lista">${notas.slice(0, 3).map((n) => `
    <div class="item">
      <span class="marca-icono">${icono('mensaje')}</span>
      <div><h3>${esc(n.titulo)}</h3><p class="meta">${esc(n.unidad || '')} · ${esc(n.autor)} · ${esc(n.fecha)}</p></div>
      <span class="pastilla ${n.impacto}">${esc(nombre(n.categoria))}</span>
    </div>
  `).join('')}</div>`;
}