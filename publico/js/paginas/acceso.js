/**
- acceso.js — Inicio de sesión en dos pasos (correo + contraseña, luego código).
 */
import { ROLES } from '../comun/roles.js';

const $ = (s, r = document) => r.querySelector(s);
const paso1 = $('#paso-credenciales');
const paso2 = $('#paso-codigo');
const casillas = [...paso2.querySelectorAll('.codigo input')];
let idTemporal = null;
let codigoDemo = '';

/** Envía JSON al servidor y devuelve la respuesta o lanza el mensaje de error. */
async function enviar(url, datos) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos)
  });
  const j = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(j.error || 'No se pudo conectar con el servidor.');
  }

  return j;
}

function mostrarError(formulario, texto) {
  const p = formulario.querySelector('.error');
  p.textContent = texto;
  p.hidden = !texto;
}

// Si ya hay una sesión abierta, se va directo al panel.
fetch('/api/autenticacion/yo').then((r) => {
  if (r.ok) location.href = '/panel.html';
});

$('.ver-clave').addEventListener('click', (e) => {
  const entrada = paso1.clave;
  const ver = entrada.type === 'password';
  entrada.type = ver ? 'text' : 'password';
  e.currentTarget.textContent = ver ? 'Ocultar' : 'Ver';
});

paso1.addEventListener('submit', async (e) => {
  e.preventDefault();
  const boton = paso1.querySelector('[type=submit]');

  if (!paso1.correo.value || !paso1.clave.value) {
    return mostrarError(paso1, 'Escriba su correo y su contraseña.');
  }

  boton.disabled = true;
  boton.textContent = 'Verificando…';

  try {
    const r = await enviar('/api/autenticacion/ingresar', {
      correo: paso1.correo.value,
      clave: paso1.clave.value
    });
    idTemporal = r.idTemporal;
    codigoDemo = r.codigoDemo;
    $('#codigo-demo').textContent = codigoDemo;
    mostrarError(paso1, '');
    paso1.hidden = true;
    paso2.hidden = false;
    casillas.forEach((c) => {
      c.value = '';
    });
    casillas[0].focus();
  } catch (error) {
    mostrarError(paso1, error.message);
  } finally {
    boton.disabled = false;
    boton.textContent = 'Continuar';
  }
});

// Casillas del código: avanzan solas y aceptan pegar los 6 dígitos.
casillas.forEach((c, i) => {
  c.addEventListener('input', () => {
    c.value = c.value.replace(/\D/g, '').slice(-1);
    if (c.value && i < casillas.length - 1) casillas[i + 1].focus();
  });

  c.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !c.value && i > 0) casillas[i - 1].focus();
  });

  c.addEventListener('paste', (e) => {
    const texto = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!texto) return;
    e.preventDefault();
    texto.split('').forEach((d, k) => {
      if (casillas[k]) casillas[k].value = d;
    });
  });
});

$('#usar-demo').addEventListener('click', () => {
  codigoDemo.split('').forEach((d, k) => {
    casillas[k].value = d;
  });
  paso2.requestSubmit();
});

$('#volver-credenciales').addEventListener('click', () => {
  paso2.hidden = true;
  paso1.hidden = false;
});

paso2.addEventListener('submit', async (e) => {
  e.preventDefault();
  const codigo = casillas.map((c) => c.value).join('');

  if (codigo.length < 6) {
    return mostrarError(paso2, 'Complete los 6 dígitos.');
  }

  try {
    await enviar('/api/autenticacion/verificar', { idTemporal, codigo });
    location.href = '/panel.html';
  } catch (error) {
    mostrarError(paso2, error.message);
  }
});

/* ---------- Lista de usuarios de prueba (clic = rellenar el formulario) ---------- */
fetch('/api/autenticacion/usuarios-prueba')
  .then((r) => r.json())
  .then((usuarios) => {
    const lista = $('#lista-usuarios');
    lista.innerHTML = '';

    for (const u of usuarios) {
      const rol = ROLES[u.tipo];
      const li = document.createElement('li');
      li.innerHTML = `<button type="button"><span class="punto" style="background:${rol.acento};color:${rol.acento}"></span>
        <span><span class="cargo"></span><span class="correo"></span></span><span class="rol"></span></button>`;
      li.querySelector('.cargo').textContent = u.cargo;
      li.querySelector('.correo').textContent = u.correo;
      li.querySelector('.rol').textContent = u.unidad || rol.nombre.replace('Gerencia de ', '').replace('Gerencia ', '');
      li.querySelector('button').addEventListener('click', () => {
        paso2.hidden = true;
        paso1.hidden = false;
        paso1.correo.value = u.correo;
        paso1.clave.value = 'Titan2026';
        paso1.querySelector('[type=submit]').focus();
      });
      lista.appendChild(li);
    }
  })
  .catch(() => {});