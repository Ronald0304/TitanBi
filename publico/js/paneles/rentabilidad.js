/** Ranking financiero exclusivo para Alta Gerencia y Gerencia Financiera. */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla } from '../comun/componentes.js';
import { crear, base, ejeCategoria, ejeValor, tema } from '../comun/graficos.js';
import { num, usdM, mes } from '../comun/formato.js';

iniciarPanel({
  id: 'rentabilidad',
  filtros: ['periodo', 'pais'],
  cargar: cargarRanking
});

async function cargarRanking(ctx) {
  const d = await ctx.api.obtener('/api/tableros/rentabilidad', ctx.filtrosApi(['periodo', 'pais']));
  const filas = d.ranking.filter((f) => f.ingresos > 0);
  const t = tema();

  crear('grafico-ranking', base({
    tooltip: { ...base().tooltip, formatter: (p) => `${p[0].name}<br>Margen EBITDA: <b>${num(p[0].value, 1)} %</b>` },
    grid: { left: 8, right: 24, top: 20, bottom: 8, containLabel: true },
    xAxis: ejeValor({ axisLabel: { formatter: '{value} %' }, name: 'Margen EBITDA' }),
    yAxis: ejeCategoria(filas.map((f) => f.unidad).reverse()),
    series: [{
      type: 'bar',
      data: filas.map((f) => ({
        value: f.margen,
        itemStyle: {
          color: f.margen >= 20 ? t.verde : f.margen >= 10 ? t.amarillo : t.rojo,
          borderRadius: [0, 5, 5, 0]
        }
      })).reverse(),
      barWidth: '55%',
      label: { show: true, position: 'right', formatter: (p) => `${num(p.value, 1)} %` }
    }]
  }));

  pintarTabla('tabla-ranking', [
    { clave: 'posicion', titulo: 'Posición', numero: true },
    { clave: 'unidad', titulo: 'Código' },
    { clave: 'nombre', titulo: 'Unidad minera' },
    { clave: 'ingresos', titulo: 'Ingresos', numero: true, formato: (v) => usdM(v) },
    { clave: 'costos', titulo: 'Costos', numero: true, formato: (v) => usdM(v) },
    { clave: 'ebitda', titulo: 'EBITDA', numero: true, formato: (v) => usdM(v) },
    { clave: 'margen', titulo: 'Margen EBITDA', numero: true, formato: (v) => (v == null ? '—' : `${num(v, 1)} %`) },
    { clave: 'cash_cost', titulo: 'Cash Cost', numero: true, formato: (v) => (v == null ? '—' : `${num(v, 1)} USD/t`) }
  ], filas);

  ctx.exportable = {
    titulo: 'Ranking de rentabilidad por unidad',
    columnas: [
      { clave: 'posicion', titulo: 'Posición' },
      { clave: 'unidad', titulo: 'Unidad' },
      { clave: 'nombre', titulo: 'Nombre' },
      { clave: 'ingresos', titulo: 'Ingresos USD' },
      { clave: 'costos', titulo: 'Costos USD' },
      { clave: 'ebitda', titulo: 'EBITDA USD' },
      { clave: 'margen', titulo: 'Margen EBITDA %' },
      { clave: 'cash_cost', titulo: 'Cash Cost USD/t' }
    ],
    filas
  };

  document.querySelectorAll('.texto-mes').forEach((el) => {
    el.textContent = mes(d.periodo);
  });
}