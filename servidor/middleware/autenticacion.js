/**
 * autenticacion.js (middleware)
 * -----------------------------------------------------------------------------
 * - autenticar: lee la cookie de sesión (JWT firmado), carga al usuario y su
 *   ámbito (países y unidad que puede ver, RN04 / RNF05).
 * - requiereRol(...tipos): deja pasar solo a los actores indicados.
 * -----------------------------------------------------------------------------
 */
'use strict';

const jwt = require('jsonwebtoken');
const { claveSesion } = require('../configuracion/entorno');
const { consulta } = require('../configuracion/baseDatos');

const NOMBRE_COOKIE = 'titan_sesion';

async function autenticar(req, res, next) {
  const token = req.cookies[NOMBRE_COOKIE];
  if (!token) return res.status(401).json({ error: 'Sesión no iniciada.' });
  try {
    const datos = jwt.verify(token, claveSesion);
    const [usuario] = await consulta(`
      SELECT u.id_usuario, u.nombre, u.correo, u.tipo, u.cargo, u.id_unidad, u.activo,
             un.codigo AS codigo_unidad, un.nombre AS nombre_unidad,
             (SELECT json_group_array(codigo_iso ORDER BY codigo_iso) FROM usuario_pais up
               WHERE up.id_usuario = u.id_usuario) AS paises
      FROM usuario u LEFT JOIN unidad_minera un ON un.id_unidad = u.id_unidad
      WHERE u.id_usuario = $1`, [datos.id]);
    if (!usuario || !usuario.activo) return res.status(401).json({ error: 'Usuario desactivado.' });
    usuario.paises = JSON.parse(usuario.paises);   // SQLite devuelve la lista como texto JSON
    usuario.activo = Boolean(usuario.activo);
    req.usuario = usuario;
    // RN04: el gerente de unidad solo ve su unidad; el resto, los países asignados.
    req.ambito = {
      paises: usuario.paises,
      unidades: usuario.tipo === 'GERENTE_UNIDAD' && usuario.id_unidad ? [usuario.id_unidad] : null
    };
    next();
  } catch (error) {
    res.status(401).json({ error: 'La sesión expiró. Vuelva a ingresar.' });
  }
}

function requiereRol(...tipos) {
  return (req, res, next) => {
    if (!tipos.includes(req.usuario.tipo)) {
      return res.status(403).json({ error: 'Su rol no tiene acceso a esta información.' });
    }
    next();
  };
}

/**
 * Ámbito efectivo de una consulta: el del usuario, reducido por los filtros
 * que eligió en pantalla (?pais=BO&unidad=3). Nunca puede ampliarse.
 */
function ambitoFiltrado(req) {
  let paises = req.ambito.paises;
  let unidades = req.ambito.unidades;
  if (req.query.pais && paises.includes(req.query.pais)) paises = [req.query.pais];
  const unidad = Number(req.query.unidad);
  if (unidad && (!unidades || unidades.includes(unidad))) unidades = [unidad];
  return { paises, unidades };
}

module.exports = { autenticar, requiereRol, ambitoFiltrado, NOMBRE_COOKIE };
