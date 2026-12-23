import React from 'react'
import { createRoot } from 'react-dom/client'
import WebEnergia from './WebEnergia.jsx'
import { EMPRESA, TOKEN } from './api.js'
import '@fontsource-variable/manrope'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/jetbrains-mono'
import './base.css'

createRoot(document.getElementById('root')).render(
  <WebEnergia empresaId={EMPRESA} token={TOKEN} />,
)
