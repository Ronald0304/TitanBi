/**
- =============================================================================
- PANEL: ACTUALIZACIÓN DE DATOS  (CU01, CU02, CU03)
- HTML: paneles/cargas.html   ·   CSS: css/paneles/cargas.css
- Rol que lo ve: Administrador del Sistema.
- =============================================================================
- El botón «Ejecutar actualización ahora» simula la carga nocturna:
-   1. Extrae de las 5 fuentes lo que falte hasta el día anterior.
-   2. Valida (RN10: si se rechaza 2 % o más de los registros, la carga se RECHAZA).
-   3. Convierte a USD, publica y recalcula el data mart y las alertas.
- La casilla «Simular errores» fuerza un rechazo para demostrar la regla RN10.
- El proceso está en servidor/servicios/actualizadorDatos.js.
- Datos: GET /api/gestion/cargas · POST /api/gestion/cargas/ejecutar
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerHtml, ponerTexto, esc, aviso } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, tema } from '../comun/graficos.js';
import { num } from '../comun/formato.js';

iniciarPanel({
  id: 'cargas',
  filtros: [],
  preparar: prepararBoton,
  cargar: cargarHistorial
});

/** Una sola vez: el botón que ejecuta la actualización. */
function prepararBoton(ctx) {
  const boton = document.getElementById('boton-ejecutar');

  boton.addEventListener('click', async () => {
    boton.disabled = true;
    boton.textContent = 'Extrayendo y validando…';

    try {
      const r = await ctx.api.enviar('/api/gestion/cargas/ejecutar', {
        simularErrores: document.getElementById('simular-errores').checked
      });
      ponerHtml('resultado-carga', `<div class="lista">${r.cargas.map((x) => `<div class="item item-simple">
          <div><h3>${esc(x.fuente)}</h3><p>${esc(x.observacion)}</p></div><span class="pastilla ${x.estado}">${x.estado}</span></div>`).join('')}</div>
        <p class="ficha-modelo">Días nuevos: ${r.diasNuevos} · alertas nuevas: ${r.alertasNuevas} · alertas escaladas: ${r.alertasEscaladas}</p>`);
      aviso('Actualización terminada.');
      ctx.actualizarAlertas();
      ctx.recargar();
    } catch (error) {
      aviso(error.message, 'error');
    }

    boton.disabled = false;
    boton.textContent = 'Ejecutar actualización ahora';
  });
}

async function cargarHistorial(ctx) {
  const cargas = await ctx.api.obtener('/api/gestion/cargas');
  const ultima = cargas[0];
  const rechazadas = cargas.filter((x) => x.estado === 'RECHAZADA').length;
  const t = tema();

  /* ---------- 1. Contadores ---------- */
  ponerTexto('valor-ultima', ultima ? ultima.inicio.slice(0, 16) : '—');
  ponerTexto('valor-publicadas', cargas.length - rechazadas);
  ponerTexto('texto-total', cargas.length);
  ponerTexto('valor-rechazadas', rechazadas);

  /* ---------- 2. Gráfico: registros leídos y rechazados ---------- */
  const deUnidades = cargas.filter((x) => x.fuente.startsWith('Sistemas')).reverse();

  crear('grafico-cargas', base({
    legend: { ...base().legend, data: ['Leídos', 'Rechazados'] },
    xAxis: ejeCategoria(deUnidades.map((x) => x.inicio.slice(5, 10))),
    yAxis: [ejeValor(), ejeValor({ splitLine: { show: false } })],
    series: [
      {
        name: 'Leídos',
        type: 'bar',
        data: deUnidades.map((x) => x.registros_leidos),
        itemStyle: { color: t.azul, borderRadius: [3, 3, 0, 0] }
      },
      // Punto rojo = carga rechazada (RN10); verde = publicada.
      {
        name: 'Rechazados',
        type: 'line',
        yAxisIndex: 1,
        symbolSize: 9,
        data: deUnidades.map((x) => ({
          value: x.registros_rechazados,
          itemStyle: { color: x.estado === 'RECHAZADA' ? t.rojo : t.verde }
        }))
      }
    ]
  }));

  /* ---------- 3. Tabla: historial de cargas ---------- */
  pintarTabla('tabla-cargas', [
    { clave: 'id_carga', titulo: 'N°', numero: true },
    { clave: 'fuente', titulo: 'Fuente' },
    { clave: 'inicio', titulo: 'Inicio' },
    { clave: 'fin', titulo: 'Fin' },
    { clave: 'registros_leidos', titulo: 'Leídos', numero: true },
    { clave: 'registros_rechazados', titulo: 'Rechazados', numero: true },
    {
      clave: 'tasa',
      titulo: 'Rechazo',
      numero: true,
      formato: (v, f) => `${num(f.registros_leidos ? f.registros_rechazados / f.registros_leidos * 100 : 0, 2)} %`
    },
    { clave: 'estado', titulo: 'Estado', formato: (v) => `<span class="pastilla ${v}">${v}</span>` },
    { clave: 'observacion', titulo: 'Observación' }
  ], cargas, { alta: true });

  ctx.exportable = {
    titulo: 'Historial de cargas',
    columnas: [
      { clave: 'id_carga', titulo: 'N°' },
      { clave: 'fuente', titulo: 'Fuente' },
      { clave: 'inicio', titulo: 'Inicio' },
      { clave: 'registros_leidos', titulo: 'Leídos' },
      { clave: 'registros_rechazados', titulo: 'Rechazados' },
      { clave: 'estado', titulo: 'Estado' },
      { clave: 'observacion', titulo: 'Observación' }
    ],
    filas: cargas
  };
}