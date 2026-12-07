/**
- =============================================================================
- marco-panel.js — EL MARCO COMÚN DE TODOS LOS PANELES
- =============================================================================
- Cada página de /paneles/*.html tiene la misma «cáscara»: barra superior con
- el menú, columna lateral con el usuario, cabecera con el video del rol,
- barra de filtros y la zona de contenido (<main id="contenido">).
 *
- Este archivo hace funcionar esa cáscara. Cada panel solo tiene que llamar a:
 *
-     iniciarPanel({
-       id: 'ventas',                         // nombre del archivo del panel
-       filtros: ['periodo', 'pais', ...],    // filtros que se muestran arriba
-       preparar: (ctx) => { ... },           // (opcional) se ejecuta una sola vez
-       cargar:   async (ctx) => { ... }      // pide los datos y llena el HTML
-     });
 *
- ¿Qué hace iniciarPanel?
-   1. Pregunta al servidor quién es el usuario (/api/autenticacion/yo).
-   2. Si su rol NO tiene este panel en el menú, lo manda a su primer panel.
-   3. Pinta nombre, cargo, ámbito, color y video del rol (js/comun/roles.js).
-   4. Arma el menú con los paneles del rol.
-   5. Dibuja la barra de filtros; al cambiar un filtro vuelve a llamar a cargar().
-   6. Conecta los botones Excel, PDF, alertas y cerrar sesión.
 *
- El objeto «ctx» (contexto) que recibe cada panel trae:
-   ctx.usuario, ctx.ambito, ctx.rol, ctx.catalogos      datos del usuario y listas
-   ctx.filtros        { periodo, pais, unidad, mineral } elegidos en la barra
-   ctx.parametros     lo que viene en la dirección (?iso=PE&mineral=Zn)
-   ctx.filtrosApi([…]) los filtros listos para enviar a la API
-   ctx.api            funciones obtener / enviar / actualizar / modificar
-   ctx.irA(panel, parametros)  navega a otro panel (o recarga este con otros parámetros)
-   ctx.recargar()     vuelve a ejecutar cargar() del panel
-   ctx.exportable     { titulo, columnas, filas } que el botón Excel descarga
- =============================================================================
 */
import { api } from '../comun/api.js';
import { ROLES } from '../comun/roles.js';
import { icono, esc, aviso, activarOrden } from '../comun/componentes.js';
import { mes, fecha } from '../comun/formato.js';
import { aExcel, aPdf } from '../comun/exportar.js';

const $ = (selector) => document.querySelector(selector);

/** Los filtros elegidos se recuerdan al pasar de un panel a otro (solo en esta pestaña). */
const CLAVE_FILTROS = 'titan-filtros';

function leerFiltrosGuardados() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_FILTROS)) || {};
  } catch (_) {
    return {};
  }
}

function guardarFiltros(filtros) {
  try {
    sessionStorage.setItem(CLAVE_FILTROS, JSON.stringify(filtros));
  } catch (_) {
    /* navegador sin almacenamiento */
  }
}

/** Dirección (URL) de un panel: /paneles/ventas.html?mineral=2 */
export const direccionPanel = (id, parametros = {}) => {
  const consulta = new URLSearchParams(parametros).toString();
  return `/paneles/${id}.html${consulta ? '?' + consulta : ''}`;
};

/* =============================================================================
   iniciarPanel: punto de entrada de cada página de panel
   ============================================================================= */
export async function iniciarPanel(configuracion) {
  const ctx = {
    usuario: null,
    ambito: null,
    rol: null,
    catalogos: null,
    filtros: { periodo: '', pais: '', unidad: '', mineral: '' },
    parametros: Object.fromEntries(new URLSearchParams(location.search)),
    exportable: null,
    api,
    aviso
  };

  try {
    /* ---------- 1. Usuario y permisos ---------- */
    const { usuario, ambito } = await api.obtener('/api/autenticacion/yo');
    ctx.usuario = usuario;
    ctx.ambito = ambito;
    ctx.rol = ROLES[usuario.tipo];
    const permitidos = ctx.rol.menu.map((m) => m.id);

    if (!permitidos.includes(configuracion.id)) {
      // Este rol no puede ver este panel: se lo lleva a su primer panel.
      location.replace(direccionPanel(permitidos[0]));
      return;
    }

    /* ---------- 2. Catálogos para los filtros ---------- */
    ctx.catalogos = await api.obtener('/api/catalogos');
    const guardados = leerFiltrosGuardados();
    ctx.filtros = { ...ctx.filtros, ...guardados };

    if (!ctx.catalogos.periodos.includes(ctx.filtros.periodo)) {
      ctx.filtros.periodo = ctx.catalogos.periodoActual;
    }

    /* ---------- 3. Funciones de navegación del contexto ---------- */
    ctx.filtrosApi = (lista = ['periodo', 'pais', 'unidad', 'mineral']) =>
      Object.fromEntries(lista.map((k) => [k, ctx.filtros[k]]).filter(([, v]) => v));

    ctx.recargar = () => cargarDatos(ctx, configuracion);

    ctx.irA = (id, parametros = {}) => {
      if (id === configuracion.id) {
        // Mismo panel con otros parámetros: se cambia la dirección sin recargar la página.
        ctx.parametros = { ...parametros };
        history.replaceState(null, '', direccionPanel(id, parametros));
        ctx.recargar();
      } else {
        location.href = direccionPanel(id, parametros);
      }
    };

    ctx.actualizarAlertas = actualizarAlertas;

    /* ---------- 4. Identidad del rol, menú y botones ---------- */
    pintarIdentidad(ctx, configuracion);
    conectarBotones(ctx);

    /* ---------- 5. Filtros y primera carga ---------- */
    dibujarFiltros(ctx, configuracion);
    $('#carga-inicial')?.remove();
    $('#aplicacion').hidden = false;
    actualizarAlertas();

    if (configuracion.preparar) {
      await configuracion.preparar(ctx);
    }

    await cargarDatos(ctx, configuracion);
  } catch (error) {
    console.error(error);
    const carga = $('#carga-inicial');
    if (carga && error.message !== 'Sesión expirada') {
      carga.innerHTML = `<span>No se pudo abrir el panel: ${esc(error.message)}</span>`;
    }
  }
}

/* =============================================================================
   Carga de datos del panel (se repite cada vez que cambia un filtro)
   ============================================================================= */
async function cargarDatos(ctx, configuracion) {
  const contenido = $('#contenido');
  ctx.exportable = null;
  contenido.classList.add('cargando-datos'); // atenúa el contenido mientras llegan los datos

  try {
    await configuracion.cargar(ctx);
    activarOrden(contenido); // tablas ordenables al hacer clic en el título
  } catch (error) {
    console.error(error);
    aviso(`No se pudo cargar el panel: ${error.message}`, 'error');
  } finally {
    contenido.classList.remove('cargando-datos');
  }
}

/* =============================================================================
   Identidad visual del rol: nombre, cargo, ámbito, color, video y menú
   ============================================================================= */
function pintarIdentidad(ctx, configuracion) {
  const { usuario, ambito, rol, catalogos } = ctx;

  // El color de acento del rol se usa en todo el CSS como var(--acento).
  document.documentElement.style.setProperty('--acento', rol.acento);

  // Video de la cabecera (cada rol tiene el suyo).
  const video = $('#video-rol');
  if (video) {
    video.src = `/medios/videos/${rol.video}.mp4`;
    video.poster = `/medios/videos/${rol.video}.jpg`;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      video.removeAttribute('autoplay');
    }
  }

  // Ficha del usuario.
  $('#iniciales').textContent = usuario.nombre.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('');
  $('#nombre-usuario').textContent = usuario.nombre;
  $('#cargo-usuario').textContent = usuario.cargo;
  $('#etiqueta-rol').textContent = rol.nombre;
  $('#saludo').textContent = rol.saludo;
  $('#ambito-usuario').textContent = usuario.tipo === 'GERENTE_UNIDAD'
    ? `Ámbito: ${usuario.codigo_unidad} · ${usuario.nombre_unidad}`
    : `Ámbito: ${ambito.paises.length === 5 ? 'los 5 países' : ambito.paises.join(', ')}`;
  $('#frescura').innerHTML = `<span>Datos al</span> <b>${fecha(catalogos.ultimaFechaDatos)}</b> <span>Último cierre · ${mes(catalogos.periodoActual)}</span>`;

  // Título del panel: el del menú del rol (por ejemplo «Mi unidad» o «Detalle por unidad»).
  const entrada = rol.menu.find((m) => m.id === configuracion.id);
  $('#titulo-vista').textContent = entrada.titulo;
  document.title = `${entrada.titulo} · Titan BI`;

  // Menú de paneles del rol.
  const menu = $('#menu');
  menu.innerHTML = rol.menu.map((m) => `
    <a href="${direccionPanel(m.id)}" class="${m.id === configuracion.id ? 'activo' : ''}" data-panel="${m.id}">
      ${icono(m.icono)}<span>${esc(m.titulo)}</span>
    </a>
  `).join('');
  menu.querySelector('a.activo')?.scrollIntoView({ block: 'nearest', inline: 'center' });

  // En la tira horizontal (versión 5) el borde se desvanece mientras haya más paneles a la derecha.
  const revisarTira = () => menu.classList.toggle('al-final', menu.scrollLeft + menu.clientWidth >= menu.scrollWidth - 4);
  menu.addEventListener('scroll', revisarTira, { passive: true });
  new ResizeObserver(revisarTira).observe(menu);

  // Íconos de los botones de la cabecera.
  $('#salir').innerHTML = `${icono('salir')} Cerrar sesión`;
  $('#salir-cabecera').innerHTML = icono('salir');
  $('#boton-menu').innerHTML = icono('menu');
  const campana = $('#boton-alertas');
  campana.innerHTML = `${icono('campana')}<span class="contador" id="contador-alertas" hidden></span>`;
  campana.href = direccionPanel('alertas');

  if (!rol.menu.some((m) => m.id === 'alertas')) {
    campana.hidden = true;
  }

  // Versión 5: drusa 3D con el color del rol en la columna lateral.
  const lienzoCristal = $('#cristal-rol');
  if (lienzoCristal) {
    import('./cristal-rol.js')
      .then(({ crearVitrinaRol }) => crearVitrinaRol(lienzoCristal, $('#mineral-rol'), usuario, rol.acento))
      .catch((e) => console.warn('Sin WebGL:', e));
  }

  // Versión 2: cielo estrellado y planeta violeta de la cabecera.
  if (window.TitanCielo) {
    const estrellas = $('#estrellas-panel');
    const planeta = $('#planeta-panel');
    if (estrellas) window.TitanCielo.estrellas(estrellas, { semilla: 53, densidad: 0.8 });
    if (planeta) window.TitanCielo.planeta(planeta, { base: 0.42, radio: 0.62, intensidad: 0.75, rayos: false });
  }
}

/* =============================================================================
   Botones generales: menú móvil, salir, Excel y PDF
   ============================================================================= */
function conectarBotones(ctx) {
  const lateral = $('#lateral');

  const salir = async () => {
    if (!confirm('¿Desea cerrar su sesión?')) return;
    await api.enviar('/api/autenticacion/salir', {});
    location.href = '/acceso.html';
  };

  $('#salir').addEventListener('click', salir);
  $('#salir-cabecera').addEventListener('click', salir);

  // En pantallas chicas la columna lateral se abre con el botón de menú.
  $('#boton-menu').addEventListener('click', () => lateral.classList.toggle('abierta'));
  document.addEventListener('click', (e) => {
    if (lateral.classList.contains('abierta') && !lateral.contains(e.target) && !e.target.closest('#boton-menu')) {
      lateral.classList.remove('abierta');
    }
  });

  // PDF: imprime la página (css/marco/impresion.css oculta menú y botones).
  $('#exportar-pdf').addEventListener('click', () => aPdf(`${$('#titulo-vista').textContent} · ${mes(ctx.filtros.periodo)}`));

  // Excel: descarga la tabla principal que el panel dejó en ctx.exportable.
  $('#exportar-excel').addEventListener('click', () => {
    if (!ctx.exportable || !ctx.exportable.filas.length) {
      return aviso('Este panel no tiene una tabla para exportar.', 'error');
    }
    aExcel(`${ctx.exportable.titulo} ${ctx.filtros.periodo.slice(0, 7)}`, ctx.exportable.columnas, ctx.exportable.filas);
    aviso('Archivo descargado. Se abre directamente en Excel.');
  });
}

/* =============================================================================
   Barra de filtros (período, país, unidad, mineral)
   ============================================================================= */
function dibujarFiltros(ctx, configuracion) {
  const lista = configuracion.filtros || [];
  const barra = $('#barra-filtros');
  const c = ctx.catalogos;
  const esGerenteUnidad = ctx.usuario.tipo === 'GERENTE_UNIDAD';
  const partes = [];

  if (lista.includes('periodo')) {
    partes.push(`<label class="campo">Período cerrado<select class="entrada" data-filtro="periodo">
      ${c.periodos.map((p) => `<option value="${p}" ${p === ctx.filtros.periodo ? 'selected' : ''}>${mes(p)}</option>`).join('')}</select></label>`);
  }

  if (lista.includes('pais') && !esGerenteUnidad && c.paises.length > 1) {
    partes.push(`<label class="campo">País<select class="entrada" data-filtro="pais"><option value="">Todos los países</option>
      ${c.paises.map((p) => `<option value="${p.codigo_iso}" ${p.codigo_iso === ctx.filtros.pais ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></label>`);
  }

  if (lista.includes('unidad') && !esGerenteUnidad) {
    const unidades = c.unidades.filter((u) => u.tipo_operacion === 'UNIDAD_MINERA' && (!ctx.filtros.pais || u.codigo_iso === ctx.filtros.pais));
    partes.push(`<label class="campo">Unidad minera<select class="entrada" data-filtro="unidad"><option value="">Todas las unidades</option>
      ${unidades.map((u) => `<option value="${u.id_unidad}" ${String(u.id_unidad) === String(ctx.filtros.unidad) ? 'selected' : ''}>${esc(u.codigo)} · ${esc(u.nombre.replace('Unidad Minera ', ''))}</option>`).join('')}</select></label>`);
  }

  if (lista.includes('mineral')) {
    partes.push(`<label class="campo">Mineral<select class="entrada" data-filtro="mineral"><option value="">Todos los minerales</option>
      ${c.minerales.map((m) => `<option value="${m.id_mineral}" ${String(m.id_mineral) === String(ctx.filtros.mineral) ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></label>`);
  }

  if (partes.length) {
    partes.push('<span class="nota">Cifras en USD · tipo de cambio promedio del mes (RN01, RN02)</span>');
  }

  barra.innerHTML = partes.join('');
  barra.hidden = !partes.length;

  barra.querySelectorAll('[data-filtro]').forEach((selector) => {
    selector.addEventListener('change', () => {
      ctx.filtros[selector.dataset.filtro] = selector.value;
      if (selector.dataset.filtro === 'pais') ctx.filtros.unidad = '';
      guardarFiltros(ctx.filtros);
      dibujarFiltros(ctx, configuracion);
      ctx.recargar();
    });
  });
}

/* =============================================================================
   Contador de alertas abiertas (campana de la cabecera)
   ============================================================================= */
async function actualizarAlertas() {
  try {
    const alertas = await api.obtener('/api/gestion/alertas');
    const abiertas = alertas.filter((a) => a.estado !== 'ATENDIDA').length;
    const contador = document.getElementById('contador-alertas');
    if (contador) {
      contador.textContent = abiertas;
      contador.hidden = !abiertas;
    }
  } catch (_) {
    /* sin permiso o sin conexión: se ignora */
  }
}