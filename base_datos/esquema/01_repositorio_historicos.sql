-- =====================================================================
--  TITAN GLOBAL MINING – Sistema de Inteligencia de Negocios (BI)
--  Archivo 01: Repositorio de históricos corporativos  (SQLite)
--  Modelo relacional normalizado (documento del proyecto, sección 7.7.2).
--  Es la "fuente única de verdad": guarda el dato validado tal como llega.
--
--  Notas para SQLite:
--   - Las fechas se guardan como texto 'AAAA-MM-DD' y las fechas con hora
--     como 'AAAA-MM-DD HH:MM:SS'. Así se ordenan y comparan bien como texto.
--   - Los montos y porcentajes son REAL (número con decimales).
--   - Los valores sí/no son INTEGER con 1 = verdadero y 0 = falso.
--   - «INTEGER PRIMARY KEY» se numera solo (equivale a SERIAL de PostgreSQL).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Geografía y operación minera
-- ---------------------------------------------------------------------

-- País donde opera la empresa (casa matriz, unidades u oficinas).
CREATE TABLE pais (
    codigo_iso   TEXT  PRIMARY KEY,           -- BO, PE, CL, CH, CN
    nombre       TEXT  NOT NULL,
    moneda       TEXT  NOT NULL,              -- código ISO 4217 de la moneda local
    capital_sede TEXT,                        -- ciudad de la sede en ese país
    latitud      REAL,
    longitud     REAL
);

-- Unidad minera u oficina comercial (UM-BO1, OC-CH, ...).
CREATE TABLE unidad_minera (
    id_unidad       INTEGER PRIMARY KEY,
    codigo          TEXT    NOT NULL UNIQUE,
    nombre          TEXT    NOT NULL,
    tipo_operacion  TEXT    NOT NULL CHECK (tipo_operacion IN ('UNIDAD_MINERA','OFICINA_COMERCIAL','CASA_MATRIZ')),
    codigo_iso      TEXT    NOT NULL REFERENCES pais(codigo_iso),
    descripcion     TEXT,
    toneladas_dia   INTEGER                    -- capacidad nominal de tratamiento (t/día)
);

-- Área operativa de una unidad: mina, planta concentradora o laboratorio.
CREATE TABLE area_operativa (
    id_area    INTEGER PRIMARY KEY,
    id_unidad  INTEGER NOT NULL REFERENCES unidad_minera(id_unidad),
    codigo     TEXT    NOT NULL UNIQUE,
    nombre     TEXT    NOT NULL,
    tipo       TEXT    NOT NULL CHECK (tipo IN ('MINA','PLANTA_CONCENTRADORA','LABORATORIO'))
);

-- Mineral (zinc, plomo, plata, cobre, estaño).
CREATE TABLE mineral (
    id_mineral     INTEGER PRIMARY KEY,
    codigo         TEXT    NOT NULL UNIQUE,   -- Zn, Pb, Ag, Cu, Sn
    nombre         TEXT    NOT NULL,
    unidad_medida  TEXT    NOT NULL DEFAULT 't',
    color          TEXT                       -- color usado en los gráficos (#RRGGBB)
);

-- Relación N:M «explota» entre unidad y mineral.
CREATE TABLE unidad_mineral (
    id_unidad   INTEGER NOT NULL REFERENCES unidad_minera(id_unidad),
    id_mineral  INTEGER NOT NULL REFERENCES mineral(id_mineral),
    PRIMARY KEY (id_unidad, id_mineral)
);

-- Producción diaria por área operativa y mineral.
-- RN07: contenido_fino = toneladas_tratadas × ley × recuperación.
CREATE TABLE produccion (
    id_produccion        INTEGER PRIMARY KEY,
    id_area              INTEGER NOT NULL REFERENCES area_operativa(id_area),
    id_mineral           INTEGER NOT NULL REFERENCES mineral(id_mineral),
    fecha                TEXT    NOT NULL,                 -- 'AAAA-MM-DD'
    toneladas_extraidas  REAL    NOT NULL DEFAULT 0,
    toneladas_tratadas   REAL    NOT NULL DEFAULT 0,
    ley                  REAL    NOT NULL DEFAULT 0,       -- fracción (0,055 = 5,5 %)
    recuperacion         REAL    NOT NULL DEFAULT 0,       -- fracción (0,88 = 88 %)
    contenido_fino       REAL    NOT NULL DEFAULT 0,
    origen               TEXT    NOT NULL DEFAULT 'CARGA_AUTOMATICA',  -- o REGISTRO_MANUAL
    UNIQUE (id_area, id_mineral, fecha)
);
CREATE INDEX ix_produccion_fecha ON produccion(fecha);

-- Análisis de laboratorio: % de muestras analizadas a tiempo (RN14).
CREATE TABLE analisis_laboratorio (
    id_analisis       INTEGER PRIMARY KEY,
    id_area           INTEGER NOT NULL REFERENCES area_operativa(id_area),
    fecha             TEXT    NOT NULL,
    muestras_total    INTEGER NOT NULL,
    muestras_a_tiempo INTEGER NOT NULL,
    UNIQUE (id_area, fecha)
);

-- Plan mensual de producción por área y mineral (RF21).
CREATE TABLE plan_produccion (
    id_plan              INTEGER PRIMARY KEY,
    id_area              INTEGER NOT NULL REFERENCES area_operativa(id_area),
    id_mineral           INTEGER NOT NULL REFERENCES mineral(id_mineral),
    periodo              TEXT    NOT NULL,       -- primer día del mes 'AAAA-MM-01'
    toneladas_plan       REAL    NOT NULL,
    contenido_fino_plan  REAL    NOT NULL,
    UNIQUE (id_area, id_mineral, periodo)
);

-- ---------------------------------------------------------------------
-- 2. Comercial, finanzas, mercado y marketing
-- ---------------------------------------------------------------------

CREATE TABLE cliente (
    id_cliente    INTEGER PRIMARY KEY,
    codigo        TEXT    NOT NULL UNIQUE,
    nombre        TEXT    NOT NULL,
    pais_destino  TEXT    NOT NULL,
    tipo          TEXT    NOT NULL CHECK (tipo IN ('FUNDICION','REFINERIA','TRADER'))
);

-- Venta (liquidación) de concentrado. monto_usd ya convertido (RN01).
CREATE TABLE venta (
    id_venta          INTEGER PRIMARY KEY,
    numero_contrato   TEXT    NOT NULL UNIQUE,
    id_unidad         INTEGER NOT NULL REFERENCES unidad_minera(id_unidad),
    id_mineral        INTEGER NOT NULL REFERENCES mineral(id_mineral),
    id_cliente        INTEGER NOT NULL REFERENCES cliente(id_cliente),
    fecha             TEXT    NOT NULL,
    contenido_fino    REAL    NOT NULL,
    precio_realizado  REAL    NOT NULL,      -- USD por t (plata: USD por onza)
    monto_usd         REAL    NOT NULL,
    es_intercompania  INTEGER NOT NULL DEFAULT 0 CHECK (es_intercompania IN (0,1))   -- RN12: se elimina en el consolidado
);
CREATE INDEX ix_venta_fecha ON venta(fecha);

CREATE TABLE encuesta_cliente (
    id_encuesta  INTEGER PRIMARY KEY,
    id_cliente   INTEGER NOT NULL REFERENCES cliente(id_cliente),
    fecha        TEXT    NOT NULL,
    puntaje_nps  INTEGER NOT NULL CHECK (puntaje_nps BETWEEN 0 AND 10)
);

-- Registro financiero por cuenta, unidad, período y escenario (REAL / PRESUPUESTO).
CREATE TABLE registro_financiero (
    id_registro  INTEGER PRIMARY KEY,
    id_unidad    INTEGER NOT NULL REFERENCES unidad_minera(id_unidad),
    periodo      TEXT    NOT NULL,
    cuenta       TEXT    NOT NULL,
    monto_local  REAL    NOT NULL,
    monto_usd    REAL    NOT NULL,
    escenario    TEXT    NOT NULL CHECK (escenario IN ('REAL','PRESUPUESTO')),
    UNIQUE (id_unidad, periodo, cuenta, escenario)
);

-- Tipo de cambio mensual (entidad débil de PAIS). RN02.
CREATE TABLE tipo_cambio (
    fecha          TEXT NOT NULL,
    codigo_iso     TEXT NOT NULL REFERENCES pais(codigo_iso),
    tasa_promedio  REAL NOT NULL,      -- unidades de moneda local por 1 USD
    tasa_cierre    REAL NOT NULL,
    PRIMARY KEY (fecha, codigo_iso)
);

-- Precio internacional mensual de referencia (RN11, Banco Mundial).
CREATE TABLE precio_internacional (
    id_precio   INTEGER PRIMARY KEY,
    id_mineral  INTEGER NOT NULL REFERENCES mineral(id_mineral),
    fecha       TEXT    NOT NULL,
    precio      REAL    NOT NULL,
    fuente      TEXT    NOT NULL DEFAULT 'Banco Mundial (Pink Sheet)',
    UNIQUE (id_mineral, fecha)
);

-- Indicadores macroeconómicos anuales por país (Banco Mundial / UN Comtrade).
CREATE TABLE indicador_macro (
    id_indicador  INTEGER PRIMARY KEY,
    codigo_iso    TEXT    NOT NULL,      -- país destino o país de operación
    pais_nombre   TEXT    NOT NULL,
    anio          INTEGER NOT NULL,
    indicador     TEXT    NOT NULL,
    valor         REAL    NOT NULL,
    UNIQUE (codigo_iso, anio, indicador)
);

-- Indicadores agregados de RRHH por área y mes (RN15: nunca por persona).
CREATE TABLE indicador_rrhh (
    id_ind_rrhh          INTEGER PRIMARY KEY,
    id_area              INTEGER NOT NULL REFERENCES area_operativa(id_area),
    periodo              TEXT    NOT NULL,
    dotacion             INTEGER NOT NULL,
    horas_hombre         REAL    NOT NULL,
    ausentismo_pct       REAL    NOT NULL,
    rotacion_pct         REAL    NOT NULL,
    accidentes_con_baja  INTEGER NOT NULL,
    horas_capacitacion   REAL    NOT NULL,
    UNIQUE (id_area, periodo)
);

CREATE TABLE campania_marketing (
    id_campania      INTEGER PRIMARY KEY,
    codigo_iso       TEXT    NOT NULL REFERENCES pais(codigo_iso),
    nombre           TEXT    NOT NULL,
    canal            TEXT    NOT NULL,     -- FERIA, DIGITAL, VISITA_COMERCIAL, PRENSA
    mercado_objetivo TEXT,
    fecha_inicio     TEXT    NOT NULL,
    fecha_fin        TEXT    NOT NULL,
    presupuesto_usd  REAL    NOT NULL,
    gasto_usd        REAL    NOT NULL
);

CREATE TABLE resultado_marketing (
    id_resultado           INTEGER PRIMARY KEY,
    id_campania            INTEGER NOT NULL REFERENCES campania_marketing(id_campania),
    periodo                TEXT    NOT NULL,
    prospectos             INTEGER NOT NULL,
    reuniones              INTEGER NOT NULL DEFAULT 0,
    ofertas                INTEGER NOT NULL DEFAULT 0,
    contratos_cerrados     INTEGER NOT NULL,
    ingreso_atribuido_usd  REAL    NOT NULL,
    UNIQUE (id_campania, periodo)
);

-- Participación de mercado por país destino y mineral (estimada con UN Comtrade).
CREATE TABLE participacion_mercado (
    id_participacion INTEGER PRIMARY KEY,
    pais_destino     TEXT    NOT NULL,
    id_mineral       INTEGER NOT NULL REFERENCES mineral(id_mineral),
    anio             INTEGER NOT NULL,
    importaciones_t  REAL    NOT NULL,   -- importaciones totales del país (t fino)
    ventas_titan_t   REAL    NOT NULL,   -- lo vendido por Titan a ese país
    UNIQUE (pais_destino, id_mineral, anio)
);

-- ---------------------------------------------------------------------
-- 3. Seguridad, KPIs, alertas e integración
-- ---------------------------------------------------------------------

-- Usuario del sistema. «tipo» es el actor (rol) del documento (sección 6.1).
CREATE TABLE usuario (
    id_usuario     INTEGER PRIMARY KEY,
    nombre         TEXT    NOT NULL,
    correo         TEXT    NOT NULL UNIQUE,
    clave_hash     TEXT    NOT NULL,
    tipo           TEXT    NOT NULL CHECK (tipo IN (
                     'ALTA_GERENCIA','GERENTE_OPERACIONES','GERENTE_UNIDAD','GERENTE_COMERCIAL',
                     'GERENTE_FINANCIERO','GERENTE_RRHH','GERENTE_MARKETING','ANALISTA_MERCADOS',
                     'ANALISTA_BI','ADMINISTRADOR')),
    cargo          TEXT    NOT NULL,
    id_unidad      INTEGER REFERENCES unidad_minera(id_unidad),   -- solo para GERENTE_UNIDAD (RN04)
    activo         INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
    ultimo_acceso  TEXT
);

-- Países que puede ver cada usuario (restricción por país, RNF05).
CREATE TABLE usuario_pais (
    id_usuario  INTEGER NOT NULL REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    codigo_iso  TEXT    NOT NULL REFERENCES pais(codigo_iso),
    PRIMARY KEY (id_usuario, codigo_iso)
);

-- Catálogo corporativo de KPIs (RN03: una fórmula, meta, umbral y responsable).
CREATE TABLE kpi (
    id_kpi          INTEGER PRIMARY KEY,
    codigo          TEXT    NOT NULL UNIQUE,
    nombre          TEXT    NOT NULL,
    formula         TEXT    NOT NULL,
    unidad          TEXT    NOT NULL,
    meta            REAL    NOT NULL,
    umbral_rojo     REAL    NOT NULL,     -- límite que dispara la alerta
    mas_es_mejor    INTEGER NOT NULL DEFAULT 1 CHECK (mas_es_mejor IN (0,1)),   -- RN08: en costos se invierte
    area            TEXT    NOT NULL CHECK (area IN ('PRODUCCION','COMERCIAL','FINANZAS','RRHH','MARKETING','EJECUTIVO')),
    id_analista     INTEGER REFERENCES usuario(id_usuario),
    fuente          TEXT    NOT NULL DEFAULT 'Data mart corporativo'
);

CREATE TABLE alerta (
    id_alerta        INTEGER PRIMARY KEY,
    id_kpi           INTEGER NOT NULL REFERENCES kpi(id_kpi),
    id_usuario       INTEGER REFERENCES usuario(id_usuario),   -- responsable notificado
    id_unidad        INTEGER REFERENCES unidad_minera(id_unidad),
    fecha_hora       TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    valor_detectado  REAL    NOT NULL,
    detalle          TEXT,
    estado           TEXT    NOT NULL DEFAULT 'PENDIENTE'
                       CHECK (estado IN ('PENDIENTE','NOTIFICADA','ESCALADA','ATENDIDA'))
);

-- Carga de datos (CU01). Estados = enumerado EstadoCarga.
CREATE TABLE carga_datos (
    id_carga              INTEGER PRIMARY KEY,
    fuente                TEXT    NOT NULL,
    inicio                TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    fin                   TEXT,
    registros_leidos      INTEGER NOT NULL DEFAULT 0,
    registros_rechazados  INTEGER NOT NULL DEFAULT 0,
    estado                TEXT    NOT NULL DEFAULT 'PROGRAMADA'
                            CHECK (estado IN ('PROGRAMADA','EN_EJECUCION','VALIDANDO','PUBLICADA','RECHAZADA')),
    observacion           TEXT
);

-- Auditoría transversal (RF19).
CREATE TABLE auditoria (
    id_auditoria  INTEGER PRIMARY KEY,
    id_usuario    INTEGER REFERENCES usuario(id_usuario),
    fecha_hora    TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    accion        TEXT    NOT NULL,
    detalle       TEXT,
    ip            TEXT
);
CREATE INDEX ix_auditoria_fecha ON auditoria(fecha_hora DESC);

-- ---------------------------------------------------------------------
-- 4. Analítica predictiva (IA)
-- ---------------------------------------------------------------------

CREATE TABLE modelo_predictivo (
    id_modelo            INTEGER PRIMARY KEY,
    nombre               TEXT    NOT NULL,
    variable_objetivo    TEXT    NOT NULL,   -- PRODUCCION, PRECIO, DEMANDA, INGRESO
    alcance              TEXT    NOT NULL,   -- p. ej. "BO", "UM-PE1", "Zn"
    algoritmo            TEXT    NOT NULL,
    version              INTEGER NOT NULL,
    fecha_entrenamiento  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    meses_historia       INTEGER NOT NULL,
    mape                 REAL,
    umbral_mape          REAL    NOT NULL,
    estado               TEXT    NOT NULL CHECK (estado IN ('ENTRENANDO','EN_EVALUACION','PUBLICADO','RECHAZADO','RETIRADO'))
);

-- Pronóstico (RN17: siempre rotulado como «Proyección», con intervalos).
CREATE TABLE pronostico (
    id_pronostico      INTEGER PRIMARY KEY,
    id_modelo          INTEGER NOT NULL REFERENCES modelo_predictivo(id_modelo) ON DELETE CASCADE,
    id_unidad          INTEGER REFERENCES unidad_minera(id_unidad),
    id_mineral         INTEGER REFERENCES mineral(id_mineral),
    codigo_iso         TEXT    REFERENCES pais(codigo_iso),
    periodo            TEXT    NOT NULL,
    valor_estimado     REAL    NOT NULL,
    limite_inferior_80 REAL    NOT NULL,
    limite_superior_80 REAL    NOT NULL,
    limite_inferior_95 REAL    NOT NULL,
    limite_superior_95 REAL    NOT NULL
);

CREATE TABLE escenario_simulacion (
    id_escenario            INTEGER PRIMARY KEY,
    id_usuario              INTEGER NOT NULL REFERENCES usuario(id_usuario),
    nombre                  TEXT    NOT NULL,
    var_precio_pct          REAL    NOT NULL,
    var_tc_pct              REAL    NOT NULL,
    var_produccion_pct      REAL    NOT NULL,
    var_costos_pct          REAL    NOT NULL DEFAULT 0,
    ingreso_base_usd        REAL    NOT NULL,
    ebitda_base_usd         REAL    NOT NULL,
    ingreso_resultante_usd  REAL    NOT NULL,
    ebitda_resultante_usd   REAL    NOT NULL,
    fecha                   TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
);

-- Catálogo de tableros y gráficos (DASHBOARD / GRAFICO del modelo).
CREATE TABLE dashboard (
    id_dashboard  INTEGER PRIMARY KEY,
    codigo        TEXT    NOT NULL UNIQUE,
    nombre        TEXT    NOT NULL,
    area          TEXT    NOT NULL
);

CREATE TABLE grafico (
    id_grafico    INTEGER PRIMARY KEY,
    id_dashboard  INTEGER NOT NULL REFERENCES dashboard(id_dashboard),
    id_kpi        INTEGER REFERENCES kpi(id_kpi),
    titulo        TEXT    NOT NULL,
    tipo_grafico  TEXT    NOT NULL CHECK (tipo_grafico IN ('BARRAS','LINEAS','MAPA_CALOR','SEMAFORO','EMBUDO','TABLA')),
    orden         INTEGER NOT NULL
);

-- ---------------------------------------------------------------------
-- 5. Información compartida por los gerentes de unidad
--    (novedades y reportes que la alta gerencia usa para decidir)
-- ---------------------------------------------------------------------
CREATE TABLE nota_gerencial (
    id_nota            INTEGER PRIMARY KEY,
    id_usuario         INTEGER NOT NULL REFERENCES usuario(id_usuario),
    id_unidad          INTEGER REFERENCES unidad_minera(id_unidad),
    fecha_hora         TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    categoria          TEXT    NOT NULL CHECK (categoria IN ('OPERATIVA','SEGURIDAD','RIESGO','OPORTUNIDAD','COSTOS','MERCADO')),
    impacto            TEXT    NOT NULL CHECK (impacto IN ('BAJO','MEDIO','ALTO')),
    titulo             TEXT    NOT NULL,
    mensaje            TEXT    NOT NULL,
    impacto_usd        REAL,                      -- impacto económico estimado, opcional
    leida_por_gerencia INTEGER NOT NULL DEFAULT 0 CHECK (leida_por_gerencia IN (0,1))
);
