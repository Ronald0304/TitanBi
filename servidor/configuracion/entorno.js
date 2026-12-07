/**
 * entorno.js
 * -----------------------------------------------------------------------------
 * Lee la configuración del archivo .env (en la raíz del proyecto) y define
 * valores por defecto para que el sistema arranque aunque falte alguno.
 *
 *   RUTA_BD       Archivo de la base de datos SQLite (por defecto base_datos/titan_bi.sqlite)
 *   PUERTO        Puerto HTTP del servidor Express
 *   CLAVE_SESION  Clave con la que se firman las sesiones (JWT)
 * -----------------------------------------------------------------------------
 */
'use strict';

const path = require('path');

// Carpeta raíz del proyecto (dos niveles arriba de servidor/configuracion).
const raiz = path.join(__dirname, '..', '..');
require('dotenv').config({ path: path.join(raiz, '.env') });

module.exports = {
  raiz,
  // Ruta absoluta del archivo .sqlite (si en .env es relativa, se toma desde la raíz).
  rutaBaseDatos: path.resolve(raiz, process.env.RUTA_BD || path.join('base_datos', 'titan_bi.sqlite')),
  puerto: Number(process.env.PUERTO || 3000),
  claveSesion: process.env.CLAVE_SESION || 'titan-global-mining-clave-de-desarrollo',
  duracionSesionHoras: 8
};
