/**
 * evaluadorAlertas.js
 * -----------------------------------------------------------------------------
 * Genera alertas cuando un KPI pasa a ROJO (RN09) para cada unidad minera y
 * para el consolidado corporativo, y escala las alertas no atendidas en 48 h.
 * -----------------------------------------------------------------------------
 */
'use strict';

const { consulta } = require('../configuracion/baseDatos');
const { calcularKpis } = require('./indicadores');

/** Responsable que recibe la alerta según el área del KPI. */
const RESPONSABLE_POR_AREA = {
  PRODUCCION: 'GERENTE_OPERACIONES', COMERCIAL: 'GERENTE_COMERCIAL', FINANZAS: 'GERENTE_FINANCIERO',
  RRHH: 'GERENTE_RRHH', MARKETING: 'GERENTE_MARKETING', EJECUTIVO: 'ALTA_GERENCIA'
};

/**
 * Evalúa los KPIs del período y crea las alertas que falten.
 * `fechaAlerta` permite fechar alertas históricas al sembrar la base.
 */
async function evaluarPeriodo(periodo, fechaAlerta = null) {
  const paises = (await consulta('SELECT codigo_iso FROM pais')).map((p) => p.codigo_iso);
  const unidades = await consulta(`SELECT id_unidad, codigo, codigo_iso FROM unidad_minera WHERE tipo_operacion='UNIDAD_MINERA'`);
  const usuarios = await consulta('SELECT id_usuario, tipo, id_unidad FROM usuario WHERE activo = 1');
  const creadas = [];

  const ambitos = [{ etiqueta: 'Corporativo', id_unidad: null, ambito: { paises, unidades: null } },
    ...unidades.map((u) => ({ etiqueta: u.codigo, id_unidad: u.id_unidad, ambito: { paises: [u.codigo_iso], unidades: [u.id_unidad] } }))];

  for (const a of ambitos) {
    const kpis = await calcularKpis(periodo, a.ambito);
    for (const k of Object.values(kpis)) {
      if (!k.codigo || k.semaforo.estado !== 'ROJO') continue;
      // Los KPIs de marketing solo tienen sentido a nivel corporativo.
      if (a.id_unidad && ['MKT_ROI', 'MKT_NPS', 'COM_PRECIO'].includes(k.codigo)) continue;
      const detalle = `${a.etiqueta} · ${periodo.slice(0, 7)}: ${k.nombre} = ${k.valor.toFixed(2)} ${k.unidad} (meta ${k.meta.toFixed(2)})`;
      const existe = await consulta('SELECT 1 FROM alerta WHERE id_kpi=$1 AND detalle=$2', [k.id_kpi, detalle]);
      if (existe.length) continue;
      // El responsable es el gerente del área; en una unidad, también su gerente de unidad.
      const responsable = (a.id_unidad && usuarios.find((u) => u.tipo === 'GERENTE_UNIDAD' && u.id_unidad === a.id_unidad))
        || usuarios.find((u) => u.tipo === RESPONSABLE_POR_AREA[k.area]);
      const [alerta] = await consulta(
        `INSERT INTO alerta (id_kpi, id_usuario, id_unidad, fecha_hora, valor_detectado, detalle, estado)
         VALUES ($1,$2,$3,COALESCE($4, datetime('now','localtime')),$5,$6,'NOTIFICADA') RETURNING *`,
        [k.id_kpi, responsable ? responsable.id_usuario : null, a.id_unidad, fechaAlerta, k.valor, detalle]);
      creadas.push(alerta);
    }
  }
  return creadas;
}

/** RN09: si una alerta no se atiende en 48 h se escala al superior. */
async function escalarVencidas() {
  return consulta(`UPDATE alerta SET estado='ESCALADA'
                   WHERE estado IN ('PENDIENTE','NOTIFICADA') AND fecha_hora < datetime('now','localtime','-48 hours') RETURNING id_alerta`);
}

module.exports = { evaluarPeriodo, escalarVencidas };
