/**
- =============================================================================
- PANEL: PERFIL POR PAÍS  (CU23, RF28)
- HTML: paneles/perfil-pais.html   ·   CSS: css/paneles/perfil-pais.css
- Rol que lo ve: Alta Gerencia (y Analista BI).
- =============================================================================
- Presenta a Titan en cada país: unidades, minerales, trabajadores,
- producción, ventas y EBITDA, con la proyección a 12 meses de la IA.
- Los países con OFICINAS COMERCIALES (Suiza, China) no producen (RN14): para
- ellos se ocultan los bloques de producción y se muestran gastos y campañas.
-   - Bloques de país productor:  [data-tipo="productor"]
-   - Bloques de oficina:         [data-tipo="oficina"]
- Datos: GET /api/tableros/perfil-pais?iso=BO
- =============================================================================
 */
import { iniciarPanel } from '../marco/marco-panel.js';
import { pintarTabla, pintarPestanas, ponerHtml, ponerTexto, esc, textoFichaModelo } from '../comun/componentes.js';
import { crear, base, ejeValor, ejeMeses, paleta, tema } from '../comun/graficos.js';
import { num, usd, usdM, nombre, toneladas } from '../comun/formato.js';

/** Video de fondo del encabezado según el país (carpeta /medios/videos). */
const VIDEO_PAIS = {
  BO: 'interior-mina',
  PE: 'camion-mina',
  CL: 'tajo-dron-2',
  CH: 'lingotes-estante',
  CN: 'puerto-shanghai'
};

iniciarPanel({
  id: 'perfil-pais',
  filtros: ['periodo'],
  cargar: cargarPerfilPais
});

async function cargarPerfilPais(ctx) {
  /* ---------- 1. Datos del país elegido (?iso=…) ---------- */
  const d = await ctx.api.obtener('/api/tableros/perfil-pais', {
    periodo: ctx.filtros.periodo,
    iso: ctx.parametros.iso || 'BO'
  });
  const p = d.pais;
  const r = d.resumen;
  const esProductor = d.unidades.some((u) => u.tipo_operacion === 'UNIDAD_MINERA');

  /* ---------- 2. Pestañas de países ---------- */
  pintarPestanas(
    'pestanas-pais',
    d.paises.map((x) => [x.codigo_iso, x.nombre]),
    p.codigo_iso,
    (iso) => ctx.irA('perfil-pais', { iso })
  );

  /* ---------- 3. Encabezado con video y cifras rápidas ---------- */
  const video = document.getElementById('video-pais');
  const nuevoVideo = `/medios/videos/${VIDEO_PAIS[p.codigo_iso]}.mp4`;
  if (!video.src.endsWith(nuevoVideo)) video.src = nuevoVideo;

  ponerTexto('titulo-pais', `Titan en ${p.nombre}`);
  ponerTexto('detalle-pais', `Sede: ${p.capital_sede} · moneda local ${p.moneda} · ${d.unidades.map((u) => u.codigo).join(', ')}`);
  ponerHtml(
    'cifras-pais',
    `<div><small>Trabajadores</small><b>${num(r.dotacion)}</b></div>` + (esProductor
      ? `<div><small>Contenido fino 12 m</small><b>${toneladas(r.fino_12m)}</b></div>
         <div><small>Ventas 12 m</small><b>${usd(r.ingreso_12m)}</b></div>
         <div><small>EBITDA 12 m</small><b>${usd(r.ebitda_12m)}</b></div>`
      : `<div><small>Gasto de la oficina 12 m</small><b>${usd(d.gastosOficina.reduce((a, g) => a + g.gasto, 0))}</b></div>`)
  );

  /* ---------- 4. Tabla de unidades del país ---------- */
  const TIPOS = {
    UNIDAD_MINERA: 'Unidad minera',
    CASA_MATRIZ: 'Casa matriz',
    OFICINA_COMERCIAL: 'Oficina comercial'
  };

  pintarTabla('tabla-unidades', [
    { clave: 'codigo', titulo: 'Código' },
    { clave: 'nombre', titulo: 'Unidad' },
    { clave: 'tipo_operacion', titulo: 'Tipo', formato: (v) => TIPOS[v] || v },
    { clave: 'minerales', titulo: 'Minerales', formato: (v) => esc(v || '—') },
    { clave: 'dotacion', titulo: 'Trabajadores', numero: true }
  ], d.unidades);

  /* ---------- 5. Mostrar solo los bloques que corresponden al tipo de país ---------- */
  document.querySelectorAll('[data-tipo="productor"]').forEach((el) => {
    el.hidden = !esProductor;
  });
  document.querySelectorAll('[data-tipo="oficina"]').forEach((el) => {
    el.hidden = esProductor;
  });

  const t = tema();

  if (esProductor) {
    /* ---------- 6a. Gráfico: proyección a 12 meses ---------- */
    const pr = d.proyeccion ? d.proyeccion.puntos : [];
    crear('grafico-proyeccion', base({
      legend: { ...base().legend, data: ['Contenido fino (t)', 'Ingresos proyectados', 'EBITDA proyectado'] },
      xAxis: ejeMeses(pr.map((x) => x.periodo)),
      yAxis: [
        ejeValor({ name: 't', nameTextStyle: { color: t.tenue } }),
        ejeValor({ splitLine: { show: false }, name: 'MUSD', nameTextStyle: { color: t.tenue } })
      ],
      series: [
        {
          name: 'Contenido fino (t)',
          type: 'bar',
          data: pr.map((x) => Math.round(x.fino)),
          barWidth: '45%',
          itemStyle: {
            color: paleta()[0] + '88',
            borderRadius: [4, 4, 0, 0],
            borderType: 'dashed',
            borderColor: paleta()[0],
            borderWidth: 1
          }
        },
        {
          name: 'Ingresos proyectados',
          type: 'line',
          yAxisIndex: 1,
          data: pr.map((x) => Math.round(x.ingreso / 1e5) / 10),
          lineStyle: { type: 'dashed', color: t.fuerte },
          itemStyle: { color: t.fuerte },
          symbolSize: 5
        },
        {
          name: 'EBITDA proyectado',
          type: 'line',
          yAxisIndex: 1,
          data: pr.map((x) => Math.round(x.ebitda / 1e5) / 10),
          lineStyle: { type: 'dashed', color: t.secundario },
          itemStyle: { color: t.secundario },
          symbolSize: 5
        }
      ]
    }));
    ponerHtml('ficha-modelo', textoFichaModelo(d.proyeccion));

    /* ---------- 6b. Gráfico: historia de 24 meses ---------- */
    crear('grafico-historia', base({
      legend: { ...base().legend, data: ['Contenido fino (t)', 'Ingresos', 'EBITDA'] },
      xAxis: ejeMeses(d.historia.map((x) => x.periodo)),
      yAxis: [ejeValor(), ejeValor({ splitLine: { show: false } })],
      series: [
        {
          name: 'Contenido fino (t)',
          type: 'bar',
          data: d.historia.map((x) => Math.round(x.fino)),
          barWidth: '50%',
          itemStyle: { color: t.azul, borderRadius: [3, 3, 0, 0] }
        },
        {
          name: 'Ingresos',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbol: 'none',
          data: d.historia.map((x) => Math.round(x.ingreso / 1e5) / 10)
        },
        {
          name: 'EBITDA',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbol: 'none',
          data: d.historia.map((x) => Math.round(x.ebitda / 1e5) / 10),
          areaStyle: { opacity: 0.12 }
        }
      ]
    }));

    /* ---------- 6c. Gráfico: destinos de las ventas (dona) ---------- */
    crear('grafico-destinos', base({
      legend: { show: false },
      tooltip: { trigger: 'item', formatter: (x) => `${x.name}: <b>${usdM(x.value)}</b>` },
      series: [{
        type: 'pie',
        radius: ['32%', '56%'],
        itemStyle: { borderColor: t.fondo, borderWidth: 2 },
        label: { color: t.suave, fontSize: 11, width: 90, overflow: 'break' },
        data: d.ventasDestino.map((v) => ({ name: v.pais_destino, value: Math.round(v.ingreso * 10) / 10 }))
      }]
    }));
  } else {
    /* ---------- 7a. Gráfico: gasto administrativo de la oficina ---------- */
    crear('grafico-gasto', base({
      xAxis: ejeMeses(d.gastosOficina.map((x) => x.periodo)),
      yAxis: ejeValor(),
      series: [{
        type: 'bar',
        data: d.gastosOficina.map((x) => Math.round(x.gasto)),
        barWidth: '50%',
        itemStyle: { borderRadius: [4, 4, 0, 0] }
      }]
    }));

    /* ---------- 7b. Tabla: campañas gestionadas desde la oficina ---------- */
    pintarTabla('tabla-campanias', [
      { clave: 'inicio', titulo: 'Inicio' },
      { clave: 'nombre', titulo: 'Campaña' },
      { clave: 'canal', titulo: 'Canal', formato: (v) => nombre(v) },
      { clave: 'gasto_usd', titulo: 'Gasto', numero: true, formato: (v) => usd(v) }
    ], d.campanias);
  }

  ctx.exportable = {
    titulo: `Perfil ${p.nombre}`,
    columnas: [
      { clave: 'periodo', titulo: 'Mes' },
      { clave: 'fino', titulo: 'Fino t' },
      { clave: 'ingreso', titulo: 'Ingreso USD' },
      { clave: 'ebitda', titulo: 'EBITDA USD' }
    ],
    filas: d.historia
  };
}