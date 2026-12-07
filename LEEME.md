# Titan BI  (SQLite)

Sistema de Inteligencia de Negocios de **Titan Global Mining** (INF-241, Grupo 15).
Esta version usa **SQLite** (un solo archivo de base de datos) con **Node.js + Express**.
No necesita instalar PostgreSQL ni ningún otro motor.

## Requisitos

| Programa | Versión | Para qué |
|---|---|---|
| **Node.js** | 22.13 o superior | Ejecuta el servidor. Trae SQLite incorporado (`node:sqlite`). |
| Navegador | Chrome, Edge o Firefox actual |  |

## Cómo ejecutarlo

```bash
npm install            # solo la primera vez
npm run instalar-bd    # crea base_datos/titan_bi.sqlite con datos de ejemplo (borra los anteriores)
npm run iniciar        # abre http://localhost:3001
```

Usuarios de prueba (contraseña de todos: `Titan2026`): `gerencia@`, `operaciones@`, `um.bo1@`,
`um.bo2@`, `um.pe1@`, `um.cl1@`, `comercial@`, `finanzas@`, `rrhh@`, `marketing@`, `mercados@`,
`analista.bi@`, `admin@` — todos `…@titanglobal.example`. El código de doble factor aparece en pantalla.

Configuración en `.env`: `PUERTO` (3001), `RUTA_BD` (archivo .sqlite) y `CLAVE_SESION`.


## Base de datos

- **Repositorio de históricos** (`01_repositorio_historicos.sql`): tablas normalizadas.
- **Data mart** (`02_data_mart.sql`): tablas `fact_*` y `dim_*` que leen los tableros. Se recalcula
  ejecutando de nuevo ese archivo (`servidor/servicios/dataMart.js`) después de cada carga,
  registro de producción o cambio de plan.
- Para ver la base con una ventana gráfica: *DB Browser for SQLite* → abrir `base_datos/titan_bi.sqlite`.

## Problemas comunes

| Mensaje | Solución |
|---|---|
| `No existe la base de datos` | Ejecute `npm run instalar-bd`. |
| `No such built-in module: node:sqlite` | Actualice Node.js a 22.13 o superior. |
| `EADDRINUSE` | El puerto está ocupado: cierre el otro servidor o cambie `PUERTO` en `.env`. |
