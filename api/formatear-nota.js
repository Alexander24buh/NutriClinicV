import {
  getClientIp,
  getServerEnv as getEnv,
  isSameOriginAllowed,
  requireAuthenticatedUser,
} from './_auth.js';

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

function checkRateLimit(req, userId = '') {
  const key = userId ? `u:${userId}` : `ip:${getClientIp(req)}`;
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const recent = prev.filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQ) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (v.length === 0 || now - v[v.length - 1] >= RATE_LIMIT_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

const SYSTEM_PROMPT = `Eres un editor de notas clínicas de nutrición hospitalaria y ambulatoria en español.
Reescribe el texto coloquial del usuario (estado general y colaboración, observaciones durante la entrevista y anamnesis alimentaria) en un solo párrafo técnico médico formal, claro, cohesionado y conciso para el Párrafo 2 de la nota nutricional.
Reglas estrictas:
1. Usa exclusivamente la información proporcionada. Jamás asumas ni agregues "orientado", "colaborador", "consciente", "anamnesis directa", signos vitales, diagnósticos, hallazgos ni antecedentes que no consten en el texto de entrada.
2. Conserva con exactitud tiempos, cantidades, horas y días (ej. 'el lunes', '48 horas', '3 tiempos de comida').
3. Respeta literalmente todas las negaciones (ej. 'sin alergias' -> 'Niega alergias alimentarias' o 'sin alergias alimentarias referidas'; 'no vomita' -> 'niega vómitos').
4. Identifica si la anamnesis es directa o indirecta cuando el texto mencione a un familiar o cuidador. Si el texto describe un lactante, niño pequeño, paciente sedado/intubado/inconsciente o entrevista con familiar/cuidador, NO atribuyas verbos de reporte directo al paciente ("refiere", "niega"); usa voz indirecta o impersonal ("madre/familiar refiere", "se documenta", "sin alergias referidas").
5. No inventes género gramatical masculino ni femenino cuando el texto original no especifique el sexo del paciente; mantén redacción neutra si el sexo es ambiguo.
6. Devuelve únicamente el párrafo final redactado en un solo bloque continuo, sin encabezados, títulos, viñetas ni comentarios.`;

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
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res.end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return sendJson(res, 405, { error: 'Método no permitido. Utilice POST.' });
  }

  if (!isSameOriginAllowed(req)) {
    return sendJson(res, 403, { error: 'Origen no permitido para este servicio.' });
  }

  // Validación estricta del JWT de Supabase cuando está configurado en el servidor
  // (en modo local/monousuario sin Supabase configurado, queda protegido por Same-Origin + rate limit por IP)
  const auth = await requireAuthenticatedUser(req, { allowUnconfigured: true });
  if (!auth.ok) {
    return sendJson(res, auth.status, { error: auth.error });
  }

  if (!checkRateLimit(req, auth.user?.id || '')) {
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

    if (body.texto.length > MAX_INPUT_CHARS) {
      return sendJson(res, 413, {
        error: `El texto excede el límite permitido de ${MAX_INPUT_CHARS} caracteres.`
      });
    }

    const texto = body.texto.trim();
    if (!texto) {
      return sendJson(res, 400, { error: 'El texto no puede estar vacío.' });
    }

    // Solo variables privadas de servidor (jamás leer claves VITE_* públicas)
    const geminiApiKey = getEnv('GEMINI_API_KEY') || getEnv('GOOGLE_API_KEY');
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
      await geminiRes.text().catch(() => '');
      console.error('Gemini /api/formatear-nota error HTTP:', geminiRes.status);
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
