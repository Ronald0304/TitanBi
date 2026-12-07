/**
- =============================================================================
- PANEL: AUDITORÍA  (RF19)
- HTML: paneles/auditoria.html   ·   CSS: css/paneles/auditoria.css
- Rol que lo ve: Administrador del Sistema.
- =============================================================================
- Quién hizo qué y cuándo: ingresos, salidas, cargas, exportaciones, reportes,
- cambios de metas, de plan y de usuarios. Se puede buscar por texto.
- Las acciones se registran con servidor/middleware/auditoria.js.
- Datos: GET /api/gestion/auditoria?texto=…
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerTexto, esc } from '../comun/componentes.js';
import { ROLES } from '../comun/roles.js';

iniciarPanel({
  id: 'auditoria',
  filtros: [],
  preparar: (ctx) => {
    // Buscador: al enviar, se recarga el panel con ?texto=…
    const buscador = document.getElementById('buscador-auditoria');
    buscador.texto.value = ctx.parametros.texto || '';
    buscador.addEventListener('submit', (e) => {
      e.preventDefault();
      ctx.irA('auditoria', { texto: buscador.texto.value });
    });
  },
  cargar: cargarAuditoria
});

async function cargarAuditoria(ctx) {
  const filas = await ctx.api.obtener('/api/gestion/auditoria', { texto: ctx.parametros.texto || '' });
  ponerTexto('resumen-auditoria', `${filas.length} eventos más recientes`);

  pintarTabla('tabla-auditoria', [
    { clave: 'fecha', titulo: 'Fecha y hora' },
    // Debajo del nombre se muestra el rol con su color (dato dinámico).
    {
      clave: 'usuario',
      titulo: 'Usuario',
      formato: (v, f) => esc(v || 'Sistema') + (f.tipo
        ? `<br><small style="color:${ROLES[f.tipo].acento}">${esc(ROLES[f.tipo].nombre)}</small>`
        : '')
    },
    { clave: 'accion', titulo: 'Acción', formato: (v) => `<span class="pastilla">${esc(v)}</span>` },
    { clave: 'detalle', titulo: 'Detalle' },
    { clave: 'ip', titulo: 'IP' }
  ], filas, { alta: true });

  ctx.exportable = {
    titulo: 'Auditoría',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'usuario', titulo: 'Usuario' },
      { clave: 'accion', titulo: 'Acción' },
      { clave: 'detalle', titulo: 'Detalle' },
      { clave: 'ip', titulo: 'IP' }
    ],
    filas
  };
}