/**
- =============================================================================
- PANEL: TENDENCIAS INTERNACIONALES  (CU10, RF12)
- HTML: paneles/tendencias.html   ·   CSS: css/paneles/tendencias.css
- Roles que lo ven: Analista de Mercados y Alta Gerencia.
- =============================================================================
- Serie del precio internacional de un mineral con medias móviles de 3 y 12
- meses y el pronóstico de la IA a 12 meses con intervalos de 80 % y 95 %
- (RNF12), siempre rotulado «Proyección» (RN17).
 *
- Versión 5: arriba hay una vitrina 3D (#vitrina-minerales). Al elegir un
- mineral en la vitrina o en las pestañas, se actualizan los datos sin
- recargar la vitrina. En la versión 2 la vitrina no existe y se omite.
- Datos: GET /api/tableros/tendencias?mineral=Cu
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, pintarPestanas, ponerHtml, ponerTexto, mostrar, textoFichaModelo } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, opcionPronostico, tema } from '../comun/graficos.js';
import { num, mes, conSigno, variacion } from '../comun/formato.js';

/** Minerales que se pueden elegir: [código, nombre]. */
const MINERALES = [['Cu', 'Cobre'], ['Zn', 'Zinc'], ['Pb', 'Plomo'], ['Ag', 'Plata'], ['Sn', 'Estaño']];

let montaje = null; // promesa de la vitrina 3D (solo versión 5); se monta en paralelo a los datos
let turno = 0; // evita pintar una respuesta vieja si el usuario cambia rápido de mineral

iniciarPanel({
  id: 'tendencias',
  filtros: [],
  preparar: prepararVitrina,
  cargar: cargarTendencias
});

/**
- Se ejecuta una sola vez: monta la vitrina 3D si este HTML la tiene.
- NO se espera a que termine (cargar Three.js tarda): los datos llegan en paralelo.
 */
function prepararVitrina(ctx) {
  const raiz = document.getElementById('vitrina-minerales');
  if (!raiz) return;

  montaje = import('../comun/vitrina-mineral.js').then(async ({ pintarGemas, montarVitrina }) => {
    pintarGemas(raiz, MINERALES.map(([codigo]) => codigo));
    return montarVitrina(raiz, {
      inicial: ctx.parametros.mineral || 'Cu',
      acento: ctx.rol.acento,
      // Al tocar una gema se recargan los datos (salvo que ese mineral ya esté elegido).
      alElegir: (codigo) => {
        if (codigo !== ctx.parametros.mineral) ctx.irA('tendencias', { mineral: codigo });
      }
    });
  }).catch((e) => {
    console.warn('Sin vitrina 3D:', e);
    return null;
  });
}

async function cargarTendencias(ctx) {
  const codigo = MINERALES.some(([c]) => c === ctx.parametros.mineral) ? ctx.parametros.mineral : 'Cu';
  const mio = ++turno;

  /* ---------- 1. Datos del mineral ---------- */
  const d = await ctx.api.obtener('/api/tableros/tendencias', { mineral: codigo });
  if (mio !== turno) return; // llegó un pedido más nuevo

  const decimales = codigo === 'Ag' ? 2 : 0;
  const unidad = codigo === 'Ag' ? 'USD/oz' : 'USD/t';
  const h = d.historia;
  const ultimo = h.at(-1);
  const previo = h.at(-2);
  const fin = d.pronostico ? d.pronostico.puntos.at(-1) : null;

  /* ---------- 2. Vitrina 3D (si existe) ---------- */
  montaje?.then((vitrina) => {
    if (!vitrina) return;
    if (vitrina.actual !== codigo) vitrina.elegir(codigo);
    vitrina.mostrarPrecio({
      titulo: `Último precio · ${mes(ultimo.periodo)}`,
      valor: num(ultimo.precio, decimales),
      unidad,
      variacion: `${conSigno(variacion(ultimo.precio, previo.precio))} vs. mes anterior · ${fin ? `proyección a 12 m: ${num(fin.valor_estimado, decimales)}` : 'sin proyección publicada'}`
    });
  });

  /* ---------- 3. Pestañas y títulos ---------- */
  pintarPestanas('pestanas-mineral', MINERALES, codigo, (c) => ctx.irA('tendencias', { mineral: c }));
  ponerTexto('titulo-precio', `Precio internacional del ${d.mineral.nombre.toLowerCase()}`);
  ponerTexto('subtitulo-precio', `${ultimo.fuente} · ${unidad} · medias móviles y proyección a 12 meses`);
  mostrar('etiqueta-proyeccion', Boolean(d.pronostico));
  ponerHtml('ficha-modelo', textoFichaModelo(d.pronostico));

  /* ---------- 4. Tarjetas: último precio, proyección y señal ---------- */
  ponerTexto('texto-ultimo-mes', mes(ultimo.periodo));
  ponerHtml('valor-ultimo', `${num(ultimo.precio, decimales)}<small>${unidad}</small>`);
  ponerTexto('pie-ultimo', `Media 12 meses: ${num(ultimo.media_12, decimales)}`);
  ponerHtml('valor-proyeccion', `${fin ? num(fin.valor_estimado, decimales) : '—'}<small>${unidad}</small>`);
  ponerTexto('pie-proyeccion', fin ? `IC 80 %: ${num(fin.limite_inferior_80, 0)} – ${num(fin.limite_superior_80, 0)}` : 'Sin modelo publicado');
  const alcista = ultimo.media_3 > ultimo.media_12;
  ponerTexto('valor-senal', alcista ? 'Alcista' : 'Bajista');
  ponerTexto('pie-senal', `Media 3 m ${alcista ? 'sobre' : 'bajo'} la media 12 m`);

  /* ---------- 5. Gráfico: precio, medias móviles y proyección ---------- */
  const t = tema();
  const n = d.pronostico ? d.pronostico.puntos.length : 0;

  crear('grafico-precio', opcionPronostico({
    historia: h.map((x) => ({ periodo: x.periodo, valor: x.precio })),
    pronostico: d.pronostico,
    nombre: 'Precio mensual',
    decimales,
    unidad,
    extraSeries: [
      {
        name: 'Media móvil 3 m',
        type: 'line',
        data: [...h.map((x) => x.media_3), ...Array(n).fill(null)],
        symbol: 'none',
        smooth: true,
        lineStyle: { width: 1.4, color: t.secundario },
        itemStyle: { color: t.secundario }
      },
      {
        name: 'Media móvil 12 m',
        type: 'line',
        data: [...h.map((x) => x.media_12), ...Array(n).fill(null)],
        symbol: 'none',
        smooth: true,
        lineStyle: { width: 1.4, color: '#C8794A' },
        itemStyle: { color: '#C8794A' }
      }
    ]
  }));

  /* ---------- 6. Gráfico: crecimiento del PIB de los compradores ---------- */
  const paises = [...new Set(d.pib.map((x) => x.pais_nombre))];
  const anios = [...new Set(d.pib.map((x) => x.anio))];

  crear('grafico-pib', base({
    legend: { ...base().legend, data: paises, type: 'scroll' },
    xAxis: ejeCategoria(anios.map(String)),
    yAxis: ejeValor({ axisLabel: { formatter: '{value} %', color: t.suave } }),
    series: paises.map((pais) => ({
      name: pais,
      type: 'line',
      smooth: true,
      symbolSize: 5,
      data: anios.map((a) => (d.pib.find((x) => x.pais_nombre === pais && x.anio === a) || {}).valor)
    }))
  }));

  /* ---------- 7. Tabla: pronóstico mensual ---------- */
  const puntos = d.pronostico ? d.pronostico.puntos : [];

  pintarTabla('tabla-pronostico', [
    { clave: 'periodo', titulo: 'Mes', formato: (v) => mes(v) },
    { clave: 'valor_estimado', titulo: 'Estimado', numero: true, decimales },
    { clave: 'limite_inferior_80', titulo: 'IC 80 % inf.', numero: true },
    { clave: 'limite_superior_80', titulo: 'IC 80 % sup.', numero: true },
    { clave: 'limite_inferior_95', titulo: 'IC 95 % inf.', numero: true },
    { clave: 'limite_superior_95', titulo: 'IC 95 % sup.', numero: true }
  ], puntos, { alta: true });

  ctx.exportable = {
    titulo: `Pronóstico de precio ${d.mineral.nombre}`,
    columnas: [
      { clave: 'periodo', titulo: 'Mes' },
      { clave: 'valor_estimado', titulo: 'Estimado' },
      { clave: 'limite_inferior_80', titulo: 'IC80 inf' },
      { clave: 'limite_superior_80', titulo: 'IC80 sup' },
      { clave: 'limite_inferior_95', titulo: 'IC95 inf' },
      { clave: 'limite_superior_95', titulo: 'IC95 sup' }
    ],
    filas: puntos
  };
}