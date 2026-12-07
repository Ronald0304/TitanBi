/**
- =============================================================================
- PANEL: MODELOS PREDICTIVOS (IA)  (CU20, CU21, RF25, RF26)
- HTML: paneles/modelos.html   ·   CSS: css/paneles/modelos.css
- Roles que lo ven: Analista BI (puede reentrenar) y Analista de Mercados (solo ve).
- =============================================================================
- Ciclo de vida de cada modelo: entrenar → validar con backtesting de 12
- meses (MAPE) → PUBLICAR si cumple el umbral o RECHAZAR (RN16) → la versión
- anterior queda RETIRADA (RN18). La IA no decide sola: sus resultados se
- revisan (RN17). El motor está en servidor/servicios/motorPredictivo.js.
- Datos: GET /api/gestion/modelos · GET /api/gestion/modelos/:id/serie
-        POST /api/gestion/modelos/entrenar
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerHtml, ponerTexto, esc, aviso } from '../comun/componentes.js';
import { opcionPronostico, crear } from '../comun/graficos.js';
import { num, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'modelos',
  filtros: [],
  cargar: cargarModelos
});

async function cargarModelos(ctx) {
  const d = await ctx.api.obtener('/api/gestion/modelos');
  // Última versión de cada modelo (la lista viene ordenada de la más nueva a la más vieja).
  const vigentes = Object.values(d.modelos.reduce((a, m) => {
    const k = m.variable_objetivo + m.alcance;
    if (!a[k]) a[k] = m;
    return a;
  }, {}));
  const elegido = Number(ctx.parametros.modelo) || (vigentes.find((m) => m.estado === 'PUBLICADO') || vigentes[0]).id_modelo;
  const puedeEntrenar = ctx.usuario.tipo === 'ANALISTA_BI';

  /* ---------- 1. Contadores ---------- */
  ponerHtml('cuenta-publicados', `${vigentes.filter((m) => m.estado === 'PUBLICADO').length}<small>de ${vigentes.length}</small>`);
  ponerTexto('cuenta-rechazados', vigentes.filter((m) => m.estado === 'RECHAZADO').length);
  document.getElementById('boton-entrenar-todos').hidden = !puedeEntrenar;

  /* ---------- 2. Tabla de modelos y versiones ---------- */
  pintarTabla('tabla-modelos', [
    { clave: 'nombre', titulo: 'Modelo' },
    { clave: 'variable_objetivo', titulo: 'Variable', formato: (v) => nombre(v) },
    { clave: 'alcance', titulo: 'Alcance' },
    { clave: 'version', titulo: 'Versión', numero: true },
    { clave: 'meses_historia', titulo: 'Meses', numero: true },
    {
      clave: 'mape',
      titulo: 'MAPE',
      numero: true,
      formato: (v, f) => `<span class="${v <= f.umbral_mape ? 'sube' : 'baja'}">${num(v, 2)} %</span>`
    },
    { clave: 'umbral_mape', titulo: 'Umbral', numero: true, formato: (v) => `${num(v, 0)} %` },
    { clave: 'estado', titulo: 'Estado', formato: (v) => `<span class="pastilla ${v}">${v}</span>` },
    { clave: 'entrenado', titulo: 'Entrenado' },
    {
      clave: 'id_modelo',
      titulo: '',
      formato: (v, f) => `<button class="boton boton-linea boton-chico" data-ver="${v}">Ver</button>` +
        (puedeEntrenar
          ? ` <button class="boton boton-linea boton-chico" data-entrenar="${esc(f.variable_objetivo)}|${esc(f.alcance)}">Reentrenar</button>`
          : '')
    }
  ], d.modelos, { alta: true });

  /* ---------- 3. Gráfico del modelo elegido ---------- */
  await verModelo(ctx, elegido);
  document.querySelectorAll('[data-ver]').forEach((b) => {
    b.addEventListener('click', () => {
      verModelo(ctx, b.dataset.ver);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  /* ---------- 4. Botones de reentrenamiento ---------- */
  const entrenar = async (datos, boton) => {
    boton.disabled = true;
    boton.textContent = 'Entrenando…';

    try {
      const r = await ctx.api.enviar('/api/gestion/modelos/entrenar', datos);
      const publicados = r.filter((x) => x.estado === 'PUBLICADO').length;
      aviso(`${r.length} modelo(s) entrenados: ${publicados} publicados, ${r.length - publicados} rechazados por MAPE.`);
      ctx.recargar();
    } catch (error) {
      aviso(error.message, 'error');
    }

    boton.disabled = false;
    boton.textContent = boton.dataset.texto || 'Reentrenar';
  };

  const todos = document.getElementById('boton-entrenar-todos');
  todos.onclick = () => entrenar({}, todos); // onclick (no addEventListener) para no duplicarlo al recargar

  document.querySelectorAll('[data-entrenar]').forEach((b) => {
    b.addEventListener('click', () => {
      const [variable, alcance] = b.dataset.entrenar.split('|');
      entrenar({ variable, alcance }, b);
    });
  });

  ctx.exportable = {
    titulo: 'Modelos predictivos',
    columnas: [
      { clave: 'nombre', titulo: 'Modelo' },
      { clave: 'version', titulo: 'Versión' },
      { clave: 'algoritmo', titulo: 'Algoritmo' },
      { clave: 'mape', titulo: 'MAPE %' },
      { clave: 'umbral_mape', titulo: 'Umbral %' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'entrenado', titulo: 'Entrenado' }
    ],
    filas: d.modelos
  };
}

/** Dibuja la serie histórica y el pronóstico del modelo con ese id. */
async function verModelo(ctx, id) {
  const s = await ctx.api.obtener(`/api/gestion/modelos/${id}/serie`);
  const m = s.modelo;

  crear('grafico-modelo', opcionPronostico({
    historia: s.historia,
    pronostico: s.puntos.length ? { puntos: s.puntos } : null,
    nombre: m.nombre,
    decimales: 1,
    unidad: s.unidadMedida
  }));
  ponerTexto('titulo-serie', `Serie y pronóstico: ${m.nombre}`);
  ponerHtml(
    'ficha-modelo',
    `${esc(m.nombre)} · versión ${m.version} · ${esc(m.algoritmo)} · MAPE ${num(m.mape, 2)} % (umbral ${num(m.umbral_mape, 0)} %) · estado <b>${m.estado}</b>` +
      (m.estado === 'RECHAZADO' ? ' · se muestra el pronóstico del último modelo publicado (RN16)' : '')
  );
}