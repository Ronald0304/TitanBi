/**
- =============================================================================
- PANEL: PLAN DE PRODUCCIÓN  (RF21)
- HTML: paneles/plan.html   ·   CSS: css/paneles/plan.css
- Rol que lo ve: Analista BI.
- =============================================================================
- Tabla de metas mensuales por unidad, área y mineral (una columna por mes).
-   - Mina: toneladas a extraer · Planta: contenido fino (t).
-   - Los meses ya CERRADOS se ven en gris y no se editan (RN05).
-   - Los meses abiertos tienen una caja numérica: al cambiarla se guarda
-     y el data mart se recalcula (los tableros usan la nueva meta).
- Datos: GET /api/gestion/plan?anio=2026 · PUT /api/gestion/plan/:id
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarPestanas, ponerHtml, ponerTexto, esc, aviso } from '../comun/componentes.js';
import { num, mesCorto, nombre } from '../comun/formato.js';

iniciarPanel({
  id: 'plan',
  filtros: ['pais', 'unidad'],
  cargar: cargarPlan
});

async function cargarPlan(ctx) {
  const anioActual = Number(ctx.catalogos.periodoActual.slice(0, 4));
  const anio = Number(ctx.parametros.anio) || anioActual;
  const d = await ctx.api.obtener('/api/gestion/plan', { ...ctx.filtrosApi(['pais', 'unidad']), anio });
  const editable = ctx.usuario.tipo === 'ANALISTA_BI';

  /* ---------- 1. Agrupar: una fila por unidad + área + mineral ---------- */
  const meses = [...new Set(d.filas.map((f) => f.periodo))];
  const grupos = Object.values(d.filas.reduce((a, f) => {
    const clave = `${f.unidad}|${f.area}|${f.mineral}`;
    (a[clave] ||= { unidad: f.unidad, area: f.area, mineral: f.mineral, celdas: {} }).celdas[f.periodo] = f;
    return a;
  }, {}));

  /* ---------- 2. Títulos y pestañas de año ---------- */
  ponerTexto('texto-anio', anio);
  ponerTexto('texto-cierre', d.cierre.slice(0, 7));
  pintarPestanas(
    'pestanas-anio',
    [anioActual - 1, anioActual, anioActual + 1].map((a) => [a, a]),
    anio,
    (a) => ctx.irA('plan', { anio: a })
  );

  /* ---------- 3. Tabla con una caja editable por mes abierto ---------- */
  const celda = (f) => {
    if (!f) return '<td></td>';
    const valor = f.area === 'MINA' ? f.toneladas_plan : f.contenido_fino_plan;

    if (f.cerrado || !editable) {
      return `<td class="num${f.cerrado ? ' celda-cerrada' : ''}" title="${f.cerrado ? 'Período cerrado (RN05)' : ''}">${num(valor, 0)}</td>`;
    }

    return `<td class="num"><input class="entrada celda-plan" type="number" min="0" step="1" value="${Math.round(valor)}"
      data-id="${f.id_plan}" data-area="${f.area}" data-toneladas="${f.toneladas_plan}" data-fino="${f.contenido_fino_plan}"></td>`;
  };

  const total = (g) => Object.values(g.celdas).reduce(
    (a, f) => a + (f.area === 'MINA' ? f.toneladas_plan : f.contenido_fino_plan),
    0
  );

  ponerHtml('tabla-plan', grupos.length ? `
    <div class="tabla-envoltura tabla-alta"><table class="tabla">
      <thead><tr><th>Unidad</th><th>Área</th><th>Mineral</th>${meses.map((m) => `<th class="num">${mesCorto(m)}</th>`).join('')}<th class="num">Total</th></tr></thead>
      <tbody>${grupos.map((g) => `<tr><td>${esc(g.unidad)}</td><td>${nombre(g.area)}</td><td>${esc(g.mineral)}</td>
        ${meses.map((m) => celda(g.celdas[m])).join('')}<td class="num"><b>${num(total(g), 0)}</b></td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="vacio">No hay plan registrado para este año.</p>');

  /* ---------- 4. Guardar al cambiar una caja ---------- */
  document.querySelectorAll('input.celda-plan').forEach((caja) => {
    caja.addEventListener('change', async () => {
      const esMina = caja.dataset.area === 'MINA';
      const valor = Number(caja.value);
      // En planta se edita el contenido fino y las toneladas se ajustan en la misma proporción.
      const datos = esMina
        ? { toneladas_plan: valor, contenido_fino_plan: 0 }
        : {
          contenido_fino_plan: valor,
          toneladas_plan: Number(caja.dataset.toneladas) * (valor / (Number(caja.dataset.fino) || 1))
        };

      try {
        await ctx.api.actualizar(`/api/gestion/plan/${caja.dataset.id}`, datos);
        caja.classList.add('guardada');
        aviso('Plan actualizado. Los tableros ya usan la nueva meta.');
      } catch (error) {
        aviso(error.message, 'error');
      }
    });
  });

  ctx.exportable = {
    titulo: `Plan de producción ${anio}`,
    columnas: [
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'area', titulo: 'Área' },
      { clave: 'mineral', titulo: 'Mineral' },
      { clave: 'periodo', titulo: 'Mes' },
      { clave: 'toneladas_plan', titulo: 'Toneladas plan' },
      { clave: 'contenido_fino_plan', titulo: 'Fino plan t' }
    ],
    filas: d.filas
  };
}