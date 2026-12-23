import React, { useEffect, useMemo, useRef, useState } from 'react'
import { esPrueba, facturaComoImagen, webTarifasApi } from './api.js'
import { costeAnual as costeTarifa, familiaAcceso } from './comparador.js'
import './web-energia.css'

const Robot3D = React.lazy(() => import('./Robot3D.jsx'))
const cargaPulso = import('./pulso/PulsoPortada.jsx') // se pide ya, sin esperar a pintar la portada
cargaPulso.catch(() => {})
const PulsoPortada = React.lazy(() => cargaPulso)

/* HispanIA · web de luz y gas (modo oscuro, azul eléctrico).
   Recorrido en tres pasos: 1) sube tu factura, 2) mira tu estimación, 3) continúa con la compañía
   dejando nombre, DNI y dirección (la compañía te manda el contrato; el IBAN nunca pasa por aquí).
   La portada lleva un campo eléctrico en WebGL que sigue al cursor; el resto es claro y tranquilo.
   Las tarifas son las de Energía → Tarifas en DelegaSales. No se guarda nada hasta que el visitante
   lo pide y marca la casilla; entonces entra en Energía → Clientes con su estudio y su permiso. */

const IEE = 0.0511269632, IH = 0.00234, IVA = 0.21
const eur = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : `${Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' })} €`)
const dec = (n, d) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }))
const num = (v) => { if (v == null || v === '') return null; const s = String(v).replace(/[\s€]/g, ''); const n = Number(s.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) && n >= 0 ? n : null } // «1.234» = 1234 (miles), «0.129» = 0,129
const iniciales = (s) => (String(s || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '·').toUpperCase()

/** Coste de un año con una tarifa (igual que el servidor): impuestos y contador incluidos. */
function costeAnual(t, kwh, kw) {
  if (t.precioEnergia == null || !kwh) return null
  if (t.suministro === 'gas') return (kwh * t.precioEnergia + (t.fijoDia || 0) * 365 + kwh * IH + 0.6 * 12) * (1 + IVA)
  if (!kw) return null
  const ep = kwh * t.precioEnergia + kw * (t.precioPotenciaP1 || 0) * 365 + kw * (t.precioPotenciaP2 || 0) * 365
  return (ep * (1 + IEE) + 0.81 * 12) * (1 + IVA)
}
const conImp = (t, v, que) => (v == null ? null : t.suministro === 'gas' ? (que === 'e' ? (v + IH) * (1 + IVA) : v * (1 + IVA)) : v * (1 + IEE) * (1 + IVA))

const PERFILES = {
  particular: [
    { id: 'p', t: 'Piso pequeño', s: '1 o 2 personas', kwh: 1800, kw: 3.45, gas: 3000 },
    { id: 'm', t: 'Piso familiar', s: '3 o 4 personas', kwh: 3000, kw: 4.6, gas: 5000 },
    { id: 'g', t: 'Casa grande', s: 'Aerotermia, piscina o coche eléctrico', kwh: 8000, kw: 11.5, gas: 9000 },
  ],
  empresa: [
    { id: 'p', t: 'Oficina o tienda', s: 'Local pequeño', kwh: 8000, kw: 10.39, gas: 8000 },
    { id: 'm', t: 'Bar o restaurante', s: 'Cocina y cámaras', kwh: 15000, kw: 12.12, gas: 20000 },
    { id: 'g', t: 'Taller o nave', s: 'Maquinaria', kwh: 25000, kw: 13.86, gas: 30000 },
  ],
}
// Para tarifas 3.0TD (más de 15 kW): mismos tamaños, con más potencia. Hogar y negocio por separado.
const PERFILES_30 = {
  particular: { p: { t: 'Casa con aerotermia', s: 'Calefacción eléctrica', kwh: 9000, kw: 16 }, m: { t: 'Chalet grande', s: 'Mucha potencia en casa', kwh: 13000, kw: 18 }, g: { t: 'Chalet con piscina o coche eléctrico', s: 'Consumo muy alto', kwh: 18000, kw: 22 } },
  empresa: { p: { t: 'Local o comercio', s: 'Tienda u oficina grande', kwh: 30000, kw: 20 }, m: { t: 'Bar o restaurante', s: 'Cocina y cámaras', kwh: 60000, kw: 30 }, g: { t: 'Taller o nave', s: 'Maquinaria', kwh: 120000, kw: 50 } },
}
const es30 = (t) => (familiaAcceso(t.acceso) || (t.potenciaP?.length > 2 || t.energiaP?.length > 3 ? '3.0' : '2.0')) === '3.0'
/** Dónde sale en la lista: 2.0TD (hasta 15 kW, lo que puede tener una casa) en Hogar; 3.0TD en Negocio. */
const vistaDe = (t) => (t.suministro !== 'luz' ? '' : es30(t) ? 'empresa' : 'particular')
/** Tramo de potencia de la tarifa, para la etiqueta de la tarjeta. */
const tramoDe = (t) => (es30(t) ? '3.0TD · más de 15 kW' : t.potenciaMin != null ? `2.0TD · de ${t.potenciaMin} a ${t.potenciaMax ?? 15} kW` : t.potenciaMax != null ? `2.0TD · hasta ${t.potenciaMax} kW` : '')
/** Precio de la energía del primer año, con el descuento de la tarifa (si dura al menos un año o siempre). */
const precioAno1 = (t) => (t.precioEnergia == null ? null : t.descuentoPct > 0 && (!t.descuentoMeses || t.descuentoMeses >= 12) ? t.precioEnergia * (1 - t.descuentoPct / 100) : t.precioEnergia)

const I = {
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  bulb: <><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" /><path d="M12 0v.5M4 3l.6.6M20 3l-.6.6M1 10h1M22 10h1" /></>,
  flame: <path d="M12 3c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C7 9.5 9 7 12 3z" />,
  dual: <><path d="M9 2 4 11h5l-1 7 6-9H9z" /><path d="M17 9c2 2.6 3 4.2 3 6a3 3 0 0 1-6 0c0-1.8 1-3.4 3-6z" /></>,
  shop: <><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M8 8V5h8v3" /></>,
  home: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M12 13v5M9.5 15.5h5" /></>,
  user: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 8h5M18.5 5.5 21 8l-2.5 2.5" /></>,
  gauge: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="m12 18 4-6" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  up: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  edit: <path d="M4 20h4L20 8l-4-4L4 16z" />,
  ia: <><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><rect x="7" y="7" width="10" height="10" rx="3" /><path d="M10 11.5h.01M14 11.5h.01M10 14h4" /></>,
  nocall: <><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /><path d="M3 3l18 18" /></>,
  free: <><path d="M20 12v9H4v-9" /><path d="M2 7h20v5H2zM12 21V7" /><path d="M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z" /></>,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
}
const Ico = ({ n, s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>

const FAQ = [
  ['¿Me va a llamar algún comercial?', 'No. Aquí no hay comerciales ni llamadas para venderte nada. La revisión la hace una IA y tú decides. Solo si eliges cambiarte y nos dejas tus datos, te escribimos o te llamamos para completar el contrato.'],
  ['¿Qué necesito para cambiarme?', 'El DNI del titular por las dos caras, la factura (si ya la subiste, la tenemos), un teléfono, un correo y la cuenta bancaria para domiciliar los recibos, que se da al firmar el contrato con la compañía. Si cambias de titular, también el DNI del titular actual; si es un alta nueva, el certificado de la instalación eléctrica.'],
  ['¿Me cortarán la luz al cambiar?', 'No. Los cables y el contador son los mismos; solo cambia quién te factura. El cambio se hace sin cortes y suele tardar entre unos días y tres semanas.'],
  ['¿Cuánto me cuesta?', 'Nada. La revisión es gratis. Si contratas una tarifa a través de nosotros, la compañía nos paga una comisión; a ti no te cobramos nada, ni antes ni después.'],
  ['¿Con quién firmo el contrato?', 'Directamente con la comercializadora. Ella te envía el contrato para firmar y es quien te factura.'],
  ['¿Por qué me pedís el DNI y la dirección?', 'Son los datos que necesita la compañía para preparar tu contrato. La cuenta bancaria se la das a la compañía al firmar, nunca en esta web.'],
  ['¿El ahorro es seguro?', 'Es una estimación con los datos de tu factura: mismo consumo, impuestos y alquiler del contador incluidos. Si tu consumo cambia, o si la tarifa es indexada, el importe real puede variar.'],
  ['¿Precio fijo o indexado?', 'Con el fijo pagas lo mismo por kWh. El indexado sigue al mercado cada mes: puede salir más barato, pero también subir.'],
  ['¿Y si tengo bono social?', 'El bono social solo se puede tener con las comercializadoras de referencia. Si lo tienes, te lo diremos antes de proponerte nada.'],
]
const VACIO = { suministro: 'luz', comercializadora: '', potenciaKw: '', diasFacturados: '', consumoKwh: '', importeTotal: '', esEmpresa: false }
const EJEMPLOS = {
  particular: { suministro: 'luz', comercializadora: 'Factura de ejemplo', potenciaKw: '4,6', diasFacturados: '30', consumoKwh: '290', importeTotal: '108,40', esEmpresa: false },
  empresa: { suministro: 'luz', comercializadora: 'Factura de ejemplo', potenciaKw: '20', diasFacturados: '30', consumoKwh: '3200', importeTotal: '1180,00', esEmpresa: true },
}
const CAMPOS_N = ['potenciaKw', 'diasFacturados', 'consumoKwh', 'importeTotal']
const aForm = (f) => ({ suministro: f.suministro || 'luz', comercializadora: f.comercializadora || '', esEmpresa: !!f.esEmpresa, ...Object.fromEntries(CAMPOS_N.map((k) => [k, f[k] == null ? '' : String(f[k]).replace('.', ',')])) })
const deForm = (f) => ({ ...f, ...Object.fromEntries(CAMPOS_N.map((k) => [k, num(f[k])])) })
const mismo = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const campana = () => { try { const q = new URLSearchParams(window.location.search); return [q.get('utm_source'), q.get('utm_campaign'), q.get('utm_content')].filter(Boolean).join(' · ').slice(0, 80) } catch { return '' } }


// Con esto se pinta la página entera desde el primer instante; tarifas y formularios se completan al llegar los datos.
const MIENTRAS = { cargando: true, empresa: { nombre: 'HispanIA' }, contacto: {}, tarifas: [], tramites: ['Cambiar de compañía'], franjas: ['Lo antes posible'], acepto: '' }

export default function WebEnergia({ empresaId, token }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    webTarifasApi.cargar(empresaId, token).then((d) => { setInfo(d); document.title = `${d.empresa.nombre} · Revisa tu factura de luz y gas` }).catch((e) => setError(e.message))
  }, [empresaId, token])

  if (error) return <div className="lu lu-solo"><div><h1>Esta página no está disponible</h1><p>{error}</p></div></div>
  return <Web info={info || MIENTRAS} empresaId={empresaId} token={token} />
}

function Web({ info, empresaId, token }) {
  const { empresa, contacto, tarifas } = info
  const wa = String(contacto.whatsapp || '').replace(/\D/g, '')
  const waUrl = wa && `https://wa.me/${wa.length === 9 ? '34' + wa : wa}?text=${encodeURIComponent('Hola, quiero revisar mi factura de luz.')}`
  const [para, setPara] = useState('particular')
  const [filtro, setFiltro] = useState({ sum: 'luz', mod: 'todas' })
  const [impuestos, setImpuestos] = useState(true) // la ley pide enseñar el precio final a los consumidores
  const [perfil, setPerfil] = useState('m')
  const [detalle, setDetalle] = useState('')
  const [modo, setModo] = useState('factura') // factura | sin
  const [form, setForm] = useState(VACIO)
  const [manual, setManual] = useState(false)
  const [fase, setFase] = useState('')
  const [res, setRes] = useState(null)
  const [deEjemplo, setDeEjemplo] = useState(false)
  const [aviso, setAviso] = useState('')
  const [imagen, setImagen] = useState('')
  const [encima, setEncima] = useState(false)
  const [elegidaId, setElegidaId] = useState('')
  const [paso3, setPaso3] = useState(false)
  const [d, setD] = useState({ nombre: '', dni: '', direccion: '', email: '', telefono: '', acepta: false, web: '' })
  const [envioD, setEnvioD] = useState({ estado: '', msg: '' })
  const [c, setC] = useState({ nombre: '', telefono: '', email: '', tramite: 'Cambiar de compañía', franja: info.franjas?.[0] || '', acepta: false, web: '' })
  const [envioC, setEnvioC] = useState({ estado: '', msg: '' })
  const archivo = useRef(null)
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const elegirArchivo = () => archivo.current?.click()

  // Si todas las tarifas de luz son 3.0TD, los ejemplos son de más de 15 kW (de hogar o de negocio, según lo elegido).
  const luzVista = tarifas.filter((t) => t.suministro === 'luz' && (t.para === 'todos' || t.para === para) && vistaDe(t) === para)
  const solo30 = luzVista.length > 0 && luzVista.every(es30)
  const perfiles = solo30 ? PERFILES[para].map((p) => ({ ...p, ...PERFILES_30[para][p.id] })) : PERFILES[para]
  const pf = perfiles.find((p) => p.id === perfil) || perfiles[1]
  const haySum = (s) => tarifas.some((t) => t.suministro === s)
  const perfilDe = (t) => (t.suministro === 'luz' && es30(t) && !solo30 ? PERFILES_30[para][pf.id] : pf)
  const mesDe = (t) => {
    const q = perfilDe(t)
    // Fuera del tramo de la tarifa (consumo de gas, potencia) no tiene sentido dar un precio para este ejemplo.
    const k = t.suministro === 'gas' ? q.gas : q.kwh
    if ((t.consumoMin != null && k <= t.consumoMin) || (t.consumoMax != null && k > t.consumoMax)) return null
    if (t.suministro === 'luz' && ((t.potenciaMin != null && q.kw <= t.potenciaMin) || (t.potenciaMax != null && q.kw > t.potenciaMax))) return null
    if (!es30(t) && !t.energiaP && !t.descuentoPct) { const a = costeAnual(t, t.suministro === 'gas' ? q.gas : q.kwh, q.kw); return a && a / 12 }
    const c = costeTarifa({ suministro: t.suministro, kwh: t.suministro === 'gas' ? q.gas : q.kwh, kw: q.kw, kws: t.potenciaP ? Array(t.potenciaP.length).fill(q.kw) : null, precioEnergia: t.precioEnergia, energiaP: t.energiaP, p1: t.precioPotenciaP1, p2: t.precioPotenciaP2, potenciaP: t.potenciaP, fijoDia: t.fijoDia, descuentoPct: t.descuentoPct, descuentoMeses: t.descuentoMeses, cuotaMes: t.cuotaMes })
    return c && c.total / 12
  }
  const visibles = useMemo(() => tarifas
    .filter((t) => t.suministro === filtro.sum && (t.para === 'todos' || t.para === para) && vistaDe(t) !== (para === 'empresa' ? 'particular' : 'empresa') && (filtro.mod === 'todas' || t.modalidad === filtro.mod))
    .sort((a, b) => (mesDe(a) ?? 1e9) - (mesDe(b) ?? 1e9)), [tarifas, filtro, para, perfil]) // eslint-disable-line react-hooks/exhaustive-deps

  async function estudiar(cuerpo) {
    setAviso(''); setPaso3(false)
    try {
      const r = await webTarifasApi.estudio(empresaId, token, cuerpo)
      setRes(r); setForm(aForm(r.factura)); setManual(true); setElegidaId('')
      if (r.factura?.direccionSuministro) setD((x) => ({ ...x, direccion: x.direccion || r.factura.direccionSuministro }))
      if (r.factura?.titular) setD((x) => ({ ...x, nombre: x.nombre || r.factura.titular }))
    } catch (e) { setAviso(e.message) } finally { setFase('') }
  }
  async function subir(f) {
    if (!f) return
    setModo('factura'); ir('lu-revisar'); setRes(null); setAviso(''); setDeEjemplo(false)
    if (!/^image\/|application\/pdf/.test(f.type)) { setAviso('Sube una foto o un PDF de la factura.'); return }
    setFase('leyendo')
    try { const img = await facturaComoImagen(f); setImagen(img); await estudiar({ imagen: img }) } catch (e) { setFase(''); setAviso(e.message) }
  }
  // Al recalcular se conserva lo que la IA leyó (tramos, P1…P6, precios, peaje); si cambias la potencia, mandan tus kW.
  const conLeido = (f) => {
    const l = res?.factura
    if (!l || deEjemplo) return f
    const g = { ...l, ...f }
    if (num(f.potenciaKw) !== l.potenciaKw) { g.potenciaP = null; g.potenciaKw2 = null }
    if (num(f.consumoKwh) !== l.consumoKwh) g.consumoAnualKwh = null
    return g
  }
  const calcular = (f = form) => { setFase('calculando'); setDeEjemplo(Object.values(EJEMPLOS).some((x) => mismo(f, x))); return estudiar({ factura: deForm(f) }) }
  const ejemplo = () => { const x = EJEMPLOS[para]; setImagen(''); setForm(x); setManual(true); setModo('factura'); ir('lu-revisar'); calcular(x) }

  const e = res?.estudio
  const dias = res?.factura?.diasFacturados || null
  const periodo = dias || 30
  const anualOk = !!(res?.factura?.consumoAnualKwh || (dias && dias >= 25))
  const opcion = e?.ok ? (e.opciones.find((o) => o.tarifa.id === elegidaId) || e.mejor) : null
  const ahorra = opcion && opcion.ahorro > 0
  const tarifaOp = opcion && tarifas.find((t) => t.id === opcion.tarifa.id)
  const maximo = e?.ok ? Math.max(e.actual.total, ...e.opciones.map((o) => o.total)) : 1
  const enPeriodo = (anual) => (anual * periodo) / 365
  const companiaOp = opcion?.tarifa.compania || 'la compañía'

  const ayuda = (tramite) => { setC((x) => ({ ...x, tramite })); ir('lu-ayuda') }
  async function enviarDatos(ev) {
    ev.preventDefault()
    setEnvioD({ estado: 'enviando', msg: '' })
    try {
      await webTarifasApi.contacto(empresaId, token, { ...d, tramite: 'Cambiar de compañía', factura: res?.factura || null, imagen: imagen || undefined, tarifa: opcion?.tarifa.id, campana: campana() })
      setEnvioD({ estado: 'ok', msg: '' })
    } catch (err) { setEnvioD({ estado: '', msg: err.message }) }
  }
  async function enviarAyuda(ev) {
    ev.preventDefault()
    setEnvioC({ estado: 'enviando', msg: '' })
    try {
      await webTarifasApi.contacto(empresaId, token, { ...c, factura: res?.factura || null, imagen: imagen || undefined, tarifa: opcion?.tarifa.id, campana: campana() })
      setEnvioC({ estado: 'ok', msg: `Gracias, ${c.nombre.trim().split(' ')[0]}. Te contactamos muy pronto${c.franja && c.franja !== 'Lo antes posible' ? `, ${c.franja.toLowerCase()}` : ''}.` })
    } catch (err) { setEnvioC({ estado: '', msg: err.message }) }
  }

  const TRAMITES = [
    ['home', 'Alta nueva', 'Casa o local sin luz', () => ayuda('Alta nueva')],
    ['user', 'Cambio de titular', 'Pon el contrato a tu nombre', () => ayuda('Cambio de titular')],
    ['gauge', 'Cambiar la potencia', 'Si salta o pagas de más', () => ayuda('Cambiar la potencia')],
    ['dual', 'Luz y gas juntos', 'Los dos en una compañía', () => ayuda('Luz y gas juntos')],
    ['shop', 'Para tu negocio', 'Bares, tiendas, talleres', () => ayuda('Tarifa para mi negocio')],
  ]
  const paso = paso3 || envioD.estado === 'ok' ? 3 : e?.ok ? 2 : 1

  return (
    <div className="lu">
      <Fondo energia={fase === 'leyendo'} />
      <Riel ir={ir} />
      <nav className="lu-nav" aria-label="Principal">
        <div className="lu-wrap">
          <a className="lu-logo" href="#" onClick={(x) => { x.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
            {empresa.logo ? <img src={empresa.logo} alt="" /> : <Pulso />}
            <Marca nombre={empresa.nombre} />
          </a>
          <div className="lu-links">
            <button onClick={() => ir('lu-como')}>Cómo funciona</button>
            <button onClick={() => ir('lu-tarifas')}>Tarifas</button>
            <button onClick={() => ir('lu-tramites')}>Trámites</button>
            <button onClick={() => ir('lu-preguntas')}>Ayuda</button>
          </div>
          <button className="lu-btn lu-btn--sm" onClick={() => ir('lu-revisar')}>Revisar mi factura</button>
        </div>
      </nav>

      <header className="lu-hero">
        <div className="lu-wrap lu-hero__in">
          <div className="lu-hero__txt">
            <span className="lu-kicker"><i />Sin comerciales · sin llamadas · gratis <Bandera /></span>
            <h1>Que tu dinero se quede <em>en casa.</em></h1>
            <p className="lu-sub">La inteligencia artificial al servicio <span>de las familias españolas.</span></p>
            <p className="lu-lead">Sube tu factura y nuestra IA la analiza al momento: te dice si te sale a cuenta cambiar y cuánto ahorrarías, con tu mismo consumo e impuestos incluidos. Nadie te llama ni te insiste. Decides tú.</p>
            <ul className="lu-servicios" aria-label="Qué revisamos">
              <li><Ico n="bulb" s={34} />Luz</li>
              <li><Ico n="flame" s={34} />Gas</li>
              <li><Ico n="dual" s={34} />Luz y gas</li>
            </ul>
            <div className="lu-hero__cta">
              <button className="lu-btn lu-btn--xl lu-btn--pill" onClick={() => { ir('lu-revisar'); setTimeout(elegirArchivo, 450) }}>Analiza tu factura gratis <Ico n="arrow" s={22} /></button>
              {waUrl
                ? <a className="lu-btn lu-btn--glass lu-btn--xl" href={waUrl} target="_blank" rel="noreferrer noopener"><Ico n="chat" s={20} /> Hablar con {empresa.nombre} por WhatsApp</a>
                : <button className="lu-btn lu-btn--glass lu-btn--xl" onClick={ejemplo}>Ver un ejemplo</button>}
            </div>
            <p className="lu-hero__sin">Sin compromiso. Tú decides.</p>
            <p className="lu-hero__priv"><Ico n="lock" s={15} />Tu factura solo se usa para calcular. No guardamos nada si no nos lo pides. <button onClick={() => ir('lu-privacidad')}>Cómo tratamos tus datos</button></p>
          </div>
          <div className="lu-hero__vis">
            <Saludo leyendo={fase === 'leyendo'} festejo={deEjemplo ? null : res} subir={() => { ir('lu-revisar'); setTimeout(elegirArchivo, 450) }} />
            <Muestra res={res} e={e} opcion={opcion} periodo={periodo} deEjemplo={deEjemplo} />
          </div>
        </div>
      </header>

      <main className="lu-claro">
        <section className="lu-band lu-sin" id="lu-sin">
          <div className="lu-wrap">
            <span className="lu-sec">Así funciona HispanIA</span>
            <h2>Aquí no hay comerciales</h2>
            <p className="lu-lead">Una inteligencia artificial hecha para que las familias y los negocios de España paguen lo justo por la luz. Gratis, sin compromiso y sin que nadie te persiga.</p>
            <ul className="lu-promesas">
              <li><span><Ico n="ia" s={26} /></span><b>Lo hace una IA, no un vendedor</b><p>Lee tu factura en segundos y te enseña los números tal cual. Sin argumentos de venta.</p></li>
              <li><span><Ico n="nocall" s={26} /></span><b>Nadie te va a llamar</b><p>Para revisar tu factura no te pedimos teléfono ni correo. Solo si tú decides cambiarte.</p></li>
              <li><span><Ico n="free" s={26} /></span><b>Gratis y sin compromiso</b><p>Mirar no cuesta nada ni te obliga a nada. Si no te sale a cuenta, te lo decimos claro.</p></li>
              <li><span><Ico n="doc" s={26} /></span><b>Si te cambias, lo hacemos todo</b><p>Nos dejas tus datos y tramitamos el cambio con la compañía. Sin cortes y sin papeleo para ti.</p></li>
            </ul>
          </div>
        </section>

        <section className="lu-band" id="lu-revisar" aria-live="polite">
          <div className="lu-wrap">
            <div className="lu-head">
              <div>
                <span className="lu-sec">01 · Revisión</span>
<h2>Revisa tu factura</h2>
                <p className="lu-lead">Comparamos tu factura con las tarifas que tenemos, con el mismo consumo y el mismo periodo.</p>
              </div>
              <ol className="lu-pasos" aria-label="Pasos">
                {['Sube tu factura', 'Mira tu estimación', 'Continúa con la compañía'].map((t, i) => <li key={t} className={paso > i + 1 ? 'hecho' : paso === i + 1 ? 'ahora' : ''}><b>{i + 1}</b>{t}</li>)}
              </ol>
            </div>

            <div className="lu-seg" role="group" aria-label="Cómo calcular">
              <button aria-pressed={modo === 'factura'} onClick={() => setModo('factura')}>Con mi factura</button>
              <button aria-pressed={modo === 'sin'} onClick={() => setModo('sin')}>No la tengo a mano</button>
            </div>

            {modo === 'factura' ? (
              <div className="lu-calc">
                <div className="lu-card lu-card--glow">
                  {!manual ? (
                    <>
                      <div className={`lu-drop${encima ? ' on' : ''}`} tabIndex={0} role="button" aria-label="Subir factura en foto o PDF"
                        onClick={elegirArchivo} onKeyDown={(x) => { if (x.key === 'Enter' || x.key === ' ') { x.preventDefault(); elegirArchivo() } }}
                        onDragOver={(x) => { x.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)} onDrop={(x) => { x.preventDefault(); setEncima(false); subir(x.dataTransfer.files[0]) }}>
                        <span className="lu-drop__ic"><Ico n="up" s={28} /></span>
                        <b>Arrastra aquí tu factura</b>
                        <small>o pulsa para elegirla · foto o PDF, de luz o de gas</small>
                      </div>
                      <p className="lu-note"><Ico n="lock" s={14} /> La lee una IA solo para sacar potencia, consumo e importe. {empresa.nombre} no la guarda salvo que continúes o nos pidas ayuda. <button className="lu-link" onClick={() => ir('lu-privacidad')}>Más información</button></p>
                      <div className="lu-alt">
                        <button onClick={ejemplo}>Probar con una factura de ejemplo</button>
                        <button onClick={() => { setForm({ ...VACIO, esEmpresa: para === 'empresa' }); setManual(true); setDeEjemplo(false) }}>Poner los datos a mano</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="lu-card__top"><h3>{deEjemplo ? 'Factura de ejemplo' : 'Lo que pone tu factura'}</h3><button className="lu-link" onClick={() => { setManual(false); setRes(null); setImagen(''); setAviso(''); setDeEjemplo(false); setPaso3(false) }}>Subir otra</button></div>
                      <p className="lu-note"><Ico n="edit" s={14} /> Si algo no cuadra, cámbialo y recalculamos sin volver a empezar.</p>
                      <form className="lu-form" onSubmit={(x) => { x.preventDefault(); calcular(conLeido(form)) }}>
                        <label>Suministro<select value={form.suministro} onChange={(x) => setForm({ ...form, suministro: x.target.value })}><option value="luz">Luz</option>{haySum('gas') && <option value="gas">Gas</option>}</select></label>
                        <label>Compañía actual<input value={form.comercializadora} onChange={(x) => setForm({ ...form, comercializadora: x.target.value })} placeholder="Tu compañía" /></label>
                        {form.suministro === 'luz' && <label>Potencia (kW)<input inputMode="decimal" value={form.potenciaKw} onChange={(x) => setForm({ ...form, potenciaKw: x.target.value })} placeholder="4,6" /></label>}
                        <label>Días facturados<input inputMode="numeric" value={form.diasFacturados} onChange={(x) => setForm({ ...form, diasFacturados: x.target.value })} placeholder="30" /></label>
                        <label>Consumo (kWh)<input inputMode="decimal" value={form.consumoKwh} onChange={(x) => setForm({ ...form, consumoKwh: x.target.value })} placeholder="268" /></label>
                        <label>Total factura (€)<input inputMode="decimal" value={form.importeTotal} onChange={(x) => setForm({ ...form, importeTotal: x.target.value })} placeholder="92,40" /></label>
                        <label>Es para<select value={form.esEmpresa ? 'si' : 'no'} onChange={(x) => setForm({ ...form, esEmpresa: x.target.value === 'si' })}><option value="no">Casa</option><option value="si">Negocio</option></select></label>
                        <div className="lu-form__go"><button className="lu-btn" type="submit" disabled={!!fase}>Recalcular</button></div>
                      </form>
                      {res?.factura && !deEjemplo && <Analisis f={res.factura} e={e} leida={!!imagen} />}
                    </>
                  )}
                  {fase && <Escaner fase={fase} />}
                  {aviso && (
                    <div className="lu-err" role="alert">
                      <p>{aviso}</p>
                      {!manual && <button className="lu-link" onClick={() => { setForm({ ...VACIO, esEmpresa: para === 'empresa' }); setManual(true) }}>Poner los datos a mano</button>}
                    </div>
                  )}
                </div>

                <div className="lu-card lu-card--res">
                  <Resultado e={e} res={res} deEjemplo={deEjemplo} opcion={opcion} ahorra={ahorra} periodo={periodo} dias={dias} anualOk={anualOk}
                    enPeriodo={enPeriodo} maximo={maximo} form={form} elegir={setElegidaId}
                    habito={(id) => { setFase('calculando'); estudiar({ factura: { ...res.factura, habitos: id } }) }}
                    continuar={() => { setPaso3(true); setTimeout(() => ir('lu-continuar'), 60) }} subir={elegirArchivo} ayuda={() => ayuda('Cambiar de compañía')} />
                </div>
              </div>
            ) : (
              <div className="lu-calc">
                <div className="lu-card">
                  <h3>¿Cómo es tu {para === 'empresa' ? 'negocio' : 'casa'}?</h3>
                  <div className="lu-seg lu-seg--sm" role="group" aria-label="Para quién" style={{ marginTop: 12 }}>
                    <button aria-pressed={para === 'particular'} onClick={() => setPara('particular')}>Hogar</button>
                    <button aria-pressed={para === 'empresa'} onClick={() => setPara('empresa')}>Negocio</button>
                  </div>
                  <div className="lu-perf">
                    {perfiles.map((p) => (
                      <button key={p.id} aria-pressed={perfil === p.id} onClick={() => setPerfil(p.id)}><b>{p.t}</b><small>{p.s}</small><span>≈ {p.kwh.toLocaleString('es-ES')} kWh al año · {dec(p.kw, 2)} kW</span></button>
                    ))}
                  </div>
                  <p className="lu-note">Es un consumo típico, no el tuyo. Con tu factura la estimación es mucho más fiable.</p>
                </div>
                <div className="lu-card lu-card--res">
                  <h3>Lo que pagarías al mes, más o menos</h3>
                  {!visibles.length ? <p className="lu-note">Aún no tenemos tarifas para esto. Pídenos ayuda y te asesoramos.</p> : (
                    <div className="lu-bars">
                      {visibles.filter((t) => mesDe(t) != null).slice(0, 4).map((t, _i, top) => <Barra key={t.id} t={`${t.nombre}${t.compania ? ` · ${t.compania}` : ''}`} v={mesDe(t)} max={Math.max(...top.map((x) => mesDe(x) || 0))} s={`${t.modalidad === 'indexada' ? 'Indexada, varía cada mes' : 'Precio fijo'} · ${t.permanenciaMeses ? `${t.permanenciaMeses} meses de permanencia` : 'sin permanencia'}`} />)}
                    </div>
                  )}
                  <button className="lu-btn" style={{ marginTop: 20 }} onClick={() => { setModo('factura'); elegirArchivo() }}>Calcular con mi factura</button>
                </div>
              </div>
            )}

            {paso3 && e?.ok && ahorra && !deEjemplo && (
              <div className="lu-continuar" id="lu-continuar">
                {envioD.estado === 'ok' ? (
                  <div className="lu-card lu-hecho">
                    <span className="lu-hecho__ic"><Ico n="check" s={30} /></span>
                    <div>
                      <h3>Listo, {d.nombre.trim().split(' ')[0]}.</h3>
                      <p>Pasamos tus datos y tu estudio a {companiaOp}. Te enviarán el contrato de «{opcion.tarifa.nombre}» para que lo revises y lo firmes. La cuenta bancaria se la das a ellos al firmar, nunca aquí.</p>
                      <p className="lu-note">Si cambias de opinión, no firmes y no pasa nada.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="lu-card lu-cond">
                      <span className="lu-tag">Paso 3</span>
                      <h3>Condiciones de «{opcion.tarifa.nombre}»{opcion.tarifa.compania ? ` · ${opcion.tarifa.compania}` : ''}</h3>
                      <dl>
                        <dt>Precio</dt><dd>{opcion.tarifa.modalidad === 'indexada' ? 'Indexado: sigue al mercado y cambia cada mes' : 'Fijo por kWh'}</dd>
                        {tarifaOp && <><dt>Energía</dt><dd>{tarifaOp.energiaP ? `${dec(tarifaOp.precioEnergia, 4)} €/kWh en horas baratas` : `${dec(tarifaOp.precioEnergia, 4)} €/kWh`} sin impuestos{tarifaOp.descuentoPct > 0 ? ` · −${dec(tarifaOp.descuentoPct, 0)} %${tarifaOp.descuentoMeses ? ` los ${tarifaOp.descuentoMeses} primeros meses` : ''}: ${dec(precioAno1(tarifaOp), 3)} €/kWh` : ''}</dd></>}
                        {tarifaOp?.suministro === 'luz' && <><dt>Potencia</dt><dd>{(tarifaOp.potenciaP?.length > 2 ? tarifaOp.potenciaP : [tarifaOp.precioPotenciaP1, tarifaOp.precioPotenciaP2]).map((x) => dec(x, 4)).join(' / ')} €/kW día</dd></>}
                        <dt>Permanencia</dt><dd>{opcion.tarifa.permanenciaMeses ? `${opcion.tarifa.permanenciaMeses} meses` : 'Sin permanencia'}</dd>
                        <dt>Tu estimación</dt><dd>{eur(enPeriodo(opcion.total))} en {periodo} días, {eur(enPeriodo(opcion.ahorro))} menos que ahora</dd>
                      </dl>
                      <ul className="lu-ok">
                        <li>Nosotros tramitamos el cambio: tú solo revisas y firmas el contrato de {companiaOp}.</li>
                        <li>Sin cortes: los cables y el contador no se tocan.</li>
                        <li>{empresa.nombre} cobra una comisión de la compañía si contratas. A ti no te cuesta nada.</li>
                      </ul>
                      <div className="lu-docs">
                        <h4><Ico n="doc" s={18} /> Lo que vas a necesitar</h4>
                        <ul>
                          <li><b>DNI del titular</b> por las dos caras. Te lo pedimos por correo después.</li>
                          <li className={imagen ? 'hecho' : ''}><b>Factura de luz o gas</b>{imagen ? ': ya la tenemos.' : '. Si no la subiste, te la pedimos.'}</li>
                          <li><b>Teléfono y correo</b> de contacto (los pones aquí al lado).</li>
                          <li><b>Cuenta bancaria</b> para domiciliar los recibos. Se la das a {companiaOp} al firmar, nunca en esta web.</li>
                        </ul>
                        <p className="lu-note"><b>Si cambias de titular:</b> también el DNI del titular actual, por las dos caras. <b>Si es un alta nueva:</b> el certificado de la instalación eléctrica (boletín).</p>
                      </div>
                    </div>
                    <form className="lu-card lu-datos" onSubmit={enviarDatos}>
                      <h3>Tus datos para el contrato</h3>
                      <p className="lu-note">Con esto preparamos tu contrato con {companiaOp} y te lo mandamos para firmar. Te escribiremos solo para eso. No te pedimos la cuenta bancaria.</p>
                      <label>Nombre y apellidos (del titular)<input value={d.nombre} onChange={(x) => setD({ ...d, nombre: x.target.value })} autoComplete="name" required /></label>
                      <div className="lu-dos">
                        <label>DNI, NIE o CIF<input value={d.dni} onChange={(x) => setD({ ...d, dni: x.target.value.toUpperCase() })} autoComplete="off" required maxLength={12} /></label>
                        <label>Teléfono<input type="tel" value={d.telefono} onChange={(x) => setD({ ...d, telefono: x.target.value })} autoComplete="tel" inputMode="tel" required /></label>
                      </div>
                      <label>Dirección del suministro<input value={d.direccion} onChange={(x) => setD({ ...d, direccion: x.target.value })} autoComplete="street-address" required placeholder="Calle, número, piso, código postal y ciudad" /></label>
                      <label>Correo (para el contrato)<input type="email" value={d.email} onChange={(x) => setD({ ...d, email: x.target.value })} autoComplete="email" required /></label>
                      <input className="lu-trampa" tabIndex={-1} autoComplete="off" aria-hidden="true" value={d.web} onChange={(x) => setD({ ...d, web: x.target.value })} />
                      <p className="lu-capa"><b>Tus datos:</b> los trata HispanIA para preparar el contrato y se envían a {companiaOp} y a su gestora. Puedes acceder a ellos, corregirlos o borrarlos.</p>
                      <label className="lu-check"><input type="checkbox" checked={d.acepta} onChange={(x) => setD({ ...d, acepta: x.target.checked })} required /><span>{info.acepto}</span></label>
                      <button className="lu-btn lu-btn--xl" type="submit" disabled={envioD.estado === 'enviando'}>{envioD.estado === 'enviando' ? 'Enviando…' : <>Continuar con {companiaOp} <Ico n="arrow" s={18} /></>}</button>
                      {envioD.msg && <p className="lu-err" role="alert">{envioD.msg}</p>}
                      <button type="button" className="lu-link" onClick={() => { setPaso3(false); ir('lu-revisar') }}>Volver a mi revisión</button>
                    </form>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="lu-band lu-band--alt" id="lu-como">
          <div className="lu-wrap">
            <span className="lu-sec">02 · Proceso</span>
<h2>Cómo funciona</h2>
            <ol className="lu-como">
              <li><span>01</span><b>Subes tu factura</b><p>Una foto o el PDF. La IA saca potencia, consumo e importe, y puedes corregirlos.</p></li>
              <li><span>02</span><b>Ves tu estimación</b><p>Lo que pagas ahora y lo que pagarías con cada tarifa, en el mismo periodo y con impuestos.</p></li>
              <li><span>03</span><b>Si quieres, te cambias</b><p>Solo si te convence nos dejas tus datos y tramitamos el cambio por ti. Si no, no pasa nada: nadie te llamará.</p></li>
            </ol>
          </div>
        </section>

        <section className="lu-band" id="lu-tarifas">
          <div className="lu-wrap">
            <div className="lu-head">
              <div>
                <span className="lu-sec">03 · Ofertas</span>
<h2>Tarifas disponibles</h2>
                <p className="lu-lead">Precio de cada tarifa y lo que costaría al mes{para === 'empresa' ? ' en un negocio de ese tamaño' : ' en una casa de ese tamaño'}. No son todas las del mercado, solo las que podemos tramitar. Van de menor a mayor coste.</p>
              </div>
            </div>
            {info.tarifasEjemplo && <p className="lu-demo">Las tarifas marcadas como «Ejemplo» son ficticias: enseñan cómo funcionará la web. No son ofertas reales de esas compañías.</p>}
            <div className="lu-tools">
              <div className="lu-seg lu-seg--sm" role="group" aria-label="Para quién">
                <button aria-pressed={para === 'particular'} onClick={() => setPara('particular')}>Hogar</button>
                <button aria-pressed={para === 'empresa'} onClick={() => setPara('empresa')}>Negocio</button>
              </div>
              <div className="lu-seg lu-seg--sm" role="group" aria-label="Suministro">
                <button aria-pressed={filtro.sum === 'luz'} onClick={() => setFiltro({ ...filtro, sum: 'luz' })}>Luz</button>
                {haySum('gas') && <button aria-pressed={filtro.sum === 'gas'} onClick={() => setFiltro({ ...filtro, sum: 'gas' })}>Gas</button>}
              </div>
              <div className="lu-seg lu-seg--sm" role="group" aria-label="Tipo de precio">
                {[['todas', 'Todas'], ['fija', 'Fijo'], ['indexada', 'Indexada']].map(([v, t]) => <button key={v} aria-pressed={filtro.mod === v} onClick={() => setFiltro({ ...filtro, mod: v })}>{t}</button>)}
              </div>
              <label className="lu-switch"><input type="checkbox" checked={impuestos} onChange={(x) => setImpuestos(x.target.checked)} /><span />Con impuestos</label>
            </div>
            <div className="lu-tars">
              {!visibles.length && <p className="lu-note">{info.cargando ? 'Cargando tarifas…' : tarifas.length ? 'No hay tarifas con ese filtro.' : 'Estamos preparando las tarifas. Sube tu factura y te hacemos el estudio igualmente.'}</p>}
              {visibles.map((t) => {
                const pe = impuestos ? conImp(t, precioAno1(t), 'e') : precioAno1(t)
                const abierto = detalle === t.id
                return (
                  <article key={t.id} className="lu-tar">
                    <div className="lu-tar__co"><span>{iniciales(t.compania || t.nombre)}</span>{t.compania || 'Tarifa'}{esPrueba(t) && <em>Ejemplo</em>}{t.suministro === 'luz' && tramoDe(t) && <em className="lu-tar__peaje">{tramoDe(t)}</em>}</div>
                    <h3>{t.nombre}</h3>
                    <div className="lu-tar__price"><b>{dec(pe, 3)}</b><small>€/kWh {impuestos ? 'con impuestos' : 'sin impuestos'}{t.descuentoPct > 0 ? ' · primer año' : ''}{t.energiaP ? ' · en horas baratas' : ''}</small></div>
                    {mesDe(t) && <p className="lu-tar__mes">≈ {eur(mesDe(t))} al mes en un {perfilDe(t).t.toLowerCase()} ({t.suministro === 'gas' ? `${perfilDe(t).gas.toLocaleString('es-ES')} kWh de gas al año` : `${dec(perfilDe(t).kw, perfilDe(t).kw % 1 ? 1 : 0)} kW`})</p>}
                    <ul className="lu-chips">
                      <li>{t.modalidad === 'indexada' ? 'Indexada · varía cada mes' : 'Precio fijo'}</li>
                      {t.descuentoPct > 0 && <li>−{dec(t.descuentoPct, 0)} % en energía{t.descuentoMeses ? ` ${t.descuentoMeses} meses` : ''}</li>}
                      <li>{t.permanenciaMeses ? `${t.permanenciaMeses} meses de permanencia` : 'Sin permanencia'}</li>
                      {t.notas && <li>{t.notas}</li>}
                    </ul>
                    {abierto && (
                      <dl className="lu-tar__det">
                        {t.suministro === 'luz' && t.potenciaP?.length > 2
                          ? <>{t.potenciaP.map((x, i) => <React.Fragment key={i}><dt>Potencia P{i + 1}</dt><dd>{dec(impuestos ? conImp(t, x) : x, 4)} €/kW día</dd></React.Fragment>)}<dt>Energía sin descuento</dt><dd>{t.energiaP ? t.energiaP.map((x) => dec(x, 3)).join(' · ') : dec(t.precioEnergia, 4)} €/kWh</dd></>
                          : t.suministro === 'luz'
                          ? <><dt>Potencia P1</dt><dd>{dec(impuestos ? conImp(t, t.precioPotenciaP1) : t.precioPotenciaP1, 4)} €/kW día</dd><dt>Potencia P2</dt><dd>{dec(impuestos ? conImp(t, t.precioPotenciaP2) : t.precioPotenciaP2, 4)} €/kW día</dd></>
                          : <><dt>Término fijo</dt><dd>{dec(impuestos ? conImp(t, t.fijoDia) : t.fijoDia, 3)} €/día</dd></>}
                        <dt>Para</dt><dd>{t.para === 'empresa' ? 'Negocios' : t.para === 'particular' ? 'Hogares' : 'Hogares y negocios'}</dd>
                      </dl>
                    )}
                    <div className="lu-tar__cta">
                      <button className="lu-btn lu-btn--sm lu-btn--line" onClick={() => ir('lu-revisar')}>Compararla con mi factura</button>
                      <button className="lu-link" aria-expanded={abierto} onClick={() => setDetalle(abierto ? '' : t.id)}>{abierto ? 'Menos' : 'Detalles'}</button>
                    </div>
                  </article>
                )
              })}
            </div>
            <p className="lu-note">El coste al mes incluye {filtro.sum === 'gas' ? 'impuesto de hidrocarburos e IVA del 21 %' : 'impuesto eléctrico, IVA del 21 % y alquiler del contador'} y el descuento del primer año, con {filtro.sum === 'gas' ? `${pf.gas.toLocaleString('es-ES')} kWh de gas al año` : `${pf.kwh.toLocaleString('es-ES')} kWh al año y ${dec(pf.kw, 2)} kW`}{filtro.sum === 'luz' && visibles.some(es30) ? ` (en las tarifas 3.0TD, de más de 15 kW: ${PERFILES_30[para][pf.id].kwh.toLocaleString('es-ES')} kWh al año y ${PERFILES_30[para][pf.id].kw} kW)` : ''}. Si una tarifa no es para ese consumo o esa potencia, no damos precio al mes.</p>
          </div>
        </section>

        <section className="lu-band lu-band--alt" id="lu-tramites">
          <div className="lu-wrap">
            <span className="lu-sec">04 · Trámites</span>
<h2>Otros trámites</h2>
            <p className="lu-lead">Te ayudamos también con esto. Cuéntanos qué necesitas.</p>
            <div className="lu-tram">
              {TRAMITES.map(([ico, t, s, fn]) => <button key={t} onClick={fn}><span><Ico n={ico} s={22} /></span><b>{t}</b><small>{s}</small></button>)}
            </div>
          </div>
        </section>

        <section className="lu-band" id="lu-ayuda">
          <div className="lu-wrap lu-ayuda">
            <div>
              <span className="lu-sec">05 · Ayuda</span>
<h2>¿Prefieres que te ayudemos?</h2>
              <p className="lu-lead">Solo si tú lo pides: déjanos tu teléfono y te llamamos o te escribimos a la hora que elijas. Si no nos lo pides, nadie te llamará.</p>
              {waUrl && <a className="lu-btn lu-btn--line" href={waUrl} target="_blank" rel="noreferrer noopener" style={{ marginTop: 18 }}><Ico n="chat" s={18} /> Escribir por WhatsApp</a>}
            </div>
            {envioC.estado === 'ok' ? (
              <div className="lu-card lu-hecho"><span className="lu-hecho__ic"><Ico n="check" s={30} /></span><div><h3>Recibido</h3><p>{envioC.msg}</p></div></div>
            ) : (
              <form className="lu-card lu-datos" onSubmit={enviarAyuda}>
                <label>Nombre<input value={c.nombre} onChange={(x) => setC({ ...c, nombre: x.target.value })} autoComplete="name" required /></label>
                <div className="lu-dos">
                  <label>Teléfono<input type="tel" value={c.telefono} onChange={(x) => setC({ ...c, telefono: x.target.value })} autoComplete="tel" inputMode="tel" required /></label>
                  <label>Correo (opcional)<input type="email" value={c.email} onChange={(x) => setC({ ...c, email: x.target.value })} autoComplete="email" /></label>
                </div>
                <div className="lu-dos">
                  <label>Qué necesitas<select value={c.tramite} onChange={(x) => setC({ ...c, tramite: x.target.value })}>{info.tramites.map((t) => <option key={t}>{t}</option>)}</select></label>
                  {info.franjas?.length > 0 && <label>Cuándo te contactamos<select value={c.franja} onChange={(x) => setC({ ...c, franja: x.target.value })}>{info.franjas.map((t) => <option key={t}>{t}</option>)}</select></label>}
                </div>
                <input className="lu-trampa" tabIndex={-1} autoComplete="off" aria-hidden="true" value={c.web} onChange={(x) => setC({ ...c, web: x.target.value })} />
                <p className="lu-capa"><b>Tus datos:</b> los trata HispanIA para atender lo que nos pides. Puedes acceder a ellos, corregirlos o borrarlos.</p>
                <label className="lu-check"><input type="checkbox" checked={c.acepta} onChange={(x) => setC({ ...c, acepta: x.target.checked })} required /><span>{info.acepto}</span></label>
                <button className="lu-btn" type="submit" disabled={envioC.estado === 'enviando'}>{envioC.estado === 'enviando' ? 'Enviando…' : 'Pedir que me contactéis'}</button>
                {envioC.msg && <p className="lu-err" role="alert">{envioC.msg}</p>}
              </form>
            )}
          </div>
        </section>

        <section className="lu-band lu-band--alt" id="lu-preguntas">
          <div className="lu-wrap lu-faqwrap">
            <span className="lu-sec">06 · Dudas</span>
<h2>Preguntas frecuentes</h2>
            <div className="lu-faq">
              {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
              <details id="lu-privacidad"><summary>Cómo tratamos tus datos</summary>
                <p>Responsable: HispanIA. Tu factura se usa solo para calcular tu estimación; mientras solo miras el resultado, no se guarda. Si continúas con una tarifa o nos pides ayuda, guardamos tus datos, tu factura y tu estudio para atenderte, y con tu permiso los pasamos a la comercializadora que elijas para preparar el contrato. No te pedimos la cuenta bancaria; si sale en tu factura, puedes taparla. Puedes pedirnos que los borremos cuando quieras.</p>
              </details>
            </div>
          </div>
        </section>
      </main>

      <footer className="lu-foot">
        <div className="lu-wrap lu-cols">
          <div><div className="lu-logo"><Pulso /><Marca nombre={empresa.nombre} /></div><p>Revisión de facturas de luz y gas. No somos una comercializadora: somos intermediarios y la compañía nos paga una comisión si contratas. La voz de Pulso está generada con IA.</p></div>
          <div><b>Trámites</b><p>Cambio de compañía · Alta nueva · Cambio de titular · Potencia · Luz y gas · Negocios</p></div>
          <div><b>Contacto</b><p>{waUrl ? <a href={waUrl} target="_blank" rel="noreferrer noopener">WhatsApp {contacto.whatsapp}</a> : <button className="lu-link lu-link--inv" onClick={() => ir('lu-ayuda')}>Pídenos ayuda</button>}</p></div>
        </div>
        <div className="lu-wrap"><p className="lu-legal">Las estimaciones usan los datos de tu factura e incluyen impuesto eléctrico, IVA del 21 % y alquiler del contador. Pueden variar con tu consumo real y, en las tarifas indexadas, con el precio del mercado. Las condiciones finales son las del contrato de la comercializadora.</p></div>
      </footer>

      <div className="lu-sticky">
        <button className="lu-btn" onClick={() => { ir('lu-revisar'); setTimeout(elegirArchivo, 450) }}>Revisar factura</button>
        {waUrl ? <a className="lu-btn lu-btn--line" href={waUrl} target="_blank" rel="noreferrer noopener">WhatsApp</a> : <button className="lu-btn lu-btn--line" onClick={() => ir('lu-ayuda')}>Ayuda</button>}
      </div>
      <input ref={archivo} type="file" accept="image/*,application/pdf" hidden onChange={(x) => { subir(x.target.files[0]); x.target.value = '' }} />
    </div>
  )
}

/* Qué tarifas le tocan por su potencia contratada (la de la factura, o la que ha puesto). */
function PotenciaNota({ f, form }) {
  const kws = f?.potenciaP?.length ? f.potenciaP : null
  const kw = (kws ? Math.max(...kws) : null) ?? f?.potenciaKw ?? num(form?.potenciaKw)
  if (!kw || (f?.suministro || form?.suministro) === 'gas') return null
  const tipo = /3\.0/.test(f?.tarifaAcceso || '') || kw > 15 ? '3.0TD, la de los negocios con más de 15 kW' : kw > 10 ? '2.0TD, en el tramo de 10 a 15 kW' : '2.0TD, en el tramo de hasta 10 kW'
  return <p className="lu-note">Tienes <b>{dec(kw, kw % 1 ? 2 : 0)} kW</b> contratados: te comparamos con las tarifas {tipo}.</p>
}

/* Resultado de la revisión: los cuatro casos (ahorro, ya pagas bien, faltan datos, sin oferta). */
// Si el servidor no manda los hábitos (versión anterior), los mismos que en server/energia.js → HABITOS.
const HABITOS_WEB = [
  { id: 'fuera', nombre: 'Fuera de casa entre semana' }, { id: 'casa', nombre: 'Alguien en casa todo el día' },
  { id: 'noche', nombre: 'Mucho por la noche' }, { id: 'dia', nombre: 'Sobre todo de día' },
]
function Resultado({ e, res, deEjemplo, opcion, ahorra, periodo, dias, anualOk, enPeriodo, maximo, form, elegir, continuar, subir, ayuda, habito }) {
  if (!res) return (
    <div className="lu-vacio">
      <h3>Tu estimación</h3>
      <p className="lu-note">Aquí verás lo que pagas ahora y lo que pagarías con cada tarifa, con tu mismo consumo.</p>
      <div className="lu-fantasma" aria-hidden="true"><i /><i /><i /></div>
    </div>
  )
  if (!e?.ok) return (
    <div>
      <h3>{/^No hay tarifas/.test(e?.motivo || '') ? 'Todavía no tenemos oferta para ti' : 'No podemos calcularlo todavía'}</h3>
      <p className="lu-p">{/otras compañías/.test(e?.motivo || '') ? `Ya estás con ${form.comercializadora || 'esa compañía'} y ahora mismo no tenemos ofertas de otras compañías que te encajen. Estamos sumando tarifas: vuelve a mirarlo pronto.` : /^No hay tarifas/.test(e?.motivo || '') ? `Ahora mismo no tenemos una oferta para tu tipo de suministro${/3\.0/.test(e.motivo) ? ' (3.0TD, más de 15 kW)' : ' (hogares y negocios de hasta 15 kW)'}. Estamos sumando tarifas: vuelve a mirarlo pronto. Mientras, quédate como estás.` : (e?.motivo || 'Faltan datos de la factura.')}</p>
      {!/^No hay tarifas/.test(e?.motivo || '') && <p className="lu-note">Revisa los datos de la izquierda: con la potencia, los días, el consumo y el total ya podemos compararla.</p>}
      <button className="lu-btn lu-btn--line" onClick={ayuda} style={{ marginTop: 14 }}>Prefiero que me ayudéis</button>
    </div>
  )
  return (
    <div>
      <div className="lu-card__top">
        <h3>{deEjemplo ? 'Resultado del ejemplo' : 'Tu estimación'}</h3>
        {deEjemplo && <span className="lu-tag lu-tag--warn">Ejemplo ficticio</span>}
      </div>
      {!deEjemplo && <PotenciaNota f={res?.factura} form={form} />}
      <Presentador tono={ahorra ? 'ahorra' : 'igual'} texto={ahorra
        ? `${deEjemplo ? 'Mira este ejemplo: con' : '¡Buenas noticias! Con'} «${opcion.tarifa.nombre}»${opcion.tarifa.compania ? ` de ${opcion.tarifa.compania}` : ''} pagarías ${eur(enPeriodo(opcion.ahorro))} menos en ${periodo} días.${anualOk ? ` Son unos ${eur(opcion.ahorro)} al año.` : ''}`
        : 'He comparado todas las tarifas y la tuya ya sale mejor. Mi consejo: quédate como estás.'} />
      {ahorra ? (
        <>
          <div className="lu-save"><span>−{eur(enPeriodo(opcion.ahorro))}</span><small>en {periodo} días</small></div>
          <p className="lu-p">Con «{opcion.tarifa.nombre}»{opcion.tarifa.compania ? ` de ${opcion.tarifa.compania}` : ''} habrías pagado <b>{eur(enPeriodo(opcion.total))}</b> en vez de <b>{eur(enPeriodo(e.actual.total))}</b>{dias ? '' : ' (30 días)'}.</p>
          {anualOk ? <p className="lu-note">Si tu consumo se mantiene, serían unos {eur(opcion.ahorro)} al año.</p> : <p className="lu-note">Con una factura de pocos días no proyectamos el año entero.</p>}
          {opcion.tarifa.modalidad === 'indexada' && <p className="lu-warn">Es una tarifa indexada: su precio cambia cada mes con el mercado. Calculamos con su precio actual.</p>}
        </>
      ) : (
        <>
          <div className="lu-save lu-save--ok"><span>Tu tarifa sale mejor</span></div>
          <p className="lu-p">Con tu consumo, ahora mismo ninguna de nuestras tarifas te sale más barata. Te recomendamos quedarte como estás.</p>
        </>
      )}
      {e.bonoSocial && !deEjemplo && <p className="lu-warn">Tu factura tiene <b>bono social</b>. Con una tarifa del mercado libre lo perderías, y con él la protección frente a cortes. Si no ahorras claramente, te conviene quedarte.</p>}
      {e.promo?.anual > 0 && !deEjemplo && (
        <p className="lu-note">Ahora tienes un descuento de oferta de unos {eur(e.promo.anual)} al año{e.promo.fin ? ` que se acaba el ${new Date(e.promo.fin).toLocaleDateString('es-ES')}` : ''}. Cuando termine pagarías unos {eur(e.promo.totalSin)} al año
          {opcion && opcion.ahorroTrasPromo > 0 ? <>: con «{opcion.tarifa.nombre}» pagarías {eur(opcion.ahorroTrasPromo)} menos que entonces.</> : '.'}</p>
      )}
      <div className="lu-bars">
        <Barra t={`Ahora${form.comercializadora && !deEjemplo ? ` · ${form.comercializadora}` : ''}`} s="Lo que pagas, según tu factura" v={enPeriodo(e.actual.total)} max={enPeriodo(maximo)} actual />
        {e.opciones.map((o) => (
          <Barra key={o.tarifa.id} best={o.tarifa.id === opcion.tarifa.id && o.ahorro > 0} t={`${o.tarifa.nombre}${o.tarifa.compania ? ` · ${o.tarifa.compania}` : ''}`} v={enPeriodo(o.total)} max={enPeriodo(maximo)}
            onClick={o.ahorro > 0 ? () => elegir(o.tarifa.id) : undefined}
            s={`${o.tarifa.modalidad === 'indexada' ? 'Indexada' : 'Fijo'}${o.tarifa.porTramos ? (familiaAcceso(o.tarifa.acceso) === '3.0' ? ' · precio según la hora' : ' · 3 precios (punta, llano, valle)') : ''} · ${o.tarifa.permanenciaMeses ? `${o.tarifa.permanenciaMeses} m de permanencia` : 'sin permanencia'} · ${o.ahorro >= 0 ? `${eur(enPeriodo(o.ahorro))} menos` : `${eur(enPeriodo(-o.ahorro))} más`}`} />
        ))}
      </div>
      {e.mejorTramos && familiaAcceso(e.mejorTramos.tarifa.acceso) !== '3.0' && e.reparto !== 'factura' && !deEjemplo && (
        <div className="lu-note" style={{ marginTop: 14 }}>
          <p style={{ margin: '0 0 8px' }}><b>{e.reparto === 'habitos' ? `Calculado para: ${e.habito?.nombre?.toLowerCase()}.` : '¿Cuándo gastáis más luz?'}</b> {e.reparto === 'habitos' ? '¿No es así? Elige otra opción.' : 'Tu factura no trae el consumo por horas. Las tarifas con 3 precios salen más baratas si gastas de noche o en fin de semana: dinos cómo es tu casa y lo afinamos.'}</p>
          <div className="lu-seg lu-seg--sm" role="group" aria-label="Cuándo gastáis más luz" style={{ flexWrap: 'wrap' }}>
            {(e.habitos || HABITOS_WEB).map((h) => <button key={h.id} aria-pressed={res?.factura?.habitos === h.id} title={h.pregunta} onClick={() => habito(h.id)}>{h.nombre}</button>)}
          </div>
        </div>
      )}
      {e.mejorParecida && e.mejorParecida.tarifa.id !== e.mejor.tarifa.id && !deEjemplo && <p className="lu-note">Si prefieres algo parecido a lo que tienes ({e.tieneTramos ? 'con precios por horas' : 'un solo precio todo el día'}): «{e.mejorParecida.tarifa.nombre}», {e.mejorParecida.ahorro > 0 ? `${eur(e.mejorParecida.ahorro)} menos al año` : 'no te ahorra'}.</p>}
      {ahorra && (deEjemplo
        ? <><button className="lu-btn" disabled style={{ marginTop: 18 }}>Sube tu factura para continuar</button><p className="lu-note">Esto es un ejemplo: con él no se puede contratar. <button className="lu-link" onClick={subir}>Subir mi factura</button></p></>
        : esPrueba(opcion.tarifa) ? <p className="lu-warn" style={{ marginTop: 18 }}>Esta tarifa es de ejemplo y todavía no se puede contratar. <button className="lu-link" onClick={ayuda}>Pedir que me aviséis</button></p>
        : <button className="lu-btn lu-btn--xl" style={{ marginTop: 18 }} onClick={continuar}>Ver condiciones y continuar <Ico n="arrow" s={18} /></button>)}
      <p className="lu-note">Estimación con los datos de tu factura, impuestos y contador incluidos. Toca otra tarifa para ver sus condiciones. Van ordenadas por coste, solo entre las tarifas que podemos tramitar.</p>
    </div>
  )
}

/* Análisis completo de la factura: todo lo que se ha leído (o puesto a mano), ordenado y explicado. */
const TRAMOS3 = ['Punta', 'Llano', 'Valle']
function Analisis({ f, e, leida }) {
  const luz = f.suministro === 'luz'
  const tramos = (xs, unidad, d) => xs.map((x, i) => `${xs.length === 3 ? TRAMOS3[i] : `P${i + 1}`} ${x == null ? '—' : dec(x, d)}${unidad}`).join(' · ')
  const peaje = f.tarifaAcceso || (luz && f.potenciaKw ? (f.potenciaKw > 15 ? '3.0TD (por la potencia)' : '2.0TD (por la potencia)') : '')
  const potencias = f.potenciaP?.length ? f.potenciaP : [f.potenciaKw, f.potenciaKw2].filter((x) => x != null)
  const medio = f.importeTotal && f.consumoKwh ? f.importeTotal / f.consumoKwh : null
  const filas = [
    ['Compañía', f.comercializadora],
    ['Suministro', luz ? 'Luz' : 'Gas'],
    ['Tarifa de acceso', peaje],
    ['Tipo de precio', f.modalidad === 'indexada' ? 'Indexado (cambia cada mes)' : f.modalidad === 'fija' ? 'Fijo' : ''],
    ['Periodo', f.diasFacturados && `${f.diasFacturados} días`],
    luz && ['Potencia contratada', potencias.length > 1 && new Set(potencias).size > 1 ? tramos(potencias, ' kW', 2) : potencias[0] != null && `${dec(potencias[0], 2)} kW`],
    ['Consumo', f.consumoKwh != null && `${dec(f.consumoKwh, 0)} kWh`],
    luz && f.consumoP?.length > 1 && ['Consumo por tramos', tramos(f.consumoP, ' kWh', 0)],
    ['Precio de la energía', f.precioEnergiaP?.length > 1 ? tramos(f.precioEnergiaP, ' €', 4) + ' /kWh' : f.precioEnergia != null && `${dec(f.precioEnergia, 4)} €/kWh`],
    luz && ['Precio de la potencia', f.precioPotenciaP1 != null && `P1 ${dec(f.precioPotenciaP1, 4)} · P2 ${dec(f.precioPotenciaP2, 4)} €/kW día`],
    ['Total de la factura', f.importeTotal != null && `${dec(f.importeTotal, 2)} €`],
    ['Te sale el kWh a', medio && `${dec(medio, 3)} € con todo incluido`],
    ['Consumo al año', e?.kwh && `${dec(e.kwh, 0)} kWh${f.consumoAnualKwh ? ' (según tu factura)' : ' (estimado con este periodo)'}`],
    f.descuentoImporte > 0 && ['Descuento de oferta', `${dec(f.descuentoImporte, 2)} €${f.finDescuento ? ` hasta el ${new Date(f.finDescuento).toLocaleDateString('es-ES')}` : ''}`],
    f.bonoSocial && ['Bono social', 'Sí'],
  ].filter((x) => x && x[1])
  if (filas.length < 3) return null
  return (
    <div className="lu-analisis">
      <h3>Análisis de tu factura</h3>
      <p className="lu-note">{leida ? 'Lo que ha leído la IA en tu factura.' : 'Con los datos que has puesto.'} Con esto se hace el cálculo.</p>
      <dl>{filas.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
      {luz && f.consumoP?.length > 1 && <p className="lu-note">Con tu reparto real por tramos comparamos también las tarifas que cobran distinto según la hora.</p>}
    </div>
  )
}

/* Tarjeta de la portada: un ejemplo ilustrativo hasta que hay revisión de verdad. */
function Muestra({ res, e, opcion, periodo, deEjemplo }) {
  const real = e?.ok && opcion && opcion.ahorro > 0 && !deEjemplo
  const f = (a) => eur((a * periodo) / 365)
  return (
    <div className="lu-muestra" aria-live="polite">
      <span className="lu-muestra__lab">{real ? `Tu estimación · ${periodo} días` : 'Ejemplo ilustrativo · 30 días'}</span>
      <div className="lu-muestra__row"><span>Tu factura</span><b>{real ? f(e.actual.total) : '92 €'}</b></div>
      <div className="lu-muestra__row"><span>{real ? `Con ${opcion.tarifa.nombre}` : 'Oferta disponible'}</span><b>{real ? f(opcion.total) : '78 €'}</b></div>
      <div className="lu-muestra__save">Ahorro estimado · {real ? f(opcion.ahorro) : '14 €'}</div>
    </div>
  )
}

/* Lectura de la factura: un escáner recorre una factura dibujada mientras la IA trabaja. */
function Escaner({ fase }) {
  return (
    <div className="lu-scan" role="status">
      <div className="lu-scan__doc" aria-hidden="true"><i /><i /><i /><i /><i /><span className="lu-scan__beam" /></div>
      <div>
        <b>{fase === 'leyendo' ? 'Leyendo tu factura…' : 'Comparando tarifas…'}</b>
        {fase === 'leyendo' && <ul><li>Potencia y consumo</li><li>Importe y días</li><li>Comparando con las tarifas</li></ul>}
        {fase === 'leyendo' && <small>Suele tardar entre 10 y 30 segundos.</small>}
      </div>
    </div>
  )
}

function Barra({ t, s, v, max, best, actual, onClick }) {
  const [w, setW] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setW(max ? (v / max) * 100 : 0)); return () => cancelAnimationFrame(id) }, [v, max])
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`lu-bar${best ? ' best' : ''}${actual ? ' actual' : ''}${onClick ? ' clic' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <span className="t">{t}{best && <em>la elegida</em>}</span><span className="v">{eur(v)}</span>
      <span className="tr"><span className="f" style={{ width: `${w.toFixed(1)}%` }} /></span>
      <span className="s">{s}</span>
    </Tag>
  )
}

/* Logo: el pulso de HispanIA, que late una vez al cargar. */
/* Nombre de la marca: si acaba en «IA» (HispanIA), esa parte va en azul, como en el logo. */
function Marca({ nombre }) {
  const m = /^(.+?)(IA)$/.exec(nombre || '')
  return <span className="lu-marca">{m ? <>{m[1]}<b>{m[2]}</b></> : nombre}</span>
}

function Pulso() {
  return <svg className="lu-pulso" viewBox="0 0 56 24" aria-hidden="true"><path d="M1 13h14l3-6 5 14 5-19 4 11h23" /></svg>
}

/* Bandera de España (franjas 1:2:1). */
function Bandera({ w = 22 }) {
  return (
    <svg className="lu-bandera" width={w} height={w * 2 / 3} viewBox="0 0 30 20" aria-label="España" role="img">
      <rect width="30" height="20" rx="2.5" fill="#C60B1E" /><rect y="5" width="30" height="10" fill="#FFC400" />
    </svg>
  )
}

/* Pulso en la portada: la casa de neón del dibujo y, encima, el robot en 3D (Robot3D.jsx, cargado aparte).
   En la portada, mientras el 3D llega (o si el navegador no puede con él) se ve una foto suya en la misma pose con la
   que arranca, así no hay salto. Si se cambia la escena de PulsoPortada hay que rehacer public/robot/pulso*.webp. */
class Barrera extends React.Component {
  state = { roto: false }
  static getDerivedStateFromError() { return { roto: true } }
  render() { return this.state.roto ? null : this.props.children }
}
function RobotVivo({ activo, leyendo, festejo, gesto, mini, portada }) {
  const [listo, setListo] = useState(false)
  const [falla, setFalla] = useState(false)
  return (
    <div className={`lu-robot3d${mini ? ' lu-robot3d--mini' : ''}${portada ? ' lu-robot3d--portada' : ''}${listo ? ' lista' : ''}`}>
      <Robot activo={activo} soloCasa={portada || (listo && !falla)} />
      {portada && (
        <picture>
          <source media="(max-width: 530px)" srcSet="/robot/pulso-movil.webp" />
          <img className="lu-pulso3d lu-pulso3d--foto" src="/robot/pulso.webp" alt="" fetchpriority="high" />
        </picture>
      )}
      {!falla && (
        <Barrera>
          <React.Suspense fallback={null}>
            {portada
              ? <PulsoPortada leyendo={leyendo} hablando={activo} festejo={festejo} onListo={() => setListo(true)} onFalla={() => setFalla(true)} />
              : <Robot3D activo={activo} festejo={festejo} gesto={gesto} onListo={() => setListo(true)} onFalla={() => setFalla(true)} />}
          </React.Suspense>
        </Barrera>
      )}
    </div>
  )
}

/* Voz de Pulso (Cartesia). Las frases fijas son mp3 de /voz; la del resultado se pide a /api/voz (api/voz.js).
   Siempre es la misma voz grabada: si /api/voz no responde, suena la frase corta de /voz/ahorro.mp3.
   Nunca se usa la voz sintética del navegador. */
function useVoz() {
  const [voz, setVoz] = useState(false)
  const actual = useRef(null)
  const turno = useRef(0)
  const callar = () => {
    turno.current++
    const a = actual.current
    if (a) { a.audio.pause(); if (a.url) URL.revokeObjectURL(a.audio.src); actual.current = null }
    setVoz(false)
  }
  const decir = async ({ texto, archivo, reserva, silencioso }) => {
    callar()
    const mio = turno.current
    if (!silencioso) setVoz(true)
    const sonar = async (src, url) => {
      if (mio !== turno.current) { if (url) URL.revokeObjectURL(src); return }
      const audio = new Audio(src)
      actual.current = { audio, url }
      audio.onended = () => { if (actual.current?.audio === audio) callar() }
      await audio.play()
      if (mio === turno.current) setVoz(true)
    }
    try {
      if (archivo) return await sonar(archivo, '')
      const r = await fetch('/api/voz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }) })
      if (!r.ok || !/^audio\//.test(r.headers.get('content-type') || '')) throw new Error('sin audio')
      await sonar(URL.createObjectURL(await r.blob()), 'blob')
    } catch {
      if (mio !== turno.current) return
      actual.current = null
      // Sin la frase exacta (voz no configurada o sin red), Pulso dice la versión corta ya grabada.
      if (reserva && !archivo) { try { return await sonar(reserva, '') } catch { /* sigue abajo */ } }
      if (mio === turno.current) { actual.current = null; setVoz(false) }
    }
  }
  useEffect(() => callar, [])
  return { voz, decir, callar }
}
const BotonVoz = ({ voz, onClick }) => <button type="button" className="lu-bot__voz" onClick={onClick} aria-pressed={voz}><Ico n="chat" s={15} /> {voz ? 'Parar' : 'Escuchar'}</button>

/* Bienvenida de la portada: Pulso saluda con el brazo y, en un bocadillo que se escribe solo, invita a subir la factura. */
const SALUDO = '¡Hola! Soy Pulso. ¿Quieres ahorrar en tu factura? Veámosla juntos.'
function Saludo({ leyendo, festejo, subir }) {
  const quieto = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [n, setN] = useState(quieto ? SALUDO.length : 0)
  const { voz, decir, callar } = useVoz()
  const saludar = (silencioso) => decir({ texto: SALUDO, archivo: '/voz/saludo.mp3', silencioso })
  useEffect(() => {
    if (quieto) return
    let id
    // Intenta decir el saludo al aparecer; casi todos los navegadores lo impiden hasta que el visitante toca algo.
    const espera = setTimeout(() => { saludar(true); id = setInterval(() => setN((x) => { if (x >= SALUDO.length) { clearInterval(id); return x } return x + 1 }), 32) }, 1300)
    return () => { clearTimeout(espera); clearInterval(id) }
  }, [])
  const escrito = n >= SALUDO.length
  return (
    <div className="lu-saludo">
      <div className={`lu-bot__globo lu-saludo__globo${n ? ' on' : ''}`}>
        <p aria-hidden="true">{SALUDO.slice(0, n)}{!escrito && <i className="lu-bot__cursor" />}</p>
        <span className="lu-sr">{SALUDO}</span>
        <div className="lu-saludo__acc">
          <button type="button" className="lu-btn lu-saludo__btn" onClick={() => { callar(); subir() }}>Subir mi factura <Ico n="arrow" s={16} /></button>
          <BotonVoz voz={voz} onClick={() => (voz ? callar() : saludar(false))} />
        </div>
      </div>
      <RobotVivo portada leyendo={leyendo} activo={voz || (n > 0 && !escrito)} festejo={festejo} />
    </div>
  )
}

/* Pulso da el resultado: el robot 3D en pequeño junto a un bocadillo que se escribe solo mientras él habla.
   Al terminar celebra (si hay ahorro) o manda un corazón (si la tarifa actual ya es la mejor).
   «Escuchar» lo dice en voz alta con la voz de Pulso (useVoz); nunca suena sin que el visitante lo pida. */
function Presentador({ texto, tono }) {
  const quieto = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const [n, setN] = useState(quieto ? texto.length : 0)
  const { voz, decir, callar } = useVoz()
  useEffect(() => {
    if (quieto) { setN(texto.length); return callar }
    setN(0)
    const id = setInterval(() => setN((x) => { if (x >= texto.length) { clearInterval(id); return x } return x + 1 }), 26)
    return () => { clearInterval(id); callar() }
  }, [texto])
  const escuchar = () => (voz ? callar() : decir({ texto, archivo: tono === 'igual' ? '/voz/igual.mp3' : '', reserva: '/voz/ahorro.mp3' }))
  const escrito = n >= texto.length
  return (
    <div className="lu-bot">
      <RobotVivo mini activo={!escrito || voz} festejo={escrito && !voz ? texto : null} gesto={tono === 'ahorra' ? 'celebrate' : 'solidarity'} />
      <div className="lu-bot__globo">
        <span className="lu-bot__quien">Pulso, tu asistente</span>
        <p aria-hidden="true">{texto.slice(0, n)}{!escrito && <i className="lu-bot__cursor" />}</p>
        <span className="lu-sr" role="status">{texto}</span>
        <BotonVoz voz={voz} onClick={escuchar} />
      </div>
    </div>
  )
}

/* Pulso, el robot de HispanIA: blanco, con cascos azules, la bandera en el brazo y tu factura en las manos,
   dentro de una casa de neón. Sonríe; mientras lee la factura, parpadea y las barras suben. */
function Robot({ activo, soloCasa }) {
  return (
    <svg className={`lu-robot${activo ? ' activo' : ''}${soloCasa ? ' solo-casa' : ''}`} viewBox="0 0 320 330" role="img" aria-label="Pulso, el robot de HispanIA, con una factura en las manos">
      <defs>
        <linearGradient id="rbBlanco" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".6" stopColor="#EEF3FC" /><stop offset="1" stopColor="#CFDBF0" /></linearGradient>
        <linearGradient id="rbVisor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1B2648" /><stop offset="1" stopColor="#0A1026" /></linearGradient>
        <linearGradient id="rbCasco" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5A8CFF" /><stop offset="1" stopColor="#1546E0" /></linearGradient>
        <radialGradient id="rbHalo"><stop offset="0" stopColor="#4F8BFF" stopOpacity=".35" /><stop offset="1" stopColor="#4F8BFF" stopOpacity="0" /></radialGradient>
        <filter id="rbNeon" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="rbBrillo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id="rbSombra" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#1C3D99" floodOpacity=".22" /></filter>
      </defs>

      {/* Casa de neón */}
      <ellipse cx="160" cy="170" rx="150" ry="150" fill="url(#rbHalo)" />
      <path className="lu-robot__casa" d="M30 312V150L160 36l52 45.5V52h34v59.3L290 150v162" fill="none" stroke="#2F6BFF" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" filter="url(#rbNeon)" />
      <ellipse cx="160" cy="318" rx="82" ry="8" fill="#1C3D99" opacity=".16" />

      <g className="lu-robot__cuerpo" filter="url(#rbSombra)">
        {/* Piernas */}
        <rect x="122" y="268" width="32" height="44" rx="15" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
        <rect x="166" y="268" width="32" height="44" rx="15" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
        {/* Torso */}
        <rect x="108" y="196" width="104" height="90" rx="40" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
        <rect x="140" y="214" width="40" height="34" rx="12" fill="none" stroke="#5BD8FF" strokeWidth="3" filter="url(#rbBrillo)" opacity=".85" />
        {/* Brazo derecho (con la bandera) */}
        <rect x="200" y="204" width="34" height="62" rx="16" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" transform="rotate(-14 217 235)" />
        <g transform="rotate(-14 217 226)"><rect x="205" y="216" width="24" height="16" rx="2" fill="#C60B1E" /><rect x="205" y="220" width="24" height="8" fill="#FFC400" /></g>
        {/* Cabeza */}
        <ellipse cx="76" cy="146" rx="15" ry="26" fill="url(#rbCasco)" />
        <ellipse cx="244" cy="146" rx="15" ry="26" fill="url(#rbCasco)" />
        <rect x="80" y="84" width="160" height="122" rx="56" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
        <ellipse cx="80" cy="146" rx="9" ry="18" fill="none" stroke="#8FD8FF" strokeWidth="3" filter="url(#rbBrillo)" />
        <ellipse cx="240" cy="146" rx="9" ry="18" fill="none" stroke="#8FD8FF" strokeWidth="3" filter="url(#rbBrillo)" />
        <rect x="98" y="102" width="124" height="86" rx="38" fill="url(#rbVisor)" />
        <path d="M112 122c6-10 18-14 34-14" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="5" strokeLinecap="round" />
        <g className="lu-robot__cara" fill="none" stroke="#5BE3FF" strokeWidth="6" strokeLinecap="round" filter="url(#rbBrillo)">
          <path className="lu-robot__ojo" d="M124 150q12-16 24 0" />
          <path className="lu-robot__ojo" d="M172 150q12-16 24 0" />
          <path d="M148 164q12 10 24 0" />
        </g>
      </g>

      {/* La factura, sujeta con las dos manos */}
      <g className="lu-robot__factura" transform="rotate(-9 128 248)">
        <rect x="84" y="196" width="88" height="108" rx="7" fill="#fff" stroke="#D3DCEE" strokeWidth="1.5" filter="url(#rbSombra)" />
        <path d="M108 208 96 228h9l-4 15 14-21h-9l4-14z" fill="#2F6BFF" />
        <rect x="122" y="214" width="38" height="5" rx="2.5" fill="#C9D4EA" />
        <rect x="122" y="225" width="30" height="5" rx="2.5" fill="#C9D4EA" />
        <rect x="96" y="252" width="62" height="4" rx="2" fill="#DCE3F2" />
        <rect x="96" y="262" width="44" height="4" rx="2" fill="#DCE3F2" />
        <rect x="96" y="272" width="54" height="4" rx="2" fill="#DCE3F2" />
        <g fill="#2F6BFF">
          <rect className="lu-robot__barra" x="138" y="284" width="5" height="8" rx="1.5" />
          <rect className="lu-robot__barra" x="146" y="278" width="5" height="14" rx="1.5" />
          <rect className="lu-robot__barra" x="154" y="270" width="5" height="22" rx="1.5" />
        </g>
      </g>
      <circle cx="90" cy="266" r="14" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
      <circle cx="176" cy="256" r="14" fill="url(#rbBlanco)" stroke="#C8D4EA" strokeWidth="1.5" />
    </svg>
  )
}

/* Fondo de toda la página (WebGL2, fijo detrás del contenido):
   - aurora de plasma: ruido con deformación de dominio cuyas crestas son venas de energía;
   - líneas de corriente que cruzan la pantalla con paquetes de luz viajando por ellas;
   - rejilla de puntos que se enciende alrededor del cursor;
   - onda de choque en cada clic y más energía mientras la IA lee una factura.
   El campo se desplaza con el scroll (paralaje), así cada sección tiene su propio trozo de cielo.
   Se pinta a resolución reducida, se para con la pestaña oculta y queda quieto con «reducir movimiento». */
const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`
const FRAG = `#version 300 es
precision highp float;
uniform vec2 r; uniform float t; uniform vec2 m; uniform float s; uniform float e; uniform float u; uniform vec3 k;
out vec4 o;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, v = 0.0; mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) { v += a * vn(p); p = R * p * 2.03 + 11.7; a *= 0.5; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy / r;
  float ar = r.x / r.y;
  vec2 p = vec2(uv.x * ar, uv.y);
  vec2 w = p + vec2(0.0, -s * 0.45);
  float tt = t * (1.0 + e * 1.6);

  vec3 azul = vec3(0.21, 0.42, 1.0), cian = vec3(0.24, 0.80, 1.0), viol = vec3(0.50, 0.36, 1.0);
  vec3 col = mix(vec3(0.012, 0.024, 0.062), vec3(0.030, 0.050, 0.125), uv.y);

  // Aurora de plasma
  vec2 q = vec2(fbm(w * 1.25 + vec2(0.0, tt * 0.045)), fbm(w * 1.25 + vec2(5.2, -tt * 0.05)));
  float f = fbm(w * 1.05 + 2.4 * q + vec2(tt * 0.035, 0.0));
  float vena = pow(1.0 - abs(2.0 * f - 1.0), 7.0);
  float nube = smoothstep(0.35, 0.95, f);
  vec3 tinte = mix(azul, cian, smoothstep(0.35, 0.75, q.x));
  tinte = mix(tinte, viol, smoothstep(0.5, 0.85, q.y) * 0.7);
  // Más energía en los laterales, donde no hay contenido, y algo menos detrás del texto.
  float lado = smoothstep(0.18, 0.5, abs(uv.x - 0.5));
  float brillo = mix(0.75, 1.7, lado);
  col += tinte * (vena * (0.55 + e * 0.35) + nube * 0.22) * brillo;
  // Isolíneas del campo que fluyen, como un mapa de energía
  float x = f * 9.0 - tt * 0.12;
  float d0 = min(fract(x), 1.0 - fract(x));
  float iso = 1.0 - smoothstep(0.0, 1.3 * fwidth(x), d0);
  col += mix(azul, cian, vena) * iso * (0.05 + vena * 0.35) * brillo;

  // Luz del cursor
  float dm = length(p - m);
  col += cian * exp(-dm * 3.2) * 0.10 + azul * exp(-dm * 9.0) * 0.12;

  // Líneas de corriente con paquetes de luz
  float px = 1.0 / r.y;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float yy = w.y * 0.75 + fi * 0.333;
    float celda = floor(yy);
    float ly = fract(yy) - 0.5;
    float off = 0.13 * sin(w.x * (1.3 + fi * 0.4) + tt * (0.35 + fi * 0.1) + celda * 2.7 + fi * 2.1)
              + 0.06 * (vn(vec2(w.x * 2.6 + tt * 0.5, celda * 3.1 + fi * 7.0)) - 0.5);
    float d = abs(ly - off) / 0.75;
    float nucleo = smoothstep(2.2 * px, 0.0, d);
    float halo = px * 2.5 / (d + px * 3.0);
    float pul = pow(fract(w.x * 0.32 - tt * (0.10 + fi * 0.035) + fi * 0.31 + celda * 0.17), 16.0);
    float cerca = 1.0 + 2.5 * exp(-dm * 5.0);
    vec3 c = mix(azul, cian, fract(celda * 0.37 + fi * 0.5));
    col += c * (nucleo * 0.30 + halo * 0.12) * cerca * mix(0.8, 1.4, lado);
    col += mix(c, vec3(0.85, 0.95, 1.0), 0.5) * (nucleo * 1.4 + halo * 0.7) * pul * (1.0 + e);
  }

  // Rejilla de puntos que se enciende cerca del cursor y sobre las venas
  vec2 cp = gl_FragCoord.xy / u + vec2(0.0, s * r.y / u * 0.25);
  float dd = length(fract(cp / 30.0) - 0.5) * 30.0;
  float punto = smoothstep(1.6, 0.5, dd);
  col += vec3(0.55, 0.70, 1.0) * punto * (0.035 + 0.6 * exp(-dm * 4.5) + vena * 0.35);

  // Onda de choque del clic
  float edad = t - k.z;
  if (edad > 0.0 && edad < 2.0) {
    float dc = length(p - k.xy) - edad * 0.75;
    col += cian * exp(-dc * dc * 900.0) * exp(-edad * 2.2) * 0.9;
  }

  float vig = smoothstep(1.35, 0.3, length((uv - 0.5) * vec2(1.0, 1.15)));
  col *= mix(0.6, 1.0, vig);
  col = col / (1.0 + col * 0.35);
  col += (h21(gl_FragCoord.xy + fract(t)) - 0.5) * 0.012;
  o = vec4(col, 1.0);
}`

/* Para que el fondo se acelere mientras la IA lee la factura. */
const pulsoFondo = { v: 0 }

function Fondo({ energia }) {
  const ref = useRef(null)
  const [sinGL, setSinGL] = useState(false)
  useEffect(() => { pulsoFondo.v = energia ? 1 : 0 }, [energia])
  useEffect(() => {
    const cv = ref.current
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
    if (!gl) { setSinGL(true); return }
    const sh = (tipo, src) => { const x = gl.createShader(tipo); gl.shaderSource(x, src); gl.compileShader(x); return gl.getShaderParameter(x, gl.COMPILE_STATUS) ? x : null }
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG)
    if (!vs || !fs) { setSinGL(true); return }
    const pr = gl.createProgram()
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { setSinGL(true); return }
    gl.useProgram(pr)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = Object.fromEntries(['r', 't', 'm', 's', 'e', 'u', 'k'].map((n) => [n, gl.getUniformLocation(pr, n)]))
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let escala = 1, w = 1, h = 1, raf = 0, raton = null, ener = 0, t0 = performance.now()
    const ratonS = { x: 0, y: 0 }, clic = [0, 0, -10]
    const medir = () => {
      w = window.innerWidth; h = window.innerHeight
      // Como mucho ~1 millón de píxeles: el fondo es suave y así va fluido en portátiles y móviles.
      escala = Math.min(window.devicePixelRatio || 1, 1, Math.sqrt(1_000_000 / (w * h)))
      cv.width = Math.round(w * escala); cv.height = Math.round(h * escala)
      gl.viewport(0, 0, cv.width, cv.height)
    }
    const aUv = (x, y) => [x / h, (h - y) / h]
    const pintar = (ms) => {
      const t = (ms - t0) / 1000
      const meta = raton || [w / h * (0.5 + 0.32 * Math.sin(t * 0.13)), 0.55 + 0.25 * Math.cos(t * 0.11)]
      ratonS.x += (meta[0] - ratonS.x) * 0.06; ratonS.y += (meta[1] - ratonS.y) * 0.06
      ener += (pulsoFondo.v - ener) * 0.04
      gl.uniform2f(U.r, cv.width, cv.height); gl.uniform1f(U.t, t); gl.uniform2f(U.m, ratonS.x, ratonS.y)
      gl.uniform1f(U.s, window.scrollY / h); gl.uniform1f(U.e, ener); gl.uniform1f(U.u, escala); gl.uniform3f(U.k, clic[0], clic[1], clic[2])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const bucle = (ms) => { pintar(ms); raf = requestAnimationFrame(bucle) }
    const arrancar = () => { cancelAnimationFrame(raf); if (quieto) { pintar(t0 + 12000); return } if (!document.hidden) raf = requestAnimationFrame(bucle) }
    const mover = (ev) => { if (ev.pointerType === 'mouse') raton = aUv(ev.clientX, ev.clientY) }
    const salir = () => { raton = null }
    const pulsar = (ev) => { const [x, y] = aUv(ev.clientX, ev.clientY); clic[0] = x; clic[1] = y; clic[2] = (performance.now() - t0) / 1000 }
    const alScroll = () => { if (quieto) pintar(t0 + 12000) }
    medir(); ratonS.x = w / h * 0.5; ratonS.y = 0.6
    const alCambiar = () => { medir(); arrancar() }
    window.addEventListener('pointermove', mover, { passive: true }); document.addEventListener('pointerleave', salir)
    window.addEventListener('pointerdown', pulsar, { passive: true }); window.addEventListener('scroll', alScroll, { passive: true })
    window.addEventListener('resize', alCambiar); document.addEventListener('visibilitychange', arrancar)
    arrancar()
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', mover); document.removeEventListener('pointerleave', salir)
      window.removeEventListener('pointerdown', pulsar); window.removeEventListener('scroll', alScroll)
      window.removeEventListener('resize', alCambiar); document.removeEventListener('visibilitychange', arrancar)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])
  return <canvas ref={ref} className={`lu-fondo${sinGL ? ' sin' : ''}`} aria-hidden="true" />
}

/* Riel lateral (pantallas anchas): índice de secciones con una corriente que se llena al bajar. */
const SECCIONES = [['lu-revisar', 'Revisar'], ['lu-como', 'Cómo funciona'], ['lu-tarifas', 'Tarifas'], ['lu-tramites', 'Trámites'], ['lu-ayuda', 'Ayuda'], ['lu-preguntas', 'Preguntas']]
function Riel({ ir }) {
  const [prog, setProg] = useState(0)
  const [act, setAct] = useState('')
  useEffect(() => {
    let raf = 0
    const ver = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight
        setProg(max > 0 ? Math.min(1, window.scrollY / max) : 0)
        let a = ''
        for (const [id] of SECCIONES) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) a = id }
        setAct(a)
      })
    }
    ver()
    window.addEventListener('scroll', ver, { passive: true }); window.addEventListener('resize', ver)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', ver); window.removeEventListener('resize', ver) }
  }, [])
  return (
    <nav className="lu-riel" aria-label="Secciones">
      <span className="lu-riel__kw">{String(Math.round(prog * 100)).padStart(3, '0')}<small>%</small></span>
      <div className="lu-riel__linea"><i style={{ transform: `scaleY(${prog})` }} /></div>
      <ol>
        {SECCIONES.map(([id, t]) => <li key={id}><button className={act === id ? 'on' : ''} onClick={() => ir(id)}><b />{t}</button></li>)}
      </ol>
    </nav>
  )
}
