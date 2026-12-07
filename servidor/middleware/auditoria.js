/**
 * auditoria.js
 * Registro transversal de auditoría (RF19): cargas, accesos, exportaciones y
 * cambios de configuración quedan con usuario, fecha, acción e IP.
 */
'use strict';

const { consulta } = require('../configuracion/baseDatos');

async function registrarAuditoria(req, accion, detalle = '') {
  try {
    await consulta('INSERT INTO auditoria (id_usuario, accion, detalle, ip) VALUES ($1,$2,$3,$4)',
      [req.usuario ? req.usuario.id_usuario : null, accion, detalle, req.ip]);
  } catch (error) {
    console.error('No se pudo registrar la auditoría:', error.message);
  }
}

module.exports = { registrarAuditoria };
