/* Voz de Pulso (función de Vercel): convierte en audio la frase del resultado con Cartesia.
   La clave vive solo aquí, en la variable de entorno CARTESIA_API_KEY de Vercel; nunca llega al navegador.
   Para que nadie pueda gastar créditos con textos propios, solo se acepta la frase exacta que escribe la web.
   Las frases fijas (saludo y «tu tarifa sale mejor») no pasan por aquí: son los mp3 de public/voz.
   Sin clave configurada responde 503 y la web dice la frase corta grabada (public/voz/ahorro.mp3). */
const VOZ = '58e531e3-b212-49df-adee-c335a19c2429'   // Gonzalo (es-ES)
const FRASE = /^(¡Buenas noticias! Con|Mira este ejemplo: con) «[^«»\n]{1,80}»( de [^«»\n]{1,60})? pagarías [\d.,\s]{1,12}€ menos en \d{1,3} días\.( Son unos [\d.,\s]{1,12}€ al año\.)?$/

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' })
  const clave = process.env.CARTESIA_API_KEY
  if (!clave) return res.status(503).json({ error: 'Voz no configurada' })
  const texto = String(req.body?.texto || '').trim()
  if (texto.length > 260 || !FRASE.test(texto)) return res.status(400).json({ error: 'Texto no válido' })

  try {
    const r = await fetch('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Cartesia-Version': '2026-08-14', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model_id: 'sonic-3.6',
        transcript: texto.replace(/[«»]/g, ''),
        voice: { id: VOZ },
        language: 'es',
        output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 96000 },
        generation_config: { speed: 1.1 },
      }),
    })
    if (!r.ok) return res.status(502).json({ error: 'La voz no está disponible ahora' })
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).send(Buffer.from(await r.arrayBuffer()))
  } catch {
    return res.status(502).json({ error: 'La voz no está disponible ahora' })
  }
}
