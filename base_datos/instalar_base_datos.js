/**
 * instalar_base_datos.js
 * -----------------------------------------------------------------------------
 * Instalador de la base de datos de TITAN BI (SQLite).   Uso:  npm run instalar-bd
 *
 *   1. Borra el archivo base_datos/titan_bi.sqlite si existe y crea uno nuevo.
 *   2. Crea el repositorio de históricos (01_repositorio_historicos.sql).
 *   3. Siembra 36 meses de datos ilustrativos y los usuarios de prueba.
 *   4. Construye el data mart dimensional (02_data_mart.sql).
 *   5. Entrena los modelos predictivos y genera las alertas.
 *
 * ATENCIÓN: borra todos los datos anteriores (incluidos los usuarios creados).
 * -----------------------------------------------------------------------------
 */
'use strict';

const fs = require('fs');
const path = require('path');
const BD = require('../servidor/configuracion/baseDatos');

const registrar = (texto) => console.log(`  • ${texto}`);

async function principal() {
  console.log('\n=== TITAN BI · Instalación de la base de datos (SQLite) ===\n');

  // 1. Archivo nuevo (también se borran los archivos auxiliares -wal y -shm).
  for (const extra of ['', '-wal', '-shm']) {
    if (fs.existsSync(BD.rutaBaseDatos + extra)) {
      fs.unlinkSync(BD.rutaBaseDatos + extra);
    }
  }
  BD.abrir();
  registrar(`Archivo creado: ${path.relative(process.cwd(), BD.rutaBaseDatos)}`);

  // 2. Repositorio de históricos.
  const rutaEsquema = path.join(__dirname, 'esquema', '01_repositorio_historicos.sql');
  BD.ejecutarScript(fs.readFileSync(rutaEsquema, 'utf8'));
  registrar('Ejecutado 01_repositorio_historicos.sql');

  // 3. Datos (todo en una sola transacción: es mucho más rápido en SQLite).
  const { sembrar, USUARIOS, CLAVE_DEMO } = require('./semilla/sembrar_datos');
  const { fin } = await BD.transaccion((bd) => sembrar(bd, registrar));

  // 4. Data mart.
  const { refrescarDataMart } = require('../servidor/servicios/dataMart');
  await refrescarDataMart();
  registrar('Ejecutado 02_data_mart.sql (data mart calculado).');

  // 5. Modelos predictivos y alertas.
  const { entrenarTodos } = require('../servidor/servicios/motorPredictivo');
  const { evaluarPeriodo } = require('../servidor/servicios/evaluadorAlertas');

  const mesEnCurso = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const modelos = await entrenarTodos(mesEnCurso);
  const publicados = modelos.filter((m) => m.estado === 'PUBLICADO').length;
  const rechazados = modelos.filter((m) => m.estado === 'RECHAZADO').length;
  registrar(`Modelos predictivos: ${publicados} publicados, ${rechazados} rechazados por MAPE.`);

  // Alertas de los últimos 3 meses cerrados, fechadas al día 2 del mes siguiente.
  let total = 0;
  for (let k = 3; k >= 1; k--) {
    const p = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth() - k, 1));
    const fecha = new Date(Date.UTC(p.getUTCFullYear(), p.getUTCMonth() + 1, 2, 6)).toISOString();
    total += (await evaluarPeriodo(p.toISOString().slice(0, 10), fecha)).length;
  }

  // Las alertas más antiguas ya fueron atendidas; las del último cierre siguen abiertas o escaladas.
  await BD.consulta(`
    UPDATE alerta
    SET estado = 'ATENDIDA'
    WHERE fecha_hora < datetime((SELECT MAX(fecha_hora) FROM alerta), '-20 days')
  `);
  await BD.consulta(`
    UPDATE alerta
    SET estado = 'ESCALADA'
    WHERE estado = 'NOTIFICADA' AND id_alerta % 3 = 0
  `);
  registrar(`Alertas generadas: ${total}.`);

  BD.cerrar();

  console.log('\n✔ Instalación terminada.\n');
  console.log('  Usuarios de prueba (contraseña para todos: ' + CLAVE_DEMO + '):');
  for (const u of USUARIOS) {
    console.log(`    ${u.correo.padEnd(36)} ${u.cargo}`);
  }
  console.log('\n  Inicie el sistema con:  npm run iniciar\n');
}

principal().catch((error) => {
  console.error('\n✖ Error durante la instalación:', error.message);
  console.error(error.stack);
  process.exit(1);
});