/**
- =============================================================================
- PANEL: NOVEDADES DE LAS UNIDADES
- HTML: paneles/novedades.html   ·   CSS: css/paneles/novedades.css
- Roles que lo ven: Gerente de Unidad, Gerente de Operaciones y Alta Gerencia.
- =============================================================================
- Información que los gerentes de unidad comparten con la gerencia para que
- decida (riesgos, oportunidades, costos, seguridad…).
-   - Gerente de unidad: publica (formulario) y ve solo las de su unidad.
-   - Gerente de operaciones: publica y marca como leídas.
-   - Alta Gerencia: ve todas y las marca como leídas.
- El formulario (#bloque-publicar) se oculta a quien no puede publicar.
- Datos: GET /api/gestion/notas · POST /api/gestion/notas · PATCH /api/gestion/notas/:id/leida
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarPestanas, ponerHtml, ponerTexto, esc, icono, aviso } from '../comun/componentes.js';
import { usd, nombre } from '../comun/formato.js';

const CATEGORIAS = ['OPERATIVA', 'SEGURIDAD', 'RIESGO', 'OPORTUNIDAD', 'COSTOS', 'MERCADO'];
const PUEDEN_PUBLICAR = ['GERENTE_UNIDAD', 'GERENTE_OPERACIONES'];
const PUEDEN_MARCAR_LEIDA = ['ALTA_GERENCIA', 'GERENTE_OPERACIONES'];

iniciarPanel({
  id: 'novedades',
  filtros: [],
  preparar: prepararFormulario,
  cargar: cargarNovedades
});

/** Una sola vez: muestra u oculta el formulario y lo conecta. */
function prepararFormulario(ctx) {
  const puedePublicar = PUEDEN_PUBLICAR.includes(ctx.usuario.tipo);
  document.getElementById('bloque-publicar').hidden = !puedePublicar;
  // Si no hay formulario, la lista ocupa todo el ancho.
  document.getElementById('bloque-lista').classList.toggle('ancho-12', !puedePublicar);
  if (!puedePublicar) return;

  const form = document.getElementById('formulario-nota');
  form.categoria.innerHTML = CATEGORIAS.map((c) => `<option value="${c}">${nombre(c)}</option>`).join('');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await ctx.api.enviar('/api/gestion/notas', Object.fromEntries(new FormData(form)));
      aviso('Novedad publicada. La gerencia ya puede verla.');
      form.reset();
      ctx.recargar();
    } catch (error) {
      aviso(error.message, 'error');
    }
  });
}

async function cargarNovedades(ctx) {
  const notas = await ctx.api.obtener('/api/gestion/notas');
  const filtro = ctx.parametros.categoria || '';
  const visibles = notas.filter((n) => !filtro || n.categoria === filtro);
  const puedeLeer = PUEDEN_MARCAR_LEIDA.includes(ctx.usuario.tipo);
  const impactoTotal = notas.filter((n) => n.impacto_usd).reduce((a, n) => a + n.impacto_usd, 0);

  /* ---------- Título, resumen y pestañas de categoría ---------- */
  ponerTexto(
    'titulo-lista',
    ctx.usuario.tipo === 'GERENTE_UNIDAD' ? 'Novedades de mi unidad' : 'Novedades compartidas por las unidades'
  );
  ponerTexto('resumen-lista', `${notas.length} novedades · impacto económico declarado ${usd(impactoTotal)}`);
  pintarPestanas(
    'pestanas-categoria',
    [['', 'Todas'], ...CATEGORIAS.map((c) => [c, nombre(c)])],
    filtro,
    (categoria) => ctx.irA('novedades', categoria ? { categoria } : {})
  );

  /* ---------- Lista de novedades ---------- */
  ponerHtml(
    'lista-novedades',
    visibles.length
      ? `<div class="lista">${visibles.map((n) => tarjetaNovedad(n, puedeLeer)).join('')}</div>`
      : '<p class="vacio">No hay novedades en esta categoría.</p>'
  );

  // Botones «Marcar leída».
  document.querySelectorAll('[data-leer]').forEach((b) => {
    b.addEventListener('click', async () => {
      await ctx.api.modificar(`/api/gestion/notas/${b.dataset.leer}/leida`, {});
      b.outerHTML = '<span class="pastilla ATENDIDA">Leída</span>';
    });
  });

  ctx.exportable = {
    titulo: 'Novedades de las unidades',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'categoria', titulo: 'Categoría' },
      { clave: 'impacto', titulo: 'Impacto' },
      { clave: 'titulo', titulo: 'Título' },
      { clave: 'mensaje', titulo: 'Detalle' },
      { clave: 'impacto_usd', titulo: 'Impacto USD' }
    ],
    filas: visibles
  };
}

/** HTML de una novedad de la lista. */
function tarjetaNovedad(n, puedeLeer) {
  const iconoCategoria = n.categoria === 'SEGURIDAD' ? 'casco' : n.categoria === 'COSTOS' ? 'lingote' : 'mensaje';
  let estadoLectura;

  if (puedeLeer) {
    estadoLectura = n.leida_por_gerencia
      ? '<span class="pastilla ATENDIDA">Leída</span>'
      : `<button class="boton boton-linea boton-chico" data-leer="${n.id_nota}">Marcar leída</button>`;
  } else {
    estadoLectura = n.leida_por_gerencia
      ? '<span class="pastilla ATENDIDA">Leída por gerencia</span>'
      : '<span class="pastilla">Sin leer</span>';
  }

  return `
    <article class="item">
      <span class="marca-icono">${icono(iconoCategoria)}</span>
      <div>
        <h3>${esc(n.titulo)}</h3>
        <p>${esc(n.mensaje)}</p>
        <p class="meta">${esc(n.unidad || 'Corporativo')} · ${esc(n.autor)} (${esc(n.cargo)}) · ${esc(n.fecha)}${n.impacto_usd ? ' · impacto ' + usd(n.impacto_usd) : ''}</p>
      </div>
      <div class="columna-derecha">
        <span class="pastilla ${n.impacto}">${nombre(n.categoria)} · ${esc(n.impacto.toLowerCase())}</span>
        ${estadoLectura}
      </div>
    </article>`;
}