/**
 * baseDatos.js
 * -----------------------------------------------------------------------------
 * Conexión a la base de datos SQLite (un solo archivo: base_datos/titan_bi.sqlite).
 *
 * Se usa el módulo «node:sqlite» que ya viene dentro de Node.js (versión 22.13
 * o superior): no hay que instalar ni compilar ningún controlador.
 *
 * Exporta:
 *   - consulta(sql, parametros)  ejecuta una sentencia y devuelve las filas (array).
 *   - transaccion(fn)            ejecuta fn(bd) dentro de BEGIN / COMMIT (ROLLBACK si falla).
 *   - ejecutarScript(textoSql)   ejecuta varias sentencias seguidas (archivos .sql).
 *   - abrir() / cerrar()         abre o cierra el archivo de la base de datos.
 *
 * Parámetros: en el SQL se escriben como $1, $2, $3 … (igual que en PostgreSQL)
 * y este módulo los traduce a los «?» de SQLite. Además convierte:
 *   - arreglos  → texto JSON   (en el SQL se leen con  json_each($n) )
 *   - true/false → 1 / 0      (SQLite no tiene tipo booleano)
 *   - Date      → 'AAAA-MM-DD' o 'AAAA-MM-DD HH:MM:SS'
 * -----------------------------------------------------------------------------
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { rutaBaseDatos } = require('./entorno');

let bd = null;                       // conexión única (SQLite trabaja con un archivo local)
const sentencias = new Map();        // caché de sentencias preparadas: texto SQL → sentencia
let enTransaccion = false;

/** Abre (o crea) el archivo de la base de datos y aplica la configuración básica. */
function abrir() {
  if (bd) return bd;
  fs.mkdirSync(path.dirname(rutaBaseDatos), { recursive: true });
  bd = new DatabaseSync(rutaBaseDatos);
  bd.exec(`
    PRAGMA journal_mode = WAL;     -- lecturas y escrituras simultáneas sin bloquearse
    PRAGMA foreign_keys = ON;      -- respeta las claves foráneas (REFERENCES)
    PRAGMA busy_timeout = 5000;    -- espera hasta 5 s si el archivo está ocupado
  `);
  return bd;
}

/** Cierra la conexión (lo usa el instalador al terminar). */
function cerrar() {
  if (!bd) return;
  sentencias.clear();
  bd.close();
  bd = null;
}

/** ¿Existe ya el archivo de la base de datos? */
const existeArchivo = () => fs.existsSync(rutaBaseDatos);

/* ------------------------- Conversión de parámetros ------------------------- */

const FECHA_ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Convierte un valor de JavaScript a uno que SQLite sepa guardar. */
function convertirValor(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  if (Array.isArray(valor)) return JSON.stringify(valor);
  if (valor instanceof Date) {
    const texto = valor.toISOString();
    return texto.endsWith('T00:00:00.000Z') ? texto.slice(0, 10) : texto.slice(0, 19).replace('T', ' ');
  }
  // Fechas con hora en formato ISO ('2026-01-02T06:00:00.000Z') → '2026-01-02 06:00:00'.
  if (typeof valor === 'string' && FECHA_ISO_UTC.test(valor)) return valor.slice(0, 19).replace('T', ' ');
  if (typeof valor === 'object') return JSON.stringify(valor);
  return valor;
}

/**
 * Traduce los $1, $2 … del SQL a «?» y arma la lista de valores en el orden en
 * que aparecen (un mismo $n puede usarse varias veces).
 */
function prepararParametros(sql, parametros) {
  const valores = [];
  const texto = sql.replace(/\$(\d+)/g, (_, n) => {
    valores.push(convertirValor(parametros[Number(n) - 1]));
    return '?';
  });
  return { texto, valores };
}

/* ------------------------------ Consultas ------------------------------ */

/**
 * Ejecuta una sentencia (SELECT, INSERT, UPDATE, DELETE …) y devuelve las filas.
 * Para INSERT/UPDATE sin RETURNING devuelve un arreglo vacío.
 * Es «async» para que el resto del código la use igual que antes (con await).
 */
async function consulta(sql, parametros = []) {
  const { texto, valores } = prepararParametros(sql, parametros);
  let sentencia = sentencias.get(texto);
  if (!sentencia) {
    sentencia = abrir().prepare(texto);
    sentencias.set(texto, sentencia);
  }
  // node:sqlite devuelve objetos sin prototipo; se copian a objetos normales.
  return sentencia.all(...valores).map((fila) => ({ ...fila }));
}

/** Ejecuta un texto con varias sentencias SQL (por ejemplo, un archivo .sql completo). */
function ejecutarScript(textoSql) {
  abrir().exec(textoSql);
}

/**
 * Ejecuta fn(bd) dentro de una transacción. Si fn lanza un error, se deshace todo.
 * `bd` ofrece el mismo método consulta(sql, parametros).
 * Si ya hay una transacción abierta, fn se ejecuta dentro de ella.
 */
async function transaccion(fn) {
  const conexion = { consulta };
  if (enTransaccion) return fn(conexion);
  abrir().exec('BEGIN');
  enTransaccion = true;
  try {
    const resultado = await fn(conexion);
    bd.exec('COMMIT');
    return resultado;
  } catch (error) {
    bd.exec('ROLLBACK');
    throw error;
  } finally {
    enTransaccion = false;
  }
}

module.exports = { abrir, cerrar, existeArchivo, consulta, transaccion, ejecutarScript, rutaBaseDatos };
