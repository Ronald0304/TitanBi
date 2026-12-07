/**
 * indicadores.js
 * -----------------------------------------------------------------------------
 * Cálculo del catálogo corporativo de KPIs sobre el data mart, respetando el
 * ámbito del usuario (país y unidad, RN04) y la regla del semáforo (RN08).
 * -----------------------------------------------------------------------------
 */
'use strict';

const { consulta } = require('../configuracion/baseDatos');

const ONZAS = 32150.75;

/**
 * Semáforo RN08.
 *  - Más es mejor: verde ≥ 100 % de la meta, amarillo 90–99,9 %, rojo < 90 %.
 *  - Costos (menos es mejor): verde ≤ meta, amarillo hasta +10 %, rojo > +10 %.
 * Siempre devuelve el texto además del color (RNF13).
 */
function semaforo(valor, meta, masEsMejor = true) {
  if (valor === null || valor === undefined || !meta) return { estado: 'SIN_DATO', texto: 'Sin dato' };
  const relacion = valor / meta;
  if (masEsMejor) {
    if (relacion >= 1) return { estado: 'VERDE', texto: 'En meta' };
    if (relacion >= 0.9) return { estado: 'AMARILLO', texto: 'En observación' };
    return { estado: 'ROJO', texto: 'Fuera de rango' };
  }
  if (relacion <= 1) return { estado: 'VERDE', texto: 'En meta' };
  if (relacion <= 1.1) return { estado: 'AMARILLO', texto: 'En observación' };
  return { estado: 'ROJO', texto: 'Fuera de rango' };
}

/**
 * Último mes cerrado: el último período con cierre financiero REAL publicado.
 * (La producción diaria sigue llegando, pero el mes solo «cierra» con el ERP.)
 */
async function ultimoPeriodoCerrado() {
  const [fila] = await consulta(`SELECT MAX(periodo) AS periodo FROM registro_financiero WHERE escenario = 'REAL'`);
  return fila ? fila.periodo : null;
}

/** Parámetros de ámbito para las consultas: [paises[], unidades[] | null]. */
function parametrosAmbito(ambito) {
  return [ambito.paises, ambito.unidades && ambito.unidades.length ? ambito.unidades : null];
}
/**
 * Fragmento SQL de filtro por ámbito; $a = países, $b = unidades.
 * Los arreglos llegan a SQLite como texto JSON ('["BO","PE"]') y json_each()
 * los convierte en filas para usarlos con IN (…).
 */
const filtroAmbito = (a, b, alias = '') =>
  ` AND ${alias}codigo_iso IN (SELECT value FROM json_each($${a}))` +
  ` AND ($${b} IS NULL OR ${alias}id_unidad IN (SELECT value FROM json_each($${b}))) `;

/**
 * Calcula los 13 KPIs para un período (AAAA-MM-01) y un ámbito.
 * Devuelve un objeto { CODIGO: { codigo, nombre, unidad, valor, meta, semaforo, ... } }.
 */
async function calcularKpis(periodo, ambito) {
  const [paises, unidades] = parametrosAmbito(ambito);
  const p = [periodo, paises, unidades];
  const catalogo = await consulta('SELECT * FROM kpi ORDER BY id_kpi');

  const [prod] = await consulta(`
    SELECT SUM(contenido_fino) FILTER (WHERE escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA') AS fino_real,
           SUM(contenido_fino) FILTER (WHERE escenario='PLAN' AND tipo_area='PLANTA_CONCENTRADORA') AS fino_plan,
           SUM(toneladas_tratadas) FILTER (WHERE escenario='REAL') AS tratadas
    FROM fact_produccion WHERE periodo = $1 ${filtroAmbito(2, 3)}`, p);
  // Recuperación ponderada (sin doble contar el mineral tratado por mineral).
  const [rec] = await consulta(`
    SELECT SUM(pr.contenido_fino) / NULLIF(SUM(pr.toneladas_tratadas * pr.ley), 0) * 100 AS recuperacion
    FROM produccion pr JOIN dim_geografia g ON g.id_area = pr.id_area
    WHERE pr.fecha >= $1 AND pr.fecha < date($1, '+1 month') AND g.tipo_area = 'PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'g.')}`, p);
  const [tratado] = await consulta(`
    SELECT SUM(pr.toneladas_tratadas) AS tratadas
    FROM produccion pr JOIN dim_geografia g ON g.id_area = pr.id_area
    JOIN (SELECT id_unidad, MIN(id_mineral) AS id_mineral FROM unidad_mineral um
          JOIN mineral m USING (id_mineral) GROUP BY id_unidad) principal
      ON principal.id_unidad = g.id_unidad AND principal.id_mineral = pr.id_mineral
    WHERE pr.fecha >= $1 AND pr.fecha < date($1, '+1 month') AND g.tipo_area = 'PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'g.')}`, p);
  const [planTratado] = await consulta(`
    SELECT SUM(pl.toneladas_plan) AS tratadas
    FROM plan_produccion pl JOIN dim_geografia g ON g.id_area = pl.id_area
    JOIN (SELECT id_unidad, MIN(id_mineral) AS id_mineral FROM unidad_mineral GROUP BY id_unidad) principal
      ON principal.id_unidad = g.id_unidad AND principal.id_mineral = pl.id_mineral
    WHERE pl.periodo = $1 AND g.tipo_area = 'PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'g.')}`, p);
  const [lab] = await consulta(`
    SELECT 100.0 * SUM(muestras_a_tiempo) / NULLIF(SUM(muestras_total),0) AS pct
    FROM fact_laboratorio WHERE periodo = $1 ${filtroAmbito(2, 3)}`, p);
  const [ventas] = await consulta(`
    SELECT SUM(v.ingreso_usd) AS ingreso,
           SUM(v.ingreso_usd) / NULLIF(SUM(v.contenido_fino * pi.precio * CASE WHEN m.codigo='Ag' THEN ${ONZAS} ELSE 1 END), 0) * 100 AS relacion_precio
    FROM fact_ventas v
    JOIN mineral m ON m.id_mineral = v.id_mineral
    LEFT JOIN precio_internacional pi ON pi.id_mineral = v.id_mineral AND pi.fecha = v.periodo
    WHERE v.periodo = $1 ${filtroAmbito(2, 3, 'v.')}`, p);
  const fin = await consulta(`
    SELECT escenario, cuenta, SUM(monto_usd) AS monto FROM fact_finanzas
    WHERE periodo = $1 ${filtroAmbito(2, 3)} GROUP BY 1, 2`, p);
  const cuenta = (esc, c) => (fin.find((f) => f.escenario === esc && f.cuenta === c) || {}).monto || 0;
  const costosOperativos = (esc) => cuenta(esc, 'COSTO_MINA') + cuenta(esc, 'COSTO_PLANTA');
  const ebitda = (esc) => cuenta(esc, 'INGRESOS') - costosOperativos(esc) - cuenta(esc, 'COSTO_ADMINISTRATIVO')
    - cuenta(esc, 'TRANSPORTE_REALIZACION') - cuenta(esc, 'REGALIAS');
  // Cash cost: solo las cuentas de las unidades mineras (la administración de oficinas no entra).
  const [cc] = await consulta(`
    SELECT SUM(monto_usd) FILTER (WHERE escenario='REAL') AS real, SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO') AS ppto
    FROM fact_finanzas f JOIN unidad_minera u USING (id_unidad)
    WHERE f.periodo = $1 AND u.tipo_operacion = 'UNIDAD_MINERA'
      AND cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO') ${filtroAmbito(2, 3, 'f.')}`, p);
  const [rrhh] = await consulta(`
    SELECT SUM(accidentes_con_baja) AS accidentes, SUM(horas_hombre) AS hh,
           SUM(ausentismo_pct * dotacion) / NULLIF(SUM(dotacion),0) AS ausentismo
    FROM fact_rrhh WHERE periodo = $1 ${filtroAmbito(2, 3)}`, p);
  // Marketing: últimos 12 meses (las campañas rinden con retraso, RN22).
  const [mkt] = await consulta(`
    SELECT SUM(ingreso_atribuido_usd) AS ingreso,
           (SELECT SUM(gasto_usd) FROM campania_marketing
             WHERE fecha_inicio > date($1, '-12 months') AND fecha_inicio <= $1
               AND codigo_iso IN (SELECT value FROM json_each($2))) AS gasto
    FROM fact_marketing
    WHERE periodo > date($1, '-12 months') AND periodo <= $1 AND codigo_iso IN (SELECT value FROM json_each($2))`, [periodo, paises]);
  const [nps] = await consulta(`
    SELECT 100.0 * (COUNT(*) FILTER (WHERE puntaje_nps >= 9) - COUNT(*) FILTER (WHERE puntaje_nps <= 6)) / NULLIF(COUNT(*),0) AS nps
    FROM encuesta_cliente WHERE fecha > date($1, '-6 months') AND fecha <= date($1, '+1 month')`, [periodo]);

  const valores = {
    PROD_CUMPL: prod.fino_plan ? prod.fino_real / prod.fino_plan * 100 : null,
    PROD_FINO: prod.fino_real != null ? prod.fino_real / 1000 : null,
    PROD_REC: rec.recuperacion,
    PROD_LAB: lab.pct,
    COM_INGRESO: ventas.ingreso != null ? ventas.ingreso / 1e6 : null,
    COM_PRECIO: ventas.relacion_precio,
    FIN_CASHCOST: tratado.tratadas ? cc.real / tratado.tratadas : null,
    FIN_EBITDA: cuenta('REAL', 'INGRESOS') ? ebitda('REAL') / cuenta('REAL', 'INGRESOS') * 100 : null,
    RRHH_IF: rrhh.hh ? rrhh.accidentes * 1e6 / rrhh.hh : null,
    RRHH_AUS: rrhh.ausentismo,
    RRHH_PROD: rrhh.hh ? (tratado.tratadas || 0) / rrhh.hh : null,
    MKT_ROI: mkt.gasto ? mkt.ingreso / mkt.gasto : null,
    MKT_NPS: nps.nps
  };
  // Metas que dependen del ámbito: plan y presupuesto (RN13, real vs presupuesto).
  const metasAmbito = {
    PROD_FINO: prod.fino_plan ? prod.fino_plan / 1000 : null,
    COM_INGRESO: cuenta('PRESUPUESTO', 'INGRESOS') ? cuenta('PRESUPUESTO', 'INGRESOS') / 1e6 : null,
    FIN_CASHCOST: planTratado.tratadas && cc.ppto ? cc.ppto / planTratado.tratadas : null
  };

  const resultado = {};
  for (const k of catalogo) {
    const meta = metasAmbito[k.codigo] ?? k.meta;
    const valor = valores[k.codigo];
    resultado[k.codigo] = {
      id_kpi: k.id_kpi, codigo: k.codigo, nombre: k.nombre, unidad: k.unidad, area: k.area, formula: k.formula,
      fuente: k.fuente, mas_es_mejor: Boolean(k.mas_es_mejor),   // SQLite guarda 1/0
      valor: valor === null || valor === undefined || Number.isNaN(valor) ? null : Number(valor),
      meta: Number(meta),
      semaforo: semaforo(valor, meta, Boolean(k.mas_es_mejor))
    };
  }
  resultado._extra = {
    ebitda_real: ebitda('REAL'), ebitda_ppto: ebitda('PRESUPUESTO'),
    ingreso_real: cuenta('REAL', 'INGRESOS'), ingreso_ppto: cuenta('PRESUPUESTO', 'INGRESOS'),
    tratadas: tratado.tratadas, hh: rrhh.hh
  };
  return resultado;
}

module.exports = { semaforo, calcularKpis, ultimoPeriodoCerrado, parametrosAmbito, filtroAmbito, ONZAS };
