/**
 * sembrar_datos.js
 * -----------------------------------------------------------------------------
 * Llena el repositorio de históricos con 36 meses de datos ILUSTRATIVOS de
 * Titan Global Mining: catálogos, producción diaria, plan, laboratorio, ventas,
 * finanzas (real y presupuesto), tipos de cambio, precios internacionales,
 * indicadores macro, RRHH, marketing, encuestas NPS, usuarios de prueba, KPIs
 * y novedades compartidas por los gerentes de unidad.
 * -----------------------------------------------------------------------------
 */
'use strict';

const bcrypt = require('bcryptjs');
const G = require('../../servidor/servicios/generadorDatos');

/**
 * Inserta muchas filas en una tabla, una sentencia por fila.
 * En SQLite, dentro de una transacción, esto es rápido (la sentencia preparada
 * se reutiliza). `retorno` puede ser 'RETURNING columna, …' para recuperar los
 * identificadores generados.
 */
async function insertarLote(bd, tabla, columnas, filas, retorno = '') {
  const marcas = columnas.map((_, i) => '$' + (i + 1)).join(',');
  const sql = `INSERT INTO ${tabla} (${columnas.join(',')}) VALUES (${marcas}) ${retorno}`;
  const resultado = [];
  for (const fila of filas) resultado.push(...(await bd.consulta(sql, fila)));
  return resultado;
}

/** Usuarios de prueba: uno por actor del sistema y un gerente por unidad minera. */
const USUARIOS = [
  { nombre: 'Mariela Quiroga Vda. de Arce', correo: 'gerencia@titanglobal.example', tipo: 'ALTA_GERENCIA', cargo: 'Gerente General – Directorio' },
  { nombre: 'Rodrigo Villca Mamani', correo: 'operaciones@titanglobal.example', tipo: 'GERENTE_OPERACIONES', cargo: 'Gerente Corporativo de Operaciones' },
  { nombre: 'Javier Condori Apaza', correo: 'um.bo1@titanglobal.example', tipo: 'GERENTE_UNIDAD', cargo: 'Gerente de Unidad – Wila Kollu', unidad: 'UM-BO1' },
  { nombre: 'Lucía Choque Flores', correo: 'um.bo2@titanglobal.example', tipo: 'GERENTE_UNIDAD', cargo: 'Gerente de Unidad – Q\'awaya', unidad: 'UM-BO2' },
  { nombre: 'César Huamán Rojas', correo: 'um.pe1@titanglobal.example', tipo: 'GERENTE_UNIDAD', cargo: 'Gerente de Unidad – Antaccasa', unidad: 'UM-PE1' },
  { nombre: 'Francisca Muñoz Tapia', correo: 'um.cl1@titanglobal.example', tipo: 'GERENTE_UNIDAD', cargo: 'Gerente de Unidad – Cerro Atacama', unidad: 'UM-CL1' },
  { nombre: 'Andrés Salinas Ortiz', correo: 'comercial@titanglobal.example', tipo: 'GERENTE_COMERCIAL', cargo: 'Gerente Comercial' },
  { nombre: 'Patricia Rocha Gutiérrez', correo: 'finanzas@titanglobal.example', tipo: 'GERENTE_FINANCIERO', cargo: 'Gerente Financiero (CFO)' },
  { nombre: 'Gabriela Mendoza Calle', correo: 'rrhh@titanglobal.example', tipo: 'GERENTE_RRHH', cargo: 'Gerente de Recursos Humanos' },
  { nombre: 'Diego Paredes Loza', correo: 'marketing@titanglobal.example', tipo: 'GERENTE_MARKETING', cargo: 'Gerente de Marketing' },
  { nombre: 'Elena Wu Zhang', correo: 'mercados@titanglobal.example', tipo: 'ANALISTA_MERCADOS', cargo: 'Analista de Mercados' },
  { nombre: 'Tomás Aliaga Pinto', correo: 'analista.bi@titanglobal.example', tipo: 'ANALISTA_BI', cargo: 'Analista BI – Planificación y Control' },
  { nombre: 'Sergio Limachi Quispe', correo: 'admin@titanglobal.example', tipo: 'ADMINISTRADOR', cargo: 'Administrador del Sistema' }
];
const CLAVE_DEMO = 'Titan2026';

/** Catálogo corporativo de KPIs (RN03). */
const KPIS = [
  ['PROD_CUMPL', 'Cumplimiento del plan de producción', 'Contenido fino real / contenido fino planificado × 100 (RN13)', '%', 100, 90, true, 'PRODUCCION'],
  ['PROD_FINO', 'Contenido fino del mes', 'Σ toneladas tratadas × ley × recuperación (RN07)', 'kt', 30, 27, true, 'PRODUCCION'],
  ['PROD_REC', 'Recuperación metalúrgica', 'Contenido fino / (toneladas tratadas × ley) × 100', '%', 87, 83, true, 'PRODUCCION'],
  ['PROD_LAB', 'Muestras de laboratorio a tiempo', 'Muestras a tiempo / muestras totales × 100 (RN14)', '%', 98, 92, true, 'PRODUCCION'],
  ['COM_INGRESO', 'Ingresos por ventas', 'Σ monto USD de ventas sin intercompañía (RN12)', 'MUSD', 170, 153, true, 'COMERCIAL'],
  ['COM_PRECIO', 'Precio realizado vs. internacional', 'Precio realizado medio / precio Banco Mundial × 100 (RN11)', '%', 88, 82, true, 'COMERCIAL'],
  ['FIN_CASHCOST', 'Cash cost', '(Costo mina + planta + administración) / toneladas tratadas', 'USD/t', 50, 55, false, 'FINANZAS'],
  ['FIN_EBITDA', 'Margen EBITDA', 'EBITDA / ingresos × 100', '%', 40, 36, true, 'FINANZAS'],
  ['RRHH_IF', 'Índice de frecuencia de accidentes', 'Accidentes con baja × 1.000.000 / horas-hombre (RN19)', 'IF', 2.0, 3.0, false, 'RRHH'],
  ['RRHH_AUS', 'Ausentismo', 'Horas ausentes / horas programadas × 100', '%', 3.5, 5.0, false, 'RRHH'],
  ['RRHH_PROD', 'Productividad laboral', 'Toneladas tratadas / horas-hombre (RN20)', 't/HH', 1.9, 1.7, true, 'RRHH'],
  ['MKT_ROI', 'ROI de marketing', 'Ingreso atribuido / gasto de campañas (RN22)', 'x', 8, 5, true, 'MARKETING'],
  ['MKT_NPS', 'Net Promoter Score', '% promotores (9–10) − % detractores (0–6)', 'pts', 45, 30, true, 'MARKETING']
];

const CUENTAS = ['INGRESOS', 'COSTO_MINA', 'COSTO_PLANTA', 'COSTO_ADMINISTRATIVO', 'TRANSPORTE_REALIZACION', 'REGALIAS', 'DEPRECIACION'];

/**
 * Siembra todo. `fin` es el día anterior a la instalación (RNF02: datos al día
 * anterior) y la historia empieza 36 meses antes.
 */
async function sembrar(cliente, registrar = console.log) {
  const hoy = new Date();
  const fin = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() - 1));
  const inicio = G.sumarMeses(G.primerDiaMes(fin), -36);
  const ultimoMesCerrado = G.sumarMeses(G.primerDiaMes(fin), -1);
  registrar(`Historia: ${G.fechaISO(inicio)} → ${G.fechaISO(fin)}`);

  /* ---------- Catálogos ---------- */
  await insertarLote(cliente, 'pais', ['codigo_iso', 'nombre', 'moneda', 'capital_sede', 'latitud', 'longitud'],
    G.PAISES.map((p) => [p.codigo_iso, p.nombre, p.moneda, p.capital_sede, p.latitud, p.longitud]));

  const minerales = await insertarLote(cliente, 'mineral', ['codigo', 'nombre', 'unidad_medida', 'color'],
    G.MINERALES.map((m) => [m.codigo, m.nombre, m.unidad_medida, m.color]), 'RETURNING id_mineral, codigo');
  const idMineral = Object.fromEntries(minerales.map((m) => [m.codigo, m.id_mineral]));

  const unidades = await insertarLote(cliente, 'unidad_minera',
    ['codigo', 'nombre', 'tipo_operacion', 'codigo_iso', 'descripcion', 'toneladas_dia'],
    G.UNIDADES.map((u) => [u.codigo, u.nombre, u.tipo_operacion, u.codigo_iso, u.descripcion, u.toneladas_dia || null]),
    'RETURNING id_unidad, codigo');
  const idUnidad = Object.fromEntries(unidades.map((u) => [u.codigo, u.id_unidad]));
  const mineras = G.UNIDADES.filter((u) => u.tipo_operacion === 'UNIDAD_MINERA');

  await insertarLote(cliente, 'unidad_mineral', ['id_unidad', 'id_mineral'],
    mineras.flatMap((u) => Object.keys(u.minerales).map((m) => [idUnidad[u.codigo], idMineral[m]])));

  const areas = await insertarLote(cliente, 'area_operativa', ['id_unidad', 'codigo', 'nombre', 'tipo'],
    mineras.flatMap((u) => G.TIPOS_AREA.map((a) => [idUnidad[u.codigo], `${u.codigo}-${a.sufijo}`, `${a.nombre} ${u.codigo}`, a.tipo])),
    'RETURNING id_area, codigo, tipo');
  const idArea = Object.fromEntries(areas.map((a) => [a.codigo, a.id_area]));

  const clientes = await insertarLote(cliente, 'cliente', ['codigo', 'nombre', 'pais_destino', 'tipo'],
    G.CLIENTES.map((c) => [c.codigo, c.nombre, c.pais_destino, c.tipo]), 'RETURNING id_cliente, codigo');
  const idCliente = Object.fromEntries(clientes.map((c) => [c.codigo, c.id_cliente]));
  registrar('Catálogos listos.');

  /* ---------- Producción diaria, laboratorio y plan ---------- */
  const filasProd = [];
  const filasLab = [];
  const finoMensual = {};            // [unidad|mineral|AAAA-MM] → t fino (para ventas)
  const tratadoMensual = {};         // [unidad|AAAA-MM] → t tratadas (para costos)
  for (let d = new Date(inicio); d <= fin; d = new Date(d.getTime() + 864e5)) {
    const dia = G.fechaISO(d);
    const mes = dia.slice(0, 7);
    for (const u of mineras) {
      const datos = G.generarDiaUnidad(u, d, inicio, fin);
      filasProd.push([idArea[`${u.codigo}-MIN`], idMineral[datos.mina.mineral], dia, datos.mina.toneladas_extraidas, 0, 0, 0, 0]);
      for (const p of datos.planta) {
        filasProd.push([idArea[`${u.codigo}-PLA`], idMineral[p.mineral], dia, 0, p.toneladas_tratadas, p.ley, p.recuperacion, p.contenido_fino]);
        const k = `${u.codigo}|${p.mineral}|${mes}`;
        finoMensual[k] = (finoMensual[k] || 0) + p.contenido_fino;
        if (p.principal) tratadoMensual[`${u.codigo}|${mes}`] = (tratadoMensual[`${u.codigo}|${mes}`] || 0) + p.toneladas_tratadas;
      }
      filasLab.push([idArea[`${u.codigo}-LAB`], dia, datos.laboratorio.muestras_total, datos.laboratorio.muestras_a_tiempo]);
    }
  }
  await insertarLote(cliente, 'produccion',
    ['id_area', 'id_mineral', 'fecha', 'toneladas_extraidas', 'toneladas_tratadas', 'ley', 'recuperacion', 'contenido_fino'], filasProd);
  await insertarLote(cliente, 'analisis_laboratorio', ['id_area', 'fecha', 'muestras_total', 'muestras_a_tiempo'], filasLab);
  registrar(`Producción: ${filasProd.length} registros diarios.`);

  // Plan: desde el inicio hasta 12 meses después del fin (para el año en curso).
  const filasPlan = [];
  const planFino = {};
  const planTratado = {};
  for (let p = new Date(inicio); p <= G.sumarMeses(G.primerDiaMes(fin), 12); p = G.sumarMeses(p, 1)) {
    const periodo = G.fechaISO(p);
    for (const u of mineras) {
      const plan = G.planMensual(u, p, inicio);
      const principal = Object.keys(u.minerales)[0];
      filasPlan.push([idArea[`${u.codigo}-MIN`], idMineral[principal], periodo, G.redondear(plan.mina), 0]);
      for (const [m, v] of Object.entries(plan.planta)) {
        filasPlan.push([idArea[`${u.codigo}-PLA`], idMineral[m], periodo, G.redondear(v.toneladas), G.redondear(v.fino, 3)]);
        planFino[`${u.codigo}|${m}|${periodo.slice(0, 7)}`] = v.fino;
        planTratado[`${u.codigo}|${periodo.slice(0, 7)}`] = v.toneladas;
      }
    }
  }
  await insertarLote(cliente, 'plan_produccion', ['id_area', 'id_mineral', 'periodo', 'toneladas_plan', 'contenido_fino_plan'], filasPlan);
  registrar('Plan de producción listo.');

  /* ---------- Precios internacionales y tipos de cambio (60 meses) ---------- */
  const precios = {};
  const filasPrecio = [];
  const filasTC = [];
  for (let p = G.sumarMeses(G.primerDiaMes(fin), -60); p <= ultimoMesCerrado; p = G.sumarMeses(p, 1)) {
    const periodo = G.fechaISO(p);
    for (const m of G.MINERALES) {
      const precio = G.precioMensual(m.codigo, p);
      precios[`${m.codigo}|${periodo.slice(0, 7)}`] = precio;
      filasPrecio.push([idMineral[m.codigo], periodo, precio]);
    }
    for (const pais of G.PAISES) {
      const tc = G.tipoCambioMensual(pais.codigo_iso, p);
      filasTC.push([periodo, pais.codigo_iso, tc.tasa_promedio, tc.tasa_cierre]);
    }
  }
  // El mes en curso todavía no tiene precio publicado: se usa el último disponible.
  for (const m of G.MINERALES) precios[`${m.codigo}|${G.fechaISO(G.primerDiaMes(fin)).slice(0, 7)}`] = precios[`${m.codigo}|${G.fechaISO(ultimoMesCerrado).slice(0, 7)}`];
  await insertarLote(cliente, 'precio_internacional', ['id_mineral', 'fecha', 'precio'], filasPrecio);
  await insertarLote(cliente, 'tipo_cambio', ['fecha', 'codigo_iso', 'tasa_promedio', 'tasa_cierre'], filasTC);
  const tcDe = (iso, mes) => (filasTC.find((f) => f[1] === iso && f[0].startsWith(mes)) || [0, 0, G.TIPO_CAMBIO_BASE[iso]])[2];
  registrar('Precios y tipos de cambio listos.');

  /* ---------- Ventas (liquidaciones) ---------- */
  const filasVenta = [];
  const ingresoMensual = {};          // [unidad|AAAA-MM] → USD
  let contrato = 1;
  for (const [clave, fino] of Object.entries(finoMensual)) {
    const [codUnidad, codMineral, mes] = clave.split('|');
    const r = G.crearAleatorio(G.semillaDeTexto('venta' + clave));
    const vendido = fino * r.entre(0.9, 1.0);
    const candidatos = G.CLIENTES.filter((c) => c.minerales.includes(codMineral) && !c.intercompania);
    const partes = r.entero(1, Math.min(3, candidatos.length));
    let restante = vendido;
    const ultimoDia = G.diasDelMes(new Date(mes + '-01T00:00:00Z'));
    for (let i = 0; i < partes; i++) {
      const cli = r.elegir(candidatos);
      const cantidad = i === partes - 1 ? restante : restante * r.entre(0.3, 0.6);
      restante -= cantidad;
      const factor = r.entre(...G.FACTOR_PAGABLE[codMineral]);
      const precio = G.redondear(precios[`${codMineral}|${mes}`] * factor, 2);
      const monto = codMineral === 'Ag' ? cantidad * G.ONZAS_POR_TONELADA * precio : cantidad * precio;
      const diaVenta = Math.min(ultimoDia, r.entero(5, 28));
      if (mes === G.fechaISO(fin).slice(0, 7) && diaVenta > fin.getUTCDate()) continue;
      filasVenta.push([`TGM-${mes.replace('-', '')}-${String(contrato++).padStart(4, '0')}`, idUnidad[codUnidad], idMineral[codMineral],
        idCliente[cli.codigo], `${mes}-${String(diaVenta).padStart(2, '0')}`, G.redondear(cantidad, 3), precio, G.redondear(monto, 2), false]);
      ingresoMensual[`${codUnidad}|${mes}`] = (ingresoMensual[`${codUnidad}|${mes}`] || 0) + monto;
    }
    // Venta intercompañía (unidad → Titan Trading): se elimina del consolidado (RN12).
    if (r.numero() < 0.18 && ['Zn', 'Pb', 'Cu'].includes(codMineral)) {
      const cantidad = fino * r.entre(0.03, 0.08);
      const precio = G.redondear(precios[`${codMineral}|${mes}`] * 0.9, 2);
      filasVenta.push([`TGM-${mes.replace('-', '')}-${String(contrato++).padStart(4, '0')}`, idUnidad[codUnidad], idMineral[codMineral],
        idCliente['CL-010'], `${mes}-15`, G.redondear(cantidad, 3), precio, G.redondear(cantidad * precio, 2), true]);
    }
  }
  await insertarLote(cliente, 'venta', ['numero_contrato', 'id_unidad', 'id_mineral', 'id_cliente', 'fecha', 'contenido_fino', 'precio_realizado', 'monto_usd', 'es_intercompania'], filasVenta);
  registrar(`Ventas: ${filasVenta.length} contratos.`);

  /* ---------- Finanzas: real y presupuesto por unidad, mes y cuenta ---------- */
  const filasFin = [];
  const meses = [];
  for (let p = new Date(inicio); p <= ultimoMesCerrado; p = G.sumarMeses(p, 1)) meses.push(G.fechaISO(p));
  for (const periodo of meses) {
    const mes = periodo.slice(0, 7);
    for (const u of G.UNIDADES) {
      const r = G.crearAleatorio(G.semillaDeTexto('fin' + u.codigo + mes));
      const iso = u.codigo_iso;
      const tc = tcDe(iso, mes);
      const cuentas = {};
      const presupuesto = {};
      if (u.tipo_operacion === 'UNIDAD_MINERA') {
        const tratado = tratadoMensual[`${u.codigo}|${mes}`] || 0;
        const ingreso = ingresoMensual[`${u.codigo}|${mes}`] || 0;
        // BO2 sufre sobrecostos los últimos meses (alerta de cash cost).
        const recargo = (u.codigo === 'UM-BO2' && meses.indexOf(periodo) >= meses.length - 3) ? 1.13 : 1;
        const cc = u.cash_cost * recargo * (1 + r.normal() * 0.03) * (1 + 0.02 * (meses.indexOf(periodo) / 12));
        const costo = tratado * cc;
        cuentas.INGRESOS = ingreso;
        cuentas.COSTO_MINA = costo * 0.52;
        cuentas.COSTO_PLANTA = costo * 0.36;
        cuentas.COSTO_ADMINISTRATIVO = costo * 0.12;
        cuentas.TRANSPORTE_REALIZACION = ingreso * r.entre(0.045, 0.06);
        cuentas.REGALIAS = ingreso * (iso === 'CL' ? 0.03 : 0.05);
        cuentas.DEPRECIACION = tratado * u.cash_cost * 0.18;
        // Presupuesto: plan de producción × precio presupuestado (precio de enero del año).
        const tratadoPlan = planTratado[`${u.codigo}|${mes}`] || tratado;
        let ingresoPlan = 0;
        for (const m of Object.keys(u.minerales)) {
          const finoPlan = planFino[`${u.codigo}|${m}|${mes}`] || 0;
          const precioPpto = G.PRECIO_ANUAL[m][Number(mes.slice(0, 4))] * 0.97 * (G.FACTOR_PAGABLE[m][0] + G.FACTOR_PAGABLE[m][1]) / 2;
          ingresoPlan += m === 'Ag' ? finoPlan * G.ONZAS_POR_TONELADA * precioPpto * 0.95 : finoPlan * precioPpto * 0.95;
        }
        const ccPlan = u.cash_cost * (1 + 0.02 * (meses.indexOf(periodo) / 12));
        presupuesto.INGRESOS = ingresoPlan;
        presupuesto.COSTO_MINA = tratadoPlan * ccPlan * 0.52;
        presupuesto.COSTO_PLANTA = tratadoPlan * ccPlan * 0.36;
        presupuesto.COSTO_ADMINISTRATIVO = tratadoPlan * ccPlan * 0.12;
        presupuesto.TRANSPORTE_REALIZACION = ingresoPlan * 0.052;
        presupuesto.REGALIAS = ingresoPlan * (iso === 'CL' ? 0.03 : 0.05);
        presupuesto.DEPRECIACION = tratadoPlan * u.cash_cost * 0.18;
      } else {
        // Casa matriz y oficinas: solo gastos administrativos.
        const base = u.tipo_operacion === 'CASA_MATRIZ' ? 2600000 : 780000;
        cuentas.COSTO_ADMINISTRATIVO = base * (1 + r.normal() * 0.05);
        presupuesto.COSTO_ADMINISTRATIVO = base;
      }
      for (const cuenta of CUENTAS) {
        if (cuentas[cuenta] !== undefined) filasFin.push([idUnidad[u.codigo], periodo, cuenta, G.redondear(cuentas[cuenta] * tc), G.redondear(cuentas[cuenta]), 'REAL']);
        if (presupuesto[cuenta] !== undefined) filasFin.push([idUnidad[u.codigo], periodo, cuenta, G.redondear(presupuesto[cuenta] * tc), G.redondear(presupuesto[cuenta]), 'PRESUPUESTO']);
      }
    }
  }
  await insertarLote(cliente, 'registro_financiero', ['id_unidad', 'periodo', 'cuenta', 'monto_local', 'monto_usd', 'escenario'], filasFin);
  registrar(`Finanzas: ${filasFin.length} registros.`);

  /* ---------- Recursos humanos (agregados por área y mes) ---------- */
  const filasRRHH = [];
  for (const periodo of meses) {
    for (const u of mineras) {
      for (const a of G.TIPOS_AREA) {
        const r = G.crearAleatorio(G.semillaDeTexto('rrhh' + u.codigo + a.tipo + periodo));
        const indice = meses.indexOf(periodo);
        const dot = Math.round(u.dotacion[a.tipo] * (1 + indice * 0.002 + r.normal() * 0.012));
        const ausentismo = Math.max(1, (a.tipo === 'MINA' ? 3.8 : 2.8) + r.normal() * 0.6 + (u.codigo === 'UM-BO2' && indice >= meses.length - 3 ? 1.6 : 0));
        const hh = dot * 208 * (1 - ausentismo / 100);
        const lambda = hh * (a.tipo === 'MINA' ? 3.2 : 1.1) / 1e6 * (u.codigo === 'UM-CL1' && indice >= meses.length - 2 ? 2.4 : 1);
        filasRRHH.push([idArea[`${u.codigo}-${a.sufijo}`], periodo, dot, G.redondear(hh, 1), G.redondear(ausentismo, 2),
          G.redondear(Math.max(0.2, 1.1 + r.normal() * 0.4), 2), r.poisson(lambda), G.redondear(dot * r.entre(1.5, 4.5), 1)]);
      }
    }
  }
  await insertarLote(cliente, 'indicador_rrhh', ['id_area', 'periodo', 'dotacion', 'horas_hombre', 'ausentismo_pct', 'rotacion_pct', 'accidentes_con_baja', 'horas_capacitacion'], filasRRHH);
  registrar('RRHH listo.');

  /* ---------- Marketing: campañas, resultados y encuestas NPS ---------- */
  const plantillas = [
    ['LME Week Londres', 'FERIA', 'CH', 'Europa y traders globales', 180000],
    ['China Mining Expo – Pekín', 'FERIA', 'CN', 'Fundidoras de China', 150000],
    ['Asia Copper Week – Shanghái', 'FERIA', 'CN', 'Refinerías de cobre de Asia', 120000],
    ['Exponor Antofagasta', 'FERIA', 'CL', 'Proveedores y compradores de cobre', 70000],
    ['Visitas técnicas a fundidoras de Corea y Japón', 'VISITA_COMERCIAL', 'CN', 'Corea del Sur y Japón', 60000],
    ['Campaña digital «Concentrados trazables»', 'DIGITAL', 'BO', 'Compradores con criterios ESG', 45000],
    ['Misión comercial India', 'VISITA_COMERCIAL', 'CH', 'Fundidoras de India', 55000],
    ['Reportaje en revista especializada de metales', 'PRENSA', 'CH', 'Mercado europeo', 30000]
  ];
  const filasCamp = [];
  const anioIni = inicio.getUTCFullYear();
  for (let anio = anioIni; anio <= fin.getUTCFullYear(); anio++) {
    plantillas.forEach((p, i) => {
      const r = G.crearAleatorio(G.semillaDeTexto('camp' + anio + i));
      const mesIni = (i * 3 + 1 + anio) % 12;
      const ini = new Date(Date.UTC(anio, mesIni, 1));
      const finC = G.sumarMeses(ini, p[1] === 'DIGITAL' ? 3 : 1);
      if (ini < inicio || ini > fin) return;
      const presupuesto = p[4] * (1 + (anio - anioIni) * 0.06);
      filasCamp.push([p[2], `${p[0]} ${anio}`, p[1], p[3], G.fechaISO(ini), G.fechaISO(new Date(finC - 864e5)), G.redondear(presupuesto), G.redondear(presupuesto * r.entre(0.82, 1.08))]);
    });
  }
  const campanias = await insertarLote(cliente, 'campania_marketing',
    ['codigo_iso', 'nombre', 'canal', 'mercado_objetivo', 'fecha_inicio', 'fecha_fin', 'presupuesto_usd', 'gasto_usd'], filasCamp,
    'RETURNING id_campania, canal, fecha_inicio, gasto_usd');
  const filasRes = [];
  for (const c of campanias) {
    const r = G.crearAleatorio(G.semillaDeTexto('res' + c.id_campania));
    const efectividad = { FERIA: 1.0, VISITA_COMERCIAL: 1.3, DIGITAL: 0.6, PRENSA: 0.35 }[c.canal];
    // Resultados durante 6 meses después del inicio (ventana de atribución RN22).
    for (let k = 0; k < 6; k++) {
      const periodo = G.sumarMeses(new Date(c.fecha_inicio + 'T00:00:00Z'), k);
      if (periodo > fin) break;
      const prospectos = Math.round((k === 0 ? 40 : 14 / k) * efectividad * r.entre(0.7, 1.3));
      const reuniones = Math.round(prospectos * r.entre(0.35, 0.55));
      const ofertas = Math.round(reuniones * r.entre(0.35, 0.6));
      const contratos = Math.round(ofertas * r.entre(0.15, 0.4) * (k >= 1 ? 1.4 : 0.6));
      filasRes.push([c.id_campania, G.fechaISO(periodo), prospectos, reuniones, ofertas, contratos,
        G.redondear(contratos * r.entre(0.6, 2.2) * 1.6e5 * efectividad * (c.canal === 'PRENSA' ? 0.4 : 1))]);
    }
  }
  await insertarLote(cliente, 'resultado_marketing', ['id_campania', 'periodo', 'prospectos', 'reuniones', 'ofertas', 'contratos_cerrados', 'ingreso_atribuido_usd'], filasRes);

  const filasNps = [];
  for (const c of G.CLIENTES.filter((x) => !x.intercompania)) {
    for (let p = new Date(inicio); p <= fin; p = G.sumarMeses(p, 3)) {
      const r = G.crearAleatorio(G.semillaDeTexto('nps' + c.codigo + G.fechaISO(p)));
      const encuestados = r.entero(4, 9);
      for (let i = 0; i < encuestados; i++) {
        const sesgo = c.tipo === 'TRADER' ? -0.6 : 0.3;
        filasNps.push([idCliente[c.codigo], G.fechaISO(G.sumarMeses(p, 1)), Math.max(3, Math.min(10, Math.round(8.2 + sesgo + r.normal() * 1.4)))]);
      }
    }
  }
  await insertarLote(cliente, 'encuesta_cliente', ['id_cliente', 'fecha', 'puntaje_nps'], filasNps.filter((f) => f[1] <= G.fechaISO(fin)));
  registrar('Marketing y NPS listos.');

  /* ---------- Mercados: indicadores macro y participación ---------- */
  const destinos = [...new Set(G.CLIENTES.map((c) => c.pais_destino))];
  const isoDestino = { 'Corea del Sur': 'KOR', China: 'CHN', Alemania: 'DEU', 'Japón': 'JPN', Suiza: 'CHE', India: 'IND', 'Bélgica': 'BEL', 'Estados Unidos': 'USA', Malasia: 'MYS' };
  const crecimientoBase = { KOR: 2.2, CHN: 4.8, DEU: 0.6, JPN: 0.9, CHE: 1.3, IND: 6.6, BEL: 1.1, USA: 2.3, MYS: 4.4, BOL: 2.4, PER: 2.8, CHL: 2.2 };
  const filasMacro = [];
  const paisesMacro = [...destinos.map((d) => [isoDestino[d], d]), ['BOL', 'Bolivia'], ['PER', 'Perú'], ['CHL', 'Chile']];
  for (let anio = 2021; anio <= fin.getUTCFullYear(); anio++) {
    for (const [iso, nombre] of paisesMacro) {
      const r = G.crearAleatorio(G.semillaDeTexto('macro' + iso + anio));
      const pib = crecimientoBase[iso] + r.normal() * 0.9 + (anio === 2021 ? 3 : 0);
      filasMacro.push([iso, nombre, anio, 'Crecimiento del PIB (%)', G.redondear(pib, 2)]);
      filasMacro.push([iso, nombre, anio, 'Producción industrial (var. %)', G.redondear(pib * 1.2 + r.normal(), 2)]);
      filasMacro.push([iso, nombre, anio, 'Inflación (%)', G.redondear(Math.max(0.2, 2.5 + r.normal() * 1.5 + (anio === 2022 ? 4 : 0)), 2)]);
    }
  }
  await insertarLote(cliente, 'indicador_macro', ['codigo_iso', 'pais_nombre', 'anio', 'indicador', 'valor'], filasMacro);

  const ventasPorDestino = {};
  for (const v of filasVenta) {
    if (v[8]) continue;
    const cli = G.CLIENTES.find((c) => idCliente[c.codigo] === v[3]);
    const mineralCod = Object.keys(idMineral).find((k) => idMineral[k] === v[2]);
    const k = `${cli.pais_destino}|${mineralCod}|${v[4].slice(0, 4)}`;
    ventasPorDestino[k] = (ventasPorDestino[k] || 0) + v[5];
  }
  const importacionBase = { China: 9, 'Corea del Sur': 3.2, 'Japón': 2.6, India: 2.9, Alemania: 1.8, 'Bélgica': 1.4, 'Estados Unidos': 1.6, Suiza: 1.0, Malasia: 0.5 };
  const filasPart = Object.entries(ventasPorDestino).map(([k, vendido]) => {
    const [destino, mineral, anio] = k.split('|');
    const r = G.crearAleatorio(G.semillaDeTexto('imp' + k));
    const escala = { Zn: 120000, Pb: 60000, Ag: 400, Cu: 220000, Sn: 9000 }[mineral];
    const importaciones = Math.max(vendido * 3, escala * importacionBase[destino] * r.entre(0.8, 1.2));
    return [destino, idMineral[mineral], Number(anio), G.redondear(importaciones, 1), G.redondear(vendido, 1)];
  });
  await insertarLote(cliente, 'participacion_mercado', ['pais_destino', 'id_mineral', 'anio', 'importaciones_t', 'ventas_titan_t'], filasPart);
  registrar('Mercados listos.');

  /* ---------- Usuarios, KPIs, tableros ---------- */
  const hash = await bcrypt.hash(CLAVE_DEMO, 10);
  const usuarios = await insertarLote(cliente, 'usuario', ['nombre', 'correo', 'clave_hash', 'tipo', 'cargo', 'id_unidad'],
    USUARIOS.map((u) => [u.nombre, u.correo, hash, u.tipo, u.cargo, u.unidad ? idUnidad[u.unidad] : null]),
    'RETURNING id_usuario, correo, tipo, id_unidad');
  const filasUP = [];
  for (const u of usuarios) {
    if (u.tipo === 'GERENTE_UNIDAD') {
      const un = G.UNIDADES.find((x) => idUnidad[x.codigo] === u.id_unidad);
      filasUP.push([u.id_usuario, un.codigo_iso]);
    } else {
      for (const p of G.PAISES) filasUP.push([u.id_usuario, p.codigo_iso]);
    }
  }
  await insertarLote(cliente, 'usuario_pais', ['id_usuario', 'codigo_iso'], filasUP);
  const idAnalista = usuarios.find((u) => u.tipo === 'ANALISTA_BI').id_usuario;
  await insertarLote(cliente, 'kpi', ['codigo', 'nombre', 'formula', 'unidad', 'meta', 'umbral_rojo', 'mas_es_mejor', 'area', 'id_analista'],
    KPIS.map((k) => [...k, idAnalista]));

  const tableros = [
    ['DB-EJE', 'Dashboard ejecutivo global', 'EJECUTIVO'], ['DB-PRO', 'Dashboard de producción', 'PRODUCCION'],
    ['DB-COM', 'Dashboard comercial', 'COMERCIAL'], ['DB-FIN', 'Dashboard financiero', 'FINANZAS'],
    ['DB-RRH', 'Dashboard de recursos humanos', 'RRHH'], ['DB-MKT', 'Dashboard de marketing', 'MARKETING']
  ];
  const dbs = await insertarLote(cliente, 'dashboard', ['codigo', 'nombre', 'area'], tableros, 'RETURNING id_dashboard, codigo');
  const graficos = {
    'DB-EJE': [['Producción por país vs plan', 'BARRAS'], ['Ingresos y EBITDA', 'LINEAS'], ['Semáforo de KPIs', 'SEMAFORO']],
    'DB-PRO': [['Real vs plan por país', 'BARRAS'], ['Cumplimiento por área operativa', 'MAPA_CALOR'], ['Tendencia con proyección', 'LINEAS']],
    'DB-COM': [['Ingresos por mineral', 'BARRAS'], ['Ventas por destino', 'TABLA']],
    'DB-FIN': [['Cash cost por unidad', 'BARRAS'], ['Real vs presupuesto', 'BARRAS']],
    'DB-RRH': [['Índice de frecuencia', 'LINEAS'], ['Dotación por unidad', 'BARRAS']],
    'DB-MKT': [['Embudo comercial', 'EMBUDO'], ['ROI por campaña', 'BARRAS']]
  };
  const filasGraf = [];
  for (const d of dbs) graficos[d.codigo].forEach((g, i) => filasGraf.push([d.id_dashboard, g[0], g[1], i + 1]));
  await insertarLote(cliente, 'grafico', ['id_dashboard', 'titulo', 'tipo_grafico', 'orden'], filasGraf);

  /* ---------- Novedades compartidas por los gerentes de unidad ---------- */
  const idUsuario = Object.fromEntries(usuarios.map((u) => [u.correo, u.id_usuario]));
  const haceDias = (n) => new Date(fin.getTime() - n * 864e5 + 10 * 3600e3).toISOString();
  const notas = [
    ['um.cl1', 'UM-CL1', 3, 'OPERATIVA', 'ALTO', 'Dos palas eléctricas fuera de servicio en el rajo', 'Las palas P-04 y P-07 quedaron detenidas por falla en el sistema de giro. El movimiento de mina cae ~11 % hasta recibir repuestos (estimado 6 semanas). Solicitamos aprobar el alquiler temporal de una excavadora de 30 m³.', 2400000],
    ['um.bo2', 'UM-BO2', 5, 'COSTOS', 'ALTO', 'Mantenimiento mayor de molinos eleva el cash cost', 'El cambio de revestimientos de los molinos 1 y 2 se adelantó. Esperamos cerrar el trimestre con un cash cost 13 % sobre el presupuesto y recuperar el ritmo en el próximo mes.', 1350000],
    ['um.pe1', 'UM-PE1', 8, 'OPORTUNIDAD', 'MEDIO', 'Ampliación de planta supera la capacidad nominal', 'La nueva celda de flotación permite tratar 3 % más de mineral con la misma recuperación. Proponemos subir el plan del próximo año en 250 t/día.', 3100000],
    ['um.bo1', 'UM-BO1', 2, 'SEGURIDAD', 'MEDIO', 'Simulacro de rescate minero completado', 'Se completó el simulacro anual con 96 % de participación. Se identificaron dos refugios con señalética deteriorada que ya se están reponiendo.', null],
    ['um.bo1', 'UM-BO1', 12, 'MERCADO', 'BAJO', 'Ley de plata por encima de lo esperado en el nivel 4', 'Los últimos sondeos del nivel 4 muestran leyes de plata 15 % mayores al modelo de recursos. Con el precio actual conviene priorizar ese frente.', 900000],
    ['um.cl1', 'UM-CL1', 18, 'SEGURIDAD', 'ALTO', 'Aumento de incidentes con baja en mina', 'Se registraron accidentes con baja en mina durante el último mes. Se reforzará la capacitación de operadores de camiones de alto tonelaje.', null],
    ['um.pe1', 'UM-PE1', 25, 'RIESGO', 'MEDIO', 'Diálogo con comunidades por uso de agua', 'Se instaló una mesa técnica con las comunidades de la cuenca. No hay impacto en la operación por ahora.', null]
  ];
  await insertarLote(cliente, 'nota_gerencial', ['id_usuario', 'id_unidad', 'fecha_hora', 'categoria', 'impacto', 'titulo', 'mensaje', 'impacto_usd'],
    notas.map((n) => [idUsuario[`${n[0]}@titanglobal.example`], idUnidad[n[1]], haceDias(n[2]), n[3], n[4], n[5], n[6], n[7]]));

  /* ---------- Historial de cargas (CU01) y auditoría inicial ---------- */
  const filasCarga = [];
  for (let k = 14; k >= 1; k--) {
    const dia = new Date(fin.getTime() - (k - 1) * 864e5 + 5 * 3600e3);
    const r = G.crearAleatorio(G.semillaDeTexto('carga' + k));
    for (const fuente of ['Sistemas de unidades mineras', 'Banco Mundial y UN Comtrade', 'Bancos centrales', 'Sistema de RRHH', 'CRM / Marketing']) {
      const leidos = fuente.startsWith('Sistemas') ? r.entero(380, 420) : r.entero(20, 90);
      const rechazados = k === 9 && fuente.startsWith('Sistemas') ? Math.round(leidos * 0.031) : r.entero(0, Math.round(leidos * 0.012));
      const estado = rechazados / leidos >= 0.02 ? 'RECHAZADA' : 'PUBLICADA';
      filasCarga.push([fuente, dia.toISOString(), new Date(dia.getTime() + r.entero(40, 160) * 1000).toISOString(), leidos, rechazados, estado,
        estado === 'RECHAZADA' ? 'Tasa de rechazo ≥ 2 % (RN10): se conserva la carga anterior.' : 'Carga validada y publicada.']);
    }
  }
  await insertarLote(cliente, 'carga_datos', ['fuente', 'inicio', 'fin', 'registros_leidos', 'registros_rechazados', 'estado', 'observacion'], filasCarga);
  await cliente.consulta(`INSERT INTO auditoria (id_usuario, accion, detalle) VALUES ($1, 'INSTALACION', 'Base de datos creada y sembrada con datos ilustrativos')`, [usuarios.find((u) => u.tipo === 'ADMINISTRADOR').id_usuario]);
  registrar('Usuarios, KPIs, novedades y cargas listos.');

  return { fin, inicio };
}

module.exports = { sembrar, USUARIOS, CLAVE_DEMO };
