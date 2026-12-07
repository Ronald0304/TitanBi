/**
- =============================================================================
- PANEL: REPORTES  (CU14, CU15, RF16, RF17)
- HTML: paneles/reportes.html   ·   CSS: css/paneles/reportes.css
- Roles que lo ven: Gerente Financiero, Gerente de RRHH, Gerente de Marketing
-                   y Analista BI.
- =============================================================================
- Genera un reporte tabular por módulo (KPIs, producción, ventas, finanzas,
- RRHH, marketing) y período, y lo exporta a Excel o PDF. Cada reporte
- generado queda en la auditoría.
- Los reportes SQL están en servidor/rutas/gestion.js → objeto REPORTES.
- Datos: GET /api/gestion/reportes/:modulo
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, pintarPestanas, ponerTexto, esc } from '../comun/componentes.js';
import { mes, num } from '../comun/formato.js';
import { aExcel, aPdf } from '../comun/exportar.js';

/** Módulos disponibles: [clave de la API, texto de la pestaña]. */
const MODULOS = [
  ['kpis', 'Semáforo de KPIs'],
  ['produccion', 'Producción'],
  ['ventas', 'Ventas'],
  ['finanzas', 'Finanzas'],
  ['rrhh', 'Recursos humanos'],
  ['marketing', 'Marketing']
];

/** Módulo que se abre primero según el rol. */
const MODULO_INICIAL = {
  GERENTE_RRHH: 'rrhh',
  GERENTE_MARKETING: 'marketing',
  GERENTE_FINANCIERO: 'finanzas'
};

let reporteActual = null; // último reporte generado (lo usan los botones Excel y PDF)

iniciarPanel({
  id: 'reportes',
  filtros: ['periodo', 'pais', 'unidad'],
  preparar: prepararExportacion,
  cargar: cargarReporte
});

/** Una sola vez: conecta los botones de exportación a Excel y PDF. */
function prepararExportacion() {
  document.getElementById('boton-reporte-excel').addEventListener('click', () => {
    if (reporteActual) {
      aExcel(
        `${reporteActual.titulo} ${reporteActual.periodo.slice(0, 7)}`,
        reporteActual.columnas,
        reporteActual.filas
      );
    }
  });

  document.getElementById('boton-reporte-pdf').addEventListener('click', () => {
    if (reporteActual) {
      aPdf(`${esc(reporteActual.titulo)} · ${mes(reporteActual.periodo)}`);
    }
  });
}

async function cargarReporte(ctx) {
  const modulo = ctx.parametros.modulo || MODULO_INICIAL[ctx.usuario.tipo] || 'kpis';
  const r = await ctx.api.obtener(`/api/gestion/reportes/${modulo}`, ctx.filtrosApi(['periodo', 'pais', 'unidad']));

  // Las columnas salen de las claves de la primera fila (cada reporte tiene las suyas).
  const columnas = r.filas.length
    ? Object.keys(r.filas[0]).map((clave) => ({
      clave,
      titulo: clave.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()),
      numero: typeof r.filas[0][clave] === 'number',
      decimales: Number.isInteger(r.filas[0][clave]) ? 0 : 2
    }))
    : [];

  pintarPestanas('pestanas-modulo', MODULOS, modulo, (m) => ctx.irA('reportes', { modulo: m }));
  ponerTexto('titulo-reporte', r.titulo);
  ponerTexto(
    'subtitulo-reporte',
    `${mes(r.periodo)} · ${num(r.filas.length)} filas · generado ${new Date().toLocaleString('es-BO')}`
  );
  pintarTabla('tabla-reporte', columnas, r.filas);

  reporteActual = { ...r, columnas };
  ctx.exportable = { titulo: r.titulo, columnas, filas: r.filas };
}