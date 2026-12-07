/**
 * rutas/tableros.js
 * -----------------------------------------------------------------------------
 * Datos de los tableros (dashboards) de cada actor. Todos leen el data mart
 * (RNF15) y respetan el ámbito del usuario (RN04). Cada tablero muestra como
 * máximo 4 indicadores y 6 gráficos (RNF13).
 *
 *   GET /api/tableros/ejecutivo        Alta Gerencia            (CU05)
 *   GET /api/tableros/perfil-pais      Alta Gerencia            (CU23)
 *   GET /api/tableros/produccion       Gerente de Operaciones   (CU17)
 *   GET /api/tableros/anomalias        Operaciones / Unidad     (RF29)
 *   GET /api/tableros/unidad           Gerente de Unidad        (CU07, CU17)
 *   GET /api/tableros/ventas           Gerente Comercial        (CU07)
 *   GET /api/tableros/finanzas         Gerente Financiero       (CU08)
 *   GET /api/tableros/rrhh             Gerente de RRHH          (CU18)
 *   GET /api/tableros/marketing        Gerente de Marketing     (CU19)
 *   GET /api/tableros/mercados         Analista de Mercados     (CU09)
 *   GET /api/tableros/tendencias       Analista de Mercados     (CU10)
 *   GET /api/tableros/simulador-base   Alta Gerencia / CFO      (CU22)
 * -----------------------------------------------------------------------------
 */
'use strict';

const express = require('express');
const { consulta } = require('../configuracion/baseDatos');
const { requiereRol, ambitoFiltrado } = require('../middleware/autenticacion');
const { calcularKpis, ultimoPeriodoCerrado, parametrosAmbito, filtroAmbito, semaforo, ONZAS } = require('../servicios/indicadores');
const { detectarAnomalias } = require('../servicios/motorPredictivo');

const rutas = express.Router();

/* ------------------------------- Ayudantes ------------------------------- */

/** Período pedido (AAAA-MM-01) si es válido; si no, el último mes cerrado. */
async function periodoDe(req) {
  const p = req.query.periodo;
  if (p && /^\d{4}-\d{2}-01$/.test(p)) return p;
  return ultimoPeriodoCerrado();
}
/** Devuelve [periodo, paises, unidades] listos para las consultas. */
async function contexto(req) {
  const ambito = ambitoFiltrado(req);
  const [paises, unidades] = parametrosAmbito(ambito);
  return { periodo: await periodoDe(req), ambito, paises, unidades };
}
const mineralFiltro = (req) => (req.query.mineral ? Number(req.query.mineral) : null);

/** Pronóstico publicado de una variable y alcance (RN17: se rotula «Proyección»). */
async function pronostico(variable, alcance) {
  const filas = await consulta(`
    SELECT periodo AS periodo, valor_estimado, limite_inferior_80, limite_superior_80,
           limite_inferior_95, limite_superior_95, algoritmo, version, mape, fecha_entrenamiento AS entrenado
    FROM fact_pronostico WHERE variable_objetivo=$1 AND alcance=$2 ORDER BY periodo`, [variable, alcance]);
  if (!filas.length) return null;
  const { algoritmo, version, mape, entrenado } = filas[0];
  return { modelo: { algoritmo, version, mape, entrenado }, puntos: filas };
}

/** Mapa de compatibilidad para los roles que pueden ver cada tablero. */
const R = {
  gerencia: ['ALTA_GERENCIA', 'ANALISTA_BI'],
  produccion: ['ALTA_GERENCIA', 'GERENTE_OPERACIONES', 'ANALISTA_BI'],
  unidad: ['GERENTE_UNIDAD', 'GERENTE_OPERACIONES', 'ALTA_GERENCIA'],
  ventas: ['GERENTE_COMERCIAL', 'ALTA_GERENCIA', 'ANALISTA_MERCADOS', 'ANALISTA_BI'],
  finanzas: ['GERENTE_FINANCIERO', 'ALTA_GERENCIA', 'ANALISTA_BI'],
  rentabilidad: ['ALTA_GERENCIA', 'GERENTE_FINANCIERO'],
  rrhh: ['GERENTE_RRHH', 'ALTA_GERENCIA', 'ANALISTA_BI'],
  marketing: ['GERENTE_MARKETING', 'GERENTE_COMERCIAL', 'ALTA_GERENCIA', 'ANALISTA_BI'],
  mercados: ['ANALISTA_MERCADOS', 'GERENTE_COMERCIAL', 'ALTA_GERENCIA', 'ANALISTA_BI'],
  simulador: ['ALTA_GERENCIA', 'GERENTE_FINANCIERO']
};

/* ============================ Dashboard ejecutivo ============================ */
rutas.get('/ejecutivo', requiereRol(...R.gerencia), async (req, res) => {
  const { periodo, ambito, paises, unidades } = await contexto(req);
  const kpis = await calcularKpis(periodo, ambito);

  const produccionPais = (await consulta(`
    SELECT p.codigo_iso AS iso, p.nombre AS pais,
           SUM(f.contenido_fino) FILTER (WHERE escenario='REAL') / 1000 AS real,
           SUM(f.contenido_fino) FILTER (WHERE escenario='PLAN') / 1000 AS plan
    FROM fact_produccion f JOIN pais p USING (codigo_iso)
    WHERE f.periodo=$1 AND f.tipo_area='PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'f.')}
    GROUP BY 1, 2 ORDER BY 3 DESC`, [periodo, paises, unidades]))
    .map((f) => ({ ...f, cumplimiento: f.plan ? f.real / f.plan * 100 : null, semaforo: semaforo(f.real, f.plan) }));

  const ingresosEbitda = await consulta(`
    SELECT periodo AS periodo,
      SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta='INGRESOS') / 1e6 AS ingreso,
      SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO' AND cuenta='INGRESOS') / 1e6 AS ingreso_ppto,
      (SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta='INGRESOS')
       - SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO','TRANSPORTE_REALIZACION','REGALIAS'))) / 1e6 AS ebitda
    FROM fact_finanzas
    WHERE periodo > date($1, '-24 months') AND periodo <= $1 ${filtroAmbito(2, 3)}
    GROUP BY 1 ORDER BY 1`, [periodo, paises, unidades]);

  const mapa = await consulta(`
    SELECT p.codigo_iso AS iso, p.nombre AS pais, p.capital_sede AS sede, p.latitud, p.longitud,
      json_group_array(json_object('codigo', u.codigo, 'nombre', u.nombre, 'tipo', u.tipo_operacion) ORDER BY u.id_unidad) AS unidades,
      (SELECT SUM(contenido_fino) FROM fact_produccion f WHERE f.codigo_iso=p.codigo_iso AND escenario='REAL'
         AND tipo_area='PLANTA_CONCENTRADORA' AND f.periodo > date($1, '-12 months') AND f.periodo <= $1) / 1000 AS fino_12m,
      (SELECT SUM(monto_usd) FROM fact_finanzas f WHERE f.codigo_iso=p.codigo_iso AND escenario='REAL' AND cuenta='INGRESOS'
         AND f.periodo > date($1, '-12 months') AND f.periodo <= $1) / 1e6 AS ingreso_12m,
      (SELECT SUM(dotacion) FROM fact_rrhh r WHERE r.codigo_iso=p.codigo_iso AND r.periodo=$1) AS dotacion
    FROM pais p JOIN unidad_minera u USING (codigo_iso)
    WHERE p.codigo_iso IN (SELECT value FROM json_each($2))
    GROUP BY p.codigo_iso ORDER BY p.codigo_iso`, [periodo, paises]);
  // SQLite devuelve la lista de unidades como texto JSON: se convierte a arreglo.
  mapa.forEach((pais) => { pais.unidades = JSON.parse(pais.unidades); });

  const mezclaMineral = await consulta(`
    SELECT m.nombre AS mineral, m.color, SUM(v.ingreso_usd) / 1e6 AS ingreso
    FROM fact_ventas v JOIN mineral m USING (id_mineral)
    WHERE v.periodo > date($1, '-12 months') AND v.periodo <= $1 ${filtroAmbito(2, 3, 'v.')}
    GROUP BY 1, 2 ORDER BY 3 DESC`, [periodo, paises, unidades]);

  const alertas = await consulta(`
    SELECT a.id_alerta, a.estado, strftime('%Y-%m-%d %H:%M', a.fecha_hora) AS fecha, a.detalle, k.nombre AS kpi, k.area
    FROM alerta a JOIN kpi k USING (id_kpi)
    WHERE a.estado <> 'ATENDIDA' ORDER BY a.fecha_hora DESC LIMIT 6`);
  const novedades = await consulta(`
    SELECT n.id_nota, n.titulo, n.categoria, n.impacto, n.impacto_usd, n.fecha_hora AS fecha,
           u.codigo AS unidad, us.nombre AS autor
    FROM nota_gerencial n JOIN usuario us USING (id_usuario)
    LEFT JOIN unidad_minera u ON u.id_unidad = n.id_unidad
    ORDER BY n.fecha_hora DESC LIMIT 5`);

  res.json({ periodo, kpis, produccionPais, ingresosEbitda, pronosticoFino: await pronostico('PRODUCCION', 'GLOBAL'), mapa, mezclaMineral, alertas, novedades });
});

/* ======================== Perfil corporativo por país ======================== */
rutas.get('/perfil-pais', requiereRol(...R.gerencia), async (req, res) => {
  const periodo = await periodoDe(req);
  const iso = req.ambito.paises.includes(req.query.iso) ? req.query.iso : req.ambito.paises[0];
  const [pais] = await consulta('SELECT * FROM pais WHERE codigo_iso=$1', [iso]);
  const unidades = await consulta(`
    SELECT u.id_unidad, u.codigo, u.nombre, u.tipo_operacion, u.descripcion, u.toneladas_dia,
           COALESCE(group_concat(m.nombre, ', ' ORDER BY m.id_mineral), '') AS minerales,
           (SELECT SUM(dotacion) FROM fact_rrhh r WHERE r.id_unidad=u.id_unidad AND r.periodo=$2) AS dotacion
    FROM unidad_minera u
    LEFT JOIN unidad_mineral um ON um.id_unidad=u.id_unidad LEFT JOIN mineral m ON m.id_mineral=um.id_mineral
    WHERE u.codigo_iso=$1 GROUP BY u.id_unidad ORDER BY u.id_unidad`, [iso, periodo]);
  const historia = await consulta(`
    SELECT t.periodo AS periodo,
      (SELECT SUM(contenido_fino) FROM fact_produccion f WHERE f.codigo_iso=$1 AND f.periodo=t.periodo AND escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA') AS fino,
      (SELECT SUM(monto_usd) FROM fact_finanzas f WHERE f.codigo_iso=$1 AND f.periodo=t.periodo AND escenario='REAL' AND cuenta='INGRESOS') AS ingreso,
      (SELECT SUM(CASE WHEN cuenta='INGRESOS' THEN monto_usd WHEN cuenta='DEPRECIACION' THEN 0 ELSE -monto_usd END)
         FROM fact_finanzas f WHERE f.codigo_iso=$1 AND f.periodo=t.periodo AND escenario='REAL') AS ebitda
    FROM dim_tiempo t WHERE t.periodo > date($2, '-24 months') AND t.periodo <= $2 ORDER BY 1`, [iso, periodo]);
  const ventasDestino = await consulta(`
    SELECT v.pais_destino, SUM(v.ingreso_usd)/1e6 AS ingreso FROM fact_ventas v
    WHERE v.codigo_iso=$1 AND v.periodo > date($2, '-12 months') AND v.periodo <= $2 GROUP BY 1 ORDER BY 2 DESC`, [iso, periodo]);
  const ultimos12 = historia.slice(-12);
  const suma = (k) => ultimos12.reduce((a, f) => a + (f[k] || 0), 0);
  // Proyección a 12 meses: pronóstico de producción × ingreso por tonelada y margen de los últimos 12 meses.
  const pron = await pronostico('PRODUCCION', iso);
  let proyeccion = null;
  if (pron && suma('fino')) {
    const ingresoPorT = suma('ingreso') / suma('fino');
    const margen = suma('ebitda') / (suma('ingreso') || 1);
    proyeccion = {
      modelo: pron.modelo,
      puntos: pron.puntos.map((p) => ({
        periodo: p.periodo, fino: p.valor_estimado, fino_inf: p.limite_inferior_80, fino_sup: p.limite_superior_80,
        ingreso: p.valor_estimado * ingresoPorT, ebitda: p.valor_estimado * ingresoPorT * margen
      }))
    };
  }
  const gastosOficina = await consulta(`
    SELECT periodo AS periodo, SUM(monto_usd) AS gasto FROM fact_finanzas
    WHERE codigo_iso=$1 AND cuenta='COSTO_ADMINISTRATIVO' AND escenario='REAL' AND periodo > date($2, '-12 months') AND periodo <= $2
    GROUP BY 1 ORDER BY 1`, [iso, periodo]);
  const campanias = await consulta(`
    SELECT nombre, canal, gasto_usd, fecha_inicio AS inicio FROM campania_marketing
    WHERE codigo_iso=$1 ORDER BY fecha_inicio DESC LIMIT 6`, [iso]);
  res.json({
    periodo, pais, unidades, historia, ventasDestino, proyeccion, gastosOficina, campanias,
    resumen: { fino_12m: suma('fino'), ingreso_12m: suma('ingreso'), ebitda_12m: suma('ebitda'),
      dotacion: unidades.reduce((a, u) => a + (u.dotacion || 0), 0) },
    paises: await consulta('SELECT codigo_iso, nombre FROM pais WHERE codigo_iso IN (SELECT value FROM json_each($1)) ORDER BY nombre', [req.ambito.paises])
  });
});

/* ============================ Dashboard de producción ============================ */
rutas.get('/produccion', requiereRol(...R.produccion), async (req, res) => {
  const { periodo, ambito, paises, unidades } = await contexto(req);
  const mineral = mineralFiltro(req);
  const p = [periodo, paises, unidades, mineral];
  const kpis = await calcularKpis(periodo, ambito);
  const [anterior] = await consulta(`
    SELECT SUM(contenido_fino)/1000 AS fino FROM fact_produccion
    WHERE periodo = date($1, '-1 month') AND escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3)}`, [periodo, paises, unidades]);

  const realVsPlanPais = await consulta(`
    SELECT pa.nombre AS pais,
      SUM(contenido_fino) FILTER (WHERE escenario='REAL')/1000 AS real, SUM(contenido_fino) FILTER (WHERE escenario='PLAN')/1000 AS plan
    FROM fact_produccion f JOIN pais pa USING (codigo_iso)
    WHERE f.periodo=$1 AND f.tipo_area='PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'f.')} AND ($4 IS NULL OR f.id_mineral=$4)
    GROUP BY 1 ORDER BY 2 DESC`, p);

  // RN14: mina = toneladas extraídas / plan; planta = contenido fino / plan; laboratorio = % muestras a tiempo.
  const cumplimientoAreas = await consulta(`
    SELECT u.codigo AS unidad,
      SUM(f.toneladas_extraidas) FILTER (WHERE f.tipo_area='MINA' AND escenario='REAL') * 100.0
        / NULLIF(SUM(f.toneladas_extraidas) FILTER (WHERE f.tipo_area='MINA' AND escenario='PLAN'),0) AS mina,
      SUM(f.contenido_fino) FILTER (WHERE f.tipo_area='PLANTA_CONCENTRADORA' AND escenario='REAL') * 100.0
        / NULLIF(SUM(f.contenido_fino) FILTER (WHERE f.tipo_area='PLANTA_CONCENTRADORA' AND escenario='PLAN'),0) AS planta,
      (SELECT pct_a_tiempo FROM fact_laboratorio l WHERE l.id_unidad=u.id_unidad AND l.periodo=$1) AS laboratorio
    FROM fact_produccion f JOIN unidad_minera u USING (id_unidad)
    WHERE f.periodo=$1 ${filtroAmbito(2, 3, 'f.')}
    GROUP BY u.id_unidad ORDER BY u.id_unidad`, [periodo, paises, unidades]);

  const tendencia = await consulta(`
    SELECT periodo AS periodo,
      SUM(contenido_fino) FILTER (WHERE escenario='REAL') AS real, SUM(contenido_fino) FILTER (WHERE escenario='PLAN') AS plan
    FROM fact_produccion
    WHERE tipo_area='PLANTA_CONCENTRADORA' AND periodo > date($1, '-24 months') AND periodo <= $1
      ${filtroAmbito(2, 3)} AND ($4 IS NULL OR id_mineral=$4)
    GROUP BY 1 ORDER BY 1`, p);

  const porMineral = await consulta(`
    SELECT m.nombre AS mineral, m.codigo, m.color,
      SUM(f.contenido_fino) FILTER (WHERE escenario='REAL') AS real, SUM(f.contenido_fino) FILTER (WHERE escenario='PLAN') AS plan
    FROM fact_produccion f JOIN mineral m USING (id_mineral)
    WHERE f.periodo=$1 AND f.tipo_area='PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'f.')}
    GROUP BY 1, 2, 3 ORDER BY 4 DESC`, [periodo, paises, unidades]);

  const leyes = await consulta(`
    SELECT u.codigo AS unidad, m.nombre AS mineral, m.codigo AS cod_mineral,
      ROUND(f.ley_media * 100, 3) AS ley_pct, ROUND(f.recuperacion_media * 100, 2) AS recuperacion_pct,
      ROUND(f.toneladas_tratadas) AS tratadas, ROUND(f.contenido_fino, 1) AS fino
    FROM fact_produccion f JOIN unidad_minera u USING (id_unidad) JOIN mineral m USING (id_mineral)
    WHERE f.periodo=$1 AND f.escenario='REAL' AND f.tipo_area='PLANTA_CONCENTRADORA' ${filtroAmbito(2, 3, 'f.')}
    ORDER BY u.id_unidad, m.id_mineral`, [periodo, paises, unidades]);

  // Pronóstico del alcance elegido: unidad, país o corporativo.
  let alcance = 'GLOBAL';
  if (ambito.unidades && ambito.unidades.length === 1) {
    const [u] = await consulta('SELECT codigo FROM unidad_minera WHERE id_unidad=$1', [ambito.unidades[0]]);
    alcance = u.codigo;
  } else if (ambito.paises.length === 1) alcance = ambito.paises[0];

  res.json({
    periodo, kpis, finoAnterior: anterior.fino, realVsPlanPais, cumplimientoAreas, tendencia, porMineral, leyes,
    pronostico: mineral ? null : await pronostico('PRODUCCION', alcance), alcancePronostico: alcance
  });
});

/* =============================== Anomalías (RF29) =============================== */
rutas.get('/anomalias', requiereRol(...R.produccion, 'GERENTE_UNIDAD'), async (req, res) => {
  const { unidades } = ambitoFiltrado(req);
  res.json(await detectarAnomalias(Number(req.query.dias) || 120, unidades && unidades.length ? unidades : null));
});

/* ============================ Tablero de la unidad minera ============================ */
rutas.get('/unidad', requiereRol(...R.unidad), async (req, res) => {
  // El gerente de unidad siempre ve la suya; operaciones y gerencia pueden elegir.
  let idUnidad = req.usuario.tipo === 'GERENTE_UNIDAD' ? req.usuario.id_unidad : Number(req.query.unidad);
  if (!idUnidad) idUnidad = (await consulta(`SELECT id_unidad FROM unidad_minera WHERE tipo_operacion='UNIDAD_MINERA' ORDER BY 1 LIMIT 1`))[0].id_unidad;
  const [unidad] = await consulta(`
    SELECT u.*, p.nombre AS pais, p.moneda,
      (SELECT group_concat(m.nombre, ', ' ORDER BY m.id_mineral) FROM unidad_mineral um JOIN mineral m USING (id_mineral) WHERE um.id_unidad=u.id_unidad) AS minerales
    FROM unidad_minera u JOIN pais p USING (codigo_iso) WHERE u.id_unidad=$1`, [idUnidad]);
  const periodo = await periodoDe(req);
  const ambito = { paises: [unidad.codigo_iso], unidades: [idUnidad] };
  const kpis = await calcularKpis(periodo, ambito);

  // Avance del mes en curso: acumulado diario vs plan prorrateado.
  const [{ mes_curso }] = await consulta(`SELECT date(MAX(fecha), 'start of month') AS mes_curso FROM produccion`);
  const diario = await consulta(`
    SELECT pr.fecha AS fecha, SUM(pr.contenido_fino) AS fino
    FROM produccion pr JOIN area_operativa a USING (id_area)
    WHERE a.id_unidad=$1 AND a.tipo='PLANTA_CONCENTRADORA' AND date(pr.fecha, 'start of month') = $2
    GROUP BY 1 ORDER BY 1`, [idUnidad, mes_curso]);
  const [planMes] = await consulta(`
    SELECT SUM(contenido_fino_plan) AS fino FROM plan_produccion pl JOIN area_operativa a USING (id_area)
    WHERE a.id_unidad=$1 AND a.tipo='PLANTA_CONCENTRADORA' AND pl.periodo=$2`, [idUnidad, mes_curso]);

  const [areas] = await consulta(`
    SELECT
      SUM(toneladas_extraidas) FILTER (WHERE tipo_area='MINA' AND escenario='REAL')*100.0/NULLIF(SUM(toneladas_extraidas) FILTER (WHERE tipo_area='MINA' AND escenario='PLAN'),0) AS mina,
      SUM(contenido_fino) FILTER (WHERE tipo_area='PLANTA_CONCENTRADORA' AND escenario='REAL')*100.0/NULLIF(SUM(contenido_fino) FILTER (WHERE tipo_area='PLANTA_CONCENTRADORA' AND escenario='PLAN'),0) AS planta,
      (SELECT pct_a_tiempo FROM fact_laboratorio WHERE id_unidad=$2 AND periodo=$1) AS laboratorio
    FROM fact_produccion WHERE periodo=$1 AND id_unidad=$2`, [periodo, idUnidad]);

  const leyes = await consulta(`
    SELECT f.periodo AS periodo, m.nombre AS mineral, m.color,
      ROUND(f.ley_media*100, 4) AS ley_pct, ROUND(f.recuperacion_media*100, 2) AS recuperacion_pct, f.contenido_fino AS fino
    FROM fact_produccion f JOIN mineral m USING (id_mineral)
    WHERE f.id_unidad=$2 AND f.escenario='REAL' AND f.tipo_area='PLANTA_CONCENTRADORA'
      AND f.periodo > date($1, '-12 months') AND f.periodo <= $1 ORDER BY m.id_mineral, f.periodo`, [periodo, idUnidad]);

  const ventasClientes = await consulta(`
    SELECT c.nombre AS cliente, c.pais_destino, SUM(v.ingreso_usd)/1e6 AS ingreso
    FROM fact_ventas v JOIN cliente c USING (id_cliente)
    WHERE v.id_unidad=$2 AND v.periodo > date($1, '-12 months') AND v.periodo <= $1 GROUP BY 1, 2 ORDER BY 3 DESC`, [periodo, idUnidad]);

  const costos = await consulta(`
    SELECT cuenta, SUM(monto_usd) FILTER (WHERE escenario='REAL') AS real, SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO') AS ppto
    FROM fact_finanzas WHERE id_unidad=$2 AND periodo=$1 AND cuenta <> 'INGRESOS' GROUP BY 1 ORDER BY 2 DESC`, [periodo, idUnidad]);

  // Comparativo: la unidad frente al promedio corporativo (sin mostrar a las demás unidades por nombre).
  const comparativo = await consulta(`
    WITH c AS (
      SELECT periodo, id_unidad,
        SUM(contenido_fino) FILTER (WHERE escenario='REAL') / NULLIF(SUM(contenido_fino) FILTER (WHERE escenario='PLAN'),0) * 100 AS cumplimiento
      FROM fact_produccion WHERE tipo_area='PLANTA_CONCENTRADORA' AND periodo > date($1, '-12 months') AND periodo <= $1
      GROUP BY 1, 2)
    SELECT periodo AS periodo,
      AVG(cumplimiento) FILTER (WHERE id_unidad=$2) AS unidad, AVG(cumplimiento) AS corporativo,
      MAX(cumplimiento) AS mejor
    FROM c GROUP BY 1 ORDER BY 1`, [periodo, idUnidad]);

  res.json({ periodo, unidad, kpis, mesCurso: mes_curso, diario, planMes: planMes.fino, areas, leyes, ventasClientes, costos, comparativo,
    pronostico: await pronostico('PRODUCCION', unidad.codigo) });
});

/* ============================== Dashboard comercial ============================== */
rutas.get('/ventas', requiereRol(...R.ventas), async (req, res) => {
  const { periodo, ambito, paises, unidades } = await contexto(req);
  const mineral = mineralFiltro(req);
  const p = [periodo, paises, unidades, mineral];
  const kpis = await calcularKpis(periodo, ambito);
  const filtroM = ' AND ($4 IS NULL OR v.id_mineral=$4) ';
  const [resumen] = await consulta(`
    SELECT SUM(contenido_fino) AS fino, SUM(contratos) AS contratos, SUM(ingreso_usd)/1e6 AS ingreso
    FROM fact_ventas v WHERE periodo=$1 ${filtroAmbito(2, 3, 'v.')} ${filtroM}`, p);
  const ingresosMineral = await consulta(`
    SELECT v.periodo AS periodo, m.nombre AS mineral, m.color, SUM(v.ingreso_usd)/1e6 AS ingreso
    FROM fact_ventas v JOIN mineral m USING (id_mineral)
    WHERE v.periodo > date($1, '-12 months') AND v.periodo <= $1 ${filtroAmbito(2, 3, 'v.')} ${filtroM}
    GROUP BY 1, 2, 3, m.id_mineral ORDER BY m.id_mineral, 1`, p);
  const destinos = await consulta(`
    SELECT v.pais_destino, SUM(v.ingreso_usd)/1e6 AS ingreso, SUM(v.contenido_fino) AS fino
    FROM fact_ventas v WHERE v.periodo > date($1, '-12 months') AND v.periodo <= $1 ${filtroAmbito(2, 3, 'v.')} ${filtroM}
    GROUP BY 1 ORDER BY 2 DESC`, p);
  const clientes = await consulta(`
    SELECT c.nombre AS cliente, c.tipo, c.pais_destino, SUM(v.ingreso_usd)/1e6 AS ingreso, SUM(v.contenido_fino) AS fino, SUM(v.contratos) AS contratos,
      (SELECT ROUND(100.0*(COUNT(*) FILTER (WHERE puntaje_nps>=9) - COUNT(*) FILTER (WHERE puntaje_nps<=6))/NULLIF(COUNT(*),0))
         FROM encuesta_cliente e WHERE e.id_cliente=c.id_cliente AND e.fecha > date($1, '-12 months')) AS nps
    FROM fact_ventas v JOIN cliente c USING (id_cliente)
    WHERE v.periodo > date($1, '-12 months') AND v.periodo <= $1 ${filtroAmbito(2, 3, 'v.')} ${filtroM}
    GROUP BY c.id_cliente ORDER BY 4 DESC LIMIT 10`, p);
  const precioVs = await consulta(`
    SELECT pi.fecha AS periodo, m.nombre AS mineral, m.codigo, pi.precio AS internacional,
      (SELECT SUM(v.ingreso_usd)/NULLIF(SUM(v.contenido_fino * CASE WHEN m.codigo='Ag' THEN ${ONZAS} ELSE 1 END),0)
         FROM fact_ventas v WHERE v.id_mineral=pi.id_mineral AND v.periodo=pi.fecha ${filtroAmbito(2, 3, 'v.')}) AS realizado
    FROM precio_internacional pi JOIN mineral m USING (id_mineral)
    WHERE pi.fecha > date($1, '-24 months') AND pi.fecha <= $1 AND ($4 IS NULL OR pi.id_mineral=$4)
    ORDER BY m.id_mineral, pi.fecha`, p);
  const tipoCliente = await consulta(`
    SELECT v.tipo_cliente AS tipo, SUM(v.ingreso_usd)/1e6 AS ingreso FROM fact_ventas v
    WHERE v.periodo > date($1, '-12 months') AND v.periodo <= $1 ${filtroAmbito(2, 3, 'v.')} ${filtroM} GROUP BY 1 ORDER BY 2 DESC`, p);
  const contratos = await consulta(`
    SELECT v.numero_contrato, v.fecha AS fecha, u.codigo AS unidad, m.nombre AS mineral, c.nombre AS cliente,
      c.pais_destino, v.contenido_fino, v.precio_realizado, v.monto_usd, v.es_intercompania
    FROM venta v JOIN unidad_minera u USING (id_unidad) JOIN mineral m USING (id_mineral)
    JOIN cliente c USING (id_cliente)
    WHERE date(v.fecha, 'start of month') = $1 ${filtroAmbito(2, 3, 'u.').replace('u.id_unidad', 'v.id_unidad')} ${filtroM}
    ORDER BY v.fecha DESC, v.monto_usd DESC`, p);
  res.json({ periodo, kpis, resumen, ingresosMineral, destinos, clientes, precioVs, tipoCliente, contratos });
});

/* ============================== Dashboard financiero ============================== */
rutas.get('/finanzas', requiereRol(...R.finanzas), async (req, res) => {
  const { periodo, ambito, paises, unidades } = await contexto(req);
  const kpis = await calcularKpis(periodo, ambito);
  const p = [periodo, paises, unidades];
  const cashCostUnidad = await consulta(`
    SELECT u.codigo AS unidad,
      SUM(f.monto_usd) FILTER (WHERE f.escenario='REAL') AS costo_real, SUM(f.monto_usd) FILTER (WHERE f.escenario='PRESUPUESTO') AS costo_ppto,
      (SELECT SUM(toneladas_tratadas) FILTER (WHERE escenario='REAL') FROM fact_produccion fp
         WHERE fp.id_unidad=u.id_unidad AND fp.periodo=$1 AND fp.id_mineral=(SELECT MIN(id_mineral) FROM unidad_mineral WHERE id_unidad=u.id_unidad)) AS t_real,
      (SELECT SUM(toneladas_tratadas) FILTER (WHERE escenario='PLAN') FROM fact_produccion fp
         WHERE fp.id_unidad=u.id_unidad AND fp.periodo=$1 AND fp.id_mineral=(SELECT MIN(id_mineral) FROM unidad_mineral WHERE id_unidad=u.id_unidad)) AS t_plan
    FROM fact_finanzas f JOIN unidad_minera u USING (id_unidad)
    WHERE f.periodo=$1 AND u.tipo_operacion='UNIDAD_MINERA' AND f.cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO') ${filtroAmbito(2, 3, 'f.')}
    GROUP BY u.id_unidad ORDER BY u.id_unidad`, p);
  const cuentas = await consulta(`
    SELECT cuenta, SUM(monto_usd) FILTER (WHERE escenario='REAL') AS real, SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO') AS ppto
    FROM fact_finanzas WHERE periodo=$1 ${filtroAmbito(2, 3)} GROUP BY 1`, p);
  const ebitda24 = await consulta(`
    SELECT periodo AS periodo,
      SUM(CASE WHEN cuenta='INGRESOS' THEN monto_usd WHEN cuenta='DEPRECIACION' THEN 0 ELSE -monto_usd END) FILTER (WHERE escenario='REAL')/1e6 AS real,
      SUM(CASE WHEN cuenta='INGRESOS' THEN monto_usd WHEN cuenta='DEPRECIACION' THEN 0 ELSE -monto_usd END) FILTER (WHERE escenario='PRESUPUESTO')/1e6 AS ppto,
      SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta='INGRESOS')/1e6 AS ingreso
    FROM fact_finanzas WHERE periodo > date($1, '-24 months') AND periodo <= $1 ${filtroAmbito(2, 3)} GROUP BY 1 ORDER BY 1`, p);
  const costosUnidad = await consulta(`
    SELECT u.codigo AS unidad, f.cuenta, SUM(f.monto_usd)/1e6 AS monto
    FROM fact_finanzas f JOIN unidad_minera u USING (id_unidad)
    WHERE f.periodo=$1 AND f.escenario='REAL' AND f.cuenta NOT IN ('INGRESOS','DEPRECIACION') ${filtroAmbito(2, 3, 'f.')}
    GROUP BY u.id_unidad, f.cuenta ORDER BY u.id_unidad`, p);
  const varianza = await consulta(`
    SELECT u.codigo AS unidad, u.nombre,
      SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta='INGRESOS')/1e6 AS ingreso_real,
      SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO' AND cuenta='INGRESOS')/1e6 AS ingreso_ppto,
      SUM(monto_usd) FILTER (WHERE escenario='REAL' AND cuenta NOT IN ('INGRESOS','DEPRECIACION'))/1e6 AS costo_real,
      SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO' AND cuenta NOT IN ('INGRESOS','DEPRECIACION'))/1e6 AS costo_ppto
    FROM fact_finanzas f JOIN unidad_minera u USING (id_unidad)
    WHERE f.periodo=$1 ${filtroAmbito(2, 3, 'f.')} GROUP BY u.id_unidad ORDER BY u.id_unidad`, p);
  res.json({ periodo, kpis, cashCostUnidad, cuentas, ebitda24, costosUnidad, varianza });
});

/* ============================= Dashboard de RRHH ============================= */
rutas.get('/rrhh', requiereRol(...R.rrhh), async (req, res) => {
  const { periodo, ambito, paises, unidades } = await contexto(req);
  const kpis = await calcularKpis(periodo, ambito);
  const p = [periodo, paises, unidades];
  const dotacion = await consulta(`
    SELECT u.codigo AS unidad, r.tipo_area, SUM(r.dotacion) AS dotacion
    FROM fact_rrhh r JOIN unidad_minera u USING (id_unidad)
    WHERE r.periodo=$1 ${filtroAmbito(2, 3, 'r.')} GROUP BY u.id_unidad, r.tipo_area ORDER BY u.id_unidad`, p);
  const frecuencia = await consulta(`
    SELECT r.periodo AS periodo, u.codigo AS unidad,
      SUM(r.accidentes_con_baja)*1e6/NULLIF(SUM(r.horas_hombre),0) AS indice
    FROM fact_rrhh r JOIN unidad_minera u USING (id_unidad)
    WHERE r.periodo > date($1, '-24 months') AND r.periodo <= $1 ${filtroAmbito(2, 3, 'r.')}
    GROUP BY 1, u.id_unidad ORDER BY u.id_unidad, 1`, p);
  const ausentismo = await consulta(`
    SELECT periodo AS periodo,
      SUM(ausentismo_pct*dotacion)/SUM(dotacion) AS ausentismo, SUM(rotacion_pct*dotacion)/SUM(dotacion) AS rotacion
    FROM fact_rrhh WHERE periodo > date($1, '-24 months') AND periodo <= $1 ${filtroAmbito(2, 3)} GROUP BY 1 ORDER BY 1`, p);
  const porUnidad = await consulta(`
    SELECT u.codigo AS unidad, SUM(r.dotacion) AS dotacion, SUM(r.horas_hombre) AS hh, SUM(r.horas_capacitacion)/SUM(r.dotacion) AS capacitacion_por_trabajador,
      SUM(r.accidentes_con_baja) AS accidentes,
      (SELECT SUM(toneladas_tratadas) FROM fact_produccion fp WHERE fp.id_unidad=u.id_unidad AND fp.periodo=$1 AND fp.escenario='REAL'
         AND fp.id_mineral=(SELECT MIN(id_mineral) FROM unidad_mineral WHERE id_unidad=u.id_unidad)) / NULLIF(SUM(r.horas_hombre),0) AS productividad
    FROM fact_rrhh r JOIN unidad_minera u USING (id_unidad)
    WHERE r.periodo=$1 ${filtroAmbito(2, 3, 'r.')} GROUP BY u.id_unidad ORDER BY u.id_unidad`, p);
  const detalle = await consulta(`
    SELECT u.codigo AS unidad, r.tipo_area, r.dotacion, r.horas_hombre, r.ausentismo_pct, r.rotacion_pct, r.accidentes_con_baja, r.horas_capacitacion
    FROM fact_rrhh r JOIN unidad_minera u USING (id_unidad)
    WHERE r.periodo=$1 ${filtroAmbito(2, 3, 'r.')} ORDER BY u.id_unidad, r.tipo_area`, p);
  res.json({ periodo, kpis, dotacion, frecuencia, ausentismo, porUnidad, detalle });
});

/* ============================ Dashboard de marketing ============================ */
rutas.get('/marketing', requiereRol(...R.marketing), async (req, res) => {
  const { periodo, ambito, paises } = await contexto(req);
  const kpis = await calcularKpis(periodo, ambito);
  const p = [periodo, paises];
  const [embudo] = await consulta(`
    SELECT SUM(prospectos) AS prospectos, SUM(reuniones) AS reuniones, SUM(ofertas) AS ofertas, SUM(contratos_cerrados) AS contratos,
           SUM(ingreso_atribuido_usd) AS ingreso
    FROM fact_marketing WHERE periodo > date($1, '-12 months') AND periodo <= $1 AND codigo_iso IN (SELECT value FROM json_each($2))`, p);
  const campanias = await consulta(`
    SELECT c.id_campania, c.nombre, c.canal, c.codigo_iso, c.mercado_objetivo, c.fecha_inicio AS inicio,
      c.presupuesto_usd, c.gasto_usd, COALESCE(SUM(r.ingreso_atribuido_usd),0) AS ingreso, COALESCE(SUM(r.contratos_cerrados),0) AS contratos,
      COALESCE(SUM(r.prospectos),0) AS prospectos, COALESCE(SUM(r.ingreso_atribuido_usd),0)/NULLIF(c.gasto_usd,0) AS roi
    FROM campania_marketing c LEFT JOIN resultado_marketing r USING (id_campania)
    WHERE c.fecha_inicio > date($1, '-18 months') AND c.fecha_inicio <= $1 AND c.codigo_iso IN (SELECT value FROM json_each($2))
    GROUP BY c.id_campania ORDER BY c.fecha_inicio DESC`, p);
  const nps = await consulta(`
    SELECT strftime('%Y', fecha) || '-T' || ((CAST(strftime('%m', fecha) AS INTEGER) + 2) / 3) AS trimestre,
      ROUND(100.0*(COUNT(*) FILTER (WHERE puntaje_nps>=9) - COUNT(*) FILTER (WHERE puntaje_nps<=6))/COUNT(*),1) AS nps,
      COUNT(*) AS respuestas
    FROM encuesta_cliente WHERE fecha <= date($1, '+1 month') GROUP BY 1 ORDER BY 1`, [periodo]);
  const canal = await consulta(`
    SELECT canal, SUM(gasto_usd) AS gasto FROM campania_marketing
    WHERE fecha_inicio > date($1, '-12 months') AND fecha_inicio <= $1 AND codigo_iso IN (SELECT value FROM json_each($2)) GROUP BY 1 ORDER BY 2 DESC`, p);
  const participacion = await consulta(`
    SELECT pm.pais_destino, SUM(pm.ventas_titan_t) AS ventas, SUM(pm.importaciones_t) AS importaciones,
      100.0*SUM(pm.ventas_titan_t)/NULLIF(SUM(pm.importaciones_t),0) AS participacion
    FROM participacion_mercado pm
    WHERE pm.anio = CAST(strftime('%Y', $1) AS INTEGER) - 1 GROUP BY 1 ORDER BY 4 DESC`, [periodo]);
  res.json({ periodo, kpis, embudo, campanias, nps, canal, participacion });
});

/* ============================ Dashboard de mercados ============================ */
rutas.get('/mercados', requiereRol(...R.mercados), async (req, res) => {
  const periodo = await periodoDe(req);
  const precios = await consulta(`
    SELECT pi.fecha AS periodo, m.codigo, m.nombre AS mineral, m.color, pi.precio
    FROM precio_internacional pi JOIN mineral m USING (id_mineral)
    WHERE pi.fecha > date($1, '-36 months') AND pi.fecha <= $1 ORDER BY m.id_mineral, pi.fecha`, [periodo]);
  const participacion = await consulta(`
    SELECT pm.pais_destino, m.nombre AS mineral, pm.importaciones_t, pm.ventas_titan_t,
      100.0*pm.ventas_titan_t/NULLIF(pm.importaciones_t,0) AS participacion
    FROM participacion_mercado pm JOIN mineral m USING (id_mineral)
    WHERE pm.anio = CAST(strftime('%Y', $1) AS INTEGER) - 1 ORDER BY pm.importaciones_t DESC`, [periodo]);
  const macro = await consulta(`
    SELECT codigo_iso, pais_nombre, anio, indicador, valor FROM indicador_macro
    WHERE anio >= CAST(strftime('%Y', $1) AS INTEGER) - 3 ORDER BY pais_nombre, indicador, anio`, [periodo]);
  const demanda = [];
  for (const m of ['Zn', 'Pb', 'Cu']) {
    const pr = await pronostico('DEMANDA', m);
    const historia = await consulta(`
      SELECT v.periodo AS periodo, SUM(v.contenido_fino) AS valor FROM fact_ventas v
      JOIN mineral mi USING (id_mineral) WHERE mi.codigo=$2 AND v.periodo > date($1, '-18 months') AND v.periodo <= $1
      GROUP BY 1 ORDER BY 1`, [periodo, m]);
    const [modelo] = await consulta(`SELECT estado, mape, version FROM modelo_predictivo WHERE variable_objetivo='DEMANDA' AND alcance=$1 ORDER BY version DESC LIMIT 1`, [m]);
    demanda.push({ mineral: m, historia, pronostico: pr, ultimoModelo: modelo || null });
  }
  res.json({ periodo, precios, participacion, macro, demanda });
});

/* ===================== Tendencias internacionales (CU10) ===================== */
rutas.get('/tendencias', requiereRol(...R.mercados), async (req, res) => {
  const codigo = ['Zn', 'Pb', 'Ag', 'Cu', 'Sn'].includes(req.query.mineral) ? req.query.mineral : 'Cu';
  const historia = await consulta(`
    SELECT pi.fecha AS periodo, pi.precio, pi.fuente,
      AVG(pi.precio) OVER (ORDER BY pi.fecha ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS media_3,
      AVG(pi.precio) OVER (ORDER BY pi.fecha ROWS BETWEEN 11 PRECEDING AND CURRENT ROW) AS media_12
    FROM precio_internacional pi JOIN mineral m USING (id_mineral) WHERE m.codigo=$1 ORDER BY pi.fecha`, [codigo]);
  const [mineral] = await consulta('SELECT * FROM mineral WHERE codigo=$1', [codigo]);
  const pib = await consulta(`
    SELECT pais_nombre, anio, valor FROM indicador_macro WHERE indicador='Crecimiento del PIB (%)'
      AND codigo_iso IN ('CHN','KOR','JPN','IND','DEU','USA') ORDER BY pais_nombre, anio`);
  res.json({ mineral, historia, pronostico: await pronostico('PRECIO', codigo), pib });
});


/* ===================== Ranking de rentabilidad por unidad ===================== */
rutas.get('/rentabilidad', requiereRol(...R.rentabilidad), async (req, res) => {
  const { periodo, paises, unidades } = await contexto(req);
  const filas = await consulta(`
    SELECT u.id_unidad, u.codigo AS unidad, u.nombre,
      COALESCE(SUM(f.monto_usd) FILTER (WHERE f.escenario='REAL' AND f.cuenta='INGRESOS'),0) AS ingresos,
      COALESCE(SUM(f.monto_usd) FILTER (WHERE f.escenario='REAL' AND f.cuenta NOT IN ('INGRESOS','DEPRECIACION')),0) AS costos,
      COALESCE(SUM(f.monto_usd) FILTER (WHERE f.escenario='REAL' AND f.cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO')),0) AS costos_operativos,
      (SELECT SUM(fp.toneladas_tratadas) FROM fact_produccion fp
        WHERE fp.id_unidad=u.id_unidad AND fp.periodo=$1 AND fp.escenario='REAL') AS toneladas
    FROM unidad_minera u LEFT JOIN fact_finanzas f ON f.id_unidad=u.id_unidad AND f.periodo=$1
    WHERE u.tipo_operacion='UNIDAD_MINERA' ${filtroAmbito(2, 3, 'u.')}
    GROUP BY u.id_unidad ORDER BY u.codigo`, [periodo, paises, unidades]);
  const ranking = filas.filter((f) => f.ingresos > 0).map((f) => {
    const ebitda = f.ingresos - f.costos;
    return { ...f, ebitda, margen: f.ingresos ? ebitda / f.ingresos * 100 : null,
      cash_cost: f.toneladas ? f.costos_operativos / f.toneladas : null };
  }).sort((a, b) => (b.margen ?? -Infinity) - (a.margen ?? -Infinity))
    .map((f, i) => ({ posicion: i + 1, ...f }));
  res.json({ periodo, ranking });
});

/* ===================== Base del simulador de escenarios (CU22) ===================== */
rutas.get('/simulador-base', requiereRol(...R.simulador), async (req, res) => {
  const periodo = await periodoDe(req);
  const [base] = await consulta(`
    SELECT SUM(monto_usd) FILTER (WHERE cuenta='INGRESOS') AS ingresos,
           SUM(monto_usd) FILTER (WHERE cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO')) AS costos_operativos,
           SUM(monto_usd) FILTER (WHERE cuenta='TRANSPORTE_REALIZACION') AS transporte,
           SUM(monto_usd) FILTER (WHERE cuenta='REGALIAS') AS regalias
    FROM fact_finanzas WHERE escenario='REAL' AND periodo > date($1, '-12 months') AND periodo <= $1
      AND codigo_iso IN (SELECT value FROM json_each($2))`, [periodo, req.ambito.paises]);
  base.ebitda = base.ingresos - base.costos_operativos - base.transporte - base.regalias;
  const escenarios = await consulta(`
    SELECT e.*, u.nombre AS autor FROM escenario_simulacion e JOIN usuario u USING (id_usuario)
    ORDER BY e.fecha DESC LIMIT 10`);
  res.json({ periodo, base, escenarios });
});

module.exports = rutas;
