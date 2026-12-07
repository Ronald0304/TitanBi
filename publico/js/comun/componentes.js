/**
- componentes.js — Piezas de interfaz reutilizables por todos los paneles:
- íconos SVG, semáforo, llenado de tarjetas KPI, tablas ordenables, pestañas,
- avisos flotantes y diálogos (ventanas modales).
- Los estilos de estas piezas están en css/marco/componentes.css.
 */
import { num } from './formato.js';

/** Escapa texto para insertarlo en HTML sin riesgo. */
export function esc(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

/* ------------------------------- Íconos ------------------------------- */
const TRAZOS = {
  globo: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  bandera: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  tendencia: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  controles: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  mensaje: '<path d="M4 5h16v11H9l-5 4z"/>',
  campana: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  pico: '<path d="M14 4c3 0 6 2 7 4-3-1-6-1-9 1M14 4L4 20"/><path d="M14 4c-1 3-1 6 1 9"/>',
  unidad: '<path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9 20v-6h6v6"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/>',
  lapiz: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  barco: '<path d="M3 17l2 3h14l2-3H3z"/><path d="M6 17V9h12v8M12 9V4"/>',
  megafono: '<path d="M4 10v4h3l8 4V6L7 10z"/><path d="M18 9a4 4 0 0 1 0 6"/>',
  lingote: '<path d="M3 17l3-8h12l3 8z"/><path d="M8 9l1-4h6l1 4"/>',
  documento: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  casco: '<path d="M4 16h16M5 16a7 7 0 0 1 14 0"/><path d="M10 9V6h4v3"/>',
  cerebro: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4z"/>',
  diana: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  calendario: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  base: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3"/>',
  usuarios: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5 5"/>',
  escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  salir: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h0"/>'
};

export function icono(nombre) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAZOS[nombre] || TRAZOS.info}</svg>`;
}

/* ------------------------------- Semáforo ------------------------------- */
export function semaforo(estado, texto) {
  const textos = {
    VERDE: 'En meta',
    AMARILLO: 'En observación',
    ROJO: 'Fuera de rango',
    SIN_DATO: 'Sin dato'
  };

  return `<span class="semaforo semaforo-${estado}">${esc(texto || textos[estado] || estado)}</span>`;
}

/* =============================================================================
   Ayudantes para LLENAR el HTML de los paneles
   -----------------------------------------------------------------------------
   La estructura (títulos, tarjetas, contenedores de gráficos y tablas) está
   escrita en cada archivo /paneles/*.html. El JavaScript solo pone los datos
   dentro de los elementos, buscándolos por su id.
   ============================================================================= */

/** Pone texto plano en el elemento con ese id (si existe). */
export function ponerTexto(id, texto) {
  const el = document.getElementById(id);
  if (el) el.textContent = texto ?? '';
}

/** Pone HTML en el elemento con ese id (si existe). */
export function ponerHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html ?? '';
}

/** Muestra u oculta el elemento con ese id. */
export function mostrar(id, visible = true) {
  const el = document.getElementById(id);
  if (el) el.hidden = !visible;
}

/**
- Llena una tarjeta KPI escrita en el HTML así:
-   <article class="kpi" id="kpi-ingresos">
-     <div class="kpi-titulo"><span>Título</span><span data-kpi="semaforo"></span></div>
-     <div class="kpi-valor"><span data-kpi="valor">—</span><small data-kpi="unidad"></small></div>
-     <div class="kpi-barra"><span data-kpi="barra"></span></div>
-     <div class="kpi-pie"><span data-kpi="detalle"></span><span data-kpi="extra"></span></div>
-   </article>
- k: KPI calculado por el servidor o un objeto propio
-    { nombre, valor, unidad, meta, semaforo:{estado,texto}, formula, mas_es_mejor }
- opciones: { decimales, detalle, extra, titulo }
 */
export function pintarKpi(id, k, opciones = {}) {
  const tarjeta = document.getElementById(id);
  if (!tarjeta || !k) return;

  const parte = (nombre) => tarjeta.querySelector(`[data-kpi="${nombre}"]`);
  const dec = opciones.decimales ?? (Math.abs(k.valor) >= 100 ? 1 : 2);
  const estado = k.semaforo ? k.semaforo.estado : null;

  // Color de la tarjeta según el semáforo (clases estado-VERDE / AMARILLO / ROJO en componentes.css).
  tarjeta.classList.remove('estado-VERDE', 'estado-AMARILLO', 'estado-ROJO', 'estado-SIN_DATO');
  if (estado) tarjeta.classList.add('estado-' + estado);
  if (k.formula) tarjeta.title = k.formula;
  if (opciones.titulo) tarjeta.querySelector('.kpi-titulo span').textContent = opciones.titulo;

  // Valor, unidad y semáforo.
  if (parte('valor')) {
    parte('valor').textContent = k.valor === null || k.valor === undefined ? '—' : num(k.valor, dec);
  }
  if (parte('unidad')) {
    parte('unidad').textContent = k.unidad || '';
  }
  if (parte('semaforo')) {
    parte('semaforo').outerHTML = estado
      ? semaforo(estado, k.semaforo.texto).replace('<span ', '<span data-kpi="semaforo" ')
      : '<span data-kpi="semaforo"></span>';
  }

  // Barra de avance hacia la meta (en costos, «menos es mejor», se invierte).
  let avance = 0;
  if (k.meta && k.valor !== null && k.valor !== undefined) {
    avance = k.mas_es_mejor === false
      ? Math.min(100, (k.meta / k.valor) * 100)
      : Math.min(100, (k.valor / k.meta) * 100);
  }
  if (parte('barra')) {
    parte('barra').parentElement.hidden = !k.meta;
    parte('barra').style.width = `${avance.toFixed(1)}%`; // ancho dinámico: depende del dato
  }

  // Textos del pie de la tarjeta.
  const detalle = opciones.detalle ?? (k.meta ? `Meta ${num(k.meta, dec)} ${k.unidad || ''}` : '');
  if (parte('detalle')) parte('detalle').innerHTML = detalle;
  if (parte('extra')) parte('extra').innerHTML = opciones.extra || '';
}

/**
- Dibuja una tabla ordenable dentro del contenedor con ese id.
- columnas: [{ clave, titulo, numero:boolean, decimales, formato:(valor, fila) => html }]
 */
export function pintarTabla(id, columnas, filas, opciones = {}) {
  ponerHtml(id, tabla(columnas, filas, opciones));
}

/**
- Dibuja un grupo de pestañas (botones) dentro del contenedor con ese id.
- opciones: [[valor, texto], ...]; alElegir(valor) se llama al presionar una.
 */
export function pintarPestanas(id, opciones, activo, alElegir) {
  const contenedor = document.getElementById(id);
  if (!contenedor) return;

  contenedor.innerHTML = opciones.map(([valor, texto]) =>
    `<button type="button" data-valor="${esc(valor)}" class="${String(valor) === String(activo) ? 'activo' : ''}">${esc(texto)}</button>`
  ).join('');

  contenedor.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => alElegir(b.dataset.valor));
  });
}

/**
- HTML de una tabla ordenable (la usa pintarTabla).
- columnas: [{ clave, titulo, numero:boolean, formato:(valor, fila) => html }]
 */
export function tabla(columnas, filas, { id = '', alta = false } = {}) {
  if (!filas.length) {
    return '<p class="vacio">No hay registros para los filtros elegidos.</p>';
  }

  const cabeza = columnas.map((c, i) =>
    `<th data-ordenar="${i}" class="${c.numero ? 'num' : ''}">${esc(c.titulo)}</th>`
  ).join('');

  const cuerpo = filas.map((f) =>
    `<tr>${columnas.map((c) => {
      const v = f[c.clave];
      const html = c.formato
        ? c.formato(v, f)
        : (c.numero ? num(v, c.decimales ?? 0) : esc(v));
      return `<td class="${c.numero ? 'num' : ''}">${html}</td>`;
    }).join('')}</tr>`
  ).join('');

  return `<div class="tabla-envoltura ${alta ? 'tabla-alta' : ''}"><table class="tabla" ${id ? `id="${id}"` : ''}><thead><tr>${cabeza}</tr></thead><tbody>${cuerpo}</tbody></table></div>`;
}

/** Texto bajo un gráfico con pronóstico: qué modelo de IA lo generó (RN17, RNF12). */
export function textoFichaModelo(pronostico) {
  if (!pronostico) {
    return 'Sin modelo publicado para este alcance: se muestra solo la historia real.';
  }
  const m = pronostico.modelo;
  return `Modelo: ${esc(m.algoritmo)} · versión ${m.version} · entrenado ${esc(m.entrenado)} · MAPE de backtesting ${num(m.mape, 2)} % · intervalos de 80 % y 95 % (RNF12)`;
}

/** Activa el ordenamiento por columna en todas las tablas del contenedor. */
export function activarOrden(contenedor) {
  contenedor.querySelectorAll('table.tabla').forEach((t) => {
    t.querySelectorAll('th[data-ordenar]').forEach((th) => {
      th.addEventListener('click', () => {
        const i = Number(th.dataset.ordenar);
        const asc = th.dataset.sentido !== 'asc';
        th.dataset.sentido = asc ? 'asc' : 'desc';
        const filas = [...t.tBodies[0].rows];
        const valor = (fila) => {
          const texto = fila.cells[i].innerText.trim();
          const n = parseFloat(texto.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
          return Number.isNaN(n) ? texto.toLowerCase() : n;
        };
        filas.sort((a, b) => (valor(a) > valor(b) ? 1 : -1) * (asc ? 1 : -1));
        filas.forEach((f) => t.tBodies[0].appendChild(f));
      });
    });
  });
}

/* ------------------------------- Avisos ------------------------------- */
let temporizador;

export function aviso(texto, tipo = 'ok') {
  const t = document.getElementById('aviso-flotante');
  t.textContent = texto;
  t.className = `aviso-flotante visible ${tipo === 'error' ? 'error' : ''}`;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => t.classList.remove('visible'), 3600);
}

/** Diálogo modal con un formulario. Devuelve el FormData al aceptar o null al cancelar. */
export function dialogo({ titulo, cuerpo, aceptar = 'Guardar' }) {
  return new Promise((resolver) => {
    const d = document.createElement('dialog');
    d.className = 'dialogo';
    d.innerHTML = `<form method="dialog">
      <div class="dialogo-cabeza"><h2>${esc(titulo)}</h2><button class="boton-icono" value="cancelar" aria-label="Cerrar">${icono('cerrar')}</button></div>
      <div class="dialogo-cuerpo">${cuerpo}
        <div class="formulario separado-arriba"><div class="acciones">
          <button class="boton boton-linea boton-chico" value="cancelar" formnovalidate>Cancelar</button>
          <button class="boton boton-acento boton-chico" value="aceptar">${esc(aceptar)}</button></div></div>
      </div></form>`;
    document.body.appendChild(d);
    const formulario = d.querySelector('form');
    d.addEventListener('close', () => {
      const datos = d.returnValue === 'aceptar' ? new FormData(formulario) : null;
      d.remove();
      resolver(datos);
    });
    d.showModal();
  });
}