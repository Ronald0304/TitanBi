-- =====================================================================
--  TITAN GLOBAL MINING – Sistema BI
--  Archivo 02: Data mart de dashboards (modelo dimensional, sección 7.7.3)  (SQLite)
--
--  Constelación de hechos que comparten dimensiones. Se carga desde el
--  repositorio de históricos y los tableros SOLO leen de aquí (RNF15).
--
--  SQLite no tiene «vistas materializadas»: cada hecho y dimensión es una
--  TABLA que se vuelve a crear con «CREATE TABLE … AS SELECT». Para recalcular
--  el data mart (proceso 2 «Calcular indicadores») el servidor vuelve a
--  ejecutar ESTE MISMO ARCHIVO dentro de una transacción:
--      servidor/servicios/dataMart.js  →  refrescarDataMart()
--  Se llama después de cada carga publicada, de cada registro manual de
--  producción y de cada cambio en el plan.
-- =====================================================================

-- ------------------------- Dimensiones ------------------------------

-- DIM_TIEMPO: un registro por mes (de enero 2021 a diciembre 2027).
DROP TABLE IF EXISTS dim_tiempo;
CREATE TABLE dim_tiempo AS
WITH RECURSIVE meses(periodo) AS (
    SELECT '2021-01-01'
    UNION ALL
    SELECT date(periodo, '+1 month') FROM meses WHERE periodo < '2027-12-01'
)
SELECT periodo,
       CAST(strftime('%Y', periodo) AS INTEGER)                AS anio,
       (CAST(strftime('%m', periodo) AS INTEGER) + 2) / 3      AS trimestre,
       CAST(strftime('%m', periodo) AS INTEGER)                AS mes,
       strftime('%Y-%m', periodo)                              AS etiqueta
FROM meses;

-- DIM_GEOGRAFIA: país → unidad → área operativa.
DROP TABLE IF EXISTS dim_geografia;
CREATE TABLE dim_geografia AS
SELECT a.id_area, a.codigo AS codigo_area, a.nombre AS area, a.tipo AS tipo_area,
       u.id_unidad, u.codigo AS codigo_unidad, u.nombre AS unidad,
       p.codigo_iso, p.nombre AS pais
FROM area_operativa a
JOIN unidad_minera u ON u.id_unidad = a.id_unidad
JOIN pais p          ON p.codigo_iso = u.codigo_iso;

-- DIM_MINERAL
DROP TABLE IF EXISTS dim_mineral;
CREATE TABLE dim_mineral AS
SELECT id_mineral, codigo, nombre, unidad_medida, color FROM mineral;

-- DIM_ESCENARIO (REAL, PLAN, PRESUPUESTO)
DROP VIEW IF EXISTS dim_escenario;
CREATE VIEW dim_escenario AS
SELECT 'REAL' AS escenario UNION ALL SELECT 'PLAN' UNION ALL SELECT 'PRESUPUESTO';

-- --------------------------- Hechos ---------------------------------

-- FACT_PRODUCCION: producción mensual de un mineral en un área, por escenario.
DROP TABLE IF EXISTS fact_produccion;
CREATE TABLE fact_produccion AS
SELECT date(pr.fecha, 'start of month')        AS periodo,
       pr.id_area, g.id_unidad, g.codigo_iso, g.tipo_area, pr.id_mineral,
       'REAL'                                  AS escenario,
       SUM(pr.toneladas_extraidas)             AS toneladas_extraidas,
       SUM(pr.toneladas_tratadas)              AS toneladas_tratadas,
       SUM(pr.contenido_fino)                  AS contenido_fino,
       CASE WHEN SUM(pr.toneladas_tratadas) > 0
            THEN SUM(pr.toneladas_tratadas * pr.ley) / SUM(pr.toneladas_tratadas) END AS ley_media,
       CASE WHEN SUM(pr.toneladas_tratadas * pr.ley) > 0
            THEN SUM(pr.contenido_fino) / SUM(pr.toneladas_tratadas * pr.ley) END    AS recuperacion_media
FROM produccion pr
JOIN dim_geografia g ON g.id_area = pr.id_area
GROUP BY 1, 2, 3, 4, 5, 6
UNION ALL
SELECT pl.periodo, pl.id_area, g.id_unidad, g.codigo_iso, g.tipo_area, pl.id_mineral,
       'PLAN',
       CASE WHEN g.tipo_area = 'MINA' THEN pl.toneladas_plan ELSE 0 END,
       CASE WHEN g.tipo_area = 'PLANTA_CONCENTRADORA' THEN pl.toneladas_plan ELSE 0 END,
       pl.contenido_fino_plan, NULL, NULL
FROM plan_produccion pl
JOIN dim_geografia g ON g.id_area = pl.id_area;
CREATE INDEX ix_fp_periodo ON fact_produccion(periodo);

-- Cumplimiento de laboratorio por mes (% muestras a tiempo).
DROP TABLE IF EXISTS fact_laboratorio;
CREATE TABLE fact_laboratorio AS
SELECT date(l.fecha, 'start of month') AS periodo, l.id_area, g.id_unidad, g.codigo_iso,
       SUM(l.muestras_total) AS muestras_total, SUM(l.muestras_a_tiempo) AS muestras_a_tiempo,
       ROUND(100.0 * SUM(l.muestras_a_tiempo) / NULLIF(SUM(l.muestras_total), 0), 2) AS pct_a_tiempo
FROM analisis_laboratorio l
JOIN dim_geografia g ON g.id_area = l.id_area
GROUP BY 1, 2, 3, 4;

-- FACT_VENTAS: ventas de un mineral a un cliente, por unidad y mes.
-- RN12: las ventas intercompañía se excluyen del consolidado.
DROP TABLE IF EXISTS fact_ventas;
CREATE TABLE fact_ventas AS
SELECT date(v.fecha, 'start of month') AS periodo,
       v.id_unidad, u.codigo_iso, v.id_mineral, v.id_cliente, c.pais_destino, c.tipo AS tipo_cliente,
       COUNT(*)                     AS contratos,
       SUM(v.contenido_fino)        AS contenido_fino,
       SUM(v.monto_usd)             AS ingreso_usd,
       SUM(v.monto_usd) / NULLIF(SUM(v.contenido_fino), 0) AS precio_realizado_medio
FROM venta v
JOIN unidad_minera u ON u.id_unidad = v.id_unidad
JOIN cliente c       ON c.id_cliente = v.id_cliente
WHERE v.es_intercompania = 0
GROUP BY 1, 2, 3, 4, 5, 6, 7;
CREATE INDEX ix_fv_periodo ON fact_ventas(periodo);

-- FACT_FINANZAS: monto de una cuenta por unidad, mes y escenario.
DROP TABLE IF EXISTS fact_finanzas;
CREATE TABLE fact_finanzas AS
SELECT f.periodo, f.id_unidad, u.codigo_iso, f.cuenta, f.escenario, SUM(f.monto_usd) AS monto_usd
FROM registro_financiero f
JOIN unidad_minera u ON u.id_unidad = f.id_unidad
GROUP BY 1, 2, 3, 4, 5;
CREATE INDEX ix_ff_periodo ON fact_finanzas(periodo);

-- FACT_RRHH: indicadores de personal de un área en un mes (RN15, RNF14).
DROP TABLE IF EXISTS fact_rrhh;
CREATE TABLE fact_rrhh AS
SELECT r.periodo, r.id_area, g.id_unidad, g.codigo_iso, g.tipo_area,
       r.dotacion, r.horas_hombre, r.ausentismo_pct, r.rotacion_pct,
       r.accidentes_con_baja, r.horas_capacitacion
FROM indicador_rrhh r
JOIN dim_geografia g ON g.id_area = r.id_area
WHERE r.dotacion >= 5;   -- RNF14: grupos de menos de 5 personas no se muestran

-- FACT_MARKETING: resultados de una campaña en un país y mes.
DROP TABLE IF EXISTS fact_marketing;
CREATE TABLE fact_marketing AS
SELECT r.periodo, c.id_campania, c.codigo_iso, c.nombre AS campania, c.canal, c.mercado_objetivo,
       c.presupuesto_usd, c.gasto_usd,
       r.prospectos, r.reuniones, r.ofertas, r.contratos_cerrados, r.ingreso_atribuido_usd
FROM resultado_marketing r
JOIN campania_marketing c ON c.id_campania = r.id_campania;

-- FACT_PRONOSTICO: solo modelos PUBLICADOS (RN16). Es una vista: siempre al día.
DROP VIEW IF EXISTS fact_pronostico;
CREATE VIEW fact_pronostico AS
SELECT p.*, m.variable_objetivo, m.alcance, m.algoritmo, m.version, m.mape, m.fecha_entrenamiento
FROM pronostico p
JOIN modelo_predictivo m ON m.id_modelo = p.id_modelo
WHERE m.estado = 'PUBLICADO';
