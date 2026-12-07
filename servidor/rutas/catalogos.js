/**
 * Catálogos para los filtros de los tableros, limitados al ámbito del usuario.
 *   GET /api/catalogos
 */
'use strict';

const express = require('express');
const { consulta } = require('../configuracion/baseDatos');
const { ultimoPeriodoCerrado } = require('../servicios/indicadores');

const rutas = express.Router();

rutas.get('/', async (req, res) => {
  const { paises, unidades } = req.ambito;
  const [listaPaises, listaUnidades, minerales, periodos] = await Promise.all([
    consulta('SELECT codigo_iso, nombre, moneda FROM pais WHERE codigo_iso IN (SELECT value FROM json_each($1)) ORDER BY nombre', [paises]),
    consulta(`SELECT id_unidad, codigo, nombre, tipo_operacion, codigo_iso FROM unidad_minera
              WHERE codigo_iso IN (SELECT value FROM json_each($1))
                AND ($2 IS NULL OR id_unidad IN (SELECT value FROM json_each($2))) ORDER BY id_unidad`, [paises, unidades]),
    consulta('SELECT id_mineral, codigo, nombre, color FROM mineral ORDER BY id_mineral'),
    consulta(`SELECT DISTINCT periodo FROM registro_financiero WHERE escenario='REAL' ORDER BY 1 DESC`)
  ]);
  const [{ ultima }] = await consulta(`SELECT MAX(fecha) AS ultima FROM produccion`);
  res.json({
    ultimaFechaDatos: ultima,
    paises: listaPaises, unidades: listaUnidades, minerales,
    periodos: periodos.map((p) => p.periodo), periodoActual: await ultimoPeriodoCerrado()
  });
});

module.exports = rutas;
