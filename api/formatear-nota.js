import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuración de función serverless en Vercel (permite timeout de 20s)
export const config = {
  maxDuration: 30
};

// Modelo Gemini Flash vigente (configurable por variable de entorno GEMINI_MODEL)
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TEMPERATURE = 0.2;
const MAX_INPUT_CHARS = 4000;
const REQUEST_TIMEOUT_MS = 20000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 20;

// Rate limiter en memoria por IP (mitigación básica de abuso por instancia)
const rateBuckets = new Map();

function checkRateLimit(req) {
  const fwd = req.headers['x-forwarded-for'];
  const ip = (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const recent = prev.filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQ) {
    rateBuckets.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (v.length === 0 || now - v[v.length - 1] >= RATE_LIMIT_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

function isSameOriginAllowed(req) {
  const origin = req.headers['origin'];
  if (!origin) return true;
  const host = req.headers['x-forwarded-host'] || req.headers['host'];
  if (!host) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    return originHost === String(host).toLowerCase();
  } catch {
    return false;
  }
}

const SYSTEM_PROMPT = `Eres un editor de notas clínicas de nutrición hospitalaria y ambulatoria en español.
Reescribe el texto coloquial del usuario en un párrafo técnico médico formal, claro y conciso.
Reglas estrictas:
1. Usa exclusivamente la información proporcionada. No agregues signos vitales, diagnósticos, hallazgos ni antecedentes no mencionados.
2. Conserva con exactitud tiempos, cantidades, horas y días (ej. 'el lunes', '48 horas').
3. Respeta literalmente todas las negaciones (ej. 'sin alergias' -> 'Niega alergias alimentarias').
4. Identifica si la anamnesis es directa o indirecta cuando el texto mencione a un familiar o cuidador.
5. Devuelve únicamente el párrafo final redactado, sin encabezados, viñetas ni comentarios.`;

// Helper para leer variables de entorno (process.env con tolerancia a espacios y fallback a .env.local en desarrollo)
function getEnv(key, fallback = '') {
  if (process.env[key] && String(process.env[key]).trim()) {
    return String(process.env[key]).trim();
  }
  for (const [envKey, envVal] of Object.entries(process.env)) {
    if (envKey.trim() === key && envVal && String(envVal).trim()) {
      return String(envVal).trim();
    }
  }
  const candidatePaths = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(__dirname, '..', '.env.local')
  ];
  for (const envPath of candidatePaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
        const lines = content.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx === -1) continue;
          const k = trimmed.slice(0, eqIdx).trim();
          if (k === key) {
            const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '').trim();
            if (val) return val;
          }
        }
      }
    } catch {
      // ignorar error de lectura local
    }
  }
  return fallback;
}

function sendJson(res, statusCode, data) {
  res.setHeader('Cache-Control', 'no-store');
  if (typeof res.status === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function extractInteractionText(data) {
  if (!data || typeof data !== 'object') return '';

  // Esquema GA v1 Interactions API: steps[].content[]
  if (Array.isArray(data.steps)) {
    const parts = [];
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const step = data.steps[i];
      if (step?.type !== 'model_output') continue;
      if (Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
            parts.push(item.text.trim());
          }
        }
      }
      if (parts.length > 0) break;
    }
    if (parts.length > 0) return parts.join('\n').trim();
  }

  // Fallback defensivo para outputs[]
  if (Array.isArray(data.outputs)) {
    const parts = data.outputs
      .filter(o => o?.type === 'text' && typeof o.text === 'string')
      .map(o => o.text.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join('\n').trim();
  }

  return '';
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return sendJson(res, 405, { error: 'Método no permitido. Utilice POST.' });
  }

  if (!isSameOriginAllowed(req)) {
    return sendJson(res, 403, { error: 'Origen no permitido para este servicio.' });
  }

  if (!checkRateLimit(req)) {
    return sendJson(res, 429, {
      error: 'Demasiadas solicitudes seguidas. Espere un momento antes de intentar de nuevo.'
    });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return sendJson(res, 400, { error: 'El cuerpo de la solicitud no es un JSON válido.' });
      }
    }

    if (!body || typeof body !== 'object' || typeof body.texto !== 'string') {
      return sendJson(res, 400, { error: 'Debe enviar un objeto JSON con el campo "texto".' });
    }

    const texto = body.texto.trim();
    if (!texto) {
      return sendJson(res, 400, { error: 'El texto no puede estar vacío.' });
    }

    if (texto.length > MAX_INPUT_CHARS) {
      return sendJson(res, 413, {
        error: `El texto excede el límite permitido de ${MAX_INPUT_CHARS} caracteres.`
      });
    }

    const geminiApiKey =
      getEnv('GEMINI_API_KEY') ||
      getEnv('GOOGLE_API_KEY') ||
      getEnv('VITE_GEMINI_API_KEY');
    if (!geminiApiKey) {
      const detectedGeminiKeys = Object.keys(process.env)
        .filter(k => /gemini|google/i.test(k))
        .join(', ');
      console.error('Falta GEMINI_API_KEY en /api/formatear-nota. Variables detectadas:', detectedGeminiKeys || '(ninguna)');
      return sendJson(res, 500, {
        error: 'El servicio de redacción clínica no está configurado en el servidor (falta GEMINI_API_KEY).'
      });
    }

    const model = getEnv('GEMINI_MODEL', DEFAULT_GEMINI_MODEL) || DEFAULT_GEMINI_MODEL;
    const endpoint = 'https://generativelanguage.googleapis.com/v1/interactions';

    const payload = {
      model,
      input: texto,
      system_instruction: SYSTEM_PROMPT,
      store: false,
      generation_config: {
        temperature: GEMINI_TEMPERATURE,
        max_output_tokens: 1024
      }
    };

    const abortCtrl = new AbortController();
    const timeoutId = setTimeout(() => abortCtrl.abort(), REQUEST_TIMEOUT_MS);

    let geminiRes;
    try {
      geminiRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey
        },
        body: JSON.stringify(payload),
        signal: abortCtrl.signal
      });
    } catch (fetchErr) {
      if (fetchErr?.name === 'AbortError') {
        return sendJson(res, 504, {
          error: 'Tiempo de espera agotado al contactar el servicio de redacción. Intente nuevamente.'
        });
      }
      return sendJson(res, 502, {
        error: 'No se pudo conectar con el servicio de redacción clínica.'
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text().catch(() => '');
      console.error('Gemini /api/formatear-nota error:', geminiRes.status, errBody.slice(0, 500));
      if (geminiRes.status === 429) {
        return sendJson(res, 429, {
          error: 'Límite de solicitudes alcanzado temporalmente. Espere unos segundos e intente de nuevo.'
        });
      }
      if (geminiRes.status === 401 || geminiRes.status === 403) {
        return sendJson(res, 502, {
          error: 'Credenciales de IA rechazadas por el proveedor. Verifique GEMINI_API_KEY en el servidor.'
        });
      }
      return sendJson(res, 502, {
        error: `El servicio de redacción clínica devolvió un error (${geminiRes.status}).`
      });
    }

    const data = await geminiRes.json().catch(() => null);
    const textoFormateado = extractInteractionText(data);

    if (!textoFormateado) {
      return sendJson(res, 502, {
        error: 'No se recibió una redacción válida del modelo. Intente nuevamente.'
      });
    }

    return sendJson(res, 200, { textoFormateado });
  } catch (err) {
    console.error('Error en /api/formatear-nota:', err?.message || err);
    return sendJson(res, 500, {
      error: 'Error interno al procesar la solicitud de redacción clínica.'
    });
  }
}
