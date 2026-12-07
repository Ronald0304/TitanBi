/**
- formato.js — Formato de números, monedas, porcentajes y fechas en español (Bolivia).
 */

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
];
const MESES_CORTOS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
];

/** Número con separador de miles «.» y decimales «,». */
export function num(valor, decimales = 0) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) {
    return '—';
  }
  return Number(valor).toLocaleString('es-BO', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales
  });
}

/** Millones de USD: «USD 170,3 M». */
export const usdM = (millones, dec = 1) => (
  millones === null || millones === undefined ? '—' : `USD ${num(millones, dec)} M`
);

/** Monto en USD, abreviado según su tamaño. */
export function usd(valor) {
  if (valor === null || valor === undefined) return '—';
  const a = Math.abs(valor);
  if (a >= 1e9) return `USD ${num(valor / 1e9, 2)} mil M`;
  if (a >= 1e6) return `USD ${num(valor / 1e6, 1)} M`;
  if (a >= 1e3) return `USD ${num(valor / 1e3, 0)} mil`;
  return `USD ${num(valor, 0)}`;
}

export const pct = (valor, dec = 1) => (
  valor === null || valor === undefined ? '—' : `${num(valor, dec)} %`
);

/** Toneladas abreviadas: «44,5 kt» o «812 t». */
export function toneladas(t, dec = 1) {
  if (t === null || t === undefined) return '—';
  return Math.abs(t) >= 1000 ? `${num(t / 1000, dec)} kt` : `${num(t, 0)} t`;
}

/** «2026-10-01» → «octubre 2026». */
export function mes(fechaIso) {
  if (!fechaIso) return '—';
  const [a, m] = fechaIso.split('-');
  return `${MESES[Number(m) - 1]} ${a}`;
}

/** «2026-10-01» → «oct-26». */
export function mesCorto(fechaIso) {
  if (!fechaIso) return '';
  const [a, m] = fechaIso.split('-');
  return `${MESES_CORTOS[Number(m) - 1]}-${a.slice(2)}`;
}

/** «2026-11-17» → «17 nov 2026». */
export function fecha(fechaIso) {
  if (!fechaIso) return '—';
  const [a, m, d] = fechaIso.slice(0, 10).split('-');
  return `${Number(d)} ${MESES_CORTOS[Number(m) - 1]} ${a}`;
}

/** Variación porcentual entre dos valores, con signo. */
export function variacion(actual, anterior) {
  if (!anterior || actual === null || actual === undefined) return null;
  return (actual / anterior - 1) * 100;
}

export const conSigno = (v, dec = 1) => (
  v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${num(v, dec)} %`
);

/** Nombres legibles de los códigos usados en la base de datos. */
export const NOMBRES = {
  MINA: 'Mina',
  PLANTA_CONCENTRADORA: 'Planta concentradora',
  LABORATORIO: 'Laboratorio',
  COSTO_MINA: 'Costo mina',
  COSTO_PLANTA: 'Costo planta',
  COSTO_ADMINISTRATIVO: 'Administración',
  TRANSPORTE_REALIZACION: 'Transporte y realización',
  REGALIAS: 'Regalías',
  DEPRECIACION: 'Depreciación',
  INGRESOS: 'Ingresos',
  FUNDICION: 'Fundición',
  REFINERIA: 'Refinería',
  TRADER: 'Trader',
  FERIA: 'Feria',
  DIGITAL: 'Digital',
  VISITA_COMERCIAL: 'Visita comercial',
  PRENSA: 'Prensa',
  PRODUCCION: 'Producción',
  COMERCIAL: 'Comercial',
  FINANZAS: 'Finanzas',
  RRHH: 'RRHH',
  MARKETING: 'Marketing',
  EJECUTIVO: 'Ejecutivo',
  PRECIO: 'Precio',
  DEMANDA: 'Demanda',
  INGRESO: 'Ingreso',
  OPERATIVA: 'Operativa',
  SEGURIDAD: 'Seguridad',
  RIESGO: 'Riesgo',
  OPORTUNIDAD: 'Oportunidad',
  COSTOS: 'Costos',
  MERCADO: 'Mercado'
};

export const nombre = (codigo) => NOMBRES[codigo] || codigo;