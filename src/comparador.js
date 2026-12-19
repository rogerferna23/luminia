// comparador.js — El cálculo del estudio de ahorro para el MODO DEMOSTRACIÓN (sin servidor).
//
// Es una copia de la parte de cálculo de server/energia.js de DelegaSales (de «Constantes fiscales»
// a compararTarifas): precio único o por tramos (punta, llano, valle), 3.0TD, hábitos de consumo,
// descuentos y servicios. En modo real el cálculo lo hace el servidor; si cambia allí, vuelve a
// copiar ese trozo aquí.
const texto = (v, n) => (v == null ? '' : String(v).trim().slice(0, n))
const num = (v) => {
  if (v == null || v === '') return null
  const s = String(v).replace(/[\s€]/g, '')
  // «1.234,5» y «1.234» (miles con punto, como se escribe en España) → 1234,5 y 1234; «0.129» sigue siendo 0,129.
  const miles = /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)
  const n = typeof v === 'number' ? v : Number(s.includes(',') || miles ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const r2 = (n) => Math.round(n * 100) / 100
// Precios en la unidad que usa el cálculo, aunque la factura los dé en otra:
// energía en €/kWh (si pasa de 1 €, venía en €/MWh) y potencia en €/kW y día (si pasa de 1 €, venía por año).
const porKwh = (x) => (x != null && x > 1 ? Math.round((x / 1000) * 1e6) / 1e6 : x)
// P1 y P2 van juntos: si uno viene por año (P1 26,93 €/kW·año), el otro también aunque sea pequeño (P2 0,96).
const porDia = (x, anual) => (x != null && anual ? Math.round((x / 365) * 1e6) / 1e6 : x)

/* ── Constantes fiscales (luz y gas en España) ───────────────────────────── */
export const IMPUESTO_ELECTRICO = 0.0511269632 // sobre energía + potencia
export const IMPUESTO_HIDROCARBUROS = 0.00234   // €/kWh de gas
export const IVA = 0.21
const CONTADOR_LUZ_MES = 0.81
const CONTADOR_GAS_MES = 0.6

export const ETAPAS = [
  { id: 'factura', nombre: 'Factura recibida' },
  { id: 'estudio', nombre: 'Estudio enviado' },
  { id: 'quiere', nombre: 'Quiere cambiarse' },
  { id: 'gestora', nombre: 'Enviado a la gestora' },
  { id: 'firmado', nombre: 'Contrato firmado' },
  { id: 'alta', nombre: 'Alta activa' },
  { id: 'baja', nombre: 'Baja' },
  { id: 'descartado', nombre: 'Descartado' },
]
const ID_ETAPAS = ETAPAS.map((e) => e.id)

export const ACEPTO_FORMULARIO = 'Quiero cambiarme de tarifa. Acepto que usen mis datos y mi factura para preparar el contrato (se pasan a la gestora de la comercializadora) y que me contacten por correo, WhatsApp o teléfono solo para completar el cambio.'

/* ── Documento de identidad ──────────────────────────────────────────────── */
const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE'
/** DNI, NIE o CIF bien escrito → { ok, tipo, valor } (valor en mayúsculas y sin espacios). */
export function validarDocumento(v) {
  const s = String(v || '').toUpperCase().replace(/[\s.-]/g, '')
  if (/^\d{8}[A-Z]$/.test(s)) return { ok: LETRAS[Number(s.slice(0, 8)) % 23] === s[8], tipo: 'DNI', valor: s }
  if (/^[XYZ]\d{7}[A-Z]$/.test(s)) {
    const n = Number('XYZ'.indexOf(s[0]) + s.slice(1, 8))
    return { ok: LETRAS[n % 23] === s[8], tipo: 'NIE', valor: s }
  }
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(s)) {
    const d = s.slice(1, 8).split('').map(Number)
    const pares = d[1] + d[3] + d[5]
    const impares = [d[0], d[2], d[4], d[6]].reduce((t, x) => { const y = x * 2; return t + Math.floor(y / 10) + (y % 10) }, 0)
    const c = (10 - ((pares + impares) % 10)) % 10
    const ok = s[8] === String(c) || s[8] === 'JABCDEFGHI'[c]
    return { ok, tipo: 'CIF', valor: s }
  }
  return { ok: false, tipo: '', valor: s }
}

/* ── Factura ─────────────────────────────────────────────────────────────── */
/**
 * Valores por periodo (P1…P6): de `obj.<pref>` como lista o de `obj.<pref>1…6` sueltos.
 * → lista sin huecos al final, o null si no hay ninguno.
 */
export function porPeriodos(obj = {}, pref) {
  const lista = Array.isArray(obj[pref]) ? obj[pref] : [1, 2, 3, 4, 5, 6].map((i) => obj[`${pref}${i}`])
  const xs = lista.slice(0, 6).map(num)
  while (xs.length && xs[xs.length - 1] == null) xs.pop()
  return xs.some((x) => x != null) ? xs : null
}
/** Qué peaje es: 2.0TD (hogares y pequeños negocios), 3.0TD (más de 15 kW) o 6.xTD (alta tensión). */
export const familiaAcceso = (s) => { const m = /^\s*(2\.0|3\.0|6\.\d)/i.exec(String(s || '')); return m ? m[1].toUpperCase() : '' }

/** Lo que la IA (o la persona) da de la factura, con números de verdad y sin campos raros. */
export function limpiarFactura(f = {}) {
  const sum = /gas/i.test(f.suministro || '') ? 'gas' : 'luz'
  const dias = num(f.diasFacturados)
  const consumo = num(f.consumoKwh)
  const consumoP = sum === 'luz' ? porPeriodos(f, 'consumoP') : null
  const potenciaP = sum === 'luz' ? porPeriodos(f, 'potenciaP') : null
  return {
    suministro: sum,
    comercializadora: texto(f.comercializadora, 80),
    tarifaAcceso: texto(f.tarifaAcceso, 20),
    modalidad: /index|variable|pvpc/i.test(f.modalidad || '') ? 'indexada' : f.modalidad ? 'fija' : '',
    titular: texto(f.titular, 120),
    nifTitular: texto(f.nifTitular, 20),
    direccionSuministro: texto(f.direccionSuministro, 200),
    cups: texto(f.cups, 26).toUpperCase().replace(/\s/g, ''),
    potenciaKw: num(f.potenciaKw) ?? potenciaP?.[0] ?? null,
    potenciaKw2: num(f.potenciaKw2) ?? potenciaP?.[1] ?? null,
    // Solo si la factura trae más de dos potencias (3.0TD): P1…P6 en kW.
    potenciaP: potenciaP && potenciaP.length > 2 ? potenciaP : null,
    diasFacturados: dias && dias <= 400 ? Math.round(dias) : null,
    consumoKwh: consumo ?? (consumoP ? consumoP.reduce((a, b) => a + (b || 0), 0) || null : null),
    // Consumo del periodo por tramos (punta, llano, valle… en kWh): da el reparto real del cliente.
    consumoP,
    // Lo que paga ahora por la energía: un precio único o uno por tramo (P1…P3 / P1…P6).
    precioEnergiaP: sum === 'luz' ? (porPeriodos(f, 'precioEnergiaP')?.length > 1 ? porPeriodos(f, 'precioEnergiaP').map(porKwh) : null) : null,
    // Cuándo consume, si lo ha contado (sin reparto en la factura): id de HABITOS.
    habitos: habitoDe(f.habitos)?.id || '',
    consumoAnualKwh: num(f.consumoAnualKwh),
    precioEnergia: porKwh(num(f.precioEnergia)),
    precioPotenciaP1: porDia(num(f.precioPotenciaP1), Math.max(num(f.precioPotenciaP1) || 0, num(f.precioPotenciaP2) || 0) > 1),
    precioPotenciaP2: porDia(num(f.precioPotenciaP2), Math.max(num(f.precioPotenciaP1) || 0, num(f.precioPotenciaP2) || 0) > 1),
    importeTotal: num(f.importeTotal),
    // Descuento de oferta que trae esta factura (€ del periodo, en positivo) y cuándo se acaba, si se sabe.
    // Sirve para el cliente al que se le termina el precio de bienvenida: quiere seguir pagando lo mismo en otra compañía.
    descuentoImporte: num(f.descuentoImporte),
    finDescuento: /^\d{4}-\d{2}-\d{2}$/.test(String(f.finDescuento || '')) ? String(f.finDescuento) : '',
    // Bono social: si se cambia al mercado libre lo pierde (y la protección frente a cortes).
    bonoSocial: f.bonoSocial === true,
    esEmpresa: f.esEmpresa === true || /^[ABCDEFGHJNPQRSUVW]\d{7}/i.test(String(f.nifTitular || '').replace(/\W/g, '')),
  }
}

/** Consumo de un año: el que trae la factura o el del periodo llevado a 365 días. */
export function consumoAnual(f) {
  if (f.consumoAnualKwh) return f.consumoAnualKwh
  if (f.consumoKwh && f.diasFacturados) return Math.round(f.consumoKwh * 365 / f.diasFacturados)
  return null
}

/**
 * Reparto típico del consumo por tramos cuando la factura no trae el suyo (orientativo):
 * 2.0TD → punta, llano, valle de un hogar medio; 3.0TD → P1…P6 de un pequeño negocio con horario
 * de día. Con el reparto real del cliente (consumoP de su factura) siempre manda el suyo.
 */
export const REPARTO_TIPICO = { 3: [0.29, 0.26, 0.45], 6: [0.14, 0.19, 0.12, 0.14, 0.06, 0.35] }

/**
 * Hábitos de consumo → reparto punta / llano / valle (2.0TD), cuando la factura no trae el suyo.
 * Tramos 2.0TD (hora peninsular): punta 10-14 h y 18-22 h; llano 8-10 h, 14-18 h y 22-24 h; valle
 * 0-8 h y sábados, domingos y festivos enteros. Sofía (o la web) pregunta cuándo se gasta más y se
 * usa el perfil que encaje. Orientativo: con el reparto de la factura siempre manda el real.
 */
export const HABITOS = [
  { id: 'fuera', nombre: 'Fuera de casa entre semana', pregunta: 'Trabajamos fuera: la luz se gasta sobre todo por la tarde-noche y los fines de semana', reparto: [0.27, 0.26, 0.47] },
  { id: 'casa', nombre: 'Hay alguien en casa todo el día', pregunta: 'Hay alguien en casa casi todo el día (teletrabajo, jubilados, niños pequeños)', reparto: [0.34, 0.30, 0.36] },
  { id: 'noche', nombre: 'Mucho por la noche', pregunta: 'Ponemos lavadora, lavavajillas, termo o cargamos el coche por la noche o en fin de semana', reparto: [0.18, 0.20, 0.62] },
  { id: 'dia', nombre: 'Sobre todo de día', pregunta: 'Casi todo el gasto es de día entre semana (un negocio, un local con horario de oficina)', reparto: [0.42, 0.33, 0.25] },
]
export const habitoDe = (id) => HABITOS.find((h) => h.id === id) || null

/** Cuánto pesa cada tramo: el de la factura si cuadra con los tramos de la tarifa, si no el típico. */
export function reparto(n, consumoP) {
  const real = Array.isArray(consumoP) && consumoP.length === n ? consumoP.map((x) => x || 0) : null
  const suma = real?.reduce((a, b) => a + b, 0)
  if (suma > 0) return { pesos: real.map((x) => x / suma), estimado: false }
  const tipico = REPARTO_TIPICO[n] || Array.from({ length: n }, () => 1 / n)
  return { pesos: tipico, estimado: true }
}

/** Precio medio de la energía de una tarifa por tramos, con el reparto típico (para mostrarla en la web). */
export function precioMedio(energiaP) {
  if (!energiaP?.length) return null
  const { pesos } = reparto(energiaP.length)
  const validos = energiaP.map((p, i) => [p, pesos[i]]).filter(([p]) => p != null)
  const w = validos.reduce((a, [, x]) => a + x, 0)
  return w ? Math.round((validos.reduce((a, [p, x]) => a + p * x, 0) / w) * 1e6) / 1e6 : null
}

/**
 * Coste de un año con unos precios, impuestos incluidos.
 *  · Energía: un precio único (precioEnergia) o por tramos (energiaP: P1…P3 en 2.0TD, P1…P6 en
 *    3.0TD), repartiendo el consumo como el cliente (consumoP) o con el reparto típico.
 *  · Potencia: P1 y P2 (p1, p2) o los seis de 3.0TD (potenciaP), con la potencia contratada de
 *    cada tramo (kws; si falta un tramo, la del anterior).
 *  · Descuento sobre la energía (descuentoPct) durante descuentoMeses (0 = siempre): en un año
 *    cuenta la parte de los 12 meses que dura.
 *  · Servicios que se pagan aparte (cuotaMes, sin IVA): mantenimiento, seguro… Llevan IVA, no
 *    impuesto eléctrico.
 * En gas: energía + término fijo diario (fijoDia) + impuesto de hidrocarburos.
 */
export function costeAnual({ suministro, kwh, kw, kw2, kws, precioEnergia, energiaP, p1, p2, potenciaP, consumoP, fijoDia, contadorMes, descuentoPct, descuentoMeses, cuotaMes }) {
  if (!kwh) return null
  const tramos = suministro === 'luz' && energiaP?.some((x) => x != null) ? energiaP : null
  if (precioEnergia == null && !tramos) return null
  let energia
  let estimado = false
  if (tramos) {
    const { pesos, estimado: e } = reparto(tramos.length, consumoP)
    const medio = precioEnergia ?? precioMedio(tramos)
    energia = kwh * pesos.reduce((a, w, i) => a + w * (tramos[i] ?? medio), 0)
    estimado = e
  } else energia = kwh * precioEnergia
  const pct = Math.min(100, Math.max(0, Number(descuentoPct) || 0)) / 100
  const meses = Math.round(Number(descuentoMeses) || 0)
  const descuento = r2(energia * pct * (meses > 0 ? Math.min(12, meses) / 12 : 1))
  energia -= descuento
  const servicios = Math.max(0, Number(cuotaMes) || 0) * 12
  const extra = { descuento, servicios: r2(servicios), ...(tramos ? { estimado } : {}) }

  if (suministro === 'gas') {
    const fijo = (fijoDia || 0) * 365
    const ih = kwh * IMPUESTO_HIDROCARBUROS
    const contador = (contadorMes ?? CONTADOR_GAS_MES) * 12
    const base = energia + fijo + ih + contador + servicios
    return { energia: r2(energia), potencia: r2(fijo), impuestos: r2(ih + base * IVA), contador: r2(contador), total: r2(base * (1 + IVA)), ...extra }
  }
  const contratadas = (kws?.length ? kws : [kw, kw2 || kw]).filter((x) => x != null)
  if (!contratadas.length || !contratadas[0]) return null
  const precios = potenciaP?.some((x) => x != null) ? potenciaP : [p1, p2]
  const potencia = precios.reduce((a, p, i) => a + (contratadas[i] ?? contratadas[contratadas.length - 1]) * (p || 0) * 365, 0)
  const iee = (energia + potencia) * IMPUESTO_ELECTRICO
  const contador = (contadorMes ?? CONTADOR_LUZ_MES) * 12
  const base = energia + potencia + iee + contador + servicios
  return { energia: r2(energia), potencia: r2(potencia), impuestos: r2(iee + base * IVA), contador: r2(contador), total: r2(base * (1 + IVA)), ...extra }
}

/** Las potencias contratadas de la factura en orden de tramo (P1…P6, o P1 y P2). */
const potenciasDe = (f) => (f.potenciaP?.length ? f.potenciaP : [f.potenciaKw, f.potenciaKw2 || f.potenciaKw])

/** ¿La tarifa es de la compañía que ya tiene? Por marca (con sus comercializadoras de referencia y nombres largos). */
const MARCAS = [
  ['iberdrola', 'curenergia'], ['endesa', 'energia xxi'], ['naturgy', 'comercializadora regulada', 'gas natural'],
  ['totalenergies', 'total energies'], ['repsol'], ['octopus'], ['nexus'], ['holaluz'], ['edp', 'baser'],
]
const plano = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
export function mismaCompania(compania, actual) {
  const a = plano(actual), c = plano(compania)
  if (!a || !c) return false
  const marca = MARCAS.find((m) => m.some((x) => c.includes(x)))
  if (marca) return marca.some((x) => a.includes(x))
  const w = c.split(' ').find((x) => x.length > 3)
  return !!w && a.includes(w)
}

/** ¿Encaja la tarifa con esta factura? Suministro, tipo de cliente, peaje y rango de consumo. */
export function encaja(t, f, kwh) {
  if (t.activa === false || t.suministro !== f.suministro) return false
  const cliente = f.esEmpresa ? 'empresa' : 'particular'
  if (t.para && t.para !== 'todos' && t.para !== cliente) return false
  // Sin peaje apuntado, una tarifa con seis tramos es de 3.0TD y las demás de 2.0TD (hogares y pymes pequeñas).
  const a = familiaAcceso(t.acceso) || (t.potenciaP?.length > 2 || t.energiaP?.length > 3 ? '3.0' : '2.0')
  // Sin peaje en la factura, lo dice la potencia: hasta 15 kW es 2.0TD (hogares y pequeños negocios), más es 3.0TD.
  const b = familiaAcceso(f.tarifaAcceso) || (f.potenciaKw > 15 ? '3.0' : f.potenciaKw ? '2.0' : '')
  if (f.suministro === 'luz' && a && b && a !== b) return false
  // Gas: el peaje (RL.1, RL.2…) va por consumo anual; si los dos lo dicen, tienen que coincidir.
  const rl = (s) => /RL\.?\s*(\d)/i.exec(String(s || ''))?.[1] || ''
  if (f.suministro === 'gas' && rl(t.acceso) && rl(f.tarifaAcceso) && rl(t.acceso) !== rl(f.tarifaAcceso)) return false
  if (t.consumoMin != null && kwh < t.consumoMin) return false
  if (t.consumoMax != null && kwh > t.consumoMax) return false
  // Potencia contratada (P1, kW): hay tarifas solo hasta 10 kW, o de 10 a 15 kW.
  if (f.suministro === 'luz' && f.potenciaKw) {
    if (t.potenciaMin != null && f.potenciaKw <= t.potenciaMin) return false
    if (t.potenciaMax != null && f.potenciaKw > t.potenciaMax) return false
  }
  return true
}

/** Lo que paga ahora al año: el importe de la factura llevado a 365 días, o calculado con sus precios. */
export function actualAnual(f) {
  const kwh = consumoAnual(f)
  // Con sus precios por tramo y su reparto, si la factura los trae (sin ellos, una factura por tramos sin importe no se podía calcular).
  const calculado = costeAnual({ suministro: f.suministro, kwh, kw: f.potenciaKw, kw2: f.potenciaKw2, kws: f.potenciaP?.length ? f.potenciaP : null, precioEnergia: f.precioEnergia, energiaP: f.precioEnergiaP, consumoP: f.consumoP, p1: f.precioPotenciaP1, p2: f.precioPotenciaP2, fijoDia: f.fijoDia })
  if (f.importeTotal && f.diasFacturados) {
    const total = r2(f.importeTotal * 365 / f.diasFacturados)
    // El desglose calculado se ajusta al total real para que las filas del informe sumen lo mismo.
    const k = calculado?.total ? total / calculado.total : 1
    const desglose = calculado && { energia: r2(calculado.energia * k), potencia: r2(calculado.potencia * k), impuestos: r2(calculado.impuestos * k), contador: r2(calculado.contador * k), total }
    return { total, desglose, como: 'importe de la factura llevado a un año' }
  }
  return calculado ? { total: calculado.total, desglose: calculado, como: 'calculado con los precios de la factura' } : null
}

/**
 * Compara la factura con las tarifas activas del mismo suministro (y del tipo de cliente).
 * → { ok, motivo?, actual, mejor, opciones: [...], kwh }
 */
export function compararTarifas(factura, tarifas = []) {
  const f = limpiarFactura(factura)
  const kwh = consumoAnual(f)
  if (!kwh) return { ok: false, motivo: 'Falta el consumo de la factura (kWh y días facturados).' }
  if (f.suministro === 'luz' && !f.potenciaKw) return { ok: false, motivo: 'Falta la potencia contratada.' }
  const actual = actualAnual(f)
  if (!actual) return { ok: false, motivo: 'Falta el importe de la factura o sus precios.' }
  const cliente = f.esEmpresa ? 'empresa' : 'particular'
  const kws = potenciasDe(f)
  // Reparto por tramos: el de la factura; si no lo trae, el de sus hábitos; si tampoco, el típico.
  const habito = !f.consumoP?.length && habitoDe(f.habitos)
  const consumoP = f.consumoP?.length ? f.consumoP : habito ? habito.reparto : null
  const opciones = tarifas
    // Si ya está con esa compañía, no se le recomienda la misma: se trata de que cambie a otra.
    .filter((t) => encaja(t, f, kwh) && !mismaCompania(t.compania, f.comercializadora))
    .map((t) => {
      const c = costeAnual({
        suministro: f.suministro, kwh, kw: f.potenciaKw, kw2: f.potenciaKw2, kws, consumoP,
        precioEnergia: t.precioEnergia, energiaP: t.energiaP, p1: t.precioPotenciaP1, p2: t.precioPotenciaP2, potenciaP: t.potenciaP,
        fijoDia: t.fijoDia, descuentoPct: t.descuentoPct, descuentoMeses: t.descuentoMeses, cuotaMes: t.cuotaMes,
      })
      return c && {
        tarifa: { id: t.id, nombre: t.nombre, compania: t.compania || '', acceso: t.acceso || '', modalidad: t.modalidad, porTramos: !!t.energiaP?.length, permanenciaMeses: t.permanenciaMeses || 0, notas: t.notas || '' },
        ...c, ahorro: r2(actual.total - c.total),
      }
    })
    .filter(Boolean)
    // Más ahorro primero: cada euro cuenta. Solo a igual ahorro (±1 €), la que no tiene permanencia.
    .sort((a, b) => (Math.abs(b.ahorro - a.ahorro) > 1 ? b.ahorro - a.ahorro : (a.tarifa.permanenciaMeses - b.tarifa.permanenciaMeses) || b.ahorro - a.ahorro))
  if (!opciones.length && f.comercializadora && tarifas.some((t) => encaja(t, f, kwh))) return { ok: false, motivo: `No hay tarifas de otras compañías para ti: las que encajan son de ${f.comercializadora}, la que ya tienes.` }
  if (!opciones.length) return { ok: false, motivo: `No hay tarifas de ${f.suministro}${familiaAcceso(f.tarifaAcceso) ? ` ${f.tarifaAcceso}` : ''} activas para ${cliente === 'empresa' ? 'empresas' : 'particulares'} con este consumo. Añádelas en «Tarifas».`, actual, kwh }
  const mejor = opciones[0]
  // Oferta que se acaba: lo que pagaría sin el descuento, para comparar también con eso.
  const promo = f.descuentoImporte > 0 && f.diasFacturados ? (() => {
    const anual = r2(f.descuentoImporte * 365 / f.diasFacturados)
    const dias = f.finDescuento ? Math.round((Date.parse(f.finDescuento) - Date.now()) / 864e5) : null
    return { anual, totalSin: r2(actual.total + anual), fin: f.finDescuento || '', venceEnDias: dias }
  })() : null
  if (promo) for (const o of opciones) o.ahorroTrasPromo = r2(promo.totalSin - o.total)
  // Lo parecido a lo que ya tiene (mismo tipo de precio: único o por tramos) y lo mejor por tramos.
  const tieneTramos = !!f.precioEnergiaP?.length
  const mejorParecida = opciones.find((o) => o.tarifa.porTramos === tieneTramos) || null
  const mejorTramos = opciones.find((o) => o.tarifa.porTramos) || null
  const repartoUsado = f.consumoP?.length ? 'factura' : habito ? 'habitos' : 'tipico'
  // Si una tarifa por tramos está entre las buenas y no sabemos cuándo consume, hay que preguntarlo:
  // con otro reparto puede ganar o perder (punta cara, valle barato).
  const preguntarHabitos = f.suministro === 'luz' && repartoUsado === 'tipico' && !!mejorTramos && opciones.slice(0, 3).some((o) => o.tarifa.porTramos)
  return {
    ok: true, actual, mejor, opciones: opciones.slice(0, 5), kwh, pct: Math.round((mejor.ahorro / actual.total) * 100),
    tieneTramos, mejorParecida, mejorTramos, reparto: repartoUsado, ...(habito ? { habito: { id: habito.id, nombre: habito.nombre } } : {}),
    ...(promo ? { promo } : {}), ...(f.bonoSocial ? { bonoSocial: true } : {}),
    preguntarHabitos, ...(preguntarHabitos ? { habitos: HABITOS.map(({ id, nombre, pregunta }) => ({ id, nombre, pregunta })) } : {}),
  }
}
