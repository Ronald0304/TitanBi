/**
- =============================================================================
- PANEL: USUARIOS Y PERMISOS  (CU16, RF18)
- HTML: paneles/usuarios.html   ·   CSS: css/paneles/usuarios.css
- Rol que lo ve: Administrador del Sistema.
- =============================================================================
- Crear, modificar y desactivar usuarios; asignar rol (actor), países que
- puede ver (RNF05) y, para los gerentes de unidad, su unidad (RN04).
- Todo cambio queda registrado en la auditoría.
- Datos: GET/POST /api/gestion/usuarios · PUT /api/gestion/usuarios/:id
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerTexto, esc, dialogo, aviso } from '../comun/componentes.js';
import { ROLES } from '../comun/roles.js';

let usuarios = [];

iniciarPanel({
  id: 'usuarios',
  filtros: [],
  preparar: prepararAcciones,
  cargar: cargarUsuarios
});

/** Una sola vez: conecta el botón de creación de usuario. */
function prepararAcciones(ctx) {
  document.getElementById('boton-nuevo-usuario').addEventListener('click', async () => {
    const datos = await dialogo({ titulo: 'Nuevo usuario', cuerpo: formularioUsuario(ctx) });
    if (datos) guardar(ctx, datos);
  });
}

async function cargarUsuarios(ctx) {
  usuarios = await ctx.api.obtener('/api/gestion/usuarios');
  ponerTexto('resumen-usuarios', `${usuarios.filter((u) => u.activo).length} activos de ${usuarios.length}`);

  pintarTabla('tabla-usuarios', [
    {
      clave: 'nombre',
      titulo: 'Nombre',
      formato: (v, f) => `<b>${esc(v)}</b><br><small class="texto-tenue">${esc(f.correo)}</small>`
    },
    // El color de la pastilla es el acento del rol (dato dinámico, por eso va en style).
    {
      clave: 'tipo',
      titulo: 'Rol',
      formato: (v) => `<span class="pastilla" style="color:${ROLES[v].acento}">${esc(ROLES[v].nombre)}</span>`
    },
    { clave: 'cargo', titulo: 'Cargo' },
    { clave: 'unidad', titulo: 'Unidad', formato: (v) => esc(v || '—') },
    { clave: 'paises', titulo: 'Países', formato: (v) => esc(v.join(', ')) },
    { clave: 'ultimo_acceso', titulo: 'Último acceso', formato: (v) => esc(v || 'Nunca') },
    {
      clave: 'activo',
      titulo: 'Estado',
      formato: (v) => `<span class="pastilla ${v ? 'ATENDIDA' : 'RECHAZADA'}">${v ? 'Activo' : 'Inactivo'}</span>`
    },
    {
      clave: 'id_usuario',
      titulo: '',
      formato: (v) => `<button class="boton boton-linea boton-chico" data-editar="${v}">Editar</button>`
    }
  ], usuarios);

  document.querySelectorAll('[data-editar]').forEach((b) => {
    b.addEventListener('click', async () => {
      const u = usuarios.find((x) => String(x.id_usuario) === b.dataset.editar);
      const datos = await dialogo({ titulo: `Editar a ${u.nombre}`, cuerpo: formularioUsuario(ctx, u) });
      if (datos) guardar(ctx, datos, u.id_usuario);
    });
  });

  ctx.exportable = {
    titulo: 'Usuarios',
    columnas: [
      { clave: 'nombre', titulo: 'Nombre' },
      { clave: 'correo', titulo: 'Correo' },
      { clave: 'tipo', titulo: 'Rol' },
      { clave: 'cargo', titulo: 'Cargo' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'activo', titulo: 'Activo' },
      { clave: 'ultimo_acceso', titulo: 'Último acceso' }
    ],
    filas: usuarios
  };
}

/** HTML del formulario de usuario (nuevo o edición) que se muestra en el diálogo. */
function formularioUsuario(ctx, u = {}) {
  const paises = ctx.catalogos.paises;
  const mineras = ctx.catalogos.unidades.filter((x) => x.tipo_operacion === 'UNIDAD_MINERA');

  return `<div class="formulario">
    <label class="campo completo">Nombre completo<input class="entrada" name="nombre" required value="${esc(u.nombre || '')}"></label>
    <label class="campo">Correo<input class="entrada" type="email" name="correo" required value="${esc(u.correo || '')}"></label>
    <label class="campo">Cargo<input class="entrada" name="cargo" required value="${esc(u.cargo || '')}"></label>
    <label class="campo">Rol (actor)<select class="entrada" name="tipo">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}" ${u.tipo === k ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></label>
    <label class="campo">Unidad (solo gerente de unidad)<select class="entrada" name="id_unidad"><option value="">—</option>${mineras.map((m) => `<option value="${m.id_unidad}" ${u.id_unidad === m.id_unidad ? 'selected' : ''}>${esc(m.codigo)}</option>`).join('')}</select></label>
    <div class="campo completo">Países que puede ver (RNF05)
      <div class="casillas">${paises.map((p) => `<label><input type="checkbox" name="paises" value="${p.codigo_iso}" ${!u.paises || u.paises.includes(p.codigo_iso) ? 'checked' : ''}> ${esc(p.nombre)}</label>`).join('')}</div>
    </div>
    <label class="campo">${u.id_usuario ? 'Nueva contraseña (opcional)' : 'Contraseña'}<input class="entrada" type="password" name="clave" ${u.id_usuario ? '' : 'required'} minlength="8"></label>
    ${u.id_usuario ? `<label class="campo">Estado<select class="entrada" name="activo"><option value="true" ${u.activo ? 'selected' : ''}>Activo</option><option value="false" ${!u.activo ? 'selected' : ''}>Desactivado</option></select></label>` : ''}
  </div>`;
}

/** Envía el formulario al servidor (POST si es nuevo, PUT si se edita). */
async function guardar(ctx, datos, id) {
  const cuerpo = Object.fromEntries(datos);
  cuerpo.paises = datos.getAll('paises');
  cuerpo.id_unidad = cuerpo.id_unidad ? Number(cuerpo.id_unidad) : null;
  cuerpo.activo = cuerpo.activo !== 'false';

  try {
    if (id) await ctx.api.actualizar(`/api/gestion/usuarios/${id}`, cuerpo);
    else await ctx.api.enviar('/api/gestion/usuarios', cuerpo);
    aviso('Usuario guardado y registrado en auditoría.');
    ctx.recargar();
  } catch (error) {
    aviso(error.message, 'error');
  }
}