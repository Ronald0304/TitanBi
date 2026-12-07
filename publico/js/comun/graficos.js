/**
- graficos.js — Gráficos interactivos con Apache ECharts (RF24).
- Lo usan todos los paneles (js/paneles/*.js) para dibujar en los <div class="grafico">
- escritos en cada HTML. Contiene:
-   - tema() y paleta(): colores leídos de css/base.css (variables --grafico-…).
-   - base(), ejeCategoria(), ejeValor(), ejeMeses(): opciones comunes.
-   - crear(id, opcion): dibuja (o vuelve a dibujar) un gráfico en el div con ese id.
-   - opcionPronostico(): línea real + proyección de la IA con intervalos (RN17).
-   - prepararMapa(): registra el mapa mundial para el tablero ejecutivo.
 */
import { num, mesCorto } from './formato.js';

const echarts = window.echarts;
const activos = new Set();

/* =============================================================================
   TEMA DE COLORES DE LOS GRÁFICOS
   -----------------------------------------------------------------------------
   Los colores NO están escritos aquí: se leen de las variables CSS
   «--grafico-…» definidas en css/base.css. Así el mismo JavaScript sirve
   para la versión 5 (carbón y crema) y la versión 2 (violeta): para cambiar
   los colores de TODOS los gráficos basta con editar css/base.css.
   ============================================================================= */
const leerVariable = (nombre, respaldo) =>
  getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || respaldo;

/** Colores del tema actual (se leen cada vez, por si cambia el acento del rol). */
export function tema() {
  return {
    fuerte: leerVariable('--grafico-fuerte', '#F3EDE3'), // etiquetas sobre barras, línea «Real»
    suave: leerVariable('--grafico-suave', '#A8A59D'), // ejes, leyendas, líneas de plan
    tenue: leerVariable('--grafico-tenue', '#6F737A'), // nombres de ejes secundarios
    texto: leerVariable('--grafico-texto', 'rgba(243,237,227,.58)'),
    linea: leerVariable('--grafico-linea', 'rgba(243,237,227,.07)'), // líneas de la cuadrícula
    fondo: leerVariable('--grafico-fondo', '#0f0f13'), // borde entre porciones de tortas
    gris: leerVariable('--grafico-gris', 'rgba(201,206,214,.28)'), // barras de plan / presupuesto
    azul: leerVariable('--grafico-azul', 'rgba(124,147,184,.5)'), // barras secundarias
    secundario: leerVariable('--grafico-secundario', '#DCDDF5'), // segunda serie destacada
    verde: leerVariable('--grafico-verde', '#5FCB8A'),
    amarillo: leerVariable('--grafico-amarillo', '#FFC14D'),
    rojo: leerVariable('--grafico-rojo', '#FF5A47'),
    mapa: leerVariable('--grafico-mapa', '#1a1a22'), // relleno de los países en el mapa
    mapaBorde: leerVariable('--grafico-mapa-borde', '#34343f'),
    fuente: leerVariable('--grafico-fuente', 'system-ui, sans-serif'),
    tooltipFondo: leerVariable('--grafico-tooltip-fondo', 'rgba(21,21,27,.94)'),
    tooltipBorde: leerVariable('--grafico-tooltip-borde', 'rgba(243,237,227,.14)')
  };
}

/** Paleta de series: el acento del rol primero y luego la lista --grafico-paleta de css/base.css. */
export function paleta() {
  const acento = leerVariable('--acento', '#FF6A2B');
  const resto = leerVariable('--grafico-paleta', '#5FB4FF,#FFB347,#9B6BFF,#DCDDF5,#5FCB8A')
    .split(',')
    .map((c) => c.trim());

  return [acento, ...resto];
}

/** Color del semáforo para pintar barras: VERDE, AMARILLO o ROJO. */
export function colorSemaforo(estado) {
  const t = tema();
  return { VERDE: t.verde, AMARILLO: t.amarillo, ROJO: t.rojo }[estado] || t.secundario;
}

/** Eje X de meses con etiquetas cortas («ene 26»). */
export const ejeMeses = (periodos, extra = {}) =>
  ejeCategoria(periodos, {
    axisLabel: { formatter: mesCorto, color: tema().suave, fontSize: 11 },
    ...extra
  });

/** Opciones comunes a todos los gráficos. */
export function base(extra = {}) {
  const t = tema();

  return {
    color: paleta(),
    backgroundColor: 'transparent',
    textStyle: { fontFamily: t.fuente, color: t.texto, fontSize: 13 },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: t.tooltipFondo,
      borderColor: t.tooltipBorde,
      borderWidth: 1,
      extraCssText: 'border-radius:14px;padding:10px 14px;backdrop-filter:blur(12px);box-shadow:0 22px 50px -18px rgba(0,0,0,.9)',
      textStyle: { color: t.fuerte, fontSize: 13, fontFamily: t.fuente },
      axisPointer: { type: 'shadow', shadowStyle: { color: t.linea } }
    },
    legend: {
      top: 0,
      right: 0,
      textStyle: { color: t.texto, fontSize: 12, fontFamily: t.fuente },
      icon: 'circle',
      itemWidth: 9,
      itemHeight: 9,
      itemGap: 14
    },
    animationDuration: 900,
    animationEasing: 'cubicOut',
    ...extra
  };
}

/** Eje de categorías (países, unidades, meses…). */
export function ejeCategoria(datos, extra = {}) {
  const t = tema();

  return {
    type: 'category',
    data: datos,
    axisLine: { lineStyle: { color: t.linea } },
    axisTick: { show: false },
    axisLabel: { color: t.texto, fontSize: 12, fontFamily: t.fuente },
    ...extra
  };
}

/** Eje de valores numéricos con separador de miles en español. */
export function ejeValor(extra = {}) {
  const t = tema();

  return {
    type: 'value',
    splitLine: { lineStyle: { color: t.linea } },
    axisLabel: {
      color: t.texto,
      fontSize: 12,
      fontFamily: t.fuente,
      formatter: (v) => num(v, Math.abs(v) < 10 && v % 1 ? 1 : 0)
    },
    ...extra
  };
}

/** Crea (o reemplaza) un gráfico en el elemento con ese id. */
export function crear(id, opcion) {
  const el = typeof id === 'string' ? document.getElementById(id) : id;
  if (!el) return null;

  const previo = echarts.getInstanceByDom(el);
  if (previo) {
    previo.dispose();
    activos.delete(previo);
  }

  const grafico = echarts.init(el, null, { renderer: 'canvas' });
  grafico.setOption(opcion);
  activos.add(grafico);
  return grafico;
}

/** Libera todos los gráficos (al cambiar de tablero). */
export function liberarTodos() {
  activos.forEach((g) => g.dispose());
  activos.clear();
}

let espera;
window.addEventListener('resize', () => {
  clearTimeout(espera);
  espera = setTimeout(() => activos.forEach((g) => g.resize()), 120);
});

/**
- Serie histórica + pronóstico con bandas de confianza del 80 % y 95 %.
- historia: [{periodo, valor}], pronostico: { puntos:[{periodo, valor_estimado, limite_inferior_80, ...}] }
- Las cifras proyectadas nunca se mezclan con las reales (RN17): van en series aparte y rotuladas.
 */
export function opcionPronostico({ historia, pronostico, nombre = 'Real', escala = 1, decimales = 1, extraSeries = [], unidad = '' }) {
  const puntos = pronostico ? pronostico.puntos : [];
  const periodos = [...historia.map((h) => h.periodo), ...puntos.map((p) => p.periodo)];
  const relleno = (n) => Array(n).fill(null);
  const ultimo = historia[historia.length - 1];
  const p = (v) => (v === null || v === undefined ? null : v / escala);

  // Las bandas se dibujan apilando «inferior» (transparente) + «ancho de la banda».
  const inf95 = [...relleno(historia.length - 1), p(ultimo.valor), ...puntos.map((x) => p(x.limite_inferior_95))];
  const ancho95 = [...relleno(historia.length - 1), 0, ...puntos.map((x) => p(x.limite_superior_95 - x.limite_inferior_95))];
  const inf80 = [...relleno(historia.length - 1), p(ultimo.valor), ...puntos.map((x) => p(x.limite_inferior_80))];
  const ancho80 = [...relleno(historia.length - 1), 0, ...puntos.map((x) => p(x.limite_superior_80 - x.limite_inferior_80))];
  const acento = paleta()[0];
  const real = tema().fuerte;

  const series = [
    {
      name: nombre,
      type: 'line',
      data: [...historia.map((h) => p(h.valor)), ...relleno(puntos.length)],
      symbol: 'none',
      lineStyle: { width: 2.4, color: real },
      itemStyle: { color: real },
      z: 5
    },
    ...extraSeries
  ];

  if (puntos.length) {
    series.push(
      { name: 'IC 95 %', type: 'line', data: inf95, stack: 'b95', symbol: 'none', lineStyle: { opacity: 0 }, tooltip: { show: false } },
      { name: 'IC 95 %', type: 'line', data: ancho95, stack: 'b95', symbol: 'none', lineStyle: { opacity: 0 }, itemStyle: { color: acento, opacity: 0.35 }, areaStyle: { color: acento, opacity: 0.12 } },
      { name: 'IC 80 %', type: 'line', data: inf80, stack: 'b80', symbol: 'none', lineStyle: { opacity: 0 }, tooltip: { show: false } },
      { name: 'IC 80 %', type: 'line', data: ancho80, stack: 'b80', symbol: 'none', lineStyle: { opacity: 0 }, itemStyle: { color: acento, opacity: 0.6 }, areaStyle: { color: acento, opacity: 0.22 } },
      {
        name: 'Proyección (IA)',
        type: 'line',
        data: [...relleno(historia.length - 1), p(ultimo.valor), ...puntos.map((x) => p(x.valor_estimado))],
        symbol: 'circle',
        symbolSize: 4,
        lineStyle: { type: 'dashed', width: 2.2, color: acento },
        itemStyle: { color: acento },
        z: 6
      }
    );
  }

  return base({
    tooltip: {
      ...base().tooltip,
      trigger: 'axis',
      formatter: (items) => {
        const filas = items
          .filter((i) => i.value !== null && i.value !== undefined && !(i.seriesName.startsWith('IC')))
          .map((i) => `${i.marker} ${i.seriesName}: <b>${num(i.value, decimales)}</b> ${unidad}`);
        return `<b>${mesCorto(items[0].axisValue)}</b><br>${filas.join('<br>')}`;
      }
    },
    legend: {
      ...base().legend,
      data: [nombre, ...extraSeries.map((s) => s.name), ...(puntos.length ? ['Proyección (IA)', 'IC 80 %', 'IC 95 %'] : [])]
    },
    xAxis: ejeCategoria(periodos, {
      axisLabel: { color: tema().texto, fontSize: 11, formatter: mesCorto },
      boundaryGap: false
    }),
    yAxis: ejeValor({ scale: true }),
    series,
    ...(puntos.length ? {
      visualMap: undefined,
      graphic: undefined
    } : {})
  });
}

/* --------------------------- Mapa mundial --------------------------- */
let mapaListo = null;

/** Registra el mapa «mundo» a partir de world-atlas (TopoJSON → GeoJSON). */
export function prepararMapa() {
  if (!mapaListo) {
    mapaListo = fetch('/librerias/mapa-mundial/countries-110m.json')
      .then((r) => r.json())
      .then((topo) => {
        const geo = window.topojson.feature(topo, topo.objects.countries);
        echarts.registerMap('mundo', geo);
      });
  }
  return mapaListo;
}