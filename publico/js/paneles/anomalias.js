/**
- =============================================================================
- PANEL: ANOMALÍAS DE PRODUCCIÓN (IA)  (RF29)
- HTML: paneles/anomalias.html   ·   CSS: css/paneles/anomalias.css
- Roles que lo ven: Gerente de Operaciones y Gerente de Unidad (solo su planta).
- =============================================================================
- Detección automática de días con caídas atípicas de toneladas tratadas en
- planta. Se usa un puntaje z robusto: (valor − mediana de los 30 días previos)
- / (1,4826 × desviación absoluta mediana). Si z < −3,5 el día es «anomalía».
- El cálculo se hace en servidor/servicios/motorPredictivo.js → detectarAnomalias().
- Datos: GET /api/tableros/anomalias?dias=180
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, pintarPestanas, ponerTexto } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, tema } from '../comun/graficos.js';
import { num, fecha } from '../comun/formato.js';

iniciarPanel({
  id: 'anomalias',
  filtros: ['unidad'],
  cargar: cargarAnomalias
});

async function cargarAnomalias(ctx) {
  const d = await ctx.api.obtener('/api/tableros/anomalias', { dias: 180, unidad: ctx.filtros.unidad });
  const unidades = Object.keys(d.series);
  const elegida = unidades.includes(ctx.parametros.ver) ? ctx.parametros.ver : unidades[0];
  const t = tema();

  /* ---------- 1. Pestañas de unidad y resumen ---------- */
  pintarPestanas('pestanas-unidad', unidades.map((u) => [u, u]), elegida, (u) => ctx.irA('anomalias', { ver: u }));
  ponerTexto('texto-eventos', `${d.anomalias.length} eventos`);

  /* ---------- 2. Gráfico: serie diaria con las anomalías marcadas ---------- */
  const serie = d.series[elegida] || [];
  const atipicos = new Set(d.anomalias.filter((a) => a.unidad === elegida).map((a) => a.fecha));

  crear('grafico-serie', base({
    legend: { ...base().legend, data: ['Toneladas tratadas', 'Esperado', 'Anomalía'] },
    xAxis: ejeCategoria(serie.map((s) => s.fecha), {
      axisLabel: { formatter: (v) => fecha(v).slice(0, -5), color: t.suave, fontSize: 10 }
    }),
    yAxis: ejeValor({ scale: true }),
    // Zoom: rueda del ratón dentro del gráfico o la barra inferior.
    dataZoom: [
      { type: 'inside' },
      { type: 'slider', height: 18, bottom: 0, borderColor: 'transparent', textStyle: { color: t.tenue } }
    ],
    grid: { left: 8, right: 16, top: 36, bottom: 34, containLabel: true },
    series: [
      {
        name: 'Toneladas tratadas',
        type: 'line',
        data: serie.map((s) => s.tratadas),
        symbol: 'none',
        lineStyle: { width: 1.6 }
      },
      {
        name: 'Esperado',
        type: 'line',
        data: serie.map((s) => s.esperado),
        symbol: 'none',
        lineStyle: { type: 'dashed', color: t.suave, width: 1 }
      },
      {
        name: 'Anomalía',
        type: 'scatter',
        symbolSize: 14,
        itemStyle: { color: t.rojo, shadowBlur: 10, shadowColor: t.rojo },
        data: serie.map((s) => (atipicos.has(s.fecha) ? s.tratadas : null))
      }
    ]
  }));

  /* ---------- 3. Tabla de días atípicos ---------- */
  pintarTabla('tabla-anomalias', [
    { clave: 'fecha', titulo: 'Fecha', formato: (v) => fecha(v) },
    { clave: 'unidad', titulo: 'Unidad' },
    { clave: 'tratadas', titulo: 'Toneladas tratadas', numero: true },
    { clave: 'esperado', titulo: 'Valor esperado (mediana 30 d)', numero: true },
    { clave: 'caida_pct', titulo: 'Caída', numero: true, formato: (v) => `<span class="baja">−${num(v, 1)} %</span>` },
    { clave: 'z', titulo: 'Puntaje z', numero: true, decimales: 1 }
  ], d.anomalias);

  ctx.exportable = {
    titulo: 'Anomalías de producción',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'tratadas', titulo: 'Toneladas' },
      { clave: 'esperado', titulo: 'Esperado' },
      { clave: 'caida_pct', titulo: 'Caída %' },
      { clave: 'z', titulo: 'z' }
    ],
    filas: d.anomalias
  };
}