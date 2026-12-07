/**
- =============================================================================
- PANEL: KPIs Y METAS  (CU12, RF14)
- HTML: paneles/kpis.html   ·   CSS: css/paneles/kpis.css
- Rol que lo ve: Analista BI (es el único que puede editar metas).
- =============================================================================
- Catálogo corporativo: cada KPI tiene UNA fórmula, meta, umbral y responsable
- (RN03). El analista edita meta, umbral y fórmula en un diálogo; el cambio
- queda en auditoría y se aplica en todos los tableros.
- Datos: GET /api/gestion/kpis · GET /api/gestion/kpis/valores · PUT /api/gestion/kpis/:id
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerHtml, ponerTexto, esc, semaforo, dialogo, aviso } from '../comun/componentes.js';
import { num, nombre, mes } from '../comun/formato.js';

iniciarPanel({
  id: 'kpis',
  filtros: ['periodo', 'pais', 'unidad'],
  cargar: cargarKpis
});

async function cargarKpis(ctx) {
  const [catalogo, valores] = await Promise.all([
    ctx.api.obtener('/api/gestion/kpis'),
    ctx.api.obtener('/api/gestion/kpis/valores', ctx.filtrosApi(['periodo', 'pais', 'unidad']))
  ]);
  const valorDe = Object.fromEntries(valores.kpis.map((k) => [k.codigo, k]));
  const filas = catalogo.map((k) => ({ ...k, actual: valorDe[k.codigo] }));
  const cuenta = (estado) => valores.kpis.filter((k) => k.semaforo.estado === estado).length;
  const editable = ctx.usuario.tipo === 'ANALISTA_BI';

  /* ---------- 1. Contadores por color del semáforo ---------- */
  ['VERDE', 'AMARILLO', 'ROJO'].forEach((estado) => {
    ponerHtml(`cuenta-${estado.toLowerCase()}`, `${cuenta(estado)}<small>de ${valores.kpis.length}</small>`);
  });
  document.querySelectorAll('.texto-periodo').forEach((el) => {
    el.textContent = mes(valores.periodo);
  });

  /* ---------- 2. Tabla del catálogo ---------- */
  pintarTabla('tabla-catalogo', [
    { clave: 'codigo', titulo: 'Código', formato: (v) => `<span class="cifra">${esc(v)}</span>` },
    { clave: 'nombre', titulo: 'KPI', formato: (v, f) => `<b>${esc(v)}</b><br><small class="texto-tenue">${esc(f.formula)}</small>` },
    { clave: 'area', titulo: 'Área', formato: (v) => nombre(v) },
    { clave: 'meta', titulo: 'Meta corporativa', numero: true, formato: (v, f) => `${num(v, 2)} ${esc(f.unidad)}` },
    // En costos («menos es mejor») el umbral rojo es «mayor que».
    { clave: 'umbral_rojo', titulo: 'Umbral rojo', numero: true, formato: (v, f) => `${f.mas_es_mejor ? '<' : '>'} ${num(v, 2)}` },
    { clave: 'actual', titulo: 'Valor actual', numero: true, formato: (v) => (v ? `${num(v.valor, 2)}` : '—') },
    { clave: 'estado', titulo: 'Semáforo', formato: (v, f) => (f.actual ? semaforo(f.actual.semaforo.estado, f.actual.semaforo.texto) : '') },
    { clave: 'responsable', titulo: 'Responsable' },
    {
      clave: 'id_kpi',
      titulo: '',
      formato: (v) => (editable
        ? `<button class="boton boton-linea boton-chico" data-editar="${v}">Editar meta</button>`
        : '')
    }
  ], filas);

  /* ---------- 3. Botón «Editar meta»: abre un diálogo con el formulario ---------- */
  document.querySelectorAll('[data-editar]').forEach((b) => {
    b.addEventListener('click', async () => {
      const k = catalogo.find((x) => String(x.id_kpi) === b.dataset.editar);
      const datos = await dialogo({
        titulo: `Editar ${k.nombre}`,
        cuerpo: `<div class="formulario">
          <label class="campo">Meta (${esc(k.unidad)})<input class="entrada" type="number" step="any" name="meta" value="${k.meta}" required></label>
          <label class="campo">Umbral rojo<input class="entrada" type="number" step="any" name="umbral_rojo" value="${k.umbral_rojo}" required></label>
          <label class="campo completo">Fórmula<textarea class="entrada" name="formula" rows="2">${esc(k.formula)}</textarea></label></div>
          <p class="ficha-modelo">El cambio se registra en auditoría y se aplica en todos los tableros.</p>`
      });

      if (!datos) return;

      try {
        await ctx.api.actualizar(`/api/gestion/kpis/${k.id_kpi}`, Object.fromEntries(datos));
        aviso('Meta actualizada.');
        ctx.recargar();
      } catch (error) {
        aviso(error.message, 'error');
      }
    });
  });
  ponerTexto(
    'texto-editable',
    editable ? 'Use «Editar meta» para cambiar meta, umbral o fórmula.' : 'Solo el Analista BI puede editar las metas.'
  );

  ctx.exportable = {
    titulo: 'Catálogo de KPIs',
    columnas: [
      { clave: 'codigo', titulo: 'Código' },
      { clave: 'nombre', titulo: 'KPI' },
      { clave: 'formula', titulo: 'Fórmula' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'meta', titulo: 'Meta' },
      { clave: 'umbral_rojo', titulo: 'Umbral rojo' },
      { clave: 'responsable', titulo: 'Responsable' }
    ],
    filas
  };
}