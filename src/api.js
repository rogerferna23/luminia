// api.js — Datos de la web: del panel de DelegaSales (modo real) o de ejemplo (modo demostración).
//
// Modo real: con la empresa y el token del enlace «Web con tus tarifas» de
// Energía → Ajustes y formulario). Las tarifas, la lectura de la factura con IA y los contactos
// van al servidor de DelegaSales por /api (Vercel lo reenvía, ver vercel.json).
// Modo demostración: sin esas variables. Tarifas de ejemplo, el cálculo se hace en el navegador
// y no se envía nada.
import { compararTarifas, limpiarFactura } from './comparador.js'
export { facturaComoImagen } from './imagen.js'

// Los del enlace «Web con tus tarifas» del panel de HispanIA (no son secretos: van en el propio enlace público).
// Se pueden cambiar con VITE_EMPRESA y VITE_TOKEN; con VITE_DEMO=1 la web va sin servidor.
export const EMPRESA = import.meta.env.VITE_EMPRESA || '90367217-9dc6-42e5-b86d-c3ff77ff7dc9'
export const TOKEN = import.meta.env.VITE_TOKEN || '9IiOTnd0WP32'
export const DEMO = import.meta.env.VITE_DEMO === '1' || !(EMPRESA && TOKEN)

async function publica(ruta, cuerpo) {
  let r
  try { r = await fetch(ruta, { method: cuerpo ? 'POST' : 'GET', headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined }) }
  catch { throw new Error('No hay conexión. Inténtalo de nuevo en un momento.') }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `Algo ha fallado (${r.status}). Inténtalo de nuevo.`)
  return d
}

/* ── Tarifas ──────────────────────────────────────────────────────────────── */
// Iberdrola · Impulsa · 3.0TD (más de 15 kW). Precios del 15/12/2026, sin impuestos.
// Potencia en €/kW y día (P1…P6); energía en €/kWh. 20 % de descuento en la energía el primer año
// («Solo Plan»; no se cuenta el 5 % extra que exige contratar Urgencias Eléctricas). Permanencia 12 meses.
// Nocturna y Negocios tienen un precio en horas promocionadas y otro fuera de ellas; la factura trae el
// consumo por periodos (P1…P6), no por horas, así que cada periodo lleva una mezcla de los dos:
//  · Nocturna (promo 22-08 h todos los días): P6 (noche y fines de semana) ≈ 68 % en horas promo;
//    P1…P5 (día entre semana) ≈ 10 % (de 22 a 24 h).
//  · Negocios día (promo 8-17 h de lunes a viernes): P1…P5 ≈ 70 % en horas promo; P6, ninguna.
const mezcla = (promo, base, parte) => Math.round((promo * parte + base * (1 - parte)) * 1e4) / 1e4
const POT_IMPULSA = [0.0597, 0.0325, 0.0196, 0.0153, 0.0122, 0.0103]
const IMPULSA = { compania: 'Iberdrola', suministro: 'luz', acceso: '3.0TD', para: 'todos', modalidad: 'fija', descuentoPct: 20, descuentoMeses: 12, permanenciaMeses: 12, fijoDia: null }
const TARIFAS_REALES = [
  { ...IMPULSA, id: 'ib-24h', nombre: 'Impulsa 24h', precioEnergia: 0.289, potenciaP: POT_IMPULSA, notas: 'Mismo precio a todas horas' },
  { ...IMPULSA, id: 'ib-estable', nombre: 'Impulsa Estable', precioEnergia: 0.304, potenciaP: Array(6).fill(0.0204), notas: 'Potencia igual en los 6 periodos, con 20 % de descuento el primer año' },
  { ...IMPULSA, id: 'ib-nocturna', nombre: 'Impulsa Nocturna', precioEnergia: 0.217, energiaP: [...Array(5).fill(mezcla(0.217, 0.434, 0.1)), mezcla(0.217, 0.434, 0.68)], potenciaP: POT_IMPULSA, notas: 'Más barata de 22:00 a 08:00, todos los días' },
  { ...IMPULSA, id: 'ib-negocios', nombre: 'Impulsa Negocios (día)', precioEnergia: 0.234, energiaP: [...Array(5).fill(mezcla(0.234, 0.434, 0.7)), 0.434], potenciaP: POT_IMPULSA, notas: 'Más barata de 08:00 a 17:00, de lunes a viernes' },

  // Iberdrola · 2.0TD (hasta 15 kW). Top de tarifas del 15/12/2026, sin impuestos. Potencia en €/kW y día.
  // Hasta 10 kW de P1 y de 10 a 15 kW tienen precios propios. El comparador elige por la potencia de la factura;
  // En la lista de la web, las de hasta 10 kW salen en Hogar y las de 10 a 15 kW (y las 3.0TD) en Negocio.
  // Descuento = el del plan («Solo Plan»); no se cuentan los extras por contratar packs o servicios.
  // Plan OMIE (indexado, OMIE + 0,030) no se incluye: sin un precio de mercado fiable no se puede comparar.
  ...[['particular', { potenciaMax: 10 }, 0.2646], ['empresa', { potenciaMin: 10, potenciaMax: 15 }, 0.2696]].flatMap(([para, tope, hogarEspecial]) => {
    const T = { compania: 'Iberdrola', suministro: 'luz', acceso: '2.0TD', para: 'todos', ...tope, modalidad: 'fija', descuentoMeses: 12, permanenciaMeses: 12, fijoDia: null }
    const req = 'Con factura electrónica y ' + (para === 'empresa' ? 'Pack Digital Negocios' : 'Asistente Smart Hogar')
    return [
      { ...T, id: `ib-hogar-especial-${para}`, nombre: 'Plan Hogar Especial', precioEnergia: hogarEspecial, potenciaP: [0.0849, 0.0548], descuentoPct: 15, notas: 'Potencia más barata en valle' },
      // Precio por bloques de consumo al mes: 0,1293 hasta 100 kWh, 0,2580 de 101 a 200 y 0,2930 desde 201.
      // Como precio único va la media con 250 kWh al mes (3.000 al año, un piso familiar).
      { ...T, id: `ib-ahorro-eficiente-${para}`, nombre: 'Plan Ahorro Eficiente', precioEnergia: 0.2135, potenciaP: [0.1123, 0.1123], descuentoPct: 15, notas: `Por bloques al mes: 0,110 € los primeros 100 kWh con el descuento, más caro a partir de ahí (media con 250 kWh/mes). ${req}` },
      // 50 % solo en vacaciones de verano, fines de semana (desde el viernes a las 15 h), festivos, Semana Santa y Navidad:
      // en torno a la mitad del consumo del año, así que de media es un 25 %.
      { ...T, id: `ib-volver-vacaciones-${para}`, nombre: 'Plan Volver Vacaciones', precioEnergia: 0.25, potenciaP: [0.1123, 0.1123], descuentoPct: 25, notas: `50 % en verano, fines de semana y festivos (de media, un 25 %). ${req}` },
      { ...T, id: `ib-impulsa-24h-${para}`, nombre: 'Impulsa 24h', precioEnergia: 0.2284, potenciaP: [0.1178, 0.1178], descuentoPct: 20, notas: `Mismo precio a todas horas. ${req}` },
      { ...T, id: `ib-estable-${para}`, nombre: 'Plan Estable', precioEnergia: 0.2265, potenciaP: [0.1123, 0.1123], descuentoPct: 15, notas: `Mejor precio de potencia. ${req}` },
    ]
  }),
  // Gas · RL.1 a RL.3 (por consumo al año). Término fijo de €/mes a €/día; 10 % en la energía el primer año.
  ...[['1', 6.55, 0.1406, null, 5000], ['2', 11.18, 0.1392, 5000, 15000], ['3', 21.53, 0.1392, 15000, 50000]].map(([n, fijoMes, e, min, max]) => ({
    id: `ib-gas-rl${n}`, compania: 'Iberdrola', nombre: `Gas RL.${n} Exclusivo`, suministro: 'gas', acceso: `RL.${n}`, para: 'todos', modalidad: 'fija',
    precioEnergia: e, fijoDia: Math.round(fijoMes * 12 / 365 * 1e4) / 1e4, descuentoPct: 10, descuentoMeses: 12, permanenciaMeses: 12, consumoMin: min, consumoMax: max,
    notas: `Para ${min ? `${min.toLocaleString('es-ES')} a ` : 'hasta '}${max.toLocaleString('es-ES')} kWh al año`,
  })),
].map((t) => ({ ...t, precioPotenciaP1: t.potenciaP?.[0] ?? null, precioPotenciaP2: t.potenciaP?.[1] ?? null }))

/* ── Modo sin servidor ───────────────────────────────────────────────────── */
const INFO_DEMO = {
  demo: true,
  tarifasEjemplo: false,
  empresa: { nombre: 'HispanIA', color: null, logo: null },
  contacto: { nombre: '', whatsapp: '' },
  tarifas: TARIFAS_REALES,
  tramites: ['Cambiar de compañía', 'Alta nueva', 'Cambio de titular', 'Cambiar la potencia', 'Luz y gas juntos', 'Tarifa para mi negocio', 'Otra consulta'],
  franjas: ['Lo antes posible', 'Por la mañana (9 a 14 h)', 'Por la tarde (16 a 20 h)'],
  acepto: 'Quiero cambiarme de tarifa. Acepto que usen mis datos y mi factura para preparar el contrato (se pasan a la gestora de la comercializadora) y que me contacten por correo, WhatsApp o teléfono solo para completar el cambio.',
}
const demo = {
  cargar: async () => INFO_DEMO,
  estudio: async (_e, _t, cuerpo) => {
    if (cuerpo.imagen) throw new Error('Esta es una versión de demostración y aún no lee facturas. Prueba con la factura de ejemplo o pon los datos a mano.')
    const factura = limpiarFactura(cuerpo.factura || {})
    return { factura, estudio: compararTarifas(factura, TARIFAS_REALES) }
  },
  contacto: async () => { throw new Error('Esta es una versión de demostración: el formulario todavía no envía nada.') },
}

// Tarifas de prueba (inventadas, con nombres de compañías reales). El 23/12/2026 se decidió dejarlas hasta tener los
// precios reales; salen marcadas como «Ejemplo» y no se pueden contratar.
// AL LANZAR LA WEB: poner EN_PRUEBAS en false y desaparecen de la lista y de los estudios.
const EN_PRUEBAS = true
const CON_PRUEBAS = EN_PRUEBAS || new URLSearchParams(window.location.search).has('demo')
export const esPrueba = (t) => /\(prueba\)|DATOS DE PRUEBA/i.test(`${t?.nombre} ${t?.notas}`)
let publicas = []

const real = {
  // La marca de esta web es HispanIA, se llame como se llame la empresa en el panel.
  cargar: (emp, tok) => publica(`/api/energia-web/${emp}/${tok}`).then((d) => {
    publicas = CON_PRUEBAS ? d.tarifas : d.tarifas.filter((t) => !esPrueba(t))
    return { ...d, tarifas: publicas, tarifasEjemplo: publicas.some(esPrueba), empresa: { ...d.empresa, nombre: 'HispanIA' } }
  }),
  estudio: async (emp, tok, cuerpo) => {
    const r = await publica(`/api/energia-web/${emp}/${tok}/estudio`, cuerpo)
    // Si el servidor ha contado con alguna de prueba, se repite el cálculo solo con las reales.
    if (CON_PRUEBAS || !r.estudio?.opciones?.some((o) => esPrueba(o.tarifa))) return r
    return { ...r, estudio: compararTarifas(r.factura, publicas) }
  },
  contacto: (emp, tok, cuerpo) => publica(`/api/energia-web/${emp}/${tok}/contacto`, cuerpo),
}

export const webTarifasApi = DEMO ? demo : real
