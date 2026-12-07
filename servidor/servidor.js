/**
 * servidor.js
 * -----------------------------------------------------------------------------
 * Punto de entrada de TITAN BI.  Uso:  npm run iniciar
 *
 * Capas (sección 7.8 del documento):
 *   - Presentación: archivos de /publico (HTML, CSS, JavaScript).
 *   - Análisis y analítica predictiva: rutas /api/tableros y /api/gestion.
 *   - Seguridad transversal: middleware de autenticación y auditoría.
 *   - Persistencia: SQLite (archivo base_datos/titan_bi.sqlite: históricos + data mart).
 * -----------------------------------------------------------------------------
 */
'use strict';

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { puerto } = require('./configuracion/entorno');
const { existeArchivo, consulta, rutaBaseDatos } = require('./configuracion/baseDatos');
const { autenticar } = require('./middleware/autenticacion');

const app = express();
const raiz = path.join(__dirname, '..');
const modulos = path.join(raiz, 'node_modules');

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

/* ---------- Librerías del frontend servidas desde node_modules (funcionan sin internet) ---------- */
app.use('/librerias/echarts', express.static(path.join(modulos, 'echarts', 'dist')));
app.use('/librerias/gsap', express.static(path.join(modulos, 'gsap', 'dist')));
app.use('/librerias/topojson', express.static(path.join(modulos, 'topojson-client', 'dist')));
app.use('/librerias/mapa-mundial', express.static(path.join(modulos, 'world-atlas')));
app.use('/librerias/fuentes/cinzel', express.static(path.join(modulos, '@fontsource', 'cinzel')));
app.use('/librerias/fuentes/archivo', express.static(path.join(modulos, '@fontsource-variable', 'archivo')));
app.use('/librerias/fuentes/plex-mono', express.static(path.join(modulos, '@fontsource', 'ibm-plex-mono')));

/* ---------- Páginas y recursos estáticos ---------- */
app.use(express.static(path.join(raiz, 'publico'), { extensions: ['html'] }));

/* ---------- API ---------- */
// Envuelve los manejadores async para que los errores lleguen al manejador central.
const asincrono = (enrutador) => {
  enrutador.stack.forEach((capa) => {
    if (!capa.route) return;
    capa.route.stack.forEach((paso) => {
      const original = paso.handle;
      if (original.length > 3) return;
      paso.handle = (req, res, next) => Promise.resolve(original(req, res, next)).catch(next);
    });
  });
  return enrutador;
};

app.use('/api/publico', asincrono(require('./rutas/publico')));
app.use('/api/autenticacion', asincrono(require('./rutas/autenticacion')));
app.use('/api/catalogos', autenticar, asincrono(require('./rutas/catalogos')));
app.use('/api/tableros', autenticar, asincrono(require('./rutas/tableros')));
app.use('/api/gestion', autenticar, asincrono(require('./rutas/gestion')));

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta de la API no encontrada.' }));

// Manejador central de errores.
app.use((error, req, res, next) => {
  console.error('[error]', req.method, req.originalUrl, '-', error.message);
  if (res.headersSent) return next(error);
  res.status(error.estado || 500).json({ error: error.estado ? error.message : 'Error interno del servidor. Revise la consola.' });
});

/* ---------- Arranque ---------- */
// Antes de escuchar, se comprueba que exista la base de datos y tenga usuarios.
if (!existeArchivo()) {
  console.error(`\n✖ No existe la base de datos: ${rutaBaseDatos}\n  Ejecute primero:  npm run instalar-bd\n`);
  process.exit(1);
}
consulta('SELECT 1 FROM usuario LIMIT 1')
  .then(() => {
    app.listen(puerto, () => {
      console.log('\n  TITAN GLOBAL MINING · Sistema de Inteligencia de Negocios');
      console.log(`  ➜ Abra en el navegador:  http://localhost:${puerto}\n`);
    });
  })
  .catch((error) => {
    console.error('\n✖ No se pudo usar la base de datos:', error.message);
    console.error('  Ejecute antes:  npm run instalar-bd\n');
    process.exit(1);
  });
