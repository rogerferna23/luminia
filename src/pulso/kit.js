// kit.js — Piezas de la portada 3D (salen de las del vídeo): materiales, Pulso con armadura, casas, cielo y sierra.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, k) => a + (b - a) * k
/** 0→1 suave entre a y b. */
export const paso = (t, a, b) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k) }
export const azar = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
const ruido1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return mix(azar(i), azar(i + 1), u) * 2 - 1 }
export const ruido = (x, s = 0) => ruido1(x + s * 57.3)

/* ── Materiales ─────────────────────────────────────────────── */
const fis = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0, side: THREE.DoubleSide, ...o })
export const M = {
  blanco: fis(0xeaf1ff, { roughness: 0.24, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
  azul: fis(0x1246e6, { roughness: 0.25, metalness: 0.35, clearcoat: 0.8 }),
  junta: fis(0x0b1530, { roughness: 0.5, metalness: 0.3 }),
  visor: fis(0x03071a, { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04 }),
  oro: fis(0xffb52e, { roughness: 0.26, metalness: 1 }),
  acero: fis(0xb4c0d6, { roughness: 0.36, metalness: 1 }),
  rojo: fis(0xb5101f, { roughness: 0.75, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xff5a50) }),
  piedra: fis(0xb08a63, { roughness: 0.95 }),
  led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 1.35, 1.9), side: THREE.DoubleSide }),
  ventana: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.75, 0.6) }),
}

const malla = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
export { malla }
export const caja = (w, h, d, m, x, y, z, r = 0.04) => malla(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m, x, y, z)

/** Tubo por puntos con radio variable ([rx, ry] o r). Sirve para cuerpos y miembros. */
export function tubo(pts, radios, seg = 24, sub = 8) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n = (pts.length - 1) * sub, pos = [], idx = [], uv = []
  const R = radios.map((r) => (Array.isArray(r) ? r : [r, r]))
  for (let i = 0; i <= n; i++) {
    const k = i / n, p = c.getPoint(k), t = c.getTangent(k), q = k * (R.length - 1), a = Math.min(R.length - 2, Math.floor(q)), f = q - a, s = f * f * (3 - 2 * f)
    const lado = Math.abs(t.x) > 0.9 ? V(0, 0, 1) : V(1, 0, 0)
    lado.addScaledVector(t, -lado.dot(t)).normalize()
    const alto = V().crossVectors(t, lado).normalize(), rx = mix(R[a][0], R[a + 1][0], s), ry = mix(R[a][1], R[a + 1][1], s)
    for (let j = 0; j <= seg; j++) {
      const w = (j / seg) * Math.PI * 2, co = Math.cos(w) * rx, si = Math.sin(w) * ry
      pos.push(p.x + lado.x * co + alto.x * si, p.y + lado.y * co + alto.y * si, p.z + lado.z * co + alto.z * si); uv.push(j / seg, k)
      if (i < n && j < seg) { const e = i * (seg + 1) + j; idx.push(e, e + seg + 1, e + 1, e + 1, e + seg + 1, e + seg + 2) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
const Y = V(0, 1, 0)
/** Estira una pieza (de y=0 a y=1) entre dos puntos. */
const entre = (o, a, b) => { const d = b.clone().sub(a), l = d.length() || 1e-4; o.position.copy(a); o.scale.set(1, l, 1); o.quaternion.setFromUnitVectors(Y, d.divideScalar(l)) }
/** Rodilla o codo de un miembro de dos huesos. */
function codo(a, b, l1, l2, polo) {
  const d = b.clone().sub(a), l = clamp(d.length(), 0.01, (l1 + l2) * 0.999); d.normalize()
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  const p = polo.clone().addScaledVector(d, -polo.dot(d)).normalize()
  return a.clone().addScaledVector(d, x).addScaledVector(p, h)
}
const hueso = (r0, r1, m) => malla(tubo([[0, 0, 0], [0, 0.33, 0], [0, 0.66, 0], [0, 1, 0]], [r0, mix(r0, r1, 0.2), mix(r0, r1, 0.75), r1], 18, 3), m)

export function lienzo(w, h, pinta) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; pinta(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
}
/** El pulso de la marca. */
export function pulso(x, w, h, color, grosor) {
  x.strokeStyle = color; x.lineWidth = grosor; x.lineCap = x.lineJoin = 'round'; x.beginPath()
  ;[[0, .5], [.26, .5], [.36, .28], [.5, .86], [.62, .1], [.72, .5], [1, .5]].forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a * w, b * h)); x.stroke()
}

/* ── Telas ──────────────────────────────────────────────────── */
export class Tela {
  constructor(tex, nu = 22, nv = 26) {
    this.nu = nu; this.nv = nv
    this.g = new THREE.PlaneGeometry(1, 1, nu, nv)
    this.o = malla(this.g, new THREE.MeshPhysicalMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.75, sheen: 0.8, sheenColor: new THREE.Color(0xff7a60), sheenRoughness: 0.5 }))
    this.o.frustumCulled = false
  }
  forma(f) {
    const p = this.g.attributes.position, v = V(); let i = 0
    for (let b = 0; b <= this.nv; b++) for (let a = 0; a <= this.nu; a++) { f(a / this.nu, b / this.nv, v); p.setXYZ(i++, v.x, v.y, v.z) }
    p.needsUpdate = true; this.g.computeVertexNormals()
  }
}
const texCapa = () => lienzo(512, 640, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a30d1c'); g.addColorStop(1, '#c81a28'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.strokeStyle = '#ffbe3a'; x.lineWidth = 26; x.strokeRect(13, -40, w - 26, h + 27)
  x.lineWidth = 5; x.strokeRect(44, -40, w - 88, h - 4)
  x.save(); x.translate(w * 0.24, h * 0.42); pulso(x, w * 0.52, h * 0.24, '#ffcf5c', 24); x.restore()
})
export const texBandera = () => lienzo(512, 256, (x, w, h) => { x.fillStyle = '#c4101f'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffc21a'; x.fillRect(0, h / 4, w, h / 2) })
const texGualdrapa = () => lienzo(1024, 512, (x, w, h) => {
  x.fillStyle = '#1238b8'; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 8; i++) if (i % 2) { x.fillStyle = '#e9efff'; x.fillRect((i * w) / 8, 0, w / 8, h) }
  for (let i = 0; i < 8; i++) { x.save(); x.translate(((i + 0.18) * w) / 8, h * 0.4); pulso(x, w * 0.08, h * 0.2, i % 2 ? '#1238b8' : '#ffcf5c', 11); x.restore() }
  x.fillStyle = '#c4101f'; x.fillRect(0, h - 92, w, 92); x.fillStyle = '#ffc21a'; x.fillRect(0, h - 70, w, 46); x.fillStyle = '#ffc21a'; x.fillRect(0, 0, w, 22)
})

/* ── Pulso ──────────────────────────────────────────────────── */
export async function crearPulso() {
  const gltf = await new GLTFLoader().loadAsync('/robot/pulso.glb'), raiz = gltf.scene, P = {}
  const quita = (n) => { const o = raiz.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n)); if (o) { o.parent.remove(o); o.rotation.set(0, 0, 0); o.position.set(0, 0, 0) } return o }
  raiz.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = o.receiveShadow = true
    const n = o.material.name
    o.material = n === 'LED cian' ? M.led : n === 'Porcelana blanca' ? M.blanco : n === 'Azul eléctrico' ? M.azul : n === 'Visor azul noche' ? M.visor : n === 'Juntas azul oscuro' ? M.junta : (o.material.side = THREE.DoubleSide, o.material)
  })
  P.factura = quita('Factura_Control'); P.corazon = quita('Corazon_Control')
  const bandera = quita('Bandera_Espana'), guanteD = quita('Guante derecho'), guanteI = quita('Guante izquierdo'), botaD = quita('Bota_Der'), botaI = quita('Bota_Izq')
  const pulgarD = quita('Pulgar derecho'), pulgarI = quita('Pulgar izquierdo')
  for (const n of ['Brazo izquierdo', 'Brazo_Derecho_Control', 'Cadera_Der', 'Cadera_Izq']) quita(n)
  const cabeza = raiz.getObjectByName('Cabeza_Control'), ojos = raiz.getObjectByName('Ojos_Control'), boca = raiz.getObjectByName('Boca_Control')
  const grupo = new THREE.Group(); grupo.add(raiz)

  // Yelmo: la misma forma del casco del robot, cortada por la frente y levantada en punta.
  const casco = raiz.getObjectByName('Casco_blanco')
  const deCasco = (f) => { const g = casco.geometry.clone(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = f(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, ...v) } g.computeVertexNormals(); return g }
  const yelmo = new THREE.Group(); yelmo.position.y = 0.6
  { // Cúpula: base casi rectangular que se redondea y acaba en punta
    const nu = 72, nv = 30, pos = [], idx = []
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const f = (j / nv) * Math.PI / 2, a = (i / nu) * Math.PI * 2, r = Math.pow(Math.max(0, Math.cos(f)), 0.5), e = 2 / mix(4.5, 2, j / nv), c = Math.cos(a), s = Math.sin(a)
      pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * r * 1.31, 0.46 + Math.sin(f) * 0.86 + 0.26 * Math.exp(-r * r / 0.06), Math.sign(s) * Math.pow(Math.abs(s), e) * r * 0.62)
      if (i < nu && j < nv) { const q = j * (nu + 1) + i; idx.push(q, q + nu + 1, q + 1, q + 1, q + nu + 1, q + nu + 2) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); yelmo.add(malla(g, M.acero))
  }
  yelmo.add(malla(deCasco((x, y, z) => [x * 1.075, clamp(y, 0.44, 0.6), z * 1.17]), M.oro))
  yelmo.add(caja(0.17, 0.5, 0.09, M.oro, 0, 0.4, 0.66, 0.04))
  yelmo.add(malla(new THREE.SphereGeometry(0.09, 20, 14), M.oro, 0, 1.63, 0))
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) yelmo.add(malla(new THREE.SphereGeometry(0.035, 10, 8), M.oro, s * (0.25 + i * 0.22), 0.62, 0.615 - i * 0.012))
  cabeza.add(yelmo)

  // Peto: gola y cinturón de oro, hombreras.
  const gola = malla(new THREE.TorusGeometry(0.42, 0.07, 14, 40), M.oro, 0, 1.86, 0); gola.rotation.x = Math.PI / 2; gola.scale.set(1.15, 0.85, 1); grupo.add(gola)
  const cinto = malla(new THREE.TorusGeometry(0.62, 0.07, 14, 48), M.oro, 0, 0.98, 0); cinto.rotation.x = Math.PI / 2; cinto.scale.set(1.04, 0.66, 1); grupo.add(cinto)

  // Miembros articulados
  const miembro = (s, brazo) => {
    const g = new THREE.Group(), m = { s, brazo, sup: hueso(brazo ? 0.2 : 0.22, brazo ? 0.18 : 0.2, M.blanco), inf: hueso(brazo ? 0.17 : 0.2, brazo ? 0.2 : 0.23, M.blanco), art: malla(new THREE.SphereGeometry(brazo ? 0.205 : 0.235, 24, 18), M.junta), raiz: malla(new THREE.SphereGeometry(brazo ? 0.22 : 0.22, 24, 18), M.junta), fin: new THREE.Group() }
    g.add(m.sup, m.inf, m.art, m.raiz, m.fin); grupo.add(g); return m
  }
  const bD = miembro(1, true), bI = miembro(-1, true), pD = miembro(1, false), pI = miembro(-1, false)
  for (const [m, g, pu] of [[bD, guanteD, pulgarD], [bI, guanteI, pulgarI]]) {
    m.fin.add(g); g.scale.setScalar(1.05); pu.position.set(-m.s * 0.12, 0.08, 0.14); pu.rotation.z = m.s * 0.5; m.fin.add(pu)
    const h = malla(new THREE.SphereGeometry(0.34, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), M.acero); h.scale.set(1, 0.8, 1); m.hombrera = h; grupo.add(h)
    const aro = malla(new THREE.TorusGeometry(0.34, 0.035, 10, 32), M.oro); aro.rotation.x = Math.PI / 2; h.add(aro)
  }
  pD.fin.add(botaD); pI.fin.add(botaI)
  bandera.scale.setScalar(1.15); bD.sup.parent.add(bandera)

  // Capa
  const capa = new Tela(texCapa()); grupo.add(capa.o)

  // Espada, escudo y lanza (se cuelgan de las manos)
  const espada = new THREE.Group()
  { const f = new THREE.Shape(); f.moveTo(-0.11, 0); f.lineTo(-0.085, 1.95); f.lineTo(0, 2.25); f.lineTo(0.085, 1.95); f.lineTo(0.11, 0); f.closePath()
    const hoja = malla(new THREE.ExtrudeGeometry(f, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.012, bevelSegments: 1 }), M.acero, 0, 0.24, -0.007)
    espada.add(hoja, malla(new THREE.BoxGeometry(0.035, 1.6, 0.085), M.led, 0, 1.15, 0), caja(0.72, 0.1, 0.13, M.oro, 0, 0.22, 0, 0.045), caja(0.1, 0.44, 0.1, M.rojo, 0, 0, 0, 0.04), malla(new THREE.SphereGeometry(0.1, 20, 14), M.oro, 0, -0.27, 0)) }
  const escudo = new THREE.Group()
  { const f = new THREE.Shape(); f.moveTo(0, -1.05); f.bezierCurveTo(0.5, -0.65, 0.72, -0.1, 0.7, 0.45); f.quadraticCurveTo(0.36, 0.6, 0, 0.72); f.quadraticCurveTo(-0.36, 0.6, -0.7, 0.45); f.bezierCurveTo(-0.72, -0.1, -0.5, -0.65, 0, -1.05)
    const op = (d, b) => ({ depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 24 })
    const borde = malla(new THREE.ExtrudeGeometry(f, op(0.05, 0.05)), M.oro), cara = malla(new THREE.ExtrudeGeometry(f, op(0.05, 0.02)), M.azul, 0, 0, 0.07); cara.scale.set(0.9, 0.9, 1)
    const c = new THREE.CatmullRomCurve3([[-0.46, 0], [-0.2, 0], [-0.13, 0.17], [0.0, -0.3], [0.12, 0.36], [0.2, 0], [0.46, 0]].map(([a, b]) => V(a, b, 0.17)), false, 'catmullrom', 0.02)
    escudo.add(borde, cara, malla(new THREE.TubeGeometry(c, 90, 0.035, 10), M.led)) }
  const lanza = new THREE.Group()
  { lanza.add(malla(new THREE.CylinderGeometry(0.05, 0.06, 5.2, 14), fis(0x5a3418, { roughness: 0.7 }), 0, 1.1, 0)); const p = malla(new THREE.ConeGeometry(0.13, 0.5, 4), M.acero, 0, 3.95, 0); lanza.add(p, malla(new THREE.SphereGeometry(0.1, 16, 12), M.oro, 0, 3.68, 0)) }
  const pendon = new Tela(texBandera(), 26, 8); lanza.add(pendon.o)

  const mano = { d: bD.fin, i: bI.fin }
  const pierna = (m, pie, rot, suelta) => {
    const a = V(m.s * 0.36, 0.8, 0), l = a.distanceTo(pie) * 0.52, k = codo(a, pie, l, l, V(m.s * 0.35, 0.1, 1))
    m.raiz.position.copy(a); entre(m.sup, a, k); entre(m.inf, k, pie); m.art.position.copy(k); m.fin.position.copy(pie); m.fin.rotation.set(...(rot || [0, 0, 0]))
    m.art.visible = !!suelta
  }
  const brazo = (m, p, rot) => {
    const a = V(m.s * 0.74, 1.62, 0), d = p.clone().sub(a), max = 1.12
    if (d.length() > max) p = a.clone().add(d.setLength(max))
    const k = codo(a, p, 0.58, 0.56, V(m.s * 0.9, -0.7, -0.5))
    m.raiz.position.copy(a); entre(m.sup, a, k); entre(m.inf, k, p); m.art.position.copy(k); m.fin.position.copy(p); m.fin.rotation.set(...(rot || [0, 0, 0]))
    m.hombrera.position.copy(a).add(V(m.s * 0.03, 0.03, 0)); m.hombrera.quaternion.setFromUnitVectors(Y, V(m.s * 0.75, 0.75, 0).normalize())
    if (m === bD) { const c = a.clone().lerp(k, 0.62); bandera.position.copy(c); const dir = k.clone().sub(a).normalize(); bandera.quaternion.setFromUnitVectors(Y, dir.y < 0 ? dir.negate() : dir); bandera.position.add(V(0.02, 0, 0.2)) }
  }
  Object.assign(P, { grupo, raiz, cabeza, ojos, boca, espada, escudo, lanza, pendon, mano, capa, yelmo })
  /** manos y pies en coordenadas del robot; viento 0 (capa caída) a 1 (al galope). */
  P.pose = (t, o = {}) => {
    const { d = V(1.05, 0.95, 0.25), i = V(-1.05, 0.95, 0.25), rd, ri, pieD = V(0.39, 0.39, 0.05), pieI = V(-0.39, 0.39, 0.05), rpd, rpi, cab = [0, 0, 0], viento = 0.12, voz = 0, ojos: oj = 1, parpadeo = true } = o
    brazo(bD, d.clone(), rd); brazo(bI, i.clone(), ri); pierna(pD, pieD, rpd); pierna(pI, pieI, rpi)
    cabeza.rotation.set(...cab)
    const b = (t + 0.7) % 2.9, cierra = parpadeo && b < 0.16 ? Math.abs(b - 0.08) / 0.08 : 1
    ojos.scale.y = Math.max(0.12, cierra) * oj
    boca.scale.set(1 - voz * 0.25, 1 + voz * 2.6, 1)
    const L = 2.0
    capa.forma((u, v, p) => {
      const x = (u - 0.5) * mix(0.95, 1.9 + viento * 0.5, v), on = Math.sin(t * 9 * (0.25 + viento) - v * 6 + u * 4) * v * (0.05 + viento * 0.2) + Math.sin(t * 5 + u * 9 - v * 3) * v * 0.05
      const a = viento * 1.35 * Math.pow(v, 0.35), y = Math.cos(a) * L * v, z = Math.sin(a) * L * v
      p.set(x, 1.9 - y * (1 - 0) + on * Math.sin(a) * 1.1, -0.36 - z - 0.28 * v - Math.cos((u - 0.5) * Math.PI) * 0.13 + on * Math.cos(a))
    })
    if (lanza.parent) pendon.forma((u, v, p) => { const w = Math.sin(t * 11 - u * 7 + v) * 0.16 * u + Math.sin(t * 17 - u * 12) * 0.05 * u; p.set(w, 3.5 - v * 0.85 * (1 - u * 0.25) - u * 0.12, -0.04 - u * 1.7) })
  }
  P.coge = (o, m, pos = [0, 0, 0], rot = [0, 0, 0], esc = 1) => { mano[m].add(o); o.position.set(...pos); o.rotation.set(...rot); o.scale.setScalar(esc) }
  P.suelta = () => { for (const o of [espada, escudo, lanza, P.factura]) o.removeFromParent() }
  return P
}

/* ── Cielo, campo y pueblo ──────────────────────────────────── */
export function cielo({ alto, medio, bajo, sol, dirSol = V(0, 0.08, -1), tam = 0.05, halo = 1, estrellas = 0, fuerza = 6 }) {
  const c = (x) => new THREE.Color(x)
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: c(alto) }, b: { value: c(medio) }, c: { value: c(bajo) }, s: { value: c(sol) }, d: { value: dirSol.clone().normalize() }, k: { value: tam }, h: { value: halo }, e: { value: estrellas }, f: { value: fuerza }, t: { value: 0 } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 a,b,c,s,d; uniform float k,h,e,f,t;
      float H(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453); }
      float N(vec2 p){ vec2 i=floor(p),q=fract(p); q=q*q*(3.-2.*q); return mix(mix(H(vec3(i,0.)),H(vec3(i+vec2(1,0),0.)),q.x),mix(H(vec3(i+vec2(0,1),0.)),H(vec3(i+vec2(1,1),0.)),q.x),q.y); }
      void main(){ vec3 n=normalize(v); float y=max(n.y,0.); vec3 q=mix(c,b,smoothstep(0.,.22,y)); q=mix(q,a,smoothstep(.15,.75,y));
        float g=max(dot(n,d),0.); float az=atan(n.x,-n.z);
        float nb=0.; float am=.5; vec2 p=vec2(az*3.2+t*.012,n.y*17.); for(int i=0;i<5;i++){ nb+=am*N(p); p=p*2.03+7.; am*=.5; }
        float cl=smoothstep(.5,.78,nb)*smoothstep(.02,.12,n.y)*smoothstep(.75,.2,n.y);
        q=mix(q, mix(q*.55, s*.9, pow(g,4.)), cl*.75);
        q+=s*(pow(g,6.)*.35+pow(g,40.)*.6)*h; q+=s*f*.45*smoothstep(1.-k*k*.5-.0006,1.-k*k*.5+.0002,g);
        vec3 z=floor(n*150.); float r=H(z); q+=e*step(.9955,r)*smoothstep(.42,.05,length(fract(n*150.)-.5))*1.6*smoothstep(.04,.3,n.y)*(.4+.6*H(z+3.))*(.7+.3*sin(t*3.+r*900.));
        gl_FragColor=vec4(q,1.); }` })
  const o = new THREE.Mesh(new THREE.SphereGeometry(380, 64, 40), m); o.frustumCulled = false; o.renderOrder = -10; return o
}
export function sierra(z, alto, color, sem, ancho = 520) {
  const n = 260, f = new THREE.Shape(); f.moveTo(-ancho / 2, -20)
  for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * ancho; f.lineTo(x, alto * (0.45 + 0.35 * ruido(x * 0.018, sem) + 0.18 * ruido(x * 0.055, sem + 1) + 0.05 * ruido(x * 0.21, sem + 2))) }
  f.lineTo(ancho / 2, -20)
  const o = new THREE.Mesh(new THREE.ShapeGeometry(f), new THREE.MeshBasicMaterial({ color, fog: false })); o.position.z = z; return o
}
export function suelo(ancho, largo, h, c1, c2, nx = 140, nz = 140) {
  const g = new THREE.PlaneGeometry(ancho, largo, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position, col = [], a = new THREE.Color(c1), b = new THREE.Color(c2), c = new THREE.Color()
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, h(x, z)); c.lerpColors(a, b, clamp(0.5 + 0.5 * ruido(x * 0.31 + z * 0.17) * ruido(z * 0.23, 3) + 0.25 * ruido(x * 1.7 + z * 2.3, 5))); col.push(c.r, c.g, c.b) }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); o.receiveShadow = true; return o
}
/** Casa de pueblo: cal blanca, teja y ventanas que se encienden. */
export function casa(sem = 0, w = 3, h = 2.6, d = 3) {
  const g = new THREE.Group(), cal = fis(0xf2e9dc, { roughness: 0.95 }), teja = fis([0xb4532c, 0xa84a2a, 0xc06238][sem % 3], { roughness: 0.9 }), luz = M.ventana.clone(), ven = []
  g.add(malla(new THREE.BoxGeometry(w, h, d), cal, 0, h / 2, 0))
  const f = new THREE.Shape(); f.moveTo(-w / 2, 0); f.lineTo(0, w * 0.36); f.lineTo(w / 2, 0); f.closePath()
  g.add(malla(new THREE.ExtrudeGeometry(f, { depth: d, bevelEnabled: false }), cal, 0, h, -d / 2))
  const l = Math.hypot(w / 2 + 0.3, w * 0.36 + 0.216)
  for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const t = malla(new THREE.CylinderGeometry(0.17, 0.17, l, 8, 1, false), teja); t.position.set(s * (w / 4 + 0.07), h + w * 0.18 - 0.0, -d / 2 - 0.1 + (i * (d + 0.2)) / 10); t.rotation.z = s * (Math.PI / 2 - Math.atan(0.72)); g.add(t) }
  const chi = malla(new THREE.BoxGeometry(0.45, 1.1, 0.45), cal, w * 0.24, h + w * 0.36, -d * 0.2); g.add(chi, malla(new THREE.BoxGeometry(0.6, 0.14, 0.6), teja, w * 0.24, h + w * 0.36 + 0.6, -d * 0.2))
  const mad = fis([0x1f4f9e, 0x2f6b4a, 0x6b3a1e][sem % 3], { roughness: 0.7 })
  const abre = (x, y, aw, ah) => { const o = new THREE.Mesh(new THREE.BoxGeometry(aw, ah, 0.08), luz); o.position.set(x, y, d / 2 + 0.01); g.add(o); ven.push(o); g.add(malla(new THREE.BoxGeometry(0.06, ah, 0.12), mad, x, y, d / 2 + 0.02), malla(new THREE.BoxGeometry(aw, 0.06, 0.12), mad, x, y, d / 2 + 0.02)); for (const s of [-1, 1]) g.add(malla(new THREE.BoxGeometry(aw * 0.5, ah * 1.05, 0.07), mad, x + s * aw * 0.78, y, d / 2 + 0.05)) }
  abre(-w * 0.24, h * 0.66, 0.5, 0.65); abre(w * 0.24, h * 0.66, 0.5, 0.65)
  g.add(malla(new THREE.BoxGeometry(0.72, 1.35, 0.1), mad, 0, 0.67, d / 2 + 0.02), malla(new THREE.SphereGeometry(0.05, 10, 8), M.oro, 0.23, 0.68, d / 2 + 0.1))
  for (const s of [-1, 1]) { g.add(malla(new THREE.CylinderGeometry(0.17, 0.12, 0.26, 12), teja, s * 0.62, 0.13, d / 2 + 0.3)); for (let i = 0; i < 6; i++) g.add(malla(new THREE.SphereGeometry(0.09, 8, 6), i % 2 ? fis(0xd8232f) : fis(0x2e7d3a), s * 0.62 + (azar(i + sem) - 0.5) * 0.3, 0.34 + azar(i * 3) * 0.14, d / 2 + 0.3 + (azar(i * 7) - 0.5) * 0.24)) }
  g.luz = (k) => luz.color.setRGB(1.55 * k + 0.02, 0.56 * k + 0.035, 0.03 * k + 0.09)
  g.tejado = V(w * 0.24, h + w * 0.36 + 0.7, -d * 0.2)
  return g
}
