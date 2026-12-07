/**
 * Rutas públicas (sin sesión) para la página de inicio institucional.
 * Solo devuelven cifras agregadas corporativas, nunca detalle por cliente.
 *   GET /api/publico/resumen
 */
'use strict';

const express = require('express');
const { consulta } = require('../configuracion/baseDatos');

const rutas = express.Router();

rutas.get('/resumen', async (req, res) => {
  const [cifras] = await consulta(`
    SELECT (SELECT COUNT(*) FROM pais) AS paises,
           (SELECT COUNT(*) FROM unidad_minera WHERE tipo_operacion='UNIDAD_MINERA') AS unidades,
           (SELECT COUNT(*) FROM unidad_minera WHERE tipo_operacion='OFICINA_COMERCIAL') AS oficinas,
           (SELECT SUM(contenido_fino) FROM fact_produccion
              WHERE escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA'
                AND periodo > date((SELECT MAX(periodo) FROM fact_produccion WHERE escenario='REAL'), '-12 months')) AS fino_12m,
           (SELECT SUM(dotacion) FROM fact_rrhh WHERE periodo = (SELECT MAX(periodo) FROM fact_rrhh)) AS trabajadores,
           (SELECT COUNT(DISTINCT pais_destino) FROM cliente) AS destinos`);
  const unidades = await consulta(`
    SELECT u.codigo, u.nombre, u.tipo_operacion, p.nombre AS pais, u.descripcion,
           COALESCE(group_concat(m.nombre, ', ' ORDER BY m.id_mineral), '') AS minerales
    FROM unidad_minera u JOIN pais p USING (codigo_iso)
    LEFT JOIN unidad_mineral um ON um.id_unidad = u.id_unidad
    LEFT JOIN mineral m ON m.id_mineral = um.id_mineral
    GROUP BY u.id_unidad, p.nombre ORDER BY u.id_unidad`);
  res.json({ cifras, unidades });
});

/**
 * GET /api/publico/vitrina — Cifras agregadas para el tablero de muestra de la
 * portada (versión 2). Solo totales corporativos, sin detalle por cliente.
 */
rutas.get('/vitrina', async (req, res) => {
  const [r] = await consulta(`
    WITH ult AS (SELECT MAX(periodo) AS p FROM fact_ventas)
    SELECT
      (SELECT SUM(ingreso_usd) FROM fact_ventas, ult WHERE periodo > date(ult.p, '-12 months')) AS ingreso_12m,
      (SELECT SUM(ingreso_usd) FROM fact_ventas, ult WHERE periodo <= date(ult.p, '-12 months') AND periodo > date(ult.p, '-24 months')) AS ingreso_12m_previo,
      (SELECT SUM(contratos) FROM fact_ventas) AS contratos,
      (SELECT SUM(contratos) FROM fact_ventas, ult WHERE periodo > date(ult.p, '-12 months')) AS contratos_12m,
      (SELECT SUM(contratos) FROM fact_ventas, ult WHERE periodo <= date(ult.p, '-12 months') AND periodo > date(ult.p, '-24 months')) AS contratos_12m_previo,
      (SELECT COUNT(*) FROM alerta WHERE estado <> 'ATENDIDA') AS alertas_abiertas,
      (SELECT COUNT(*) FROM modelo_predictivo WHERE estado = 'PUBLICADO') AS modelos_publicados,
      (SELECT ROUND(AVG(mape), 2) FROM modelo_predictivo WHERE estado = 'PUBLICADO') AS mape_medio,
      (SELECT MIN(fecha) FROM produccion) AS desde,
      (SELECT MAX(fecha) FROM produccion) AS hasta`);
  const [cumplimiento] = await consulta(`
    WITH p AS (SELECT date(MAX(periodo), '-1 month') AS p FROM fact_produccion WHERE escenario='REAL')
    SELECT ROUND(100.0 * SUM(contenido_fino) FILTER (WHERE escenario='REAL' AND tipo_area='PLANTA_CONCENTRADORA')
                 / NULLIF(SUM(contenido_fino) FILTER (WHERE escenario='PLAN'), 0), 1) AS pct,
           (SELECT p FROM p) AS periodo
    FROM fact_produccion, p WHERE periodo = p.p`);
  const diaria = await consulta(`
    SELECT pr.fecha, ROUND(SUM(pr.contenido_fino), 1) AS fino
    FROM produccion pr JOIN dim_geografia g ON g.id_area = pr.id_area
    WHERE g.tipo_area = 'PLANTA_CONCENTRADORA' AND pr.fecha > date((SELECT MAX(fecha) FROM produccion), '-60 days')
    GROUP BY pr.fecha ORDER BY pr.fecha`);
  res.json({ ...r, cumplimiento, diaria });
});

module.exports = rutas;
