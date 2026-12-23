import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { crearPulso, lienzo, M, V, clamp, mix, paso } from './kit.js'

/* Pulso en la portada: la factura flota en holograma sobre su mano y, a los lados, los paneles de lo que analiza.
   Se pinta sobre la casa de neón del SVG (caja 320×330, pies en y=312); el lienzo es más ancho que la casa.
   - leyendo: la IA está con una factura; todo va más deprisa.
   - hablando: mueve la boca.
   - festejo: al cambiar a un resultado nuevo, levanta los brazos. También al hacer clic sobre él.
   Si WebGL o el modelo fallan avisa con onFalla. Se para fuera de pantalla y queda quieto con «reducir movimiento». */

const CIAN = 0x4fd6ff, AZUL = 0x356aff
const luz2d = (o = {}) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...o })
const plano = (w, h, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); return m }

/* Panel de cristal con borde fino; «pinta» añade el rótulo. Medidas en unidades de la escena. */
function panel(w, h, pinta) {
  const E = 260
  const t = lienzo(Math.round(w * E), Math.round(h * E), (x, W, H) => {
    const g = x.createLinearGradient(0, 0, W * 0.4, H)
    g.addColorStop(0, 'rgba(26,48,108,.9)'); g.addColorStop(1, 'rgba(7,15,40,.9)')
    x.beginPath(); x.roundRect(3, 3, W - 6, H - 6, 24); x.fillStyle = g; x.fill()
    x.strokeStyle = 'rgba(120,190,255,.75)'; x.lineWidth = 3; x.stroke()
    x.textBaseline = 'middle'
    pinta(x, W, H)
  })
  const g = new THREE.Group()
  g.add(plano(w, h, luz2d({ map: t })))
  return g
}
const rotulo = (x, t, px, py, tam = 30, color = '#F3F6FF', peso = 700) => { x.font = `${peso} ${tam}px "Manrope Variable", system-ui, sans-serif`; x.fillStyle = color; x.fillText(t, px, py) }

function crearFactura() {
  const W = 1.2, H = 1.56
  const g = panel(W, H, (x, w, h) => {
    x.fillStyle = '#4FD6FF'; x.beginPath(); x.moveTo(50, 28); x.lineTo(28, 66); x.lineTo(44, 66); x.lineTo(36, 94); x.lineTo(64, 54); x.lineTo(47, 54); x.closePath(); x.fill()
    rotulo(x, 'Tu factura', 82, 60, 36, '#FFFFFF', 800)
    ;['Potencia', 'Consumo', 'Precio', 'Impuestos'].forEach((t, i) => {
      const y = 134 + i * 48
      rotulo(x, t, 28, y, 25, '#B9C9F2', 600)
      x.fillStyle = 'rgba(143,179,255,.55)'; x.beginPath(); x.roundRect(w - 28 - [74, 96, 60, 84][i], y - 7, [74, 96, 60, 84][i], 14, 7); x.fill()
    })
    x.fillStyle = 'rgba(53,106,255,.75)'; x.beginPath(); x.roundRect(22, h - 82, w - 44, 56, 14); x.fill()
    rotulo(x, 'Total', 42, h - 53, 28, '#FFFFFF', 800)
    x.fillStyle = '#CFF3FF'; x.beginPath(); x.roundRect(w - 134, h - 61, 92, 16, 8); x.fill()
  })
  const barrido = lienzo(8, 64, (x, w, h) => { const d = x.createLinearGradient(0, 0, 0, h); d.addColorStop(0, 'rgba(79,214,255,0)'); d.addColorStop(0.9, 'rgba(79,214,255,.5)'); d.addColorStop(1, 'rgba(220,250,255,1)'); x.fillStyle = d; x.fillRect(0, 0, w, h) })
  const linea = plano(W * 0.96, 0.34, luz2d({ map: barrido, blending: THREE.AdditiveBlending }), 0, 0, 0.02)
  g.add(linea)
  g.mueve = (t) => { const k = (t * 0.32) % 1; linea.position.y = mix(H / 2 - 0.12, -H / 2 + 0.2, k); linea.material.opacity = Math.sin(k * Math.PI) }
  return g
}

function crearConsumo() {
  const W = 1.62, H = 1.12, N = 12
  const g = panel(W, H, (x, w, h) => {
    rotulo(x, 'Consumo', 28, 44, 34, '#FFFFFF', 800)
    x.strokeStyle = 'rgba(130,165,255,.25)'; x.lineWidth = 2
    for (const y of [92, 144, 196]) { x.beginPath(); x.moveTo(28, y); x.lineTo(w - 28, y); x.stroke() }
    ;[['Valle', 30], ['Punta', w / 2 - 34], ['Llano', w - 98]].forEach(([t, px]) => rotulo(x, t, px, h - 26, 23, '#B9C9F2', 600))
  })
  const alto = [0.2, 0.16, 0.18, 0.34, 0.52, 0.6, 0.48, 0.4, 0.56, 0.62, 0.44, 0.28]
  const barras = alto.map((a, i) => {
    const m = plano(0.075, 1, luz2d({ color: a > 0.5 ? CIAN : AZUL }), -W / 2 + 0.16 + i * ((W - 0.32) / (N - 1)), 0, 0.03)
    g.add(m); return m
  })
  g.mueve = (t, sale) => barras.forEach((m, i) => {
    const h = Math.max(0.01, alto[i] * paso(sale, 0.2 + i * 0.03, 0.6 + i * 0.03) * (0.86 + 0.14 * Math.sin(t * 1.5 + i * 0.8)))
    m.scale.y = h; m.position.y = -H / 2 + 0.23 + h / 2
  })
  return g
}

function crearPotencia() {
  const W = 1.3, H = 0.98
  const g = panel(W, H, (x) => rotulo(x, 'Potencia', 28, 42, 32, '#FFFFFF', 800))
  const cy = -0.3, arco = (a, b, mat, z) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 48, 1, a, b), mat); m.position.set(0, cy, z); g.add(m); return m }
  arco(0, Math.PI, luz2d({ color: 0x28407f }), 0.02)
  arco(Math.PI * 0.38, Math.PI * 0.62, luz2d({ color: CIAN }), 0.025)
  const aguja = new THREE.Group(); aguja.position.set(0, cy, 0.04)
  aguja.add(plano(0.026, 0.32, luz2d({ color: 0xffffff }), 0, 0.17), new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), luz2d({ color: 0xffffff })))
  g.add(aguja)
  g.children.forEach((o, i) => { o.renderOrder = i }); aguja.children.forEach((o) => { o.renderOrder = 9 })
  g.mueve = (t, sale) => { aguja.rotation.z = mix(1.5, -0.38 + 0.07 * Math.sin(t * 1.1), paso(sale, 0.3, 1)) }
  return g
}

export default function PulsoPortada({ leyendo, hablando, festejo, onListo, onFalla }) {
  const lienzoRef = useRef(null)
  const ctl = useRef({ leyendo, hablando, alza: 0, arrancar: () => {} })

  useEffect(() => {
    const canvas = lienzoRef.current, caja = canvas.parentElement
    let R
    try { R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) } catch { onFalla?.(); return }
    R.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1.08
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const escena = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(R)
    escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; escena.environmentIntensity = 0.62
    const luz = (c, f, x, y, z) => { const l = new THREE.DirectionalLight(c, f); l.position.set(x, y, z); escena.add(l) }
    luz(0xffffff, 1.9, -3, 6, 6); luz(0x2f7bff, 6, 5, 3, -5); luz(0x4aa8ff, 4.5, -5, 2.5, -4)
    const brillo = new THREE.PointLight(CIAN, 3.5, 4); escena.add(brillo)

    // Mismo encaje que la casa del SVG: el alto de la caja son 5,07 unidades.
    const ALTO = 5.07, CENTRO = 2.255, DIST = ALTO / 2 / Math.tan(THREE.MathUtils.degToRad(12))
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100)
    const todo = new THREE.Group(); escena.add(todo)

    const factura = crearFactura(), consumo = crearConsumo(), potencia = crearPotencia()
    const paneles = [factura, consumo, potencia]
    const haz = lienzo(64, 64, (x, w, h) => { const d = x.createLinearGradient(0, 0, 0, h); d.addColorStop(0, 'rgba(79,214,255,0)'); d.addColorStop(1, 'rgba(79,214,255,.55)'); x.fillStyle = d; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w * 0.62, h); x.lineTo(w * 0.38, h); x.closePath(); x.fill() })
    const rayo = plano(1.1, 0.42, luz2d({ map: haz, blending: THREE.AdditiveBlending }))
    // Ondas de corriente en el suelo
    const ondas = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96), luz2d({ color: CIAN, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; todo.add(m); return m })
    // Datos que viajan de la factura a los paneles, por detrás de Pulso
    const motas = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.026, 12), luz2d({ color: 0xbfefff, blending: THREE.AdditiveBlending })); todo.add(m); return m })
    todo.add(...paneles, rayo)
    let curva

    let P, vivo = true, visible = true, bucle = false, esc = 1, half = 3.7, t = 6, sale = 3, // arranca ya desplegado, igual que la foto de espera
       voz = 0, prisa = 0
    const mira = { x: 0, y: 0 }, suave = { x: 0, y: 0 }, reloj = new THREE.Clock()

    const pintar = (dt) => {
      const c = ctl.current
      prisa += ((c.leyendo ? 1 : 0) - prisa) * Math.min(1, dt * 4)
      t += dt * (1 + prisa * 1.4)
      if (P) sale += dt
      c.alza = Math.max(0, c.alza - dt)
      const k = quieto ? 1 : 1 - Math.exp(-dt * 5)
      suave.x += (mira.x - suave.x) * k; suave.y += (mira.y - suave.y) * k
      voz += ((c.hablando ? 0.35 + 0.35 * Math.abs(Math.sin(t * 11) * Math.sin(t * 4.3 + 1)) : 0) - voz) * Math.min(1, dt * 18)
      const sube = paso(c.alza, 0, 0.35) * paso(1.7 - c.alza, 0, 0.3), r = Math.sin(t * 1.5) * 0.03
      cam.position.set(suave.x * 0.55, CENTRO - suave.y * 0.25, DIST); cam.lookAt(0, CENTRO, 0)
      if (P) {
        const abre = paso(sale, 0.25, 1.1)
        P.pose(t, {
          i: V(mix(-1.05, -1.66, abre), mix(mix(0.95, 1.12, abre), 2.3, sube) + r, mix(0.25, 0.55, abre)), ri: [0, 0, mix(0, 1.2, abre) * (1 - sube)],
          d: V(mix(1.05, 1.5, abre), mix(mix(0.95, 1.42, abre), 2.3, sube) - r, mix(0.25, 0.7, abre)), rd: [0, 0, mix(0, -0.5, abre) * (1 - sube)],
          cab: [suave.y * 0.14 - sube * 0.1, suave.x * 0.34 + Math.sin(t * 0.45) * 0.07, Math.sin(t * 0.8) * 0.025], voz, parpadeo: !quieto,
        })
        P.grupo.position.y = sube * 0.12
        P.grupo.rotation.y = suave.x * 0.1
      }
      const x = Math.min(2.08, half - 0.62 * esc), xd = Math.min(2.6, half - 0.83 * esc)
      const sitio = [[-x, 2.3, 0.45, 0.2], [xd, 3.02, -0.25, -0.2], [Math.min(2.72, half - 0.67 * esc), 1.55, 0.4, -0.26]]
      paneles.forEach((p, i) => {
        const a = paso(sale, 0.45 + i * 0.22, 1.15 + i * 0.22), [px, py, pz, giro] = sitio[i]
        p.visible = a > 0.01
        p.position.set(mix(px * 0.55, px, a), py + Math.sin(t * 0.9 + i * 2.1) * 0.05, pz)
        p.rotation.set(-suave.y * 0.08, giro + suave.x * 0.16, 0); p.scale.setScalar(esc * mix(0.5, 1, a))
        p.children[0].material.opacity = a; p.mueve(t, sale - 0.5 - i * 0.22)
      })
      rayo.position.set(mix(-x, -1.72, 0.45), 2.3 - 0.95 * esc, 0.46); rayo.rotation.z = (x - 1.72) * 0.9; rayo.scale.setScalar(esc); rayo.material.opacity = paso(sale, 0.9, 1.4) * (0.75 + 0.25 * Math.sin(t * 3)) * (1 - sube)
      brillo.position.set(-x + 0.5, 1.8, 1.4)
      ondas.forEach((o, i) => { const f = (t * 0.16 + i / 3) % 1; o.scale.setScalar(0.7 + f * 2.3); o.material.opacity = Math.sin(f * Math.PI) * 0.55 * paso(sale, 0.2, 1) })
      if (curva) motas.forEach((m, i) => { const f = (t * 0.13 + i / motas.length) % 1; curva[i % 2].getPoint(f, m.position); m.material.opacity = Math.sin(f * Math.PI) * paso(sale, 1.2, 2); m.scale.setScalar(0.7 + prisa) })
      R.render(escena, cam)
    }
    const activo = () => ctl.current.hablando || ctl.current.leyendo || ctl.current.alza > 0
    const tic = () => {
      if (!vivo) return
      const dt = Math.min(reloj.getDelta(), 0.05)
      if (!visible || document.hidden || (quieto && !activo())) { bucle = false; pintar(0); return }
      pintar(dt); requestAnimationFrame(tic)
    }
    const arrancar = () => { if (!bucle && vivo && P) { bucle = true; reloj.getDelta(); requestAnimationFrame(tic) } }
    ctl.current.arrancar = arrancar

    const medir = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (!vivo || !w || !h) return
      // El lienzo baja un 18 % más que la casa, para que quepan las ondas del suelo.
      const hc = h / 1.18
      R.setSize(w, h, false); cam.aspect = w / hc; cam.setViewOffset(w, hc, 0, 0, w, h)
      half = (ALTO / 2) * cam.aspect; esc = clamp(half / 3.5, 0.74, 1)
      const a = V(-Math.min(2.08, half - 0.6 * esc), 2.4, 0.1)
      curva = [new THREE.QuadraticBezierCurve3(a, V(0, 4.6, -1.2), V(Math.min(2.4, half - 0.8), 3.1, -0.4)), new THREE.QuadraticBezierCurve3(a, V(0, 0.6, -1.4), V(Math.min(2.5, half - 0.7), 1.6, 0.2))]
      if (P) pintar(0)
    }
    const ro = new ResizeObserver(medir); ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) arrancar() }); io.observe(canvas)
    const alVolver = () => { if (!document.hidden) arrancar() }
    const alMover = (e) => {
      if (quieto || e.pointerType !== 'mouse') return
      const r = caja.getBoundingClientRect()
      mira.x = clamp((e.clientX - r.left - r.width / 2) / (window.innerWidth / 2), -1, 1); mira.y = clamp((e.clientY - r.top - r.height * 0.35) / (window.innerHeight / 2), -1, 1)
    }
    const alPulsar = () => { ctl.current.alza = 1.7; arrancar() }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('pointermove', alMover, { passive: true })
    caja.addEventListener('click', alPulsar)

    Promise.all([crearPulso(), document.fonts?.load('700 30px "Manrope Variable"').catch(() => {})]).then(async ([p]) => {
      if (!vivo) return
      // Fuera la armadura del vídeo: aquí Pulso va limpio, con las hombreras en azul.
      p.yelmo.removeFromParent(); p.capa.o.removeFromParent()
      const oro = []
      p.grupo.traverse((o) => { if (o.material === M.oro) oro.push(o); if (o.material === M.acero) o.material = M.azul })
      oro.forEach((o) => { o.visible = false })
      M.led.color.setRGB(0.18, 0.9, 1); M.led.toneMapped = false
      todo.add(p.grupo); P = p
      medir(); pintar(0)
      await R.compileAsync(escena, cam).catch(() => {})
      if (!vivo) return
      arrancar(); onListo?.()
    }).catch(() => { if (vivo) onFalla?.() })

    return () => {
      vivo = false
      ro.disconnect(); io.disconnect()
      document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('pointermove', alMover); caja.removeEventListener('click', alPulsar)
      escena.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose() } })
      escena.environment.dispose(); pmrem.dispose(); R.dispose(); R.forceContextLoss()
    }
  }, [])

  useEffect(() => { Object.assign(ctl.current, { leyendo, hablando }); ctl.current.arrancar() }, [leyendo, hablando])
  const primera = useRef(true)
  useEffect(() => {
    if (primera.current) { primera.current = false; return }
    if (festejo) { ctl.current.alza = 1.7; ctl.current.arrancar() }
  }, [festejo])

  return <canvas ref={lienzoRef} className="lu-pulso3d" aria-hidden="true" />
}
