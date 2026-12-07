/**
- =============================================================================
- PANEL: MERCADOS  (CU09, RF11)
- HTML: paneles/mercados.html   ·   CSS: css/paneles/mercados.css
- Roles que lo ven: Analista de Mercados y Gerente Comercial.
- =============================================================================
-   - 4 tarjetas de precio (cobre, zinc, plata, estaño) del Banco Mundial.
-   - Versión 5: vitrina 3D; al presionar una tarjeta, la vitrina cambia de mineral.
-   - Índice de precios (base 100), participación en los mercados de destino,
-     demanda proyectada por la IA e indicadores macroeconómicos.
- Datos: GET /api/tableros/mercados
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarKpi, pintarTabla, pintarPestanas, ponerHtml, ponerTexto, esc, textoFichaModelo } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, ejeMeses, opcionPronostico, tema } from '../comun/graficos.js';
import { num, mes, conSigno, variacion, toneladas } from '../comun/formato.js';

/** Tarjetas de precio: [código del mineral, id de la tarjeta en el HTML]. */
const TARJETAS = [['Cu', 'kpi-cobre'], ['Zn', 'kpi-zinc'], ['Ag', 'kpi-plata'], ['Sn', 'kpi-estano']];

let montaje = null; // promesa de la vitrina 3D (solo versión 5); se monta en paralelo a los datos
let precioDe = () => null; // función que la vitrina usa para mostrar el precio del mineral elegido

iniciarPanel({
  id: 'mercados',
  filtros: ['periodo'],
  preparar: prepararVitrina,
  cargar: cargarMercados
});

/**
- Una sola vez: monta la vitrina 3D (si existe) y hace «presionables» las tarjetas de precio.
- NO se espera a que termine (cargar Three.js tarda): los datos llegan en paralelo.
 */
function prepararVitrina(ctx) {
  const raiz = document.getElementById('vitrina-minerales');
  if (!raiz) return;

  montaje = import('../comun/vitrina-mineral.js').then(async ({ pintarGemas, montarVitrina }) => {
    pintarGemas(raiz, ['Cu', 'Zn', 'Pb', 'Ag', 'Sn']);
    const vitrina = await montarVitrina(raiz, {
      inicial: 'Cu',
      acento: ctx.rol.acento,
      precio: (codigo) => precioDe(codigo),
      alElegir: (codigo) => TARJETAS.forEach(([c, id]) => document.getElementById(id).classList.toggle('elegida', c === codigo))
    });

    TARJETAS.forEach(([codigo, id]) => {
      const tarjeta = document.getElementById(id);
      tarjeta.classList.add('kpi-boton');
      tarjeta.tabIndex = 0;
      tarjeta.setAttribute('role', 'button');
      const ir = () => {
        vitrina.elegir(codigo);
        raiz.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
      tarjeta.addEventListener('click', ir);
      tarjeta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          ir();
        }
      });
    });

    document.getElementById('kpi-cobre').classList.add('elegida');
    return vitrina;
  }).catch((e) => {
    console.warn('Sin vitrina 3D:', e);
    return null;
  });
}

async function cargarMercados(ctx) {
  const d = await ctx.api.obtener('/api/tableros/mercados', { periodo: ctx.filtros.periodo });
  const t = tema();

  /* ---------- 1. Series de precios agrupadas por mineral ---------- */
  const porMineral = {};
  d.precios.forEach((p) => (porMineral[p.codigo] ||= { ...p, serie: [] }).serie.push(p));
  const ultimo = (c) => porMineral[c].serie.at(-1).precio;
  const anterior = (c) => porMineral[c].serie.at(-2).precio;
  const hace12 = (c) => porMineral[c].serie.at(-13)?.precio;

  /* ---------- 2. Tarjetas de precio ---------- */
  TARJETAS.forEach(([codigo, id]) => pintarKpi(
    id,
    { valor: ultimo(codigo), unidad: codigo === 'Ag' ? 'USD/oz' : 'USD/t' },
    {
      decimales: codigo === 'Ag' ? 2 : 0,
      detalle: `${conSigno(variacion(ultimo(codigo), anterior(codigo)))} vs. mes anterior`,
      extra: `${conSigno(variacion(ultimo(codigo), hace12(codigo)))} en 12 m`
    }
  ));

  // Precio que muestra la vitrina 3D al elegir un mineral.
  precioDe = (codigo) => (porMineral[codigo] ? {
    titulo: `Banco Mundial · ${mes(porMineral[codigo].serie.at(-1).periodo)}`,
    valor: num(ultimo(codigo), codigo === 'Ag' ? 2 : 0),
    unidad: codigo === 'Ag' ? 'USD/oz' : 'USD/t',
    variacion: `${conSigno(variacion(ultimo(codigo), anterior(codigo)))} vs. mes anterior · ${conSigno(variacion(ultimo(codigo), hace12(codigo)))} en 12 meses`
  } : null);
  montaje?.then((vitrina) => vitrina && vitrina.mostrarPrecio(precioDe(vitrina.actual)));

  /* ---------- 3. Gráfico: índice de precios (base 100) ---------- */
  const series = Object.values(porMineral);
  crear('grafico-indice', base({
    legend: { ...base().legend, data: series.map((s) => s.mineral) },
    xAxis: ejeMeses(series[0].serie.map((x) => x.periodo), { boundaryGap: false }),
    yAxis: ejeValor({ scale: true }),
    series: series.map((s) => ({
      name: s.mineral,
      type: 'line',
      smooth: true,
      symbol: 'none',
      itemStyle: { color: s.color },
      lineStyle: { width: 2 },
      data: s.serie.map((x) => Math.round(x.precio / s.serie[0].precio * 1000) / 10)
    }))
  }));

  /* ---------- 4. Gráfico: participación en los mercados de destino ---------- */
  ponerTexto('texto-anio', new Date(d.periodo).getUTCFullYear() - 1);
  const destinos = Object.values(d.participacion.reduce((a, p) => {
    const f = (a[p.pais_destino] ||= { pais: p.pais_destino, importaciones: 0, ventas: 0 });
    f.importaciones += p.importaciones_t;
    f.ventas += p.ventas_titan_t;
    return a;
  }, {})).sort((a, b) => b.importaciones - a.importaciones);

  crear('grafico-participacion', base({
    legend: { ...base().legend, data: ['Importaciones del país', 'Ventas de Titan'] },
    grid: { left: 8, right: 16, top: 30, bottom: 8, containLabel: true },
    tooltip: {
      ...base().tooltip,
      formatter: (p) => `<b>${esc(p[0].name)}</b><br>Importaciones: ${toneladas(p[0].value)}<br>Titan: ${toneladas(p[1].value)} (${num(p[1].value / p[0].value * 100, 2)} %)`
    },
    // Escala logarítmica: las importaciones son mucho mayores que las ventas de Titan.
    yAxis: ejeCategoria(destinos.map((x) => x.pais), { inverse: true }),
    xAxis: ejeValor({ type: 'log', axisLabel: { formatter: (v) => toneladas(v, 0), color: t.suave, fontSize: 10 } }),
    series: [
      { name: 'Importaciones del país', type: 'bar', data: destinos.map((x) => Math.round(x.importaciones)), barWidth: 10, itemStyle: { color: t.gris, borderRadius: 3 } },
      { name: 'Ventas de Titan', type: 'bar', data: destinos.map((x) => Math.round(x.ventas)), barWidth: 10, itemStyle: { borderRadius: 3 } }
    ]
  }));

  /* ---------- 5. Gráfico: demanda proyectada (pestañas Zn, Pb, Cu) ---------- */
  const verDemanda = ctx.parametros.demanda || 'Zn';
  const dem = d.demanda.find((x) => x.mineral === verDemanda) || d.demanda[0];
  pintarPestanas('pestanas-demanda', d.demanda.map((x) => [x.mineral, x.mineral]), dem.mineral, (m) => ctx.irA('mercados', { demanda: m }));
  ponerHtml(
    'ficha-modelo',
    dem.pronostico
      ? textoFichaModelo(dem.pronostico)
      : `El último modelo de este mineral fue RECHAZADO por superar el umbral de MAPE (RN16): MAPE ${num(dem.ultimoModelo?.mape, 1)} %. Se muestra solo la historia.`
  );
  crear('grafico-demanda', opcionPronostico({
    historia: dem.historia,
    pronostico: dem.pronostico,
    nombre: 'Demanda real',
    escala: 1,
    decimales: 0,
    unidad: 't'
  }));

  /* ---------- 6. Tabla: indicadores macroeconómicos ---------- */
  const anios = [...new Set(d.macro.map((m) => m.anio))].sort();
  const ultimoAnio = anios.at(-1);
  ponerTexto('texto-anio-macro', ultimoAnio);
  const macro = Object.values(d.macro.reduce((acc, m) => {
    const fila = (acc[m.pais_nombre] ||= { pais: m.pais_nombre });
    if (m.anio === ultimoAnio) fila[m.indicador] = m.valor;
    if (m.anio === ultimoAnio - 1 && m.indicador === 'Crecimiento del PIB (%)') fila.pib_anterior = m.valor;
    return acc;
  }, {}));

  pintarTabla('tabla-macro', [
    { clave: 'pais', titulo: 'País' },
    { clave: 'Crecimiento del PIB (%)', titulo: 'PIB %', numero: true, decimales: 1 },
    { clave: 'pib_anterior', titulo: 'PIB año ant.', numero: true, decimales: 1 },
    { clave: 'Producción industrial (var. %)', titulo: 'Prod. industrial %', numero: true, decimales: 1 },
    { clave: 'Inflación (%)', titulo: 'Inflación %', numero: true, decimales: 1 }
  ], macro, { alta: true });

  ctx.exportable = {
    titulo: 'Participación de mercado',
    columnas: [
      { clave: 'pais_destino', titulo: 'País destino' },
      { clave: 'mineral', titulo: 'Mineral' },
      { clave: 'importaciones_t', titulo: 'Importaciones t' },
      { clave: 'ventas_titan_t', titulo: 'Ventas Titan t' },
      { clave: 'participacion', titulo: 'Participación %' }
    ],
    filas: d.participacion
  };
}