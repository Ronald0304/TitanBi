/**
 * dataMart.js
 * -----------------------------------------------------------------------------
 * Proceso 2 «Calcular indicadores»: vuelve a construir el data mart a partir
 * del repositorio de históricos.
 *
 * En PostgreSQL esto era REFRESH MATERIALIZED VIEW. En SQLite el data mart son
 * tablas normales que se recrean ejecutando otra vez el archivo
 *   base_datos/esquema/02_data_mart.sql
 * dentro de una transacción (si algo falla, se conserva el data mart anterior).
 * -----------------------------------------------------------------------------
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { abrir } = require('../configuracion/baseDatos');

const ARCHIVO_DATA_MART = path.join(__dirname, '..', '..', 'base_datos', 'esquema', '02_data_mart.sql');

/** Recalcula todas las dimensiones y hechos del data mart. */
async function refrescarDataMart() {
  const sql = fs.readFileSync(ARCHIVO_DATA_MART, 'utf8');
  const bd = abrir();
  bd.exec('BEGIN');
  try {
    bd.exec(sql);
    bd.exec('COMMIT');
  } catch (error) {
    bd.exec('ROLLBACK');
    throw error;
  }
}

module.exports = { refrescarDataMart, ARCHIVO_DATA_MART };
