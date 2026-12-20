import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

/* Pulso en 3D. Se pinta sobre la casa de neón del SVG (misma caja 320×330, pies en y=312).
   El modelo trae cuatro animaciones: idle (espera y parpadeo), talk (mueve la boca), celebrate y solidarity.
   - activo: habla mientras la IA lee la factura.
   - festejo: cada vez que cambia a un valor nuevo (llega un resultado), hace una vez el gesto indicado
     (celebrate por defecto, o solidarity para el corazón).
   - saluda: al aparecer levanta el brazo una vez, a modo de saludo.
   - Al hacer clic sobre él también celebra; la cabeza sigue al puntero.
   Se carga aparte (React.lazy) para no retrasar la portada; si WebGL o el modelo fallan, avisa con onFalla
   y la web sigue con el robot dibujado. Se para fuera de pantalla y respeta «reducir movimiento». */
export default function Robot3D({ activo, festejo, gesto = 'celebrate', saluda, onListo, onFalla }) {
  const lienzo = useRef(null)
  const ctl = useRef(null)

  useEffect(() => {
    const canvas = lienzo.current
    let renderer
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }) } catch { onFalla?.(); return }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 1.15

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.85
    const luz = (color, fuerza, x, y, z) => { const l = new THREE.DirectionalLight(color, fuerza); l.position.set(x, y, z); scene.add(l) }
    luz(0xffffff, 2.2, -3, 6, 6)      // principal, arriba a la izquierda
    luz(0x2f7bff, 5, 5, 3, -5)        // contraluz azul
    luz(0x4aa8ff, 3, -5, 2, -5)

    // Encaje con el SVG: el robot (3,5 de alto) ocupa el 69 % de la caja y pisa al 94,5 % de la altura.
    const ALTO = 5.07, CENTRO = 2.255
    const camera = new THREE.PerspectiveCamera(24, 320 / 330, 0.1, 100)
    camera.position.set(0, CENTRO, ALTO / 2 / Math.tan(THREE.MathUtils.degToRad(12)))
    camera.lookAt(0, CENTRO, 0)

    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const giro = new THREE.Group(); scene.add(giro)
    const reloj = new THREE.Clock()
    const mira = { x: 0, y: 0 }, suave = { x: 0, y: 0 }
    let mixer, cabeza, acciones = {}, actual = 'idle', visible = true, vivo = true, bucle = false

    const poner = (nombre) => {
      if (!acciones[nombre] || nombre === actual) return
      const a = acciones[nombre]
      a.reset().play(); acciones[actual].crossFadeTo(a, 0.35, false)
      actual = nombre
      arrancar()
    }
    const pintar = () => {
      const dt = Math.min(reloj.getDelta(), 0.05)
      if (mixer) {
        mixer.update(quieto && actual === 'idle' ? 0 : dt)
        const k = quieto ? 1 : 1 - Math.exp(-dt * 6)
        suave.x += (mira.x - suave.x) * k; suave.y += (mira.y - suave.y) * k
        giro.rotation.y = suave.x * 0.22
        // El mixer reescribe la cabeza en cada fotograma, así que el giro extra no se acumula.
        cabeza.rotateY(suave.x * 0.28); cabeza.rotateX(suave.y * 0.16)
      }
      renderer.render(scene, camera)
    }
    const tic = () => {
      // Con «reducir movimiento» solo se anima lo que el visitante provoca (hablar al leer, celebrar).
      if (!vivo) return   // ya desmontado: el contexto WebGL no existe
      if (!visible || document.hidden || (quieto && actual === 'idle')) { bucle = false; pintar(); return }
      pintar(); requestAnimationFrame(tic)
    }
    const arrancar = () => { if (!bucle && vivo) { bucle = true; reloj.getDelta(); requestAnimationFrame(tic) } }

    const medir = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (vivo && w && h) { renderer.setSize(w, h, false); pintar() }
    }
    const ro = new ResizeObserver(medir); ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) arrancar() }); io.observe(canvas)
    const alVolver = () => { if (!document.hidden) arrancar() }
    document.addEventListener('visibilitychange', alVolver)
    const alMover = (e) => {
      if (quieto) return
      const r = canvas.getBoundingClientRect()
      mira.x = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2), -1, 1)
      mira.y = THREE.MathUtils.clamp((e.clientY - (r.top + r.height * 0.35)) / (window.innerHeight / 2), -1, 1)
    }
    window.addEventListener('pointermove', alMover, { passive: true })
    const alPulsar = () => poner('celebrate')
    canvas.addEventListener('click', alPulsar)

    new GLTFLoader().load('/robot/pulso.glb', (gltf) => {
      if (!vivo) return
      const raiz = gltf.scene; giro.add(raiz)
      raiz.traverse((o) => {
        if (!o.isMesh) return
        const m = o.material, n = m.name
        if (n === 'LED cian') {   // LEDs de color puro: el mapeo de tonos los dejaría blancos
          o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.18, 0.9, 1), toneMapped: false, side: THREE.DoubleSide })
        } else if (n === 'Porcelana blanca' || n === 'Visor azul noche' || n === 'Azul eléctrico') {
          const f = new THREE.MeshPhysicalMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness, side: THREE.DoubleSide })
          if (n === 'Porcelana blanca') { f.color.setRGB(0.93, 0.96, 1); f.roughness = 0.2; f.metalness = 0.05; f.clearcoat = 0.7; f.clearcoatRoughness = 0.15 }
          if (n === 'Visor azul noche') { f.roughness = 0.06; f.clearcoat = 1; f.clearcoatRoughness = 0.04 }
          if (n === 'Azul eléctrico') { f.clearcoat = 0.8; f.emissive = new THREE.Color(0x0a2a9a); f.emissiveIntensity = 0.5 }
          o.material = f
        }
      })
      cabeza = raiz.getObjectByName('Cabeza_Control')
      mixer = new THREE.AnimationMixer(raiz)
      for (const clip of gltf.animations) acciones[clip.name] = mixer.clipAction(clip)
      for (const unaVez of ['celebrate', 'solidarity']) { acciones[unaVez].setLoop(THREE.LoopOnce); acciones[unaVez].clampWhenFinished = true }
      mixer.addEventListener('finished', () => poner(ctl.current.activo ? 'talk' : 'idle'))
      acciones.idle.play()
      if (saluda && !quieto) poner('celebrate'); else if (ctl.current.activo) poner('talk')
      medir(); arrancar(); onListo?.()
    }, undefined, () => { if (vivo) onFalla?.() })

    ctl.current = { poner, activo, estado: () => actual }
    return () => {
      vivo = false
      ro.disconnect(); io.disconnect()
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('pointermove', alMover)
      canvas.removeEventListener('click', alPulsar)
      scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } })
      scene.environment.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss()
    }
  }, [])

  useEffect(() => {
    const c = ctl.current; if (!c) return
    c.activo = activo
    if (activo) c.poner('talk'); else if (c.estado() === 'talk') c.poner('idle')
  }, [activo])

  const primera = useRef(true)
  useEffect(() => {
    if (primera.current) { primera.current = false; return }
    if (festejo) ctl.current?.poner(gesto)
  }, [festejo])

  return <canvas ref={lienzo} className="lu-robot3d__lienzo" aria-hidden="true" />
}
