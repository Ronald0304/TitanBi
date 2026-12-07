/**
- roles.js — Configuración visual y de navegación de cada actor del sistema.
- Cada actor tiene su propio color de acento, su video de cabecera y su menú,
- para que ningún tablero se vea igual al de otro actor.
 */
export const ROLES = {
  ALTA_GERENCIA: {
    nombre: 'Alta Gerencia',
    acento: '#B46BFF',
    video: 'cordillera-andes',
    saludo: 'Visión global de la corporación',
    menu: [
      { id: 'ejecutivo', titulo: 'Tablero ejecutivo', icono: 'globo' },
      { id: 'rentabilidad', titulo: 'Ranking de rentabilidad', icono: 'diana' },
      { id: 'perfil-pais', titulo: 'Perfil por país', icono: 'bandera' },
      { id: 'tendencias', titulo: 'Tendencias internacionales', icono: 'tendencia' },
      { id: 'simulador', titulo: 'Simulador de escenarios', icono: 'controles' },
      { id: 'novedades', titulo: 'Novedades de las unidades', icono: 'mensaje' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  GERENTE_OPERACIONES: {
    nombre: 'Gerencia de Operaciones',
    acento: '#FF8A4C',
    video: 'tajo-dron',
    saludo: 'Nivel de producción frente al plan',
    menu: [
      { id: 'produccion', titulo: 'Producción vs. plan', icono: 'pico' },
      { id: 'unidad', titulo: 'Detalle por unidad', icono: 'unidad' },
      { id: 'anomalias', titulo: 'Anomalías (IA)', icono: 'radar' },
      { id: 'novedades', titulo: 'Novedades de las unidades', icono: 'mensaje' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  GERENTE_UNIDAD: {
    nombre: 'Gerencia de Unidad Minera',
    acento: '#3DDC97',
    video: 'interior-mina',
    saludo: 'Su unidad, su plan y lo que comparte con la gerencia',
    menu: [
      { id: 'unidad', titulo: 'Mi unidad', icono: 'unidad' },
      { id: 'registro', titulo: 'Registrar producción', icono: 'lapiz' },
      { id: 'novedades', titulo: 'Compartir con la gerencia', icono: 'mensaje' },
      { id: 'anomalias', titulo: 'Anomalías de mi planta', icono: 'radar' },
      { id: 'alertas', titulo: 'Alertas de mi unidad', icono: 'campana' }
    ]
  },
  GERENTE_COMERCIAL: {
    nombre: 'Gerencia Comercial',
    acento: '#4DA3FF',
    video: 'buque-puerto',
    saludo: 'Ventas, clientes y destinos',
    menu: [
      { id: 'ventas', titulo: 'Ventas', icono: 'barco' },
      { id: 'mercados', titulo: 'Mercados de destino', icono: 'globo' },
      { id: 'marketing', titulo: 'Campañas y clientes', icono: 'megafono' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  GERENTE_FINANCIERO: {
    nombre: 'Gerencia Financiera',
    acento: '#2EE6D6',
    video: 'lingotes-estante',
    saludo: 'Costos, EBITDA y presupuesto',
    menu: [
      { id: 'finanzas', titulo: 'Finanzas', icono: 'lingote' },
      { id: 'rentabilidad', titulo: 'Ranking de rentabilidad', icono: 'diana' },
      { id: 'simulador', titulo: 'Simulador de escenarios', icono: 'controles' },
      { id: 'reportes', titulo: 'Reportes', icono: 'documento' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  GERENTE_RRHH: {
    nombre: 'Gerencia de Recursos Humanos',
    acento: '#FF6B8B',
    video: 'trabajadores-casco',
    saludo: 'Personas, seguridad y productividad',
    menu: [
      { id: 'rrhh', titulo: 'Personal y seguridad', icono: 'casco' },
      { id: 'reportes', titulo: 'Reportes', icono: 'documento' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  GERENTE_MARKETING: {
    nombre: 'Gerencia de Marketing',
    acento: '#FF5FD7',
    video: 'ejecutivos',
    saludo: 'Campañas, ferias y satisfacción de clientes',
    menu: [
      { id: 'marketing', titulo: 'Campañas y ferias', icono: 'megafono' },
      { id: 'reportes', titulo: 'Reportes', icono: 'documento' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' }
    ]
  },
  ANALISTA_MERCADOS: {
    nombre: 'Análisis de Mercados',
    acento: '#B6F03C',
    video: 'metal-fundido',
    saludo: 'Precios internacionales, demanda y pronósticos',
    menu: [
      { id: 'mercados', titulo: 'Mercados', icono: 'globo' },
      { id: 'tendencias', titulo: 'Tendencias y pronósticos', icono: 'tendencia' },
      { id: 'ventas', titulo: 'Ventas', icono: 'barco' },
      { id: 'modelos', titulo: 'Modelos predictivos', icono: 'cerebro' }
    ]
  },
  ANALISTA_BI: {
    nombre: 'Análisis BI · Planificación',
    acento: '#C8B6FF',
    video: 'ingenieros-planos',
    saludo: 'KPIs, plan, alertas y modelos',
    menu: [
      { id: 'kpis', titulo: 'KPIs y metas', icono: 'diana' },
      { id: 'plan', titulo: 'Plan de producción', icono: 'calendario' },
      { id: 'modelos', titulo: 'Modelos predictivos (IA)', icono: 'cerebro' },
      { id: 'alertas', titulo: 'Alertas', icono: 'campana' },
      { id: 'reportes', titulo: 'Reportes', icono: 'documento' },
      { id: 'ejecutivo', titulo: 'Tablero ejecutivo', icono: 'globo' }
    ]
  },
  ADMINISTRADOR: {
    nombre: 'Administración del Sistema',
    acento: '#8F9BFF',
    video: 'ingenieros-planos',
    saludo: 'Datos, usuarios y trazabilidad',
    menu: [
      { id: 'cargas', titulo: 'Actualización de datos', icono: 'base' },
      { id: 'usuarios', titulo: 'Usuarios y permisos', icono: 'usuarios' },
      { id: 'auditoria', titulo: 'Auditoría', icono: 'escudo' }
    ]
  }
};