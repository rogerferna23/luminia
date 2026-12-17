// api.js — Datos de la web: del panel de DelegaSales (modo real) o de ejemplo (modo demostración).
//
// Modo real: con VITE_EMPRESA y VITE_TOKEN (los del enlace «Web con tus tarifas» de
// Energía → Ajustes y formulario). Las tarifas, la lectura de la factura con IA y los contactos
// van al servidor de DelegaSales por /api (Vercel lo reenvía, ver vercel.json).
// Modo demostración: sin esas variables. Tarifas de ejemplo, el cálculo se hace en el navegador
// y no se envía nada.
import { compararTarifas, limpiarFactura } from './comparador.js'
export { facturaComoImagen } from './imagen.js'

export const DEMO = !(import.meta.env.VITE_EMPRESA && import.meta.env.VITE_TOKEN)

async function publica(ruta, cuerpo) {
  let r
  try { r = await fetch(ruta, { method: cuerpo ? 'POST' : 'GET', headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined }) }
  catch { throw new Error('No hay conexión. Inténtalo de nuevo en un momento.') }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `Algo ha fallado (${r.status}). Inténtalo de nuevo.`)
  return d
}

/* ── Modo demostración ───────────────────────────────────────────────────── */
const TARIFAS_DEMO = [
  { id: 't1', nombre: 'Precio Fijo 12', compania: 'Compañía A', suministro: 'luz', para: 'particular', modalidad: 'fija', precioEnergia: 0.129, precioPotenciaP1: 0.0898, precioPotenciaP2: 0.0277, fijoDia: null, permanenciaMeses: 0, notas: 'Mismo precio todo el día' },
  { id: 't2', nombre: 'Tranquila', compania: 'Compañía B', suministro: 'luz', para: 'particular', modalidad: 'fija', precioEnergia: 0.124, precioPotenciaP1: 0.095, precioPotenciaP2: 0.03, fijoDia: null, permanenciaMeses: 12, notas: 'Precio garantizado 12 meses' },
  { id: 't3', nombre: 'Mercado', compania: 'Compañía D', suministro: 'luz', para: 'todos', modalidad: 'indexada', precioEnergia: 0.112, precioPotenciaP1: 0.086, precioPotenciaP2: 0.026, fijoDia: null, permanenciaMeses: 0, notas: 'Sigue el precio del mercado' },
  { id: 't6', nombre: 'Tres Tramos', compania: 'Compañía C', suministro: 'luz', para: 'particular', modalidad: 'fija', precioEnergia: 0.137, energiaP: [0.215, 0.141, 0.082], precioPotenciaP1: 0.085, precioPotenciaP2: 0.024, fijoDia: null, permanenciaMeses: 0, notas: 'Punta, llano y valle: barata de noche y en fin de semana' },
  { id: 't4', nombre: 'Pyme Plus', compania: 'Compañía B', suministro: 'luz', para: 'empresa', modalidad: 'fija', precioEnergia: 0.117, precioPotenciaP1: 0.099, precioPotenciaP2: 0.032, fijoDia: null, permanenciaMeses: 12, notas: '' },
  { id: 't5', nombre: 'Gas Ahorro', compania: 'Compañía C', suministro: 'gas', para: 'todos', modalidad: 'fija', precioEnergia: 0.059, precioPotenciaP1: null, precioPotenciaP2: null, fijoDia: 0.33, permanenciaMeses: 12, notas: 'Revisión de caldera incluida' },
]
const INFO_DEMO = {
  demo: true,
  empresa: { nombre: 'HispanIA', color: null, logo: null },
  contacto: { nombre: '', whatsapp: '' },
  tarifas: TARIFAS_DEMO,
  tramites: ['Cambiar de compañía', 'Alta nueva', 'Cambio de titular', 'Cambiar la potencia', 'Luz y gas juntos', 'Tarifa para mi negocio', 'Otra consulta'],
  franjas: ['Lo antes posible', 'Por la mañana (9 a 14 h)', 'Por la tarde (16 a 20 h)'],
  acepto: 'Quiero que revisen mi factura y que me contacten por WhatsApp o por teléfono para darme el estudio de ahorro y, si me interesa, para el cambio. Si decido cambiarme, acepto que mis datos se pasen a la gestora de la comercializadora para preparar el contrato.',
}
const demo = {
  cargar: async () => INFO_DEMO,
  estudio: async (_e, _t, cuerpo) => {
    if (cuerpo.imagen) throw new Error('Esta es una versión de demostración y aún no lee facturas. Prueba con la factura de ejemplo o pon los datos a mano.')
    const factura = limpiarFactura(cuerpo.factura || {})
    return { factura, estudio: compararTarifas(factura, TARIFAS_DEMO) }
  },
  contacto: async () => { throw new Error('Esta es una versión de demostración: el formulario todavía no envía nada.') },
}

const real = {
  cargar: (emp, tok) => publica(`/api/energia-web/${emp}/${tok}`),
  estudio: (emp, tok, cuerpo) => publica(`/api/energia-web/${emp}/${tok}/estudio`, cuerpo),
  contacto: (emp, tok, cuerpo) => publica(`/api/energia-web/${emp}/${tok}/contacto`, cuerpo),
}

export const webTarifasApi = DEMO ? demo : real
