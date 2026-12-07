/**
- =============================================================================
- PANEL: SIMULADOR DE ESCENARIOS  (CU22, RF27)
- HTML: paneles/simulador.html   ·   CSS: css/paneles/simulador.css
- Roles que lo ven: Alta Gerencia y Gerente Financiero.
- =============================================================================
- El usuario mueve 4 deslizadores (precio, tipo de cambio, producción y
- costos) y el servidor recalcula ingresos y EBITDA anuales sobre la base de
- los últimos 12 meses reales. Puede guardar el escenario con un nombre.
- Datos: GET  /api/tableros/simulador-base   (escenarios guardados)
-        POST /api/gestion/escenarios/simular (cálculo; guardar=true lo guarda)
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, ponerHtml, ponerTexto, aviso } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, paleta, tema } from '../comun/graficos.js';
import { num, usd, usdM, conSigno } from '../comun/formato.js';

/** Nombre de cada deslizador del formulario (atributo name en el HTML). */
const VARIABLES = ['var_precio_pct', 'var_tc_pct', 'var_produccion_pct', 'var_costos_pct'];

/** Escenarios rápidos: los botones de arriba del formulario. */
const ESCENARIOS_RAPIDOS = {
  'Caída de precios del 15 %': { var_precio_pct: -15 },
  'Superciclo del cobre': { var_precio_pct: 20, var_produccion_pct: 3 },
  'Paro de 2 semanas': { var_produccion_pct: -5, var_costos_pct: 2 },
  'Devaluación regional': { var_tc_pct: 10 }
};

iniciarPanel({
  id: 'simulador',
  filtros: [],
  preparar: prepararFormulario,
  cargar: cargarEscenarios
});

/** Conecta el formulario UNA sola vez (deslizadores, botones y guardar). */
function prepararFormulario(ctx) {
  const form = document.getElementById('formulario-escenario');
  const valores = () => Object.fromEntries(VARIABLES.map((k) => [k, Number(form[k].value)]));

  // Botones de escenarios rápidos.
  const rapidos = document.getElementById('escenarios-rapidos');
  rapidos.innerHTML = Object.keys(ESCENARIOS_RAPIDOS)
    .map((n) => `<button type="button" data-escenario="${n}">${n}</button>`)
    .join('');

  rapidos.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      const e = ESCENARIOS_RAPIDOS[b.dataset.escenario];
      VARIABLES.forEach((k) => {
        form[k].value = e[k] || 0;
      });
      form.nombre.value = b.dataset.escenario;
      calcular(ctx, valores());
    });
  });

  // Al mover un deslizador se recalcula (con una pequeña espera para no saturar al servidor).
  let espera;
  form.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(() => calcular(ctx, valores()), 150);
  });

  document.getElementById('boton-reiniciar').addEventListener('click', () => {
    VARIABLES.forEach((k) => {
      form[k].value = 0;
    });
    calcular(ctx, valores());
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    await calcular(ctx, valores(), true, form.nombre.value);
    aviso('Escenario guardado.');
    ctx.recargar();
  });

  calcular(ctx, valores());
}

/** Pide el cálculo al servidor y actualiza tarjetas y gráfico. */
async function calcular(ctx, valores, guardar = false, nombre = '') {
  const form = document.getElementById('formulario-escenario');
  // Texto «+10 %» al lado de cada deslizador.
  VARIABLES.forEach((k) => {
    form[k].nextElementSibling.textContent = conSigno(Number(form[k].value), 0);
  });

  const r = await ctx.api.enviar('/api/gestion/escenarios/simular', { ...valores, guardar, nombre });

  // Tarjetas de resultado.
  ponerTexto('resultado-ingreso', usdM(r.escenario.ingreso / 1e6, 0));
  ponerTexto('resultado-ebitda', usdM(r.escenario.ebitda / 1e6, 0));
  ponerHtml(
    'variacion-ingreso',
    `<span class="${r.variacion.ingreso >= 0 ? 'sube' : 'baja'}">${conSigno(r.variacion.ingreso * 100)}</span> vs. base ${usd(r.base.ingreso)}`
  );
  ponerHtml(
    'variacion-ebitda',
    `<span class="${r.variacion.ebitda >= 0 ? 'sube' : 'baja'}">${conSigno(r.variacion.ebitda * 100)}</span> · margen ${num(r.variacion.margen * 100, 1)} % (base ${num(r.variacion.margen_base * 100, 1)} %)`
  );

  // Gráfico: base real contra escenario.
  const t = tema();
  const categorias = ['Ingresos', 'Costos operativos', 'Transporte', 'Regalías', 'EBITDA'];
  const millones = (o) => [o.ingreso, o.costos, o.transporte, o.regalias, o.ebitda].map((x) => Math.round(x / 1e5) / 10);

  crear('grafico-escenario', base({
    legend: { ...base().legend, data: ['Base real', 'Escenario'] },
    xAxis: ejeCategoria(categorias, { axisLabel: { interval: 0, color: t.suave, fontSize: 11 } }),
    yAxis: ejeValor(),
    series: [
      {
        name: 'Base real',
        type: 'bar',
        data: millones(r.base),
        itemStyle: { color: t.gris, borderRadius: [4, 4, 0, 0] }
      },
      {
        name: 'Escenario',
        type: 'bar',
        data: millones(r.escenario),
        itemStyle: { color: paleta()[0], borderRadius: [4, 4, 0, 0] },
        label: { show: true, position: 'top', color: t.fuerte, formatter: (p) => num(p.value, 0) }
      }
    ]
  }));
}

/** Tabla de escenarios guardados (se vuelve a pedir al guardar uno nuevo). */
async function cargarEscenarios(ctx) {
  const d = await ctx.api.obtener('/api/tableros/simulador-base');

  pintarTabla('tabla-escenarios', [
    { clave: 'fecha', titulo: 'Fecha', formato: (v) => String(v).slice(0, 16).replace('T', ' ') },
    { clave: 'nombre', titulo: 'Escenario' },
    { clave: 'autor', titulo: 'Autor' },
    { clave: 'var_precio_pct', titulo: 'Precio', numero: true, formato: (v) => conSigno(v, 0) },
    { clave: 'var_tc_pct', titulo: 'Tipo de cambio', numero: true, formato: (v) => conSigno(v, 0) },
    { clave: 'var_produccion_pct', titulo: 'Producción', numero: true, formato: (v) => conSigno(v, 0) },
    { clave: 'var_costos_pct', titulo: 'Costos', numero: true, formato: (v) => conSigno(v, 0) },
    { clave: 'ingreso_resultante_usd', titulo: 'Ingreso', numero: true, formato: (v) => usd(v) },
    { clave: 'ebitda_resultante_usd', titulo: 'EBITDA', numero: true, formato: (v) => usd(v) }
  ], d.escenarios);

  ctx.exportable = {
    titulo: 'Escenarios simulados',
    columnas: [
      { clave: 'nombre', titulo: 'Escenario' },
      { clave: 'var_precio_pct', titulo: 'Precio %' },
      { clave: 'var_tc_pct', titulo: 'TC %' },
      { clave: 'var_produccion_pct', titulo: 'Producción %' },
      { clave: 'ingreso_resultante_usd', titulo: 'Ingreso USD' },
      { clave: 'ebitda_resultante_usd', titulo: 'EBITDA USD' }
    ],
    filas: d.escenarios
  };
}