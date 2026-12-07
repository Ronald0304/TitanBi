/**
- =============================================================================
- PANEL: REGISTRAR PRODUCCIÓN
- HTML: paneles/registro.html   ·   CSS: css/paneles/registro.css
- Rol que lo ve: Gerente de Unidad.
- =============================================================================
- El gerente carga el parte diario de su planta concentradora. El servidor:
-   - rechaza fechas futuras o de meses ya cerrados (RN05),
-   - rechaza valores fuera de rango (RN06),
-   - calcula el contenido fino = toneladas × ley × recuperación (RN07),
-   - recalcula el data mart para que la gerencia lo vea al instante.
- Datos: GET/POST /api/gestion/unidad/produccion
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerHtml, ponerTexto, esc, aviso } from '../comun/componentes.js';
import { num } from '../comun/formato.js';

iniciarPanel({
  id: 'registro',
  filtros: [],
  preparar: prepararFormulario,
  cargar: cargarRegistros
});

/** Una sola vez: fecha máxima, cálculo en vivo y envío del formulario. */
function prepararFormulario(ctx) {
  const form = document.getElementById('formulario-produccion');
  const hoy = new Date().toISOString().slice(0, 10);
  form.fecha.max = hoy;
  form.fecha.value = hoy;
  ponerTexto('texto-unidad', ctx.usuario.codigo_unidad);

  // Mientras se escribe, se muestra el contenido fino calculado (RN07).
  form.addEventListener('input', () => {
    const t = Number(form.toneladas_tratadas.value);
    const l = Number(form.ley_pct.value) / 100;
    const r = Number(form.recuperacion_pct.value) / 100;

    if (t && l && r) {
      ponerHtml(
        'calculo-fino',
        `Contenido fino = ${num(t)} × ${num(l * 100, 3)} % × ${num(r * 100, 1)} % = <b>${num(t * l * r, 2)} t</b>`
      );
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    try {
      const r = await ctx.api.enviar('/api/gestion/unidad/produccion', Object.fromEntries(new FormData(form)));
      aviso(`Registrado: ${num(r.contenido_fino, 2)} t de contenido fino. La gerencia ya lo ve en sus tableros.`);
      ctx.recargar();
    } catch (error) {
      aviso(error.message, 'error');
    }
  });
}

async function cargarRegistros(ctx) {
  const recientes = await ctx.api.obtener('/api/gestion/unidad/produccion');

  // Minerales que explota la unidad (los que aparecen en sus registros).
  const propios = [...new Set(recientes.map((r) => r.mineral))];
  const selector = document.getElementById('formulario-produccion').id_mineral;

  if (!selector.options.length) {
    selector.innerHTML = ctx.catalogos.minerales
      .filter((m) => propios.includes(m.nombre))
      .map((m) => `<option value="${m.id_mineral}">${esc(m.nombre)}</option>`)
      .join('');
  }

  pintarTabla('tabla-registros', [
    { clave: 'fecha', titulo: 'Fecha' },
    { clave: 'tipo', titulo: 'Área', formato: (v) => (v === 'MINA' ? 'Mina' : 'Planta') },
    { clave: 'mineral', titulo: 'Mineral' },
    {
      clave: 'toneladas_tratadas',
      titulo: 'T tratadas',
      numero: true,
      formato: (v, f) => (f.tipo === 'MINA' ? num(f.toneladas_extraidas) + ' ext.' : num(v))
    },
    { clave: 'ley_pct', titulo: 'Ley %', numero: true, decimales: 3 },
    { clave: 'contenido_fino', titulo: 'Fino (t)', numero: true, decimales: 1 },
    {
      clave: 'origen',
      titulo: 'Origen',
      formato: (v) => `<span class="pastilla ${v === 'REGISTRO_MANUAL' ? 'MEDIO' : ''}">${v === 'REGISTRO_MANUAL' ? 'Registro manual' : 'Carga automática'}</span>`
    }
  ], recientes, { alta: true });

  ctx.exportable = {
    titulo: 'Registros de producción',
    columnas: [
      { clave: 'fecha', titulo: 'Fecha' },
      { clave: 'tipo', titulo: 'Área' },
      { clave: 'mineral', titulo: 'Mineral' },
      { clave: 'toneladas_tratadas', titulo: 'T tratadas' },
      { clave: 'ley_pct', titulo: 'Ley %' },
      { clave: 'contenido_fino', titulo: 'Fino t' },
      { clave: 'origen', titulo: 'Origen' }
    ],
    filas: recientes
  };
}