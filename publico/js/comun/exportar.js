/**
- exportar.js — Exportación de reportes (RF17) a Excel (CSV) y PDF (impresión).
- Cada exportación queda registrada en la auditoría (RF19).
 */
import { api } from './api.js';

/**
- Descarga una tabla como CSV que Excel abre directamente (separador «;» y BOM UTF-8).
- columnas: [{ clave, titulo }], filas: [{...}]
 */
export function aExcel(titulo, columnas, filas) {
  const limpiar = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const texto = String(v).replace(/"/g, '""');
    return /[;"\n]/.test(texto) ? `"${texto}"` : texto;
  };

  const lineas = [
    columnas.map((c) => limpiar(c.titulo)).join(';'),
    ...filas.map((f) => columnas.map((c) => limpiar(f[c.clave])).join(';'))
  ];
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = `${titulo.replace(/[^\wáéíóúñÁÉÍÓÚÑ -]/g, '').replace(/\s+/g, '_')}.csv`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
  api.enviar('/api/gestion/exportaciones', { formato: 'EXCEL', titulo }).catch(() => {});
}

/** Abre el diálogo de impresión del navegador; elija «Guardar como PDF». */
export function aPdf(titulo) {
  api.enviar('/api/gestion/exportaciones', { formato: 'PDF', titulo }).catch(() => {});
  const anterior = document.title;
  document.title = titulo;
  window.print();
  document.title = anterior;
}