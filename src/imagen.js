// imagen.js — La factura (foto o PDF) convertida en imagen para que la lea la IA.

export function fotoComprimida(archivo, lado = 1800) {
  return new Promise((ok, ko) => {
    if (!archivo || !/^image\//.test(archivo.type)) return ko(new Error('Sube la factura como foto o captura (JPG o PNG). Si la tienes en PDF, haz una captura de pantalla.'))
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, lado / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      ok(c.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('No se ha podido abrir la imagen.')) }
    img.src = url
  })
}

/* PDF → imagen: se dibujan las dos primeras páginas, una debajo de otra, con pdf.js
   (se carga solo cuando alguien sube un PDF). */
function cargarScript(src) {
  return new Promise((ok, ko) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok()
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('No se ha podido abrir el PDF. Prueba con una foto o una captura.'))
    document.head.appendChild(s)
  })
}
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'
export async function pdfComoImagen(archivo, ancho = 1400) {
  if (!window.pdfjsLib) await cargarScript(PDFJS + 'pdf.min.js')
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'
  const pdf = await window.pdfjsLib.getDocument({ data: await archivo.arrayBuffer() }).promise
  const hojas = []
  for (let i = 1; i <= Math.min(2, pdf.numPages); i++) {
    const pag = await pdf.getPage(i)
    const vp0 = pag.getViewport({ scale: 1 })
    const vp = pag.getViewport({ scale: ancho / vp0.width })
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height)
    await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise
    hojas.push(c)
  }
  const alto = hojas.reduce((n, c) => n + c.height, 0)
  const k = Math.min(1, 3000 / alto)
  const out = document.createElement('canvas'); out.width = Math.round(ancho * k); out.height = Math.round(alto * k)
  const ctx = out.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height)
  let y = 0
  for (const c of hojas) { ctx.drawImage(c, 0, y, c.width * k, c.height * k); y += c.height * k }
  return out.toDataURL('image/jpeg', 0.85)
}
/** Foto o PDF de la factura → imagen lista para la IA. */
export const facturaComoImagen = (archivo) => (archivo?.type === 'application/pdf' ? pdfComoImagen(archivo) : fotoComprimida(archivo))
