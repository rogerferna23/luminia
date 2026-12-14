import React, { useEffect, useMemo, useRef, useState } from 'react'
import { facturaComoImagen, webTarifasApi } from './api.js'
import './web-energia.css'

/* Web comercial de una asesoría de luz y gas (#/tarifas/<empresa>/<token>), sin login.
   Estructura tomada de las webs de las grandes comercializadoras (selector «¿Qué necesitas?»,
   tarjetas de tarifa con «Me interesa», comparativa, contratar en pasos, «Te llamamos») y mejorada:
   comparador con la factura real (foto o PDF, la lee la IA en el servidor), estimación sin factura,
   precios con o sin impuestos y coste al mes en cada tarifa.
   Las tarifas son las de Energía → Tarifas. No se guarda nada hasta que el visitante pide que le
   contacten y marca la casilla; entonces entra en Energía → Clientes con su estudio y su permiso. */

const IEE = 0.0511269632, IH = 0.00234, IVA = 0.21
const eur = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : `${Math.round(n).toLocaleString('es-ES')} €`)
const dec = (n, d) => (n == null ? '—' : Number(n).toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }))
const num = (v) => { if (v == null || v === '') return null; const s = String(v).replace(/[\s€]/g, ''); const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) && n >= 0 ? n : null }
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
    { id: 'g', t: 'Casa grande', s: '5 o más, o calefacción eléctrica', kwh: 5500, kw: 5.75, gas: 9000 },
  ],
  empresa: [
    { id: 'p', t: 'Oficina o tienda', s: 'Local pequeño', kwh: 6000, kw: 6.9, gas: 8000 },
    { id: 'm', t: 'Bar o restaurante', s: 'Cocina y cámaras', kwh: 15000, kw: 10.35, gas: 20000 },
    { id: 'g', t: 'Taller o nave', s: 'Maquinaria', kwh: 25000, kw: 13.85, gas: 30000 },
  ],
}

const I = {
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  flame: <path d="M12 3c3 4 5 6.5 5 9.5a5 5 0 0 1-10 0C7 9.5 9 7 12 3z" />,
  dual: <><path d="M9 2 4 11h5l-1 7 6-9H9z" /><path d="M17 9c2 2.6 3 4.2 3 6a3 3 0 0 1-6 0c0-1.8 1-3.4 3-6z" /></>,
  shop: <><rect x="3" y="8" width="18" height="12" /><path d="M8 8V5h8v3" /></>,
  home: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M12 13v5M9.5 15.5h5" /></>,
  user: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 8h5M18.5 5.5 21 8l-2.5 2.5" /></>,
  swap: <path d="M4 7h13l-3-3M20 17H7l3 3" />,
  gauge: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="m12 18 4-6" /></>,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  up: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
}
const Ico = ({ n, s = 24 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>

const FAQ = [
  ['¿Me cortarán la luz al cambiar?', 'No. Los cables y el contador son los mismos; solo cambia quién te factura. El cambio se hace sin cortes y suele tardar entre unos días y tres semanas.'],
  ['¿Cuánto me cuesta vuestro servicio?', 'Nada. El estudio y la gestión son gratis para ti: nos paga la compañía cuando contratas a través de nosotros.'],
  ['¿Con quién firmo el contrato?', 'Directamente con la comercializadora. Ella te envía el contrato para firmar y es quien te factura.'],
  ['¿Qué necesito para cambiarme?', 'Una factura reciente (de ahí sacamos el CUPS, la potencia y tu consumo) y tu DNI. La cuenta bancaria se la das a la compañía al firmar, nunca en esta web.'],
  ['¿Precio fijo o indexado?', 'Con el fijo pagas lo mismo por kWh todo el año. El indexado sigue al mercado: puede salir más barato, pero también subir. Te explicamos cuál te conviene con tu consumo.'],
  ['¿Y si tengo bono social?', 'El bono social solo se puede tener con las comercializadoras de referencia. Si lo tienes o puedes pedirlo, te lo diremos antes de proponerte nada.'],
  ['¿Qué hacéis con mi factura?', 'La usamos solo para calcular tu ahorro. No guardamos nada hasta que nos pides que te contactemos, y solo la compartimos con la compañía si decides contratar.'],
]
const VACIO = { suministro: 'luz', comercializadora: '', potenciaKw: '', diasFacturados: '', consumoKwh: '', importeTotal: '', esEmpresa: false }
const EJEMPLO = { suministro: 'luz', comercializadora: 'Factura de ejemplo', potenciaKw: '4,6', diasFacturados: '30', consumoKwh: '268', importeTotal: '92,40', esEmpresa: false }
const CAMPOS_N = ['potenciaKw', 'diasFacturados', 'consumoKwh', 'importeTotal']
const aForm = (f) => ({ suministro: f.suministro || 'luz', comercializadora: f.comercializadora || '', esEmpresa: !!f.esEmpresa, ...Object.fromEntries(CAMPOS_N.map((k) => [k, f[k] == null ? '' : String(f[k]).replace('.', ',')])) })
const deForm = (f) => ({ ...f, ...Object.fromEntries(CAMPOS_N.map((k) => [k, num(f[k])])) })

export default function WebEnergia({ empresaId, token }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    webTarifasApi.cargar(empresaId, token).then((d) => { setInfo(d); document.title = `${d.empresa.nombre} · Luz y gas` }).catch((e) => setError(e.message))
    const l = document.createElement('link')
    l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,500..900;1,62..125,700..900&family=Manrope:wght@400;500;600;700;800&family=JetBrains+Mono:wght@600;700&display=swap'
    document.head.appendChild(l)
    return () => l.remove()
  }, [empresaId, token])

  if (error) return <div className="we"><FondoEnergia /><div className="we-fallo"><h1>Esta página no está disponible</h1><p>{error}</p></div></div>
  if (!info) return <div className="we"><FondoEnergia /><div className="we-fallo"><Pulso /><p>Cargando…</p></div></div>
  return <Web info={info} empresaId={empresaId} token={token} />
}

function Web({ info, empresaId, token }) {
  const { empresa, contacto, tarifas } = info
  const wa = String(contacto.whatsapp || '').replace(/\D/g, '')
  const waUrl = wa && `https://wa.me/${wa.length === 9 ? '34' + wa : wa}`
  const [para, setPara] = useState('particular')
  const [filtro, setFiltro] = useState({ sum: 'luz', mod: 'todas' })
  const [impuestos, setImpuestos] = useState(false)
  const [perfil, setPerfil] = useState('m')
  const [comparar, setComparar] = useState([])
  const [detalle, setDetalle] = useState('')
  const [modo, setModo] = useState('factura') // factura | sin
  const [form, setForm] = useState(VACIO)
  const [manual, setManual] = useState(false)
  const [fase, setFase] = useState('')
  const [res, setRes] = useState(null)
  const [aviso, setAviso] = useState('')
  const [imagen, setImagen] = useState('')
  const [encima, setEncima] = useState(false)
  const [interes, setInteres] = useState('')
  const [c, setC] = useState({ nombre: '', telefono: '', email: '', tramite: 'Cambiar de compañía', franja: info.franjas?.[0] || '', acepta: false, web: '' })
  const [envio, setEnvio] = useState({ estado: '', msg: '' })
  const archivo = useRef(null)
  const ir = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const perfiles = PERFILES[para]
  const pf = perfiles.find((p) => p.id === perfil) || perfiles[1]
  const haySum = (s) => tarifas.some((t) => t.suministro === s)
  const mesDe = (t) => { const a = costeAnual(t, t.suministro === 'gas' ? pf.gas : pf.kwh, pf.kw); return a && a / 12 }
  const visibles = useMemo(() => tarifas
    .filter((t) => t.suministro === filtro.sum && (t.para === 'todos' || t.para === para) && (filtro.mod === 'todas' || t.modalidad === filtro.mod))
    .sort((a, b) => (mesDe(a) ?? 1e9) - (mesDe(b) ?? 1e9)), [tarifas, filtro, para, perfil]) // eslint-disable-line react-hooks/exhaustive-deps
  const recomendada = visibles.length > 1 ? visibles[0].id : ''
  const enComparativa = tarifas.filter((t) => comparar.includes(t.id))

  const cambiarPublico = (p) => { setPara(p); setComparar([]); setForm((f) => ({ ...f, esEmpresa: p === 'empresa' })) }
  const alternarComparar = (id) => setComparar((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(-3)))

  async function estudiar(cuerpo) {
    setAviso('')
    try {
      const r = await webTarifasApi.estudio(empresaId, token, cuerpo)
      setRes(r); setForm(aForm(r.factura)); setManual(true)
      if (!r.estudio.ok) setAviso(r.estudio.motivo)
    } catch (e) { setAviso(e.message) } finally { setFase('') }
  }
  async function subir(f) {
    if (!f) return
    setModo('factura'); ir('we-calcula'); setRes(null); setAviso('')
    if (!/^image\/|application\/pdf/.test(f.type)) { setAviso('Sube una foto o un PDF de la factura.'); return }
    setFase('leyendo')
    try { const img = await facturaComoImagen(f); setImagen(img); await estudiar({ imagen: img }) } catch (e) { setFase(''); setAviso(e.message) }
  }
  const calcular = (f = form) => { setFase('calculando'); return estudiar({ factura: deForm(f) }) }
  const ejemplo = () => { setImagen(''); setForm(EJEMPLO); setManual(true); setModo('factura'); ir('we-calcula'); calcular(EJEMPLO) }

  const e = res?.estudio
  const mejor = e?.ok && e.mejor.ahorro > 0 ? e.mejor : null
  const maximo = e?.ok ? Math.max(e.actual.total, ...e.opciones.map((o) => o.total)) : 1

  const quiero = (tramite, tarifaId = '') => { setC((x) => ({ ...x, tramite })); if (tarifaId) setInteres(tarifaId); ir('we-contacto') }
  async function enviar(ev) {
    ev.preventDefault()
    setEnvio({ estado: 'enviando', msg: '' })
    try {
      await webTarifasApi.contacto(empresaId, token, { ...c, factura: res?.factura || null, imagen: imagen || undefined, tarifa: interes || mejor?.tarifa.id })
      setEnvio({ estado: 'ok', msg: `Gracias, ${c.nombre.trim().split(' ')[0]}. Te llamamos o te escribimos muy pronto${c.franja && c.franja !== 'Lo antes posible' ? `, ${c.franja.toLowerCase()}` : ''}.` })
    } catch (err) { setEnvio({ estado: '', msg: err.message }) }
  }
  const elegida = tarifas.find((t) => t.id === (interes || mejor?.tarifa.id))
  const top4 = visibles.slice(0, 4)

  const NECESIDADES = [
    ['bolt', 'Luz', 'Tarifas de luz', () => { setFiltro((f) => ({ ...f, sum: 'luz' })); ir('we-tarifas') }],
    ...(haySum('gas') ? [['flame', 'Gas', 'Calefacción y agua caliente', () => { setFiltro((f) => ({ ...f, sum: 'gas' })); ir('we-tarifas') }]] : []),
    ['dual', 'Luz y gas', 'Los dos en una compañía', () => quiero('Luz y gas juntos')],
    ['home', 'Alta nueva', 'Casa o local sin luz', () => quiero('Alta nueva')],
    ['user', 'Cambio de titular', 'Ponla a tu nombre', () => quiero('Cambio de titular')],
    ['gauge', 'Potencia', 'Si salta o pagas de más', () => quiero('Cambiar la potencia')],
  ]

  return (
    <div className="we">
      <FondoEnergia />

      <div className="we-util">
        <div className="we-wrap">
          <span>Asesoría gratuita · Contratas directamente con la compañía</span>
          <span className="we-util__r">{waUrl && <a href={waUrl} target="_blank" rel="noreferrer noopener">WhatsApp {contacto.whatsapp}</a>}<button onClick={() => quiero('Cambiar de compañía')}>Te llamamos gratis</button></span>
        </div>
      </div>
      <nav className="we-nav" aria-label="Principal">
        <div className="we-wrap">
          <a className="we-logo" href="#" onClick={(x) => { x.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
            {empresa.logo ? <img src={empresa.logo} alt="" /> : <Pulso />}
            <span>{empresa.nombre}</span>
          </a>
          <div className="we-seg" role="group" aria-label="Para quién">
            <button aria-pressed={para === 'particular'} onClick={() => cambiarPublico('particular')}>Hogar</button>
            <button aria-pressed={para === 'empresa'} onClick={() => cambiarPublico('empresa')}>Negocio</button>
          </div>
          <div className="we-links">
            <button className="opt" onClick={() => ir('we-tarifas')}>Tarifas</button>
            <button className="opt" onClick={() => ir('we-calcula')}>Calcula tu ahorro</button>
            <button className="opt" onClick={() => ir('we-pasos')}>Cómo contratar</button>
            <button className="opt" onClick={() => ir('we-preguntas')}>Ayuda</button>
            <button className="we-btn" onClick={() => archivo.current?.click()}>Revisar mi factura</button>
          </div>
        </div>
      </nav>

      <header className="we-hero">
        <div className="we-wrap">
          <div className="we-hero__txt">
            <span className="we-pill"><b />Estudio gratis en un minuto</span>
            <h1>¿Podrías pagar <em>menos</em> de luz?</h1>
            <p className="we-lead">Sube tu factura y te decimos al momento cuánto pagarías con las tarifas de las compañías con las que trabajamos. Si te convence, contratas directamente con la compañía y nosotros te lo dejamos hecho.</p>
            <div className="we-hero__cta">
              <button className="we-btn we-btn--xl" onClick={() => archivo.current?.click()}><Ico n="up" s={20} /> Revisar mi factura</button>
              <button className="we-btn we-btn--ghost we-btn--xl" onClick={() => quiero('Cambiar de compañía')}><Ico n="phone" s={20} /> Te llamamos gratis</button>
            </div>
            <ul className="we-checks"><li>Sin compromiso</li><li>Sin cortes al cambiar</li><li>Sin pedirte datos bancarios</li></ul>
          </div>
          <Contador mejor={mejor} e={e} />
        </div>
        <input ref={archivo} type="file" accept="image/*,application/pdf" hidden onChange={(x) => { subir(x.target.files[0]); x.target.value = '' }} />
      </header>

      <section className="we-band" id="we-necesitas">
        <div className="we-wrap">
          <h2>¿Qué necesitas?</h2>
          <div className="we-need">
            {NECESIDADES.map(([ico, t, s, fn]) => (
              <button key={t} onClick={fn}><span className="we-need__ic"><Ico n={ico} s={26} /></span><b>{t}</b><small>{s}</small></button>
            ))}
          </div>
        </div>
      </section>

      <section className="we-band we-band--panel" id="we-calcula" aria-live="polite">
        <div className="we-wrap">
          <div className="we-head">
            <div><h2>Calcula tu ahorro</h2><p className="we-lead">Con tu factura es exacto. Si no la tienes a mano, te damos una estimación con un consumo parecido al tuyo.</p></div>
            <div className="we-seg we-seg--big" role="group" aria-label="Cómo calcular">
              <button aria-pressed={modo === 'factura'} onClick={() => setModo('factura')}>Con mi factura</button>
              <button aria-pressed={modo === 'sin'} onClick={() => setModo('sin')}>Sin factura</button>
            </div>
          </div>

          {modo === 'factura' ? (
            <div className="we-calc">
              <div className="we-card">
                {!manual ? (
                  <>
                    <div className={`we-drop${encima ? ' on' : ''}`} tabIndex={0} role="button" aria-label="Subir factura en foto o PDF"
                      onClick={() => archivo.current?.click()} onKeyDown={(x) => { if (x.key === 'Enter' || x.key === ' ') { x.preventDefault(); archivo.current?.click() } }}
                      onDragOver={(x) => { x.preventDefault(); setEncima(true) }} onDragLeave={() => setEncima(false)} onDrop={(x) => { x.preventDefault(); setEncima(false); subir(x.dataTransfer.files[0]) }}>
                      <span className="we-drop__ic"><Ico n="up" s={30} /></span>
                      <b>Arrastra aquí tu factura</b>
                      <small>o pulsa para elegirla · foto o PDF, de luz o de gas</small>
                    </div>
                    <div className="we-alt">
                      <button onClick={ejemplo}>Probar con una factura de ejemplo</button>
                      <button onClick={() => { setForm({ ...VACIO, esEmpresa: para === 'empresa' }); setManual(true) }}>Poner los datos a mano</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="we-card__top"><h3>Lo que pone tu factura</h3><button className="we-txtbtn" onClick={() => { setManual(false); setRes(null); setImagen(''); setAviso('') }}>Subir otra</button></div>
                    <p className="we-note">Si algo no cuadra, cámbialo y recalculamos.</p>
                    <form className="we-form" onSubmit={(x) => { x.preventDefault(); setImagen(''); calcular() }}>
                      <label>Suministro<select value={form.suministro} onChange={(x) => setForm({ ...form, suministro: x.target.value })}><option value="luz">Luz</option>{haySum('gas') && <option value="gas">Gas</option>}</select></label>
                      <label>Compañía actual<input value={form.comercializadora} onChange={(x) => setForm({ ...form, comercializadora: x.target.value })} placeholder="Tu compañía" /></label>
                      {form.suministro === 'luz' && <label>Potencia (kW)<input inputMode="decimal" value={form.potenciaKw} onChange={(x) => setForm({ ...form, potenciaKw: x.target.value })} placeholder="4,6" /></label>}
                      <label>Días facturados<input inputMode="numeric" value={form.diasFacturados} onChange={(x) => setForm({ ...form, diasFacturados: x.target.value })} placeholder="30" /></label>
                      <label>Consumo (kWh)<input inputMode="decimal" value={form.consumoKwh} onChange={(x) => setForm({ ...form, consumoKwh: x.target.value })} placeholder="268" /></label>
                      <label>Total factura (€)<input inputMode="decimal" value={form.importeTotal} onChange={(x) => setForm({ ...form, importeTotal: x.target.value })} placeholder="92,40" /></label>
                      <label>Es para<select value={form.esEmpresa ? 'si' : 'no'} onChange={(x) => setForm({ ...form, esEmpresa: x.target.value === 'si' })}><option value="no">Casa</option><option value="si">Negocio</option></select></label>
                      <div className="we-form__go"><button className="we-btn" type="submit" disabled={!!fase}>Calcular</button></div>
                    </form>
                  </>
                )}
                {fase && <div className="we-wait"><span className="we-wait__dot" /><div><b>{fase === 'leyendo' ? 'Leyendo tu factura…' : 'Calculando…'}</b>{fase === 'leyendo' && <small>Suele tardar entre 10 y 30 segundos.</small>}</div></div>}
                {aviso && <p className="we-err" role="alert">{aviso}</p>}
              </div>

              <div className="we-card we-card--glow">
                <h3>Con nuestras tarifas</h3>
                {!e?.ok ? <p className="we-note">Sube tu factura y aquí verás cuánto pagarías con cada tarifa, con tu mismo consumo.</p> : (
                  <>
                    {mejor ? <><div className="we-save">−{eur(mejor.ahorro)}<small>/año</small></div><p className="we-p">Con «{mejor.tarifa.nombre}»{mejor.tarifa.compania ? ` de ${mejor.tarifa.compania}` : ''} pagarías unos <b>{eur(mejor.total / 12)} al mes</b> en vez de {eur(e.actual.total / 12)}: un {e.pct} % menos. Calculado con {e.kwh?.toLocaleString('es-ES')} kWh al año.</p></>
                      : <><div className="we-save">Ya pagas bien</div><p className="we-p">Con tu consumo, ninguna de nuestras tarifas te ahorra ahora mismo. Si quieres, te avisamos cuando eso cambie.</p></>}
                    <div className="we-bars">
                      <Barra t={`Ahora${form.comercializadora ? ` · ${form.comercializadora}` : ''}`} s="Lo que pagas al año, según tu factura" v={e.actual.total} max={maximo} />
                      {e.opciones.map((o, i) => (
                        <Barra key={o.tarifa.id} best={i === 0 && o.ahorro > 0} t={`${o.tarifa.nombre}${o.tarifa.compania ? ` · ${o.tarifa.compania}` : ''}`} v={o.total} max={maximo}
                          s={`${o.tarifa.modalidad === 'indexada' ? 'Indexada' : 'Precio fijo'} · ${o.tarifa.permanenciaMeses ? `${o.tarifa.permanenciaMeses} meses de permanencia` : 'sin permanencia'} · ${o.ahorro >= 0 ? `ahorras ${eur(o.ahorro)}` : `pagarías ${eur(-o.ahorro)} más`}`} />
                      ))}
                    </div>
                    <button className="we-btn" style={{ marginTop: 20 }} onClick={() => quiero('Cambiar de compañía', mejor?.tarifa.id)}>{mejor ? 'Quiero esta tarifa' : 'Quiero que me aviséis'}</button>
                  </>
                )}
                <p className="we-note">Estimación con impuestos y alquiler del contador. El importe final depende de tu consumo real.</p>
              </div>
            </div>
          ) : (
            <div className="we-calc">
              <div className="we-card">
                <h3>¿Cómo es tu {para === 'empresa' ? 'negocio' : 'casa'}?</h3>
                <div className="we-perf">
                  {perfiles.map((p) => (
                    <button key={p.id} aria-pressed={perfil === p.id} onClick={() => setPerfil(p.id)}><b>{p.t}</b><small>{p.s}</small><span>≈ {p.kwh.toLocaleString('es-ES')} kWh al año · {dec(p.kw, 2)} kW</span></button>
                  ))}
                </div>
                <div className="we-seg" role="group" aria-label="Suministro" style={{ marginTop: 16 }}>
                  <button aria-pressed={filtro.sum === 'luz'} onClick={() => setFiltro({ ...filtro, sum: 'luz' })}>Luz</button>
                  {haySum('gas') && <button aria-pressed={filtro.sum === 'gas'} onClick={() => setFiltro({ ...filtro, sum: 'gas' })}>Gas</button>}
                </div>
                <p className="we-note">Es un consumo típico. Con tu factura te damos la cifra exacta.</p>
              </div>
              <div className="we-card we-card--glow">
                <h3>Lo que pagarías al mes</h3>
                {!top4.length ? <p className="we-note">Aún no tenemos tarifas para esto. Déjanos tu teléfono y te asesoramos.</p> : (
                  <div className="we-bars">
                    {top4.map((t, i) => <Barra key={t.id} best={i === 0 && top4.length > 1} t={`${t.nombre}${t.compania ? ` · ${t.compania}` : ''}`} v={mesDe(t)} max={Math.max(...top4.map((x) => mesDe(x) || 0))} s={`≈ ${eur((mesDe(t) || 0) * 12)} al año · ${t.permanenciaMeses ? `${t.permanenciaMeses} meses de permanencia` : 'sin permanencia'}`} />)}
                  </div>
                )}
                <div className="we-row">
                  <button className="we-btn" onClick={() => archivo.current?.click()}>Calcular con mi factura</button>
                  {top4[0] && <button className="we-btn we-btn--ghost" onClick={() => quiero('Cambiar de compañía', top4[0].id)}>Me interesa</button>}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="we-band" id="we-tarifas">
        <div className="we-wrap">
          <h2>Tarifas de {filtro.sum} para {para === 'empresa' ? 'tu negocio' : 'tu casa'}</h2>
          <p className="we-lead">Trabajamos con varias compañías. Te enseñamos los precios tal cual y cuánto te saldría al mes en un {pf.t.toLowerCase()}.</p>
          <div className="we-tools">
            <div className="we-seg" role="group" aria-label="Suministro">
              <button aria-pressed={filtro.sum === 'luz'} onClick={() => setFiltro({ ...filtro, sum: 'luz' })}>Luz</button>
              {haySum('gas') && <button aria-pressed={filtro.sum === 'gas'} onClick={() => setFiltro({ ...filtro, sum: 'gas' })}>Gas</button>}
            </div>
            <div className="we-seg" role="group" aria-label="Tipo de precio">
              {[['todas', 'Todas'], ['fija', 'Precio fijo'], ['indexada', 'Indexada']].map(([v, t]) => <button key={v} aria-pressed={filtro.mod === v} onClick={() => setFiltro({ ...filtro, mod: v })}>{t}</button>)}
            </div>
            <div className="we-seg" role="group" aria-label="Consumo para el cálculo al mes">
              {perfiles.map((p) => <button key={p.id} aria-pressed={perfil === p.id} onClick={() => setPerfil(p.id)}>{p.t}</button>)}
            </div>
            <label className="we-switch"><input type="checkbox" checked={impuestos} onChange={(x) => setImpuestos(x.target.checked)} /><span />Con impuestos</label>
          </div>

          <div className="we-cards">
            {!visibles.length && <p className="we-note">{tarifas.length ? 'No tenemos tarifas con ese filtro todavía.' : 'Estamos preparando nuestras tarifas. Sube tu factura y te hacemos el estudio igualmente.'}</p>}
            {visibles.map((t) => {
              const pe = impuestos ? conImp(t, t.precioEnergia, 'e') : t.precioEnergia
              const abierto = detalle === t.id
              const top = t.id === recomendada
              return (
                <article key={t.id} className={`we-tar${top ? ' we-tar--top' : ''}`}>
                  {top && <span className="we-tar__badge">La que menos te costaría</span>}
                  <div className="we-tar__co"><span>{iniciales(t.compania || t.nombre)}</span>{t.compania || 'Tarifa'}</div>
                  <h3>{t.nombre}</h3>
                  {t.notas && <p className="we-tar__desc">{t.notas}</p>}
                  <div className="we-tar__price"><b>{dec(pe, 3)} €</b><small>/kWh {impuestos ? 'con impuestos' : 'sin impuestos'}</small></div>
                  {mesDe(t) && <p className="we-tar__mes">≈ <b>{eur(mesDe(t))} al mes</b> en un {pf.t.toLowerCase()}</p>}
                  <ul className="we-tar__ok">
                    <li>{t.modalidad === 'indexada' ? 'Sigue el precio del mercado' : 'Precio fijo todo el día'}</li>
                    <li>{t.permanenciaMeses ? `${t.permanenciaMeses} meses de permanencia` : 'Sin permanencia'}</li>
                    <li>Sin cortes en el cambio</li>
                  </ul>
                  {abierto && (
                    <dl className="we-tar__det">
                      <dt>Energía</dt><dd>{dec(pe, 4)} €/kWh</dd>
                      {t.suministro === 'luz'
                        ? <><dt>Potencia P1</dt><dd>{dec(impuestos ? conImp(t, t.precioPotenciaP1) : t.precioPotenciaP1, 4)} €/kW día</dd><dt>Potencia P2</dt><dd>{dec(impuestos ? conImp(t, t.precioPotenciaP2) : t.precioPotenciaP2, 4)} €/kW día</dd></>
                        : <><dt>Término fijo</dt><dd>{dec(impuestos ? conImp(t, t.fijoDia) : t.fijoDia, 3)} €/día</dd></>}
                      <dt>Para</dt><dd>{t.para === 'empresa' ? 'Negocios' : t.para === 'particular' ? 'Hogares' : 'Hogares y negocios'}</dd>
                    </dl>
                  )}
                  <div className="we-tar__cta">
                    <button className="we-btn" onClick={() => quiero('Cambiar de compañía', t.id)}>Me interesa</button>
                    <button className="we-txtbtn" aria-expanded={abierto} onClick={() => setDetalle(abierto ? '' : t.id)}>{abierto ? 'Menos detalles' : 'Ver detalles'}</button>
                  </div>
                  <label className="we-tar__cmp"><input type="checkbox" checked={comparar.includes(t.id)} onChange={() => alternarComparar(t.id)} />Comparar</label>
                </article>
              )
            })}
          </div>

          {enComparativa.length > 1 && (
            <div className="we-cmp we-card">
              <div className="we-card__top"><h3>Comparativa</h3><button className="we-txtbtn" onClick={() => setComparar([])}>Quitar todas</button></div>
              <div className="we-cmp__scroll">
                <table>
                  <thead><tr><th scope="col"><span className="we-sr">Dato</span></th>{enComparativa.map((t) => <th key={t.id} scope="col">{t.nombre}<small>{t.compania}</small></th>)}</tr></thead>
                  <tbody>
                    <tr><th scope="row">Tipo de precio</th>{enComparativa.map((t) => <td key={t.id}>{t.modalidad === 'indexada' ? 'Indexada' : 'Fijo'}</td>)}</tr>
                    <tr><th scope="row">Energía</th>{enComparativa.map((t) => <td key={t.id}>{dec(impuestos ? conImp(t, t.precioEnergia, 'e') : t.precioEnergia, 4)} €/kWh</td>)}</tr>
                    <tr><th scope="row">Potencia o fijo</th>{enComparativa.map((t) => <td key={t.id}>{t.suministro === 'luz' ? `${dec(impuestos ? conImp(t, t.precioPotenciaP1) : t.precioPotenciaP1, 4)} / ${dec(impuestos ? conImp(t, t.precioPotenciaP2) : t.precioPotenciaP2, 4)} €/kW día` : `${dec(impuestos ? conImp(t, t.fijoDia) : t.fijoDia, 3)} €/día`}</td>)}</tr>
                    <tr><th scope="row">Permanencia</th>{enComparativa.map((t) => <td key={t.id}>{t.permanenciaMeses ? `${t.permanenciaMeses} meses` : 'No'}</td>)}</tr>
                    <tr><th scope="row">Al mes en un {pf.t.toLowerCase()}</th>{enComparativa.map((t) => <td key={t.id}><b>{eur(mesDe(t))}</b></td>)}</tr>
                    <tr><th scope="row"><span className="we-sr">Contratar</span></th>{enComparativa.map((t) => <td key={t.id}><button className="we-btn we-btn--sm" onClick={() => quiero('Cambiar de compañía', t.id)}>Me interesa</button></td>)}</tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {comparar.length === 1 && <p className="we-note">Marca otra tarifa para compararlas.</p>}
          <p className="we-note">Precios {impuestos ? 'con impuesto eléctrico e IVA del 21 %' : 'sin impuestos'}. El coste al mes incluye impuestos y alquiler del contador, con {pf.kwh.toLocaleString('es-ES')} kWh al año y {dec(pf.kw, 2)} kW.</p>
        </div>
      </section>

      <section className="we-band we-band--panel" id="we-pasos">
        <div className="we-wrap">
          <h2>Contrata en 4 pasos</h2>
          <ol className="we-steps">
            <li><b>Nos mandas tu factura</b><span>Una foto o el PDF. La leemos y la comparamos con todas nuestras tarifas.</span></li>
            <li><b>Eliges tu tarifa</b><span>Con números claros: lo que pagas ahora, lo que pagarías y en qué cambia.</span></li>
            <li><b>La compañía te manda el contrato</b><span>Lo firmas con ella. Ahí le das tu cuenta, nunca en esta web.</span></li>
            <li><b>Cambio sin cortes</b><span>La compañía nueva se encarga de todo. Los cables y el contador no se tocan.</span></li>
          </ol>
        </div>
      </section>

      <section className="we-band">
        <div className="we-wrap">
          <h2>Lo que te prometemos</h2>
          <div className="we-prom">
            <div><span><Ico n="check" /></span><h3>El precio entero</h3><p>Siempre con impuestos y alquiler del contador, para que compares de verdad.</p></div>
            <div><span><Ico n="swap" /></span><h3>Contrato con la compañía</h3><p>Firmas directamente con la comercializadora. Nosotros te asesoramos y lo gestionamos.</p></div>
            <div><span><Ico n="phone" /></span><h3>Solo si tú lo pides</h3><p>Te contactamos cuando nos lo pides. Puedes cambiar de opinión cuando quieras.</p></div>
            <div><span><Ico n="shop" /></span><h3>También para negocios</h3><p>Bares, tiendas, talleres y oficinas: estudiamos varios locales a la vez.</p></div>
          </div>
        </div>
      </section>

      <section className="we-band we-band--panel" id="we-contacto">
        <div className="we-wrap we-cta">
          <div>
            <h2>Te llamamos gratis</h2>
            <p className="we-lead">Déjanos tu nombre y tu teléfono y te llamamos o te escribimos a la hora que mejor te venga. Sin compromiso.</p>
            {elegida && <p className="we-elegida"><Ico n="bolt" s={18} /> Te interesa «{elegida.nombre}»{elegida.compania ? ` de ${elegida.compania}` : ''}{mejor && mejor.tarifa.id === elegida.id ? `: ${eur(mejor.ahorro)} menos al año` : ''}.</p>}
            {waUrl && <a className="we-btn we-btn--ghost" href={waUrl} target="_blank" rel="noreferrer noopener" style={{ marginTop: 18 }}>Escríbenos por WhatsApp</a>}
          </div>
          {envio.estado === 'ok' ? (
            <div className="we-card we-card--glow"><h3>Recibido</h3><p className="we-p">{envio.msg}</p></div>
          ) : (
            <form className="we-card we-card--glow we-contact" onSubmit={enviar}>
              <label>Nombre<input value={c.nombre} onChange={(x) => setC({ ...c, nombre: x.target.value })} autoComplete="name" required /></label>
              <label>Teléfono o WhatsApp<input type="tel" value={c.telefono} onChange={(x) => setC({ ...c, telefono: x.target.value })} autoComplete="tel" inputMode="tel" required /></label>
              <label>Correo (si quieres)<input type="email" value={c.email} onChange={(x) => setC({ ...c, email: x.target.value })} autoComplete="email" /></label>
              <div className="we-dos">
                <label>Qué necesitas<select value={c.tramite} onChange={(x) => setC({ ...c, tramite: x.target.value })}>{info.tramites.map((t) => <option key={t}>{t}</option>)}</select></label>
                {info.franjas?.length > 0 && <label>Cuándo te llamamos<select value={c.franja} onChange={(x) => setC({ ...c, franja: x.target.value })}>{info.franjas.map((t) => <option key={t}>{t}</option>)}</select></label>}
              </div>
              <input className="we-trampa" tabIndex={-1} autoComplete="off" aria-hidden="true" value={c.web} onChange={(x) => setC({ ...c, web: x.target.value })} />
              <label className="we-check"><input type="checkbox" checked={c.acepta} onChange={(x) => setC({ ...c, acepta: x.target.checked })} required /><span>{info.acepto}</span></label>
              {res?.factura && <p className="we-note">Con tu solicitud nos llega tu estudio{imagen ? ' y la factura que has subido' : ''}, para no tener que pedírtelos otra vez.</p>}
              <button className="we-btn we-btn--xl" type="submit" disabled={envio.estado === 'enviando'}>{envio.estado === 'enviando' ? 'Enviando…' : 'Quiero que me llaméis'}</button>
              {envio.msg && <p className="we-err" role="alert">{envio.msg}</p>}
            </form>
          )}
        </div>
      </section>

      <section className="we-band" id="we-preguntas">
        <div className="we-wrap we-faqwrap">
          <h2>Preguntas frecuentes</h2>
          <div className="we-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </div>
      </section>

      <footer className="we-foot">
        <div className="we-wrap we-cols">
          <div><div className="we-logo"><Pulso /><span>{empresa.nombre}</span></div><p>Asesoría de luz y gas. Agentes comerciales de las compañías con las que trabajamos.</p></div>
          <div><b>Servicios</b><p>Cambio de compañía · Alta nueva · Cambio de titular · Potencia · Luz y gas · Negocios</p></div>
          <div><b>Contacto</b><p>{waUrl ? <a href={waUrl} target="_blank" rel="noreferrer noopener">WhatsApp {contacto.whatsapp}</a> : 'Déjanos tus datos y te llamamos.'}</p></div>
        </div>
        <div className="we-wrap"><p className="we-legal">Los precios de las tarifas se muestran sin impuestos salvo que actives «Con impuestos». Las estimaciones incluyen impuesto eléctrico, IVA del 21 % y alquiler del contador, y pueden variar con tu consumo real. Las condiciones finales son las del contrato de la comercializadora.</p></div>
      </footer>

      <div className="we-sticky">
        <button className="we-btn" onClick={() => archivo.current?.click()}>Revisar factura</button>
        <button className="we-btn we-btn--ghost" onClick={() => quiero('Cambiar de compañía')}>Te llamamos</button>
      </div>
    </div>
  )
}

/* Logo: un pulso eléctrico que se dibuja una y otra vez. */
function Pulso() {
  return <svg className="we-pulso" viewBox="0 0 56 24" aria-hidden="true"><path d="M1 13h14l3-6 5 14 5-19 4 11h23" /></svg>
}

/* Contador de la portada: espera la factura y enseña el ahorro en cuanto hay estudio. */
function Contador({ mejor, e }) {
  const cifras = mejor ? String(Math.round(mejor.ahorro)).split('') : ['·', '·', '·']
  return (
    <div className="we-meter" aria-live="polite">
      <div className="we-meter__rings" aria-hidden="true"><i /><i /><i /></div>
      <div className="we-meter__top"><span>AHORRO AL AÑO</span><span className={mejor ? 'on' : ''}>{mejor ? 'TU FACTURA' : 'ESPERANDO FACTURA'}</span></div>
      <p className="we-meter__lab">{mejor ? `Con «${mejor.tarifa.nombre}»${mejor.tarifa.compania ? ` de ${mejor.tarifa.compania}` : ''}` : 'Sube tu factura y aquí verás lo que ahorras'}</p>
      <div className="we-digits" aria-label={mejor ? `${Math.round(mejor.ahorro)} euros al año` : 'Sin calcular'}>
        <span className="neg">−</span>
        {cifras.map((d, i) => <span key={`${mejor?.ahorro}-${i}`}><i>{d}</i></span>)}
        <span className="eu">€</span>
      </div>
      <div className="we-meter__row"><span>Pagas al año</span><b>{e?.ok ? eur(e.actual.total) : '—'}</b></div>
      <div className="we-meter__row"><span>Pagarías al año</span><b>{mejor ? eur(mejor.total) : '—'}</b></div>
      <div className="we-meter__row"><span>Diferencia</span><b>{mejor ? `−${e.pct} %` : '—'}</b></div>
    </div>
  )
}

function Barra({ t, s, v, max, best }) {
  const [w, setW] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setW(max ? (v / max) * 100 : 0)); return () => cancelAnimationFrame(id) }, [v, max])
  return (
    <div className={`we-bar${best ? ' best' : ''}`}>
      <span className="t">{t}</span><span className="v">{eur(v)}</span>
      <div className="tr"><div className="f" style={{ width: `${w.toFixed(1)}%` }} /></div>
      <span className="s">{s}</span>
    </div>
  )
}

/* Fondo animado: líneas de tensión por las que corren pulsos eléctricos y chispas que suben.
   Se para con la pestaña oculta y queda quieto si el sistema pide menos movimiento. */
const ECG = [[-90, 0], [-74, -0.12], [-60, 0], [-22, 0], [-14, 0.16], [-6, -1], [2, 0.38], [10, 0], [30, 0], [44, -0.2], [58, 0]]
function ecg(d, amp) {
  if (d <= ECG[0][0] || d >= ECG[ECG.length - 1][0]) return 0
  for (let i = 1; i < ECG.length; i++) {
    if (d <= ECG[i][0]) {
      const [x0, y0] = ECG[i - 1]; const [x1, y1] = ECG[i]
      return (y0 + ((y1 - y0) * (d - x0)) / (x1 - x0)) * amp
    }
  }
  return 0
}
function FondoEnergia() {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(1.5, window.devicePixelRatio || 1)
    let w = 0, h = 0, raf = 0, lineas = [], chispas = []
    const nueva = (todas) => ({ x: Math.random() * w, y: todas ? Math.random() * h : h + 10, v: 0.15 + Math.random() * 0.5, r: 0.6 + Math.random() * 1.6, f: Math.random() * 6.28 })
    const medir = () => {
      w = window.innerWidth; h = window.innerHeight
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const n = w < 700 ? 3 : 5
      lineas = Array.from({ length: n }, (_, i) => ({ y: h * (0.14 + (0.76 * i) / (n - 1)), v: 0.09 + 0.035 * ((i * 7) % 5), off: (i * 0.61) % 1, amp: 34 + ((i * 13) % 4) * 9, a: i % 2 ? 0.45 : 0.85 }))
      chispas = Array.from({ length: w < 700 ? 26 : 55 }, () => nueva(true))
    }
    const pintar = (t) => {
      ctx.clearRect(0, 0, w, h)
      for (const L of lineas) {
        ctx.shadowBlur = 0
        ctx.strokeStyle = 'rgba(215,255,30,0.07)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(0, L.y); ctx.lineTo(w, L.y); ctx.stroke()
        const px = ((t * L.v + L.off * (w + 600)) % (w + 600)) - 300
        const g = ctx.createLinearGradient(px - 320, 0, px + 60, 0)
        g.addColorStop(0, 'rgba(215,255,30,0)'); g.addColorStop(0.75, `rgba(215,255,30,${L.a})`); g.addColorStop(1, `rgba(170,255,80,${L.a})`)
        ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(215,255,30,0.9)'; ctx.shadowBlur = 14
        ctx.beginPath()
        for (let x = px - 320; x <= px + 60; x += 3) { const y = L.y + ecg(x - px, L.amp); if (x === px - 320) ctx.moveTo(x, y); else ctx.lineTo(x, y) }
        ctx.stroke()
        ctx.shadowBlur = 0
        const halo = ctx.createRadialGradient(px + 58, L.y, 0, px + 58, L.y, 40)
        halo.addColorStop(0, `rgba(230,255,120,${L.a * 0.6})`); halo.addColorStop(1, 'rgba(215,255,30,0)')
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(px + 58, L.y, 40, 0, 6.28); ctx.fill()
      }
      for (const c of chispas) {
        if (!quieto) { c.y -= c.v; c.x += Math.sin(t / 900 + c.f) * 0.25 }
        if (c.y < -10) Object.assign(c, nueva(false))
        const a = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t / 240 + c.f))
        ctx.fillStyle = `rgba(215,255,30,${a})`; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 6.28); ctx.fill()
      }
    }
    const bucle = (t) => { pintar(t); raf = requestAnimationFrame(bucle) }
    const visibilidad = () => { cancelAnimationFrame(raf); if (!document.hidden && !quieto) raf = requestAnimationFrame(bucle) }
    const alCambiar = () => { medir(); if (quieto) pintar(4000) }
    medir()
    if (quieto) pintar(4000); else raf = requestAnimationFrame(bucle)
    window.addEventListener('resize', alCambiar)
    document.addEventListener('visibilitychange', visibilidad)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', alCambiar); document.removeEventListener('visibilitychange', visibilidad) }
  }, [])
  return <canvas ref={ref} className="we-fondo" aria-hidden="true" />
}
