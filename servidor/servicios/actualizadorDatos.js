/**
 * actualizadorDatos.js
 * -----------------------------------------------------------------------------
 * CU01 «Actualizar datos corporativos» (incluye CU02 validar y CU03 convertir).
 *
 * Simula la ejecución nocturna: extrae de cada fuente los datos que faltan
 * hasta el día anterior (RNF02), valida su calidad, convierte a USD, publica
 * en el repositorio de históricos, recalcula el data mart y evalúa alertas.
 *
 * RN10: una carga solo se publica si su tasa de rechazo es menor al 2 %; si no,
 * queda RECHAZADA y se conserva la carga anterior (nada se escribe).
 * -----------------------------------------------------------------------------
 */
'use strict';

const { consulta, transaccion } = require('../configuracion/baseDatos');
const G = require('./generadorDatos');
const { evaluarPeriodo, escalarVencidas } = require('./evaluadorAlertas');
const { refrescarDataMart } = require('./dataMart');
const { ultimoPeriodoCerrado } = require('./indicadores');

/**
 * Ejecuta la actualización.
 * @param {object} opciones
 * @param {boolean} opciones.simularErrores  fuerza una tasa de rechazo ≥ 2 % en la fuente de unidades (para demostrar RN10).
 */
async function ejecutarActualizacion({ simularErrores = false } = {}) {
  const hoy = new Date();
  const ayer = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() - 1));
  const [{ ultima, primera }] = await consulta(`SELECT MAX(fecha) AS ultima, MIN(fecha) AS primera FROM produccion`);
  const inicioHistoria = new Date(primera + 'T00:00:00Z');
  const desde = new Date(new Date(ultima + 'T00:00:00Z').getTime() + 864e5);

  const areas = await consulta(`SELECT a.id_area, a.codigo FROM area_operativa a`);
  const idArea = Object.fromEntries(areas.map((a) => [a.codigo, a.id_area]));
  const minerales = await consulta('SELECT id_mineral, codigo FROM mineral');
  const idMineral = Object.fromEntries(minerales.map((m) => [m.codigo, m.id_mineral]));
  const mineras = G.UNIDADES.filter((u) => u.tipo_operacion === 'UNIDAD_MINERA');

  const cargas = [];

  /* ---- 1) Fuente: sistemas de unidades mineras (planta, laboratorio, ERP) ---- */
  const produccion = [];
  const laboratorio = [];
  for (let d = new Date(desde); d <= ayer; d = new Date(d.getTime() + 864e5)) {
    const dia = G.fechaISO(d);
    for (const u of mineras) {
      const datos = G.generarDiaUnidad(u, d, inicioHistoria, ayer);
      produccion.push([idArea[`${u.codigo}-MIN`], idMineral[datos.mina.mineral], dia, datos.mina.toneladas_extraidas, 0, 0, 0, 0]);
      for (const p of datos.planta) {
        produccion.push([idArea[`${u.codigo}-PLA`], idMineral[p.mineral], dia, 0, p.toneladas_tratadas, p.ley, p.recuperacion, p.contenido_fino]);
      }
      laboratorio.push([idArea[`${u.codigo}-LAB`], dia, datos.laboratorio.muestras_total, datos.laboratorio.muestras_a_tiempo]);
    }
  }
  // CU02 – Validación: registros sin unidad, mineral o fecha válidos se rechazan (RN06).
  const azar = G.crearAleatorio(Date.now() & 0xffffffff);
  const leidos = produccion.length + laboratorio.length;
  const tasaError = simularErrores ? azar.entre(0.025, 0.045) : azar.entre(0, 0.012);
  const rechazados = Math.round(leidos * tasaError);
  cargas.push(await registrarCarga('Sistemas de unidades mineras', leidos, rechazados, async (c) => {
    // Los registros «rechazados» se descartan al azar; el resto se publica.
    const indicesRechazo = new Set();
    while (indicesRechazo.size < Math.min(rechazados, produccion.length)) indicesRechazo.add(Math.floor(azar.numero() * produccion.length));
    for (const [i, f] of produccion.entries()) {
      if (indicesRechazo.has(i)) continue;
      await c.consulta(`INSERT INTO produccion (id_area,id_mineral,fecha,toneladas_extraidas,toneladas_tratadas,ley,recuperacion,contenido_fino)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id_area,id_mineral,fecha) DO NOTHING`, f);
    }
    for (const f of laboratorio) {
      await c.consulta(`INSERT INTO analisis_laboratorio (id_area,fecha,muestras_total,muestras_a_tiempo)
                     VALUES ($1,$2,$3,$4) ON CONFLICT (id_area,fecha) DO NOTHING`, f);
    }
  }, leidos === 0 ? 'No había días nuevos: los datos ya estaban al día anterior.' : null));

  /* ---- 2) Fuente: Banco Mundial (precios del último mes cerrado) ---- */
  const mesCerrado = G.sumarMeses(G.primerDiaMes(ayer), -1);
  const preciosNuevos = [];
  for (const m of G.MINERALES) {
    const existe = await consulta('SELECT 1 FROM precio_internacional WHERE id_mineral=$1 AND fecha=$2', [idMineral[m.codigo], G.fechaISO(mesCerrado)]);
    if (!existe.length) preciosNuevos.push([idMineral[m.codigo], G.fechaISO(mesCerrado), G.precioMensual(m.codigo, mesCerrado)]);
  }
  cargas.push(await registrarCarga('Banco Mundial y UN Comtrade', preciosNuevos.length + 5, 0, async (c) => {
    for (const f of preciosNuevos) await c.consulta('INSERT INTO precio_internacional (id_mineral, fecha, precio) VALUES ($1,$2,$3)', f);
  }));

  /* ---- 3) Fuente: bancos centrales (tipos de cambio, CU03) ---- */
  const tcNuevos = [];
  for (const p of G.PAISES) {
    const existe = await consulta('SELECT 1 FROM tipo_cambio WHERE codigo_iso=$1 AND fecha=$2', [p.codigo_iso, G.fechaISO(mesCerrado)]);
    if (!existe.length) {
      const tc = G.tipoCambioMensual(p.codigo_iso, mesCerrado);
      tcNuevos.push([G.fechaISO(mesCerrado), p.codigo_iso, tc.tasa_promedio, tc.tasa_cierre]);
    }
  }
  cargas.push(await registrarCarga('Bancos centrales', tcNuevos.length + 5, 0, async (c) => {
    for (const f of tcNuevos) await c.consulta('INSERT INTO tipo_cambio (fecha, codigo_iso, tasa_promedio, tasa_cierre) VALUES ($1,$2,$3,$4)', f);
  }));

  /* ---- 4 y 5) RRHH y CRM: sus indicadores llegan al cierre mensual ---- */
  cargas.push(await registrarCarga('Sistema de RRHH', 12, 0, async () => {}, 'Sin novedades: los indicadores agregados llegan con el cierre mensual (RN15).'));
  cargas.push(await registrarCarga('CRM / Marketing', 8, 0, async () => {}, 'Resultados de campañas sin cambios desde la última carga.'));

  /* ---- Proceso 2: recalcular el data mart y los KPIs; evaluar alertas ---- */
  await refrescarDataMart();
  const periodo = await ultimoPeriodoCerrado();
  const alertas = periodo ? await evaluarPeriodo(periodo) : [];
  const escaladas = await escalarVencidas();
  return { cargas, alertasNuevas: alertas.length, alertasEscaladas: escaladas.length, diasNuevos: produccion.length ? Math.round(produccion.length / 14) : 0 };
}

/** Registra la carga con sus estados (EN_EJECUCION → VALIDANDO → PUBLICADA/RECHAZADA). */
async function registrarCarga(fuente, leidos, rechazados, publicar, observacion = null) {
  const [carga] = await consulta(
    `INSERT INTO carga_datos (fuente, registros_leidos, registros_rechazados, estado) VALUES ($1,$2,$3,'EN_EJECUCION') RETURNING id_carga`,
    [fuente, leidos, rechazados]);
  await consulta(`UPDATE carga_datos SET estado='VALIDANDO' WHERE id_carga=$1`, [carga.id_carga]);
  const tasa = leidos ? rechazados / leidos : 0;
  if (tasa >= 0.02) {
    const obs = `Tasa de rechazo ${(tasa * 100).toFixed(2)} % ≥ 2 % (RN10): la carga se rechaza y se conserva la anterior.`;
    await consulta(`UPDATE carga_datos SET estado='RECHAZADA', fin=datetime('now','localtime'), observacion=$2 WHERE id_carga=$1`, [carga.id_carga, obs]);
    return { fuente, leidos, rechazados, estado: 'RECHAZADA', observacion: obs };
  }
  await transaccion(publicar);
  const obs = observacion || `Carga validada (rechazo ${(tasa * 100).toFixed(2)} %) y publicada.`;
  await consulta(`UPDATE carga_datos SET estado='PUBLICADA', fin=datetime('now','localtime'), observacion=$2 WHERE id_carga=$1`, [carga.id_carga, obs]);
  return { fuente, leidos, rechazados, estado: 'PUBLICADA', observacion: obs };
}

module.exports = { ejecutarActualizacion };
