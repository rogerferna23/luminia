import React from 'react'
import { createRoot } from 'react-dom/client'
import WebEnergia from './WebEnergia.jsx'
import './base.css'

createRoot(document.getElementById('root')).render(
  <WebEnergia empresaId={import.meta.env.VITE_EMPRESA || 'demo'} token={import.meta.env.VITE_TOKEN || 'demo'} />,
)
