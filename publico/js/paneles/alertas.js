/**
- =============================================================================
- PANEL: ALERTAS  (CU13, RN09)
- HTML: paneles/alertas.html   ·   CSS: css/paneles/alertas.css
- Roles que lo ven: casi todos los gerentes y el Analista BI
-                   (el gerente de unidad solo ve las de su unidad).
- =============================================================================
- Una alerta nace cuando un KPI queda en ROJO al publicarse una carga (RN08).
- Si no se atiende en 48 h se ESCALA al superior (RN09).
- Este panel cuenta las alertas por estado y permite marcarlas «Atendida».
- Datos: GET /api/gestion/alertas · PATCH /api/gestion/alertas/:id
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, pintarPestanas, ponerTexto, esc, aviso } from '../comun/componentes.js';
import { num, nombre } from '../comun/formato.js';

/** Pestañas del filtro de estado: [valor, texto]. */
const FILTROS_ESTADO = [
  ['abiertas', 'Abiertas'],
  ['ESCALADA', 'Escaladas'],
  ['ATENDIDA', 'Atendidas'],
  ['todas', 'Todas']
];

iniciarPanel({
  id: 'alertas',
  filtros: [],
  cargar: cargarAlertas
});

async function cargarAlertas(ctx) {
  const todas = await ctx.api.obtener('/api/gestion/alertas');
  const estado = ctx.parametros.estado || 'abiertas';
  const filas = todas.filter((a) => (
    estado === 'abiertas' ? a.estado !== 'ATENDIDA' : estado === 'todas' ? true : a.estado === estado
  ));
  const cuenta = (e) => todas.filter((a) => a.estado === e).length;

  /* ---------- Contadores (tarjetas de arriba) ---------- */
  ponerTexto('cuenta-notificadas', cuenta('NOTIFICADA'));
  ponerTexto('cuenta-escaladas', cuenta('ESCALADA'));
  ponerTexto('cuenta-atendidas', cuenta('ATENDIDA'));
  ponerTexto('cuenta-total', todas.length);

  /* ---------- Pestañas y tabla ---------- */
  pintarPestanas('pestanas-estado', FILTROS_ESTADO, estado, (e) => ctx.irA('alertas', { estado: e }));
  pintarTabla('tabla-alertas', [
    { clave: 'fecha', titulo: 'Fecha' },
    { clave: 'kpi', titulo: 'KPI' },
    { clave: 'area', titulo: 'Área', formato: (v) => nombre(v) },
    { clave: 'unidad', titulo: 'Ámbito', formato: (v) => esc(v || 'Corporativo') },
    { clave: 'valor_detectado', titulo: 'Valor', numero: true, formato: (v, f) => `${num(v, 2)} ${esc(f.unidad_medida)}` },
    { clave: 'meta', titulo: 'Meta', numero: true, formato: (v, f) => `${num(v, 2)} ${esc(f.unidad_medida)}` },
    { clave: 'responsable', titulo: 'Responsable' },
    { clave: 'estado', titulo: 'Estado', formato: (v) => `<span class="pastilla ${v}">${v}</span>` },
    {
      clave: 'id_alerta',
      titulo: '',
      formato: (v, f) => (f.estado === 'ATENDIDA'
        ? ''
        : `<button class="boton boton-linea boton-chico" data-atender="${v}">Marcar atendida</button>`)
    }
  ], filas, { alta: true });

  /* ---------- Botón «Marcar atendida» de cada fila ---------- */
  document.querySelectorAll('[data-atender]').forEach((b) => {
    b.addEventListener('click', async () => {
      await ctx.api.modificar(`/api/gestion/alertas/${b.dataset.atender}`, { estado: 'ATENDIDA' });
      aviso('Alerta atendida y registrada en auditoría.');
      b.closest('tr').querySelector('.pastilla').outerHTML = '<span class="pastilla ATENDIDA">ATENDIDA</span>';
      b.remove();
      ctx.actualizarAlertas();
    });
  });

  ctx.exportable = {
    titulo: 'Alertas',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'kpi', titulo: 'KPI' },
      { clave: 'unidad', titulo: 'Ámbito' },
      { clave: 'valor_detectado', titulo: 'Valor' },
      { clave: 'meta', titulo: 'Meta' },
      { clave: 'responsable', titulo: 'Responsable' },
      { clave: 'estado', titulo: 'Estado' }
    ],
    filas
  };
}