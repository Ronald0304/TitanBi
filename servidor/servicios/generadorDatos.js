/**
 * generadorDatos.js
 * -----------------------------------------------------------------------------
 * Catálogos maestros de Titan Global Mining y generadores de datos de prueba.
 * Lo usan dos procesos:
 *   1) La semilla inicial de la base de datos (base_datos/semilla/sembrar_datos.js).
 *   2) La «Actualización de datos corporativos» (CU01), que simula la extracción
 *      diaria desde los sistemas de planta, laboratorio y ERP de cada unidad.
 *
 * Todos los valores son ILUSTRATIVOS (no reales), pero respetan las reglas de
 * negocio del documento: RN07 (contenido fino = toneladas × ley × recuperación),
 * RN14 (la producción de una unidad es la de su planta concentradora), etc.
 * -----------------------------------------------------------------------------
 */

'use strict';

/* ============================== Utilidades ============================== */

/** Generador pseudoaleatorio con semilla (mulberry32): mismos datos en cada instalación. */
function crearAleatorio(semilla) {
  let s = semilla >>> 0;
  const siguiente = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    numero: siguiente,
    /** Normal(0,1) por Box-Muller. */
    normal() {
      const u = Math.max(siguiente(), 1e-9);
      const v = siguiente();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    entre(min, max) { return min + (max - min) * siguiente(); },
    entero(min, max) { return Math.floor(min + (max - min + 1) * siguiente()); },
    elegir(lista) { return lista[Math.floor(siguiente() * lista.length)]; },
    /** Poisson (algoritmo de Knuth) para eventos raros como accidentes. */
    poisson(lambda) {
      const L = Math.exp(-lambda); let k = 0; let p = 1;
      do { k++; p *= siguiente(); } while (p > L);
      return k - 1;
    }
  };
}

/** Semilla estable a partir de un texto (para que cada día/área tenga su propio azar). */
function semillaDeTexto(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

const fechaISO = (d) => d.toISOString().slice(0, 10);
const primerDiaMes = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const sumarMeses = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
const diasDelMes = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
const redondear = (x, dec = 2) => Math.round(x * 10 ** dec) / 10 ** dec;

/* ============================ Catálogos maestros ============================ */

const PAISES = [
  { codigo_iso: 'BO', nombre: 'Bolivia', moneda: 'BOB', capital_sede: 'La Paz', latitud: -16.4897, longitud: -68.1193 },
  { codigo_iso: 'PE', nombre: 'Perú', moneda: 'PEN', capital_sede: 'Cerro de Pasco', latitud: -10.6675, longitud: -76.2567 },
  { codigo_iso: 'CL', nombre: 'Chile', moneda: 'CLP', capital_sede: 'Antofagasta', latitud: -23.6509, longitud: -70.3975 },
  { codigo_iso: 'CH', nombre: 'Suiza', moneda: 'CHF', capital_sede: 'Ginebra', latitud: 46.2044, longitud: 6.1432 },
  { codigo_iso: 'CN', nombre: 'China', moneda: 'CNY', capital_sede: 'Shanghái', latitud: 31.2304, longitud: 121.4737 }
];

const MINERALES = [
  { codigo: 'Zn', nombre: 'Zinc', unidad_medida: 't', color: '#7C93B8' },
  { codigo: 'Pb', nombre: 'Plomo', unidad_medida: 't', color: '#5B6475' },
  { codigo: 'Ag', nombre: 'Plata', unidad_medida: 't', color: '#C9CED6' },
  { codigo: 'Cu', nombre: 'Cobre', unidad_medida: 't', color: '#C8794A' },
  { codigo: 'Sn', nombre: 'Estaño', unidad_medida: 't', color: '#8FA89B' }
];

/**
 * Unidades operativas. Para las unidades mineras se define la capacidad de
 * tratamiento (t/día), el costo por tonelada tratada (cash cost) y, por mineral,
 * la ley y la recuperación medias de la planta concentradora.
 */
const UNIDADES = [
  {
    codigo: 'CM-BO', nombre: 'Casa Matriz La Paz', tipo_operacion: 'CASA_MATRIZ', codigo_iso: 'BO',
    descripcion: 'Administración corporativa, consolidación, planificación y alta gerencia.'
  },
  {
    codigo: 'UM-BO1', nombre: 'Unidad Minera Cerro Rojo', tipo_operacion: 'UNIDAD_MINERA', codigo_iso: 'BO',
    descripcion: 'Mina subterránea polimetálica en Potosí. Zinc, plomo y plata.',
    toneladas_dia: 6000, cash_cost: 75, lluvias: 0.94,
    minerales: { Zn: { ley: 0.055, rec: 0.88 }, Pb: { ley: 0.026, rec: 0.85 }, Ag: { ley: 0.000025, rec: 0.80 } },
    dotacion: { MINA: 520, PLANTA_CONCENTRADORA: 160, LABORATORIO: 28 }
  },
  {
    codigo: 'UM-BO2', nombre: 'Unidad Minera Valle Alto', tipo_operacion: 'UNIDAD_MINERA', codigo_iso: 'BO',
    descripcion: 'Mina subterránea en Oruro. Zinc, plomo y estaño.',
    toneladas_dia: 5000, cash_cost: 85, lluvias: 0.93,
    minerales: { Zn: { ley: 0.050, rec: 0.86 }, Pb: { ley: 0.024, rec: 0.84 }, Sn: { ley: 0.006, rec: 0.65 } },
    dotacion: { MINA: 480, PLANTA_CONCENTRADORA: 150, LABORATORIO: 24 }
  },
  {
    codigo: 'UM-PE1', nombre: 'Unidad Minera Cumbre Andina', tipo_operacion: 'UNIDAD_MINERA', codigo_iso: 'PE',
    descripcion: 'Operación subterránea en Pasco. Zinc, plomo y plata.',
    toneladas_dia: 7000, cash_cost: 65, lluvias: 0.95,
    minerales: { Zn: { ley: 0.050, rec: 0.89 }, Pb: { ley: 0.022, rec: 0.86 }, Ag: { ley: 0.000020, rec: 0.82 } },
    dotacion: { MINA: 600, PLANTA_CONCENTRADORA: 190, LABORATORIO: 30 }
  },
  {
    codigo: 'UM-CL1', nombre: 'Unidad Minera Sol de Atacama', tipo_operacion: 'UNIDAD_MINERA', codigo_iso: 'CL',
    descripcion: 'Rajo abierto de cobre en Antofagasta.',
    toneladas_dia: 35000, cash_cost: 38, lluvias: 1.0,
    minerales: { Cu: { ley: 0.0095, rec: 0.90 } },
    dotacion: { MINA: 900, PLANTA_CONCENTRADORA: 380, LABORATORIO: 40 }
  },
  {
    codigo: 'OC-CH', nombre: 'Oficina Comercial Ginebra', tipo_operacion: 'OFICINA_COMERCIAL', codigo_iso: 'CH',
    descripcion: 'Comercialización y trading de concentrados.'
  },
  {
    codigo: 'OC-CN', nombre: 'Oficina Comercial Shanghái', tipo_operacion: 'OFICINA_COMERCIAL', codigo_iso: 'CN',
    descripcion: 'Comercialización y atención a fundidoras asiáticas.'
  }
];

const TIPOS_AREA = [
  { tipo: 'MINA', sufijo: 'MIN', nombre: 'Mina' },
  { tipo: 'PLANTA_CONCENTRADORA', sufijo: 'PLA', nombre: 'Planta concentradora' },
  { tipo: 'LABORATORIO', sufijo: 'LAB', nombre: 'Laboratorio' }
];

/** Clientes (nombres ficticios). minerales = lo que compran. */
const CLIENTES = [
  { codigo: 'CL-001', nombre: 'Fundición Pacífico Norte', pais_destino: 'Corea del Sur', tipo: 'FUNDICION', minerales: ['Zn', 'Pb', 'Ag'] },
  { codigo: 'CL-002', nombre: 'Huaxin Nonferrous Smelting', pais_destino: 'China', tipo: 'FUNDICION', minerales: ['Zn', 'Pb', 'Cu', 'Sn'] },
  { codigo: 'CL-003', nombre: 'Rheinland Zink Raffinerie', pais_destino: 'Alemania', tipo: 'REFINERIA', minerales: ['Zn'] },
  { codigo: 'CL-004', nombre: 'Kansai Metal Refinery', pais_destino: 'Japón', tipo: 'REFINERIA', minerales: ['Cu', 'Zn'] },
  { codigo: 'CL-005', nombre: 'Alpine Base Metals Trading', pais_destino: 'Suiza', tipo: 'TRADER', minerales: ['Zn', 'Pb', 'Ag', 'Cu', 'Sn'] },
  { codigo: 'CL-006', nombre: 'Deccan Non-Ferrous', pais_destino: 'India', tipo: 'FUNDICION', minerales: ['Zn', 'Pb', 'Cu'] },
  { codigo: 'CL-007', nombre: 'Scheldt Metals Refining', pais_destino: 'Bélgica', tipo: 'REFINERIA', minerales: ['Pb', 'Ag', 'Sn'] },
  { codigo: 'CL-008', nombre: 'Gulf Coast Copper Works', pais_destino: 'Estados Unidos', tipo: 'REFINERIA', minerales: ['Cu'] },
  { codigo: 'CL-009', nombre: 'Straits Tin Smelting', pais_destino: 'Malasia', tipo: 'FUNDICION', minerales: ['Sn'] },
  { codigo: 'CL-010', nombre: 'Titan Trading Ginebra (intercompañía)', pais_destino: 'Suiza', tipo: 'TRADER', minerales: ['Zn', 'Pb', 'Cu'], intercompania: true }
];

/** Precio medio anual de referencia (USD/t; plata en USD/onza troy). */
const PRECIO_ANUAL = {
  Zn: { 2021: 3300, 2022: 3450, 2023: 2650, 2024: 2780, 2025: 2850, 2026: 2960, 2027: 3000 },
  Pb: { 2021: 2250, 2022: 2150, 2023: 2140, 2024: 2070, 2025: 1990, 2026: 2010, 2027: 2030 },
  Ag: { 2021: 25.2, 2022: 21.8, 2023: 23.4, 2024: 28.3, 2025: 33.5, 2026: 37.0, 2027: 38.0 },
  Cu: { 2021: 9300, 2022: 8800, 2023: 8500, 2024: 9150, 2025: 9650, 2026: 10150, 2027: 10300 },
  Sn: { 2021: 33000, 2022: 31300, 2023: 25900, 2024: 30100, 2025: 33200, 2026: 35400, 2027: 36000 }
};
/** Factor pagable: precio realizado / precio internacional (deducciones del contrato). */
const FACTOR_PAGABLE = { Zn: [0.80, 0.86], Pb: [0.87, 0.92], Ag: [0.90, 0.95], Cu: [0.93, 0.97], Sn: [0.88, 0.93] };
const ONZAS_POR_TONELADA = 32150.75;

/** Tipo de cambio medio (moneda local por 1 USD). */
const TIPO_CAMBIO_BASE = { BO: 6.96, PE: 3.75, CL: 930, CH: 0.89, CN: 7.20 };

/* ============================ Producción diaria ============================ */

/**
 * Factor de condiciones operativas de un día: estacionalidad (temporada de
 * lluvias en los Andes de enero a marzo), tendencia de mejora y eventos
 * específicos de la historia de cada unidad (para que los tableros muestren
 * desvíos y alertas interesantes en los últimos meses).
 */
function factorOperativo(unidad, fecha, inicioHistoria, finHistoria) {
  const mes = fecha.getUTCMonth() + 1;
  const anios = (fecha - inicioHistoria) / (365.25 * 864e5);
  let f = 1 + 0.012 * anios;                                     // mejora continua
  if (mes >= 1 && mes <= 3) f *= unidad.lluvias;                 // temporada de lluvias
  if (mes === 7 && unidad.codigo_iso !== 'CL') f *= 0.97;        // invierno andino
  // Meses que faltan para el fin de la historia (fecha de instalación).
  const mesesAtras = (finHistoria - fecha) / (30.44 * 864e5);
  // Eventos recientes que el sistema debe detectar (relativos al fin de la historia):
  if (unidad.codigo === 'UM-CL1' && mesesAtras < 2.6) f *= 0.89;   // falla de palas en el rajo
  if (unidad.codigo === 'UM-BO2' && mesesAtras < 1.6) f *= 0.91;   // mantenimiento de molinos
  if (unidad.codigo === 'UM-PE1' && mesesAtras < 6) f *= 1.03;     // ampliación de planta
  return f;
}

/**
 * Genera los registros de un día para una unidad minera.
 * Devuelve { mina, planta[], laboratorio } listos para insertar.
 */
function generarDiaUnidad(unidad, fecha, inicioHistoria, finHistoria) {
  const r = crearAleatorio(semillaDeTexto(unidad.codigo + fechaISO(fecha)));
  const base = factorOperativo(unidad, fecha, inicioHistoria, finHistoria);
  let disponibilidad = 0.955 + r.normal() * 0.025;
  // Anomalías: días con caída fuerte (corte de energía, derrumbe, paro). RF29.
  const anomalia = r.numero() < 0.006;
  if (anomalia) disponibilidad *= r.entre(0.35, 0.6);
  const tratadas = Math.max(0, unidad.toneladas_dia * base * Math.min(disponibilidad, 1.04));
  const extraidas = tratadas * r.entre(1.02, 1.08);

  const codigos = Object.keys(unidad.minerales);
  const planta = codigos.map((codigo, i) => {
    const m = unidad.minerales[codigo];
    const ley = m.ley * (1 + r.normal() * 0.035);
    const rec = Math.min(0.97, m.rec * (1 + r.normal() * 0.012));
    return {
      mineral: codigo,
      toneladas_tratadas: redondear(tratadas),
      ley: redondear(ley, 6),
      recuperacion: redondear(rec, 4),
      contenido_fino: redondear(tratadas * ley * rec, 3),   // RN07
      principal: i === 0
    };
  });
  const muestras = r.entero(60, 140);
  const aTiempo = Math.min(muestras, Math.round(muestras * Math.min(1, r.entre(0.94, 1.005))));
  return {
    mina: { mineral: codigos[0], toneladas_extraidas: redondear(extraidas) },
    planta,
    laboratorio: { muestras_total: muestras, muestras_a_tiempo: aTiempo },
    anomalia
  };
}

/** Plan mensual por área y mineral (RF21): capacidad nominal con supuestos de presupuesto. */
function planMensual(unidad, periodo, inicioHistoria) {
  const dias = diasDelMes(periodo);
  const mes = periodo.getUTCMonth() + 1;
  const anios = (periodo - inicioHistoria) / (365.25 * 864e5);
  let f = (1 + 0.012 * anios) * 0.965;
  if (mes >= 1 && mes <= 3) f *= unidad.lluvias + 0.01;
  if (mes === 7 && unidad.codigo_iso !== 'CL') f *= 0.98;
  const tratadas = unidad.toneladas_dia * dias * f;
  const res = { mina: tratadas * 1.05, planta: {} };
  for (const [codigo, m] of Object.entries(unidad.minerales)) {
    res.planta[codigo] = { toneladas: tratadas, fino: tratadas * m.ley * m.rec };
  }
  return res;
}

/* ================================ Precios ================================ */

/** Precio internacional mensual (camino aleatorio alrededor de la media anual). */
function precioMensual(codigo, periodo) {
  const anio = periodo.getUTCFullYear();
  const mes = periodo.getUTCMonth();
  const actual = PRECIO_ANUAL[codigo][anio] ?? PRECIO_ANUAL[codigo][2026];
  const siguiente = PRECIO_ANUAL[codigo][anio + 1] ?? actual;
  const medio = actual + (siguiente - actual) * (mes / 12) * 0.6;
  const r = crearAleatorio(semillaDeTexto('precio' + codigo + anio + '-' + mes));
  const ciclo = Math.sin((anio * 12 + mes) / 4.2) * 0.035;
  return redondear(medio * (1 + ciclo + r.normal() * 0.022), 2);
}

function tipoCambioMensual(iso, periodo) {
  const r = crearAleatorio(semillaDeTexto('tc' + iso + fechaISO(periodo)));
  const meses = periodo.getUTCFullYear() * 12 + periodo.getUTCMonth() - (2021 * 12);
  const deriva = { BO: 0, PE: 0.0006, CL: 0.0022, CH: -0.0008, CN: 0.0004 }[iso];
  const base = TIPO_CAMBIO_BASE[iso] * (1 + deriva * meses);
  const ruido = iso === 'BO' ? 0 : r.normal() * 0.012;
  const promedio = base * (1 + ruido);
  const cierre = promedio * (1 + (iso === 'BO' ? 0 : r.normal() * 0.006));
  return { tasa_promedio: redondear(promedio, 6), tasa_cierre: redondear(cierre, 6) };
}

module.exports = {
  crearAleatorio, semillaDeTexto, fechaISO, primerDiaMes, sumarMeses, diasDelMes, redondear,
  PAISES, MINERALES, UNIDADES, TIPOS_AREA, CLIENTES, PRECIO_ANUAL, FACTOR_PAGABLE,
  ONZAS_POR_TONELADA, TIPO_CAMBIO_BASE,
  factorOperativo, generarDiaUnidad, planMensual, precioMensual, tipoCambioMensual
};
