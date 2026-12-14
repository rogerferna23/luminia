// comparador.js — El mismo cálculo que hace el servidor de DelegaSales, para el modo demostración.
const texto = (v, n) => (v == null ? '' : String(v).trim().slice(0, n))
const num = (v) => {
  if (v == null || v === '') return null
  const s = String(v).replace(/[\s€]/g, '')
  const n = typeof v === 'number' ? v : Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const r2 = (n) => Math.round(n * 100) / 100
const CERROJO = (id) => `energia:${id}`

/* ── Constantes fiscales (luz y gas en España) ───────────────────────────── */
export const IMPUESTO_ELECTRICO = 0.0511269632 // sobre energía + potencia
export const IMPUESTO_HIDROCARBUROS = 0.00234   // €/kWh de gas
export const IVA = 0.21
const CONTADOR_LUZ_MES = 0.81
export function limpiarFactura(f = {}) {
  const sum = /gas/i.test(f.suministro || '') ? 'gas' : 'luz'
  const dias = num(f.diasFacturados)
  const consumo = num(f.consumoKwh)
  return {
    suministro: sum,
    comercializadora: texto(f.comercializadora, 80),
    tarifaAcceso: texto(f.tarifaAcceso, 20),
    modalidad: /index|variable|pvpc/i.test(f.modalidad || '') ? 'indexada' : f.modalidad ? 'fija' : '',
    titular: texto(f.titular, 120),
    nifTitular: texto(f.nifTitular, 20),
    direccionSuministro: texto(f.direccionSuministro, 200),
    cups: texto(f.cups, 26).toUpperCase().replace(/\s/g, ''),
    potenciaKw: num(f.potenciaKw),
    potenciaKw2: num(f.potenciaKw2),
    diasFacturados: dias && dias <= 400 ? Math.round(dias) : null,
    consumoKwh: consumo,
    consumoAnualKwh: num(f.consumoAnualKwh),
    precioEnergia: num(f.precioEnergia),
    precioPotenciaP1: num(f.precioPotenciaP1),
    precioPotenciaP2: num(f.precioPotenciaP2),
    importeTotal: num(f.importeTotal),
    esEmpresa: f.esEmpresa === true || /^[ABCDEFGHJNPQRSUVW]\d{7}/i.test(String(f.nifTitular || '').replace(/\W/g, '')),
  }
}

/** Consumo de un año: el que trae la factura o el del periodo llevado a 365 días. */
export function consumoAnual(f) {
  if (f.consumoAnualKwh) return f.consumoAnualKwh
  if (f.consumoKwh && f.diasFacturados) return Math.round(f.consumoKwh * 365 / f.diasFacturados)
  return null
}

/** Coste de un año con unos precios (energía, potencia o fijo diario), impuestos incluidos. */
export function costeAnual({ suministro, kwh, kw, kw2, precioEnergia, p1, p2, fijoDia, contadorMes }) {
  if (!kwh || precioEnergia == null) return null
  if (suministro === 'gas') {
    const energia = kwh * precioEnergia
    const fijo = (fijoDia || 0) * 365
    const ih = kwh * IMPUESTO_HIDROCARBUROS
    const contador = (contadorMes ?? CONTADOR_GAS_MES) * 12
    const base = energia + fijo + ih + contador
    return { energia: r2(energia), potencia: r2(fijo), impuestos: r2(ih + base * IVA), contador: r2(contador), total: r2(base * (1 + IVA)) }
  }
  if (!kw) return null
  const energia = kwh * precioEnergia
  const potencia = kw * (p1 || 0) * 365 + (kw2 || kw) * (p2 || 0) * 365
  const iee = (energia + potencia) * IMPUESTO_ELECTRICO
  const contador = (contadorMes ?? CONTADOR_LUZ_MES) * 12
  const base = energia + potencia + iee + contador
  return { energia: r2(energia), potencia: r2(potencia), impuestos: r2(iee + base * IVA), contador: r2(contador), total: r2(base * (1 + IVA)) }
}

/** Lo que paga ahora al año: el importe de la factura llevado a 365 días, o calculado con sus precios. */
export function actualAnual(f) {
  const kwh = consumoAnual(f)
  const calculado = costeAnual({ suministro: f.suministro, kwh, kw: f.potenciaKw, kw2: f.potenciaKw2, precioEnergia: f.precioEnergia, p1: f.precioPotenciaP1, p2: f.precioPotenciaP2 })
  if (f.importeTotal && f.diasFacturados) {
    const total = r2(f.importeTotal * 365 / f.diasFacturados)
    // El desglose calculado se ajusta al total real para que las filas del informe sumen lo mismo.
    const k = calculado?.total ? total / calculado.total : 1
    const desglose = calculado && { energia: r2(calculado.energia * k), potencia: r2(calculado.potencia * k), impuestos: r2(calculado.impuestos * k), contador: r2(calculado.contador * k), total }
    return { total, desglose, como: 'importe de la factura llevado a un año' }
  }
  return calculado ? { total: calculado.total, desglose: calculado, como: 'calculado con los precios de la factura' } : null
}

export function compararTarifas(factura, tarifas = []) {
  const f = limpiarFactura(factura)
  const kwh = consumoAnual(f)
  if (!kwh) return { ok: false, motivo: 'Falta el consumo de la factura (kWh y días facturados).' }
  if (f.suministro === 'luz' && !f.potenciaKw) return { ok: false, motivo: 'Falta la potencia contratada.' }
  const actual = actualAnual(f)
  if (!actual) return { ok: false, motivo: 'Falta el importe de la factura o sus precios.' }
  const cliente = f.esEmpresa ? 'empresa' : 'particular'
  const opciones = tarifas
    .filter((t) => t.activa !== false && t.suministro === f.suministro && (!t.para || t.para === 'todos' || t.para === cliente))
    .map((t) => {
      const c = costeAnual({ suministro: f.suministro, kwh, kw: f.potenciaKw, kw2: f.potenciaKw2, precioEnergia: t.precioEnergia, p1: t.precioPotenciaP1, p2: t.precioPotenciaP2, fijoDia: t.fijoDia })
      return c && { tarifa: { id: t.id, nombre: t.nombre, compania: t.compania || '', modalidad: t.modalidad, permanenciaMeses: t.permanenciaMeses || 0, notas: t.notas || '' }, ...c, ahorro: r2(actual.total - c.total) }
    })
    .filter(Boolean)
    .sort((a, b) => b.ahorro - a.ahorro)
  if (!opciones.length) return { ok: false, motivo: `No hay tarifas de ${f.suministro} activas para ${cliente === 'empresa' ? 'empresas' : 'particulares'}.`, actual, kwh }
  const mejor = opciones[0]
  return { ok: true, actual, mejor, opciones: opciones.slice(0, 4), kwh, pct: Math.round((mejor.ahorro / actual.total) * 100) }
}
