/**
- api.js — Comunicación con el servidor (fetch con JSON).
- Si la sesión expiró (401), se vuelve a la pantalla de acceso.
 */

async function pedir(metodo, url, datos) {
  const opciones = { method: metodo, headers: {} };

  if (datos !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(datos);
  }

  const respuesta = await fetch(url, opciones);

  if (respuesta.status === 401) {
    location.href = '/acceso.html';
    throw new Error('Sesión expirada');
  }

  const cuerpo = await respuesta.json().catch(() => ({}));

  if (!respuesta.ok) {
    throw new Error(cuerpo.error || `Error ${respuesta.status}`);
  }

  return cuerpo;
}

/** Convierte un objeto de filtros en «?clave=valor» (omite los vacíos). */
export function consultaDe(filtros = {}) {
  const p = new URLSearchParams();

  for (const [k, v] of Object.entries(filtros)) {
    if (v !== undefined && v !== null && v !== '') {
      p.set(k, v);
    }
  }

  const texto = p.toString();
  return texto ? `?${texto}` : '';
}

export const api = {
  obtener: (url, filtros) => pedir('GET', url + consultaDe(filtros)),
  enviar: (url, datos) => pedir('POST', url, datos),
  actualizar: (url, datos) => pedir('PUT', url, datos),
  modificar: (url, datos) => pedir('PATCH', url, datos)
};