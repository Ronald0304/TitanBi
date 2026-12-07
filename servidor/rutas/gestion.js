/**
 * rutas/gestion.js
 * -----------------------------------------------------------------------------
 * Operaciones de gestión (escritura) y consultas de soporte:
 *
 *   Gerente de unidad (datos compartidos para decidir):
 *     POST  /api/gestion/unidad/produccion      registrar el parte diario de producción
 *     GET   /api/gestion/unidad/produccion      últimos registros de su unidad
 *     GET   /api/gestion/notas                  novedades compartidas
 *     POST  /api/gestion/notas                  publicar una novedad para la gerencia
 *     PATCH /api/gestion/notas/:id/leida        la gerencia marca la novedad como leída
 *   Analista BI:
 *     GET/PUT /api/gestion/kpis                 catálogo de KPIs y metas (CU12)
 *     GET     /api/gestion/kpis/valores         semáforo de todos los KPIs
 *     GET/PUT /api/gestion/plan                 plan de producción (RF21)
 *     GET/PATCH /api/gestion/alertas            alertas (CU13)
 *     GET/POST  /api/gestion/modelos            modelos predictivos (CU20, CU21)
 *     GET     /api/gestion/reportes/:modulo     reportes por módulo y período (CU14)
 *   Alta Gerencia / CFO:
 *     POST /api/gestion/escenarios/simular      simulador de escenarios (CU22)
 *   Administrador:
 *     GET/POST/PUT /api/gestion/usuarios        usuarios y permisos (CU16)
 *     GET/POST     /api/gestion/cargas          actualización de datos (CU01)
 *     GET          /api/gestion/auditoria       auditoría (RF19)
 *   Todos:
 *     POST /api/gestion/exportaciones           registra en auditoría cada exportación (RF17, RF19)
 * -----------------------------------------------------------------------------
 */
'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { consulta } = require('../configuracion/baseDatos');
const { requiereRol, ambitoFiltrado } = require('../middleware/autenticacion');
const { registrarAuditoria } = require('../middleware/auditoria');
const { calcularKpis, ultimoPeriodoCerrado, parametrosAmbito, filtroAmbito } = require('../servicios/indicadores');
const { DEFINICIONES, entrenarModelo } = require('../servicios/motorPredictivo');
const { ejecutarActualizacion } = require('../servicios/actualizadorDatos');
const { refrescarDataMart } = require('../servicios/dataMart');

const rutas = express.Router();

/** Error con código HTTP para el manejador central. */
const fallo = (estado, mensaje) => Object.assign(new Error(mensaje), { estado });

/* =================== Registro de producción del gerente de unidad =================== */

rutas.post('/unidad/produccion', requiereRol('GERENTE_UNIDAD'), async (req, res) => {
  const idUnidad = req.usuario.id_unidad;
  const { fecha, id_mineral, toneladas_tratadas, ley_pct, recuperacion_pct, toneladas_extraidas } = req.body || {};
  // RN06: se rechaza todo registro sin unidad, mineral, fecha o valores válidos.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw fallo(400, 'La fecha no es válida.');
  if (new Date(fecha) > new Date()) throw fallo(400, 'No se puede registrar producción de una fecha futura.');
  const cierre = await ultimoPeriodoCerrado();
  // RN05: los períodos cerrados no se modifican.
  if (fecha.slice(0, 7) <= cierre.slice(0, 7)) throw fallo(400, `El período ${fecha.slice(0, 7)} ya está cerrado (RN05). Solo se registra el mes en curso.`);
  const [mineral] = await consulta('SELECT 1 FROM unidad_mineral WHERE id_unidad=$1 AND id_mineral=$2', [idUnidad, id_mineral]);
  if (!mineral) throw fallo(400, 'Ese mineral no se explota en su unidad.');
  const tt = Number(toneladas_tratadas);
  const ley = Number(ley_pct) / 100;
  const rec = Number(recuperacion_pct) / 100;
  if (!(tt > 0 && tt < 200000)) throw fallo(400, 'Las toneladas tratadas están fuera de rango.');
  if (!(ley > 0 && ley < 0.5)) throw fallo(400, 'La ley debe estar entre 0 y 50 %.');
  if (!(rec > 0 && rec <= 1)) throw fallo(400, 'La recuperación debe estar entre 0 y 100 %.');
  const fino = tt * ley * rec;   // RN07
  const [planta] = await consulta(`SELECT id_area FROM area_operativa WHERE id_unidad=$1 AND tipo='PLANTA_CONCENTRADORA'`, [idUnidad]);
  await consulta(`
    INSERT INTO produccion (id_area,id_mineral,fecha,toneladas_tratadas,ley,recuperacion,contenido_fino,origen)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'REGISTRO_MANUAL')
    ON CONFLICT (id_area,id_mineral,fecha) DO UPDATE SET toneladas_tratadas=EXCLUDED.toneladas_tratadas, ley=EXCLUDED.ley,
      recuperacion=EXCLUDED.recuperacion, contenido_fino=EXCLUDED.contenido_fino, origen='REGISTRO_MANUAL'`,
  [planta.id_area, id_mineral, fecha, tt, ley, rec, fino]);
  if (Number(toneladas_extraidas) > 0) {
    const [mina] = await consulta(`SELECT id_area FROM area_operativa WHERE id_unidad=$1 AND tipo='MINA'`, [idUnidad]);
    const [principal] = await consulta('SELECT MIN(id_mineral) AS id FROM unidad_mineral WHERE id_unidad=$1', [idUnidad]);
    await consulta(`
      INSERT INTO produccion (id_area,id_mineral,fecha,toneladas_extraidas,origen) VALUES ($1,$2,$3,$4,'REGISTRO_MANUAL')
      ON CONFLICT (id_area,id_mineral,fecha) DO UPDATE SET toneladas_extraidas=EXCLUDED.toneladas_extraidas, origen='REGISTRO_MANUAL'`,
    [mina.id_area, principal.id, fecha, Number(toneladas_extraidas)]);
  }
  await refrescarDataMart();
  await registrarAuditoria(req, 'REGISTRO_PRODUCCION', `${req.usuario.codigo_unidad} ${fecha} mineral ${id_mineral}: ${tt} t, fino ${fino.toFixed(2)} t`);
  res.json({ ok: true, contenido_fino: fino });
});

rutas.get('/unidad/produccion', requiereRol('GERENTE_UNIDAD'), async (req, res) => {
  res.json(await consulta(`
    SELECT pr.fecha AS fecha, m.nombre AS mineral, a.tipo, pr.toneladas_extraidas, pr.toneladas_tratadas,
           ROUND(pr.ley*100,4) AS ley_pct, ROUND(pr.recuperacion*100,2) AS recuperacion_pct, pr.contenido_fino, pr.origen
    FROM produccion pr JOIN area_operativa a USING (id_area) JOIN mineral m USING (id_mineral)
    WHERE a.id_unidad=$1 AND pr.fecha > date((SELECT MAX(fecha) FROM produccion), '-10 days')
    ORDER BY pr.fecha DESC, a.tipo, m.id_mineral`, [req.usuario.id_unidad]));
});

/* ============================ Novedades compartidas ============================ */

rutas.get('/notas', async (req, res) => {
  const soloUnidad = req.usuario.tipo === 'GERENTE_UNIDAD' ? req.usuario.id_unidad : null;
  res.json(await consulta(`
    SELECT n.*, strftime('%Y-%m-%d %H:%M', n.fecha_hora) AS fecha, u.codigo AS unidad, u.nombre AS nombre_unidad,
           us.nombre AS autor, us.cargo
    FROM nota_gerencial n JOIN usuario us USING (id_usuario)
    LEFT JOIN unidad_minera u ON u.id_unidad = n.id_unidad
    WHERE ($1 IS NULL OR n.id_unidad = $1) ORDER BY n.fecha_hora DESC LIMIT 60`, [soloUnidad]));
});

rutas.post('/notas', requiereRol('GERENTE_UNIDAD', 'GERENTE_OPERACIONES'), async (req, res) => {
  const { categoria, impacto, titulo, mensaje, impacto_usd } = req.body || {};
  if (!titulo || !mensaje) throw fallo(400, 'El título y el mensaje son obligatorios.');
  const [nota] = await consulta(`
    INSERT INTO nota_gerencial (id_usuario, id_unidad, categoria, impacto, titulo, mensaje, impacto_usd)
    VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id_nota`,
  [req.usuario.id_usuario, req.usuario.id_unidad, categoria, impacto, titulo.slice(0, 120), mensaje, impacto_usd || null]);
  await registrarAuditoria(req, 'NOTA_PUBLICADA', titulo);
  res.json(nota);
});

rutas.patch('/notas/:id/leida', requiereRol('ALTA_GERENCIA', 'GERENTE_OPERACIONES'), async (req, res) => {
  await consulta('UPDATE nota_gerencial SET leida_por_gerencia = 1 WHERE id_nota=$1', [req.params.id]);
  res.json({ ok: true });
});

/* ================================ KPIs y metas ================================ */

rutas.get('/kpis', async (req, res) => {
  res.json(await consulta(`SELECT k.*, u.nombre AS responsable FROM kpi k LEFT JOIN usuario u ON u.id_usuario=k.id_analista ORDER BY k.id_kpi`));
});

rutas.get('/kpis/valores', async (req, res) => {
  const periodo = /^\d{4}-\d{2}-01$/.test(req.query.periodo || '') ? req.query.periodo : await ultimoPeriodoCerrado();
  const kpis = await calcularKpis(periodo, ambitoFiltrado(req));
  delete kpis._extra;
  res.json({ periodo, kpis: Object.values(kpis) });
});

rutas.put('/kpis/:id', requiereRol('ANALISTA_BI'), async (req, res) => {
  const { meta, umbral_rojo, formula } = req.body || {};
  if (!(Number(meta) > 0) || !(Number(umbral_rojo) > 0)) throw fallo(400, 'La meta y el umbral deben ser números positivos.');
  const [antes] = await consulta('SELECT codigo, meta, umbral_rojo FROM kpi WHERE id_kpi=$1', [req.params.id]);
  await consulta('UPDATE kpi SET meta=$2, umbral_rojo=$3, formula=COALESCE($4, formula) WHERE id_kpi=$1',
    [req.params.id, meta, umbral_rojo, formula || null]);
  await registrarAuditoria(req, 'KPI_MODIFICADO', `${antes.codigo}: meta ${antes.meta} → ${meta}; umbral ${antes.umbral_rojo} → ${umbral_rojo}`);
  res.json({ ok: true });
});

/* ============================== Plan de producción ============================== */

rutas.get('/plan', async (req, res) => {
  const { paises, unidades } = (() => { const a = ambitoFiltrado(req); return { paises: a.paises, unidades: a.unidades }; })();
  const anio = Number(req.query.anio) || new Date().getFullYear();
  const cierre = await ultimoPeriodoCerrado();
  res.json({ cierre, anio, filas: await consulta(`
    SELECT pl.id_plan, pl.periodo AS periodo, u.codigo AS unidad, a.tipo AS area, m.nombre AS mineral,
           pl.toneladas_plan, pl.contenido_fino_plan, pl.periodo <= $4 AS cerrado
    FROM plan_produccion pl JOIN area_operativa a USING (id_area)
    JOIN unidad_minera u USING (id_unidad) JOIN mineral m USING (id_mineral)
    WHERE CAST(strftime('%Y', pl.periodo) AS INTEGER) = $3 AND u.codigo_iso IN (SELECT value FROM json_each($1)) AND ($2 IS NULL OR u.id_unidad IN (SELECT value FROM json_each($2)))
    ORDER BY u.id_unidad, a.tipo, m.id_mineral, pl.periodo`, [paises, unidades && unidades.length ? unidades : null, anio, cierre]) });
});

rutas.put('/plan/:id', requiereRol('ANALISTA_BI'), async (req, res) => {
  const [plan] = await consulta('SELECT * FROM plan_produccion WHERE id_plan=$1', [req.params.id]);
  if (!plan) throw fallo(404, 'Registro de plan no encontrado.');
  if (plan.periodo <= await ultimoPeriodoCerrado()) throw fallo(400, 'El período está cerrado (RN05): el plan ya no se puede modificar.');
  const toneladas = Number(req.body.toneladas_plan);
  const fino = Number(req.body.contenido_fino_plan);
  if (!(toneladas >= 0) || !(fino >= 0)) throw fallo(400, 'Valores inválidos.');
  await consulta('UPDATE plan_produccion SET toneladas_plan=$2, contenido_fino_plan=$3 WHERE id_plan=$1', [req.params.id, toneladas, fino]);
  await refrescarDataMart();
  await registrarAuditoria(req, 'PLAN_MODIFICADO', `Plan ${req.params.id} (${plan.periodo}): ${plan.contenido_fino_plan} → ${fino} t fino`);
  res.json({ ok: true });
});

/* ================================== Alertas ================================== */

rutas.get('/alertas', async (req, res) => {
  const unidad = req.usuario.tipo === 'GERENTE_UNIDAD' ? req.usuario.id_unidad : null;
  res.json(await consulta(`
    SELECT a.id_alerta, a.estado, strftime('%Y-%m-%d %H:%M', a.fecha_hora) AS fecha, a.valor_detectado, a.detalle,
           k.codigo, k.nombre AS kpi, k.area, k.unidad AS unidad_medida, k.meta, us.nombre AS responsable, un.codigo AS unidad
    FROM alerta a JOIN kpi k USING (id_kpi)
    LEFT JOIN usuario us ON us.id_usuario=a.id_usuario LEFT JOIN unidad_minera un ON un.id_unidad=a.id_unidad
    WHERE ($1 IS NULL OR a.id_unidad=$1) ORDER BY a.fecha_hora DESC LIMIT 200`, [unidad]));
});

rutas.patch('/alertas/:id', async (req, res) => {
  const estado = req.body.estado;
  if (!['PENDIENTE', 'NOTIFICADA', 'ESCALADA', 'ATENDIDA'].includes(estado)) throw fallo(400, 'Estado no válido.');
  await consulta('UPDATE alerta SET estado=$2 WHERE id_alerta=$1', [req.params.id, estado]);
  await registrarAuditoria(req, 'ALERTA_' + estado, `Alerta ${req.params.id}`);
  res.json({ ok: true });
});

/* ========================== Modelos predictivos (IA) ========================== */

rutas.get('/modelos', requiereRol('ANALISTA_BI', 'ANALISTA_MERCADOS', 'ALTA_GERENCIA'), async (req, res) => {
  res.json({
    definiciones: DEFINICIONES.map((d) => ({ variable: d.variable, alcance: d.alcance, nombre: d.nombre })),
    modelos: await consulta(`SELECT id_modelo, nombre, variable_objetivo, alcance, algoritmo, version, meses_historia, mape, umbral_mape, estado,
                                    strftime('%Y-%m-%d %H:%M', fecha_entrenamiento) AS entrenado
                             FROM modelo_predictivo ORDER BY variable_objetivo, alcance, version DESC`)
  });
});

rutas.get('/modelos/:id/serie', requiereRol('ANALISTA_BI', 'ANALISTA_MERCADOS', 'ALTA_GERENCIA'), async (req, res) => {
  const [modelo] = await consulta('SELECT * FROM modelo_predictivo WHERE id_modelo=$1', [req.params.id]);
  if (!modelo) throw fallo(404, 'Modelo no encontrado.');
  const definicion = DEFINICIONES.find((d) => d.variable === modelo.variable_objetivo && d.alcance === modelo.alcance);
  const limite = new Date(); limite.setUTCDate(1);
  const historia = definicion ? await consulta(definicion.sql, [limite.toISOString().slice(0, 10)]) : [];
  // Si el modelo fue rechazado, se muestra el pronóstico del último publicado (RN16).
  const [vigente] = await consulta(`SELECT id_modelo FROM modelo_predictivo WHERE variable_objetivo=$1 AND alcance=$2 AND estado='PUBLICADO'
                                    ORDER BY version DESC LIMIT 1`, [modelo.variable_objetivo, modelo.alcance]);
  const puntos = await consulta(`SELECT periodo AS periodo, valor_estimado, limite_inferior_80, limite_superior_80,
                                        limite_inferior_95, limite_superior_95 FROM pronostico WHERE id_modelo=$1 ORDER BY periodo`,
  [modelo.estado === 'PUBLICADO' || modelo.estado === 'RETIRADO' ? modelo.id_modelo : (vigente ? vigente.id_modelo : 0)]);
  res.json({ modelo, unidadMedida: definicion ? definicion.unidadMedida : '', historia: historia.map((h) => ({ periodo: h.periodo, valor: Number(h.valor) })), puntos });
});

rutas.post('/modelos/entrenar', requiereRol('ANALISTA_BI'), async (req, res) => {
  const { variable, alcance } = req.body || {};
  const elegidos = DEFINICIONES.filter((d) => (!variable || d.variable === variable) && (!alcance || d.alcance === alcance));
  if (!elegidos.length) throw fallo(400, 'No existe un modelo con esa variable y alcance.');
  const limite = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString().slice(0, 10);
  const resultados = [];
  for (const d of elegidos) resultados.push(await entrenarModelo(d, limite));
  await registrarAuditoria(req, 'MODELOS_ENTRENADOS', resultados.map((r) => `${r.nombre}: ${r.estado} (MAPE ${r.mape ?? '-'})`).join('; '));
  res.json(resultados);
});

/* ========================= Simulador de escenarios ========================= */

rutas.post('/escenarios/simular', requiereRol('ALTA_GERENCIA', 'GERENTE_FINANCIERO'), async (req, res) => {
  const v = (k) => Math.max(-60, Math.min(60, Number(req.body[k]) || 0)) / 100;
  const dp = v('var_precio_pct'); const dtc = v('var_tc_pct'); const dq = v('var_produccion_pct'); const dc = v('var_costos_pct');
  const periodo = await ultimoPeriodoCerrado();
  const [b] = await consulta(`
    SELECT SUM(monto_usd) FILTER (WHERE cuenta='INGRESOS') AS i,
           SUM(monto_usd) FILTER (WHERE cuenta IN ('COSTO_MINA','COSTO_PLANTA','COSTO_ADMINISTRATIVO')) AS c,
           SUM(monto_usd) FILTER (WHERE cuenta='TRANSPORTE_REALIZACION') AS t, SUM(monto_usd) FILTER (WHERE cuenta='REGALIAS') AS r
    FROM fact_finanzas WHERE escenario='REAL' AND periodo > date($1, '-12 months') AND periodo <= $1`, [periodo]);
  // Supuestos del modelo de sensibilidad:
  //  - 60 % de los costos operativos es variable con la producción.
  //  - 65 % de los costos se paga en moneda local: si el tipo de cambio sube, su valor en USD baja.
  const ingreso = b.i * (1 + dp) * (1 + dq);
  const costos = b.c * (1 + dc) * (0.4 + 0.6 * (1 + dq)) * (0.65 / (1 + dtc) + 0.35);
  const transporte = b.t * (1 + dq);
  const regalias = b.r * (ingreso / b.i);
  const ebitdaBase = b.i - b.c - b.t - b.r;
  const ebitda = ingreso - costos - transporte - regalias;
  const resultado = {
    base: { ingreso: b.i, costos: b.c, transporte: b.t, regalias: b.r, ebitda: ebitdaBase },
    escenario: { ingreso, costos, transporte, regalias, ebitda },
    variacion: { ingreso: ingreso / b.i - 1, ebitda: ebitda / ebitdaBase - 1, margen_base: ebitdaBase / b.i, margen: ebitda / ingreso }
  };
  if (req.body.guardar) {
    await consulta(`INSERT INTO escenario_simulacion (id_usuario, nombre, var_precio_pct, var_tc_pct, var_produccion_pct, var_costos_pct,
                      ingreso_base_usd, ebitda_base_usd, ingreso_resultante_usd, ebitda_resultante_usd) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [req.usuario.id_usuario, (req.body.nombre || 'Escenario sin nombre').slice(0, 80), dp * 100, dtc * 100, dq * 100, dc * 100, b.i, ebitdaBase, ingreso, ebitda]);
    await registrarAuditoria(req, 'ESCENARIO_GUARDADO', req.body.nombre || '');
  }
  res.json(resultado);
});

/* ================================== Reportes ================================== */

const REPORTES = {
  produccion: {
    titulo: 'Producción por unidad, área y mineral',
    sql: `SELECT u.codigo AS unidad, f.tipo_area AS area, m.nombre AS mineral,
            ROUND(SUM(f.toneladas_extraidas) FILTER (WHERE escenario='REAL')) AS t_extraidas,
            ROUND(SUM(f.toneladas_tratadas) FILTER (WHERE escenario='REAL')) AS t_tratadas,
            ROUND(SUM(f.contenido_fino) FILTER (WHERE escenario='REAL'),1) AS fino_real,
            ROUND(SUM(f.contenido_fino) FILTER (WHERE escenario='PLAN'),1) AS fino_plan,
            ROUND(100*SUM(f.contenido_fino) FILTER (WHERE escenario='REAL')/NULLIF(SUM(f.contenido_fino) FILTER (WHERE escenario='PLAN'),0),1) AS cumplimiento_pct
          FROM fact_produccion f JOIN unidad_minera u USING (id_unidad) JOIN mineral m USING (id_mineral)
          WHERE f.periodo=$1 ${filtroAmbito(2, 3, 'f.')} GROUP BY u.id_unidad, f.tipo_area, m.id_mineral ORDER BY u.id_unidad, 2, m.id_mineral`
  },
  ventas: {
    titulo: 'Ventas por unidad, mineral y cliente',
    sql: `SELECT u.codigo AS unidad, m.nombre AS mineral, c.nombre AS cliente, v.pais_destino, v.contratos,
            ROUND(v.contenido_fino,1) AS fino_t, ROUND(v.precio_realizado_medio,2) AS precio_realizado, ROUND(v.ingreso_usd) AS ingreso_usd
          FROM fact_ventas v JOIN unidad_minera u USING (id_unidad) JOIN mineral m USING (id_mineral)
          JOIN cliente c USING (id_cliente) WHERE v.periodo=$1 ${filtroAmbito(2, 3, 'v.')} ORDER BY ingreso_usd DESC`
  },
  finanzas: {
    titulo: 'Real vs. presupuesto por unidad y cuenta (USD)',
    sql: `SELECT u.codigo AS unidad, f.cuenta, ROUND(SUM(monto_usd) FILTER (WHERE escenario='REAL')) AS real_usd,
            ROUND(SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO')) AS presupuesto_usd,
            ROUND(100*(SUM(monto_usd) FILTER (WHERE escenario='REAL')/NULLIF(SUM(monto_usd) FILTER (WHERE escenario='PRESUPUESTO'),0)-1),1) AS variacion_pct
          FROM fact_finanzas f JOIN unidad_minera u USING (id_unidad)
          WHERE f.periodo=$1 ${filtroAmbito(2, 3, 'f.')} GROUP BY u.id_unidad, f.cuenta ORDER BY u.id_unidad, f.cuenta`
  },
  rrhh: {
    titulo: 'Indicadores de personal por área (agregados, RN15)',
    sql: `SELECT u.codigo AS unidad, r.tipo_area AS area, r.dotacion, ROUND(r.horas_hombre) AS horas_hombre, r.ausentismo_pct, r.rotacion_pct,
            r.accidentes_con_baja, ROUND(r.accidentes_con_baja*1e6/NULLIF(r.horas_hombre,0),2) AS indice_frecuencia, r.horas_capacitacion
          FROM fact_rrhh r JOIN unidad_minera u USING (id_unidad)
          WHERE r.periodo=$1 ${filtroAmbito(2, 3, 'r.')} ORDER BY u.id_unidad, r.tipo_area`
  },
  marketing: {
    titulo: 'Resultados de campañas del mes',
    sql: `SELECT campania, canal, codigo_iso AS pais, prospectos, reuniones, ofertas, contratos_cerrados, ROUND(ingreso_atribuido_usd) AS ingreso_atribuido_usd
          FROM fact_marketing WHERE periodo=$1 AND codigo_iso IN (SELECT value FROM json_each($2)) AND ($3 IS NULL OR $3 IS NOT NULL) ORDER BY ingreso_atribuido_usd DESC`
  },
  kpis: { titulo: 'Semáforo de KPIs corporativos', especial: true }
};

rutas.get('/reportes/:modulo', async (req, res) => {
  const def = REPORTES[req.params.modulo];
  if (!def) throw fallo(404, 'Módulo de reporte no encontrado.');
  const periodo = /^\d{4}-\d{2}-01$/.test(req.query.periodo || '') ? req.query.periodo : await ultimoPeriodoCerrado();
  const ambito = ambitoFiltrado(req);
  let filas;
  if (def.especial) {
    const kpis = await calcularKpis(periodo, ambito);
    delete kpis._extra;
    filas = Object.values(kpis).map((k) => ({ codigo: k.codigo, kpi: k.nombre, area: k.area, valor: k.valor === null ? null : Math.round(k.valor * 100) / 100,
      meta: Math.round(k.meta * 100) / 100, unidad: k.unidad, semaforo: k.semaforo.texto }));
  } else {
    filas = await consulta(def.sql, [periodo, ...parametrosAmbito(ambito)]);
  }
  await registrarAuditoria(req, 'REPORTE_GENERADO', `${def.titulo} · ${periodo.slice(0, 7)}`);
  res.json({ titulo: def.titulo, periodo, filas });
});

rutas.post('/exportaciones', async (req, res) => {
  await registrarAuditoria(req, 'EXPORTACION', `${req.body.formato || ''} · ${req.body.titulo || ''}`.slice(0, 300));
  res.json({ ok: true });
});

/* ============================ Usuarios y permisos ============================ */

const TIPOS = ['ALTA_GERENCIA', 'GERENTE_OPERACIONES', 'GERENTE_UNIDAD', 'GERENTE_COMERCIAL', 'GERENTE_FINANCIERO', 'GERENTE_RRHH',
  'GERENTE_MARKETING', 'ANALISTA_MERCADOS', 'ANALISTA_BI', 'ADMINISTRADOR'];

rutas.get('/usuarios', requiereRol('ADMINISTRADOR'), async (req, res) => {
  const filas = await consulta(`
    SELECT u.id_usuario, u.nombre, u.correo, u.tipo, u.cargo, u.id_unidad, un.codigo AS unidad, u.activo,
           strftime('%Y-%m-%d %H:%M', u.ultimo_acceso) AS ultimo_acceso,
           (SELECT json_group_array(codigo_iso ORDER BY codigo_iso) FROM usuario_pais up WHERE up.id_usuario=u.id_usuario) AS paises
    FROM usuario u LEFT JOIN unidad_minera un USING (id_unidad) ORDER BY u.id_usuario`);
  // SQLite: la lista de países llega como texto JSON y «activo» como 1/0.
  res.json(filas.map((u) => ({ ...u, paises: JSON.parse(u.paises), activo: Boolean(u.activo) })));
});

async function guardarPaises(idUsuario, paises) {
  await consulta('DELETE FROM usuario_pais WHERE id_usuario=$1', [idUsuario]);
  for (const iso of paises) await consulta('INSERT OR IGNORE INTO usuario_pais (id_usuario, codigo_iso) VALUES ($1,$2)', [idUsuario, iso]);
}

function validarUsuario(b, nuevo) {
  if (!b.nombre || !b.correo || !b.cargo) throw fallo(400, 'Nombre, correo y cargo son obligatorios.');
  if (!TIPOS.includes(b.tipo)) throw fallo(400, 'Rol no válido.');
  if (b.tipo === 'GERENTE_UNIDAD' && !b.id_unidad) throw fallo(400, 'Un gerente de unidad debe tener una unidad asignada (RN04).');
  if (nuevo && (!b.clave || b.clave.length < 8)) throw fallo(400, 'La contraseña debe tener al menos 8 caracteres.');
  if (!Array.isArray(b.paises) || !b.paises.length) throw fallo(400, 'Asigne al menos un país.');
}

rutas.post('/usuarios', requiereRol('ADMINISTRADOR'), async (req, res) => {
  const b = req.body || {};
  validarUsuario(b, true);
  const hash = await bcrypt.hash(b.clave, 10);
  const [u] = await consulta(`INSERT INTO usuario (nombre, correo, clave_hash, tipo, cargo, id_unidad) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id_usuario`,
    [b.nombre, b.correo.toLowerCase(), hash, b.tipo, b.cargo, b.tipo === 'GERENTE_UNIDAD' ? b.id_unidad : null]).catch((e) => {
    throw fallo(400, /UNIQUE/i.test(e.message) ? 'Ya existe un usuario con ese correo.' : e.message);
  });
  await guardarPaises(u.id_usuario, b.paises);
  await registrarAuditoria(req, 'USUARIO_CREADO', `${b.correo} (${b.tipo})`);
  res.json(u);
});

rutas.put('/usuarios/:id', requiereRol('ADMINISTRADOR'), async (req, res) => {
  const b = req.body || {};
  validarUsuario(b, false);
  await consulta(`UPDATE usuario SET nombre=$2, correo=$3, tipo=$4, cargo=$5, id_unidad=$6, activo=$7 WHERE id_usuario=$1`,
    [req.params.id, b.nombre, b.correo.toLowerCase(), b.tipo, b.cargo, b.tipo === 'GERENTE_UNIDAD' ? b.id_unidad : null, b.activo !== false]);
  if (b.clave) {
    if (b.clave.length < 8) throw fallo(400, 'La contraseña debe tener al menos 8 caracteres.');
    await consulta('UPDATE usuario SET clave_hash=$2 WHERE id_usuario=$1', [req.params.id, await bcrypt.hash(b.clave, 10)]);
  }
  await guardarPaises(req.params.id, b.paises);
  await registrarAuditoria(req, b.activo === false ? 'USUARIO_DESACTIVADO' : 'USUARIO_MODIFICADO', `${b.correo} (${b.tipo}) países ${b.paises.join(',')}`);
  res.json({ ok: true });
});

/* ============================ Cargas de datos (CU01) ============================ */

rutas.get('/cargas', requiereRol('ADMINISTRADOR', 'ANALISTA_BI'), async (req, res) => {
  res.json(await consulta(`SELECT id_carga, fuente, strftime('%Y-%m-%d %H:%M:%S', inicio) AS inicio, strftime('%Y-%m-%d %H:%M:%S', fin) AS fin,
                                  registros_leidos, registros_rechazados, estado, observacion
                           FROM carga_datos ORDER BY id_carga DESC LIMIT 80`));
});

rutas.post('/cargas/ejecutar', requiereRol('ADMINISTRADOR'), async (req, res) => {
  const resultado = await ejecutarActualizacion({ simularErrores: !!(req.body && req.body.simularErrores) });
  await registrarAuditoria(req, 'ACTUALIZACION_DATOS', resultado.cargas.map((c) => `${c.fuente}: ${c.estado}`).join('; '));
  res.json(resultado);
});

/* ================================= Auditoría ================================= */

rutas.get('/auditoria', requiereRol('ADMINISTRADOR'), async (req, res) => {
  const texto = (req.query.texto || '').trim();
  res.json(await consulta(`
    SELECT a.id_auditoria, strftime('%Y-%m-%d %H:%M:%S', a.fecha_hora) AS fecha, a.accion, a.detalle, a.ip, u.nombre AS usuario, u.tipo
    FROM auditoria a LEFT JOIN usuario u USING (id_usuario)
    WHERE ($1 = '' OR a.accion LIKE '%' || $1 || '%' OR a.detalle LIKE '%' || $1 || '%' OR u.nombre LIKE '%' || $1 || '%')
    ORDER BY a.fecha_hora DESC LIMIT 300`, [texto]));
});

module.exports = rutas;
