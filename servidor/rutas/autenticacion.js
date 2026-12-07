/**
 * Rutas de autenticación (RF07, CU04).
 *   POST /api/autenticacion/ingresar   correo + contraseña  → pide código de doble factor
 *   POST /api/autenticacion/verificar  código de 6 dígitos  → crea la sesión (cookie)
 *   POST /api/autenticacion/salir
 *   GET  /api/autenticacion/yo         datos del usuario conectado
 *   GET  /api/autenticacion/usuarios-prueba  lista para la pantalla de acceso (solo demo)
 *
 * El doble factor es DEMOSTRATIVO: en producción el código se enviaría por
 * correo o una app autenticadora; aquí se devuelve en la respuesta.
 */
'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { consulta } = require('../configuracion/baseDatos');
const { claveSesion, duracionSesionHoras } = require('../configuracion/entorno');
const { autenticar, NOMBRE_COOKIE } = require('../middleware/autenticacion');
const { registrarAuditoria } = require('../middleware/auditoria');

const rutas = express.Router();
const pendientes = new Map();   // idTemporal → { id_usuario, codigo, vence }

rutas.post('/ingresar', async (req, res) => {
  const { correo = '', clave = '' } = req.body || {};
  const [usuario] = await consulta('SELECT * FROM usuario WHERE lower(correo) = lower($1)', [correo.trim()]);
  if (!usuario || !(await bcrypt.compare(clave, usuario.clave_hash))) {
    await registrarAuditoria(req, 'INGRESO_FALLIDO', `Correo: ${correo}`);
    return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
  }
  if (!usuario.activo) return res.status(403).json({ error: 'Su usuario está desactivado. Consulte al administrador.' });
  const idTemporal = crypto.randomUUID();
  const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  pendientes.set(idTemporal, { id_usuario: usuario.id_usuario, codigo, vence: Date.now() + 5 * 60e3 });
  res.json({ requiereCodigo: true, idTemporal, codigoDemo: codigo, nombre: usuario.nombre });
});

rutas.post('/verificar', async (req, res) => {
  const { idTemporal, codigo } = req.body || {};
  const pendiente = pendientes.get(idTemporal);
  if (!pendiente || pendiente.vence < Date.now()) return res.status(401).json({ error: 'El código expiró. Vuelva a ingresar.' });
  if (String(codigo).trim() !== pendiente.codigo) return res.status(401).json({ error: 'Código incorrecto.' });
  pendientes.delete(idTemporal);
  const token = jwt.sign({ id: pendiente.id_usuario }, claveSesion, { expiresIn: `${duracionSesionHoras}h` });
  res.cookie(NOMBRE_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: duracionSesionHoras * 3600e3 });
  await consulta("UPDATE usuario SET ultimo_acceso = datetime('now','localtime') WHERE id_usuario = $1", [pendiente.id_usuario]);
  req.usuario = { id_usuario: pendiente.id_usuario };
  await registrarAuditoria(req, 'INGRESO', 'Inicio de sesión con doble factor');
  res.json({ ok: true });
});

rutas.post('/salir', autenticar, async (req, res) => {
  await registrarAuditoria(req, 'SALIDA', 'Cierre de sesión');
  res.clearCookie(NOMBRE_COOKIE);
  res.json({ ok: true });
});

rutas.get('/yo', autenticar, (req, res) => res.json({ usuario: req.usuario, ambito: req.ambito }));

rutas.get('/usuarios-prueba', async (req, res) => {
  res.json(await consulta(`SELECT u.nombre, u.correo, u.tipo, u.cargo, un.codigo AS unidad
                           FROM usuario u LEFT JOIN unidad_minera un USING (id_unidad)
                           WHERE u.activo = 1 ORDER BY u.id_usuario`));
});

module.exports = rutas;
