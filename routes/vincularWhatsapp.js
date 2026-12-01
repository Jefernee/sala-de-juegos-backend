// ─────────────────────────────────────────────────────────────────────────────
// Página para volver a vincular el WhatsApp de la sala (WAHA) con un solo link.
//
// POR QUÉ EXISTE: el dashboard de WAHA pide usuario, contraseña, servidor y API
// key, y tiene pestañas de "workers" y sesiones que confunden. Esta página es lo
// único que hace falta: se abre desde el correo del watchdog, muestra el QR y,
// si el QR se venció (la sesión cae a FAILED a los ~2.5 min), pide uno nuevo sola.
//
// SEGURIDAD: el link lleva un token = HMAC-SHA256(WAHA_API_KEY, "vincular-whatsapp").
// Así no hace falta otra variable de entorno: el watchdog de la VM conoce la
// misma key y calcula el mismo token con openssl. La API key nunca llega al
// navegador: el backend habla con WAHA y sólo devuelve el estado y la imagen.
//
// Va montada ANTES de CORS y del guard de roles: la abre un navegador sin login,
// y todas sus peticiones son GET al mismo origen.
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import crypto from 'crypto';
import { configWaha } from '../utils/notificacionesWhatsApp.js';

const router = express.Router();

export const tokenVincular = (apiKey) =>
  crypto.createHmac('sha256', apiKey).update('vincular-whatsapp').digest('hex');

const tokenValido = (recibido) => {
  const { apiKey } = configWaha();
  if (!apiKey || typeof recibido !== 'string') return false;
  const esperado = Buffer.from(tokenVincular(apiKey));
  const dado = Buffer.from(recibido);
  return dado.length === esperado.length && crypto.timingSafeEqual(dado, esperado);
};

// Todas las rutas exigen el token; sin él, 404 (no damos pistas de que existe).
router.use((req, res, next) => {
  if (!tokenValido(req.query.t)) return res.status(404).send('No encontrado');
  res.set('Cache-Control', 'no-store');
  next();
});

const waha = async (ruta, opciones = {}) => {
  const { url, apiKey } = configWaha();
  return fetch(`${url}${ruta}`, {
    ...opciones,
    headers: { 'X-Api-Key': apiKey, ...(opciones.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
};

// Para no pedirle a WhatsApp un QR nuevo en cada consulta de la página.
let ultimoReinicio = 0;
const ESPERA_ENTRE_REINICIOS_MS = 20000;

// Estado de la sesión. Si el QR se venció (FAILED/STOPPED), pide uno nuevo.
router.get('/estado', async (req, res) => {
  const { session } = configWaha();
  try {
    const r = await waha(`/api/sessions/${session}`);
    if (!r.ok) return res.json({ estado: 'SIN_RESPUESTA' });
    const { status } = await r.json();
    if ((status === 'FAILED' || status === 'STOPPED')
        && Date.now() - ultimoReinicio > ESPERA_ENTRE_REINICIOS_MS) {
      ultimoReinicio = Date.now();
      await waha(`/api/sessions/${session}/restart`, { method: 'POST' });
    }
    return res.json({ estado: status });
  } catch {
    return res.json({ estado: 'SIN_RESPUESTA' });
  }
});

// La imagen del QR, tal cual la da WAHA.
router.get('/qr', async (req, res) => {
  const { session } = configWaha();
  try {
    const r = await waha(`/api/${session}/auth/qr?format=image`);
    if (!r.ok) return res.status(204).end();
    res.type(r.headers.get('content-type') || 'image/png');
    return res.send(Buffer.from(await r.arrayBuffer()));
  } catch {
    return res.status(204).end();
  }
});

// La página. Usa rutas absolutas y reenvía el token en cada consulta.
router.get('/', (req, res) => {
  const t = encodeURIComponent(req.query.t);
  res.type('html').send(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Vincular WhatsApp de la sala</title>
<style>
  body { font-family: system-ui, Segoe UI, Arial, sans-serif; background: #f4f4f4; color: #222; margin: 0; padding: 24px 16px; }
  main { max-width: 460px; margin: 0 auto; background: #fff; padding: 24px; border-radius: 8px; }
  h1 { font-size: 22px; margin: 0 0 8px; }
  #estado { font-size: 18px; margin: 12px 0; }
  #qr { display: block; width: 280px; max-width: 100%; margin: 12px auto; }
  ol { padding-left: 20px; line-height: 1.6; }
  .nota { color: #666; font-size: 14px; }
  .ok { font-size: 26px; font-weight: bold; color: #1a7f37; text-align: center; margin: 40px 0; }
</style>
</head>
<body>
<main>
  <h1>Vincular WhatsApp de la sala</h1>
  <div id="estado">Revisando…</div>
  <img id="qr" alt="Código QR" hidden>
  <div id="pasos">
    <ol>
      <li>Tomá el teléfono de la sala (6201 0642).</li>
      <li>WhatsApp → ⋮ (tres puntos) → <b>Dispositivos vinculados</b> → <b>Vincular un dispositivo</b>.</li>
      <li>Apuntá la cámara al código de arriba.</li>
    </ol>
    <p class="nota">No tenés que tocar nada en esta página: si el código se vence, pide uno nuevo sola.
    Si la abriste en el mismo teléfono de la sala, abrila mejor en otro celular o en la compu: el teléfono no puede escanear su propia pantalla.</p>
  </div>
</main>
<script>
const T = '${t}';
const estado = document.getElementById('estado');
const qr = document.getElementById('qr');
async function revisar() {
  try {
    const s = (await (await fetch('/vincular-whatsapp/estado?t=' + T)).json()).estado;
    if (s === 'WORKING') {
      qr.hidden = true;
      document.getElementById('pasos').hidden = true;
      estado.innerHTML = '<div class="ok">✅ Conectado. Ya podés cerrar esta página.</div>';
      return;
    }
    if (s === 'SCAN_QR_CODE') {
      estado.textContent = 'Escaneá este código con el teléfono de la sala:';
      qr.src = '/vincular-whatsapp/qr?t=' + T + '&n=' + Date.now();
      qr.hidden = false;
    } else if (s === 'FAILED' || s === 'STOPPED') {
      qr.hidden = true;
      estado.textContent = 'El código anterior se venció. Pidiendo uno nuevo…';
    } else if (s === 'SIN_RESPUESTA') {
      qr.hidden = true;
      estado.textContent = 'El servidor de WhatsApp no responde. Reintentando…';
    } else {
      qr.hidden = true;
      estado.textContent = 'Preparando el código…';
    }
  } catch (e) {
    estado.textContent = 'Sin conexión. Reintentando…';
  }
  setTimeout(revisar, 4000);
}
revisar();
</script>
</body>
</html>`);
});

export default router;
