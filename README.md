# HispanIA · Web de tarifas de luz y gas

Web comercial: tarifas de varias compañías, trámites (cambio de compañía, alta nueva, cambio de
titular, potencia…), comparador que lee la factura con IA y formulario «Te llamamos gratis».

## Dos modos

- **Demostración** (sin variables): tarifas de ejemplo, el cálculo con la factura de ejemplo o con
  los datos a mano funciona, pero no lee fotos de facturas ni envía el formulario.
- **Conectada a DelegaSales**: con `VITE_EMPRESA` y `VITE_TOKEN` salen las tarifas que tengas en
  **Energía → Tarifas**, la IA lee la factura y los contactos entran en **Energía → Clientes**.

Los dos valores salen del enlace «Web con tus tarifas» de **Energía → Ajustes y formulario**
(`.../#/tarifas/EMPRESA/TOKEN`). Ahí tiene que estar marcada la casilla «Formulario y web activos».

## Desplegar en Vercel

1. En Vercel: **Add New → Project** e importa este repositorio. Vercel detecta Vite solo
   (Build: `npm run build`, Output: `dist`).
2. En **Settings → Environment Variables** añade `VITE_EMPRESA` y `VITE_TOKEN`.
3. Despliega (o **Redeploy** si cambias las variables: se leen al compilar).

`vercel.json` reenvía `/api/...` al servidor de DelegaSales, así que no hace falta nada más.

## En tu ordenador

```
npm install
npm run dev
```
