import React from 'react'
import { createRoot } from 'react-dom/client'
import WebEnergia from './WebEnergia.jsx'
import { EMPRESA, TOKEN } from './api.js'
import './base.css'

createRoot(document.getElementById('root')).render(
  <WebEnergia empresaId={EMPRESA} token={TOKEN} />,
)
