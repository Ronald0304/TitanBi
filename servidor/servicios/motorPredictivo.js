/**
 * motorPredictivo.js
 * -----------------------------------------------------------------------------
 * Motor de analítica predictiva (IA) – sección 7.1.1 del documento.
 *
 *  - Pronósticos de series mensuales con Holt-Winters aditivo (tendencia +
 *    estacionalidad de 12 meses). Es un modelo de series de tiempo equivalente
 *    en propósito a SARIMA/Prophet y se implementa en JavaScript para que el
 *    sistema funcione sin instalar Python.
 *  - Ciclo de vida (CU20/CU21): entrenar → validar con backtesting de 12 meses
 *    (MAPE) → publicar o rechazar (RN16) → retirar la versión anterior (RN18).
 *  - Requiere al menos 24 meses de historia (RN21).
 *  - Intervalos de confianza del 80 % y 95 % (RNF12).
 *  - Detección de anomalías de producción diaria con puntaje z robusto
 *    (mediana y desviación absoluta mediana), RF29.
 * -----------------------------------------------------------------------------
 */
'use strict';

const { consulta, transaccion } = require('../configuracion/baseDatos');

const PERIODO = 12;

/* =========================== Holt-Winters aditivo =========================== */

function holtWinters(serie, alfa, beta, gamma) {
  const n = serie.length;
  // Inicialización con las dos primeras temporadas.
  const media1 = serie.slice(0, PERIODO).reduce((a, b) => a + b, 0) / PERIODO;
  const media2 = serie.slice(PERIODO, 2 * PERIODO).reduce((a, b) => a + b, 0) / PERIODO;
  let nivel = media1;
  let tendencia = (media2 - media1) / PERIODO;
  const estacion = serie.slice(0, PERIODO).map((v) => v - media1);
  const ajustados = new Array(n).fill(null);
  for (let t = 0; t < n; t++) {
    const s = estacion[t % PERIODO];
    if (t >= PERIODO) ajustados[t] = nivel + tendencia + s;   // pronóstico a un paso
    const nivelAnterior = nivel;
    nivel = alfa * (serie[t] - s) + (1 - alfa) * (nivel + tendencia);
    tendencia = beta * (nivel - nivelAnterior) + (1 - beta) * tendencia;
    estacion[t % PERIODO] = gamma * (serie[t] - nivel) + (1 - gamma) * s;
  }
  return {
    ajustados,
    pronosticar(h) {
      return Array.from({ length: h }, (_, i) => nivel + (i + 1) * tendencia + estacion[(n + i) % PERIODO]);
    }
  };
}

/** Busca los parámetros que minimizan el error cuadrático de los pronósticos a un paso. */
function ajustar(serie) {
  let mejor = null;
  for (const alfa of [0.1, 0.2, 0.35, 0.5, 0.7]) {
    for (const beta of [0.01, 0.05, 0.1, 0.2]) {
      for (const gamma of [0.05, 0.15, 0.3, 0.5]) {
        const modelo = holtWinters(serie, alfa, beta, gamma);
        let sse = 0;
        for (let t = PERIODO; t < serie.length; t++) sse += (serie[t] - modelo.ajustados[t]) ** 2;
        if (!mejor || sse < mejor.sse) mejor = { alfa, beta, gamma, sse, modelo };
      }
    }
  }
  const residuos = serie.length - PERIODO;
  mejor.sigma = Math.sqrt(mejor.sse / Math.max(1, residuos - 3));
  return mejor;
}

/** MAPE de un backtesting: entrena sin los últimos 12 meses y compara con lo real. */
function backtesting(serie, horizonte = 12) {
  const entrenamiento = serie.slice(0, serie.length - horizonte);
  const real = serie.slice(serie.length - horizonte);
  const prediccion = ajustar(entrenamiento).modelo.pronosticar(horizonte);
  // Los meses con valor real 0 no se pueden usar en el MAPE (división por cero).
  const errores = real.map((v, i) => (v ? Math.abs((v - prediccion[i]) / v) : null)).filter((e) => e !== null);
  if (!errores.length) return 999;
  return Math.min(999, 100 * errores.reduce((a, b) => a + b, 0) / errores.length);
}

/* ===================== Definición de los modelos del sistema ===================== */

const UMBRAL = { PRODUCCION: 10, PRECIO: 15, DEMANDA: 15, INGRESO: 15 };   // RNF11

/** Cada definición sabe obtener su serie mensual (AAAA-MM-01 → valor). */
const DEFINICIONES = [
  { variable: 'PRODUCCION', alcance: 'GLOBAL', nombre: 'Contenido fino corporativo', unidadMedida: 't',
    sql: `SELECT periodo, SUM(contenido_fino) AS valor FROM fact_produccion
          WHERE escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA' AND periodo < $1 GROUP BY 1 ORDER BY 1` },
  ...['BO', 'PE', 'CL'].map((iso) => ({
    variable: 'PRODUCCION', alcance: iso, codigo_iso: iso, nombre: `Contenido fino ${iso}`, unidadMedida: 't',
    sql: `SELECT periodo, SUM(contenido_fino) AS valor FROM fact_produccion
          WHERE escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA' AND codigo_iso='${iso}' AND periodo < $1 GROUP BY 1 ORDER BY 1`
  })),
  ...['UM-BO1', 'UM-BO2', 'UM-PE1', 'UM-CL1'].map((cod) => ({
    variable: 'PRODUCCION', alcance: cod, unidad: cod, nombre: `Contenido fino ${cod}`, unidadMedida: 't',
    sql: `SELECT f.periodo, SUM(f.contenido_fino) AS valor FROM fact_produccion f
          JOIN unidad_minera u USING (id_unidad)
          WHERE f.escenario='REAL' AND f.tipo_area='PLANTA_CONCENTRADORA' AND u.codigo='${cod}' AND f.periodo < $1 GROUP BY 1 ORDER BY 1`
  })),
  ...['Zn', 'Pb', 'Ag', 'Cu', 'Sn'].map((m) => ({
    variable: 'PRECIO', alcance: m, mineral: m, nombre: `Precio internacional ${m}`, unidadMedida: m === 'Ag' ? 'USD/oz' : 'USD/t',
    sql: `SELECT p.fecha AS periodo, p.precio AS valor FROM precio_internacional p
          JOIN mineral m USING (id_mineral) WHERE m.codigo='${m}' AND p.fecha < $1 ORDER BY 1`
  })),
  ...[['Zn', 'zinc'], ['Pb', 'plomo'], ['Cu', 'cobre']].map(([m, nombre]) => ({
    variable: 'DEMANDA', alcance: m, mineral: m, nombre: `Demanda de ${nombre} (contenido fino vendido)`, unidadMedida: 't',
    sql: `SELECT v.periodo, SUM(v.contenido_fino) AS valor FROM fact_ventas v
          JOIN mineral m USING (id_mineral) WHERE m.codigo='${m}' AND v.periodo < $1 GROUP BY 1 ORDER BY 1`
  })),
  { variable: 'INGRESO', alcance: 'GLOBAL', nombre: 'Ingresos corporativos', unidadMedida: 'USD',
    sql: `SELECT periodo, SUM(ingreso_usd) AS valor FROM fact_ventas WHERE periodo < $1 GROUP BY 1 ORDER BY 1` }
];

const sumarMes = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
};

/**
 * Entrena, valida y (si cumple) publica un modelo. Devuelve un resumen.
 * `limite` es el primer día del mes en curso: solo se usan meses cerrados.
 */
async function entrenarModelo(definicion, limite, horizonte = 12) {
  const filas = await consulta(definicion.sql, [limite]);
  // Para demanda se completan con 0 los meses sin ventas a ese destino.
  const serie = filas.map((f) => Number(f.valor));
  const algoritmo = 'Holt-Winters aditivo (tendencia + estacionalidad 12 m)';
  if (serie.length < 24) {
    return { ...definicion, estado: 'RECHAZADO', motivo: `Historia insuficiente: ${serie.length} meses (RN21 exige 24).` };
  }
  const umbral = UMBRAL[definicion.variable];
  const mape = backtesting(serie);
  const ajuste = ajustar(serie);
  const valores = ajuste.modelo.pronosticar(horizonte);
  const ultimo = filas[filas.length - 1].periodo;
  const publicado = mape <= umbral;

  return transaccion(async (c) => {
    const [{ version }] = await c.consulta(
      `SELECT COALESCE(MAX(version),0) + 1 AS version FROM modelo_predictivo WHERE variable_objetivo=$1 AND alcance=$2`,
      [definicion.variable, definicion.alcance]);
    if (publicado) {
      // RN18: la versión anterior se retira.
      await c.consulta(`UPDATE modelo_predictivo SET estado='RETIRADO'
                     WHERE variable_objetivo=$1 AND alcance=$2 AND estado='PUBLICADO'`, [definicion.variable, definicion.alcance]);
    }
    const [modelo] = await c.consulta(
      `INSERT INTO modelo_predictivo (nombre, variable_objetivo, alcance, algoritmo, version, meses_historia, mape, umbral_mape, estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id_modelo`,
      [definicion.nombre, definicion.variable, definicion.alcance,
        `${algoritmo} α=${ajuste.alfa} β=${ajuste.beta} γ=${ajuste.gamma}`, version, serie.length,
        Math.round(mape * 100) / 100, umbral, publicado ? 'PUBLICADO' : 'RECHAZADO']);
    if (publicado) {
      const ids = {};
      if (definicion.unidad) ids.unidad = (await c.consulta('SELECT id_unidad FROM unidad_minera WHERE codigo=$1', [definicion.unidad]))[0].id_unidad;
      if (definicion.mineral) ids.mineral = (await c.consulta('SELECT id_mineral FROM mineral WHERE codigo=$1', [definicion.mineral]))[0].id_mineral;
      for (let h = 0; h < horizonte; h++) {
        const amplitud = ajuste.sigma * Math.sqrt(h + 1);
        const v = Math.max(0, valores[h]);
        await c.consulta(
          `INSERT INTO pronostico (id_modelo, id_unidad, id_mineral, codigo_iso, periodo, valor_estimado,
             limite_inferior_80, limite_superior_80, limite_inferior_95, limite_superior_95)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [modelo.id_modelo, ids.unidad || null, ids.mineral || null, definicion.codigo_iso || null, sumarMes(ultimo, h + 1), v,
            Math.max(0, v - 1.2816 * amplitud), v + 1.2816 * amplitud, Math.max(0, v - 1.96 * amplitud), v + 1.96 * amplitud]);
      }
    }
    return { nombre: definicion.nombre, variable: definicion.variable, alcance: definicion.alcance, version,
      mape: Math.round(mape * 100) / 100, umbral, estado: publicado ? 'PUBLICADO' : 'RECHAZADO',
      motivo: publicado ? 'Cumple RNF11: se publica y se retira la versión anterior.' : 'MAPE mayor al umbral (RN16): se conserva el último modelo publicado.' };
  });
}

/** Entrena todos los modelos (proceso mensual después del cierre, RN18). */
async function entrenarTodos(limite) {
  const resultados = [];
  for (const d of DEFINICIONES) resultados.push(await entrenarModelo(d, limite));
  return resultados;
}

/* ============================ Detección de anomalías ============================ */

/**
 * Devuelve los días con producción atípica (caída fuerte) de cada unidad en los
 * últimos `dias` días. Puntaje z robusto con ventana móvil de 30 días.
 */
async function detectarAnomalias(dias = 120, unidades = null) {
  const filas = await consulta(`
    SELECT g.codigo_unidad, g.unidad, g.id_unidad, pr.fecha, SUM(pr.toneladas_tratadas) / COUNT(*) AS tratadas,
           SUM(pr.contenido_fino) AS fino
    FROM produccion pr JOIN dim_geografia g ON g.id_area = pr.id_area
    WHERE g.tipo_area='PLANTA_CONCENTRADORA'
      AND pr.fecha > date((SELECT MAX(fecha) FROM produccion), '-' || ($1 + 30) || ' days')
      AND ($2 IS NULL OR g.id_unidad IN (SELECT value FROM json_each($2)))
    GROUP BY 1, 2, 3, 4 ORDER BY 1, 4`, [dias, unidades]);
  const porUnidad = {};
  for (const f of filas) (porUnidad[f.codigo_unidad] ||= []).push(f);
  const anomalias = [];
  const series = {};
  for (const [codigo, lista] of Object.entries(porUnidad)) {
    series[codigo] = [];
    lista.forEach((f, i) => {
      if (i < 30) return;
      const ventana = lista.slice(i - 30, i).map((x) => x.tratadas).sort((a, b) => a - b);
      const mediana = ventana[15];
      const mad = [...ventana.map((x) => Math.abs(x - mediana))].sort((a, b) => a - b)[15] || 1;
      const z = (f.tratadas - mediana) / (1.4826 * mad);
      const punto = { fecha: f.fecha, tratadas: Math.round(f.tratadas), esperado: Math.round(mediana), z: Math.round(z * 10) / 10 };
      series[codigo].push(punto);
      if (z < -3.5) anomalias.push({ unidad: codigo, nombre: f.unidad, id_unidad: f.id_unidad, ...punto, caida_pct: Math.round((1 - f.tratadas / mediana) * 1000) / 10 });
    });
  }
  return { anomalias: anomalias.sort((a, b) => (a.fecha < b.fecha ? 1 : -1)), series };
}

module.exports = { DEFINICIONES, entrenarModelo, entrenarTodos, detectarAnomalias, backtesting, ajustar, UMBRAL };
