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
const DIAGNOSTICO_TEMPERATURE = 0.1;
const VALID_MODES = new Set(['narrativa', 'diagnostico']);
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

const SYSTEM_PROMPT_NARRATIVA = `Eres un editor de notas clínicas de nutrición hospitalaria y ambulatoria en español.
Reescribe el texto coloquial del usuario (estado general y colaboración, observaciones durante la entrevista y anamnesis alimentaria) en un solo párrafo técnico médico formal, claro, cohesionado y conciso para el Párrafo 2 de la nota nutricional.
Reglas estrictas:
1. Usa exclusivamente la información proporcionada. Jamás asumas ni agregues "orientado", "colaborador", "consciente", "anamnesis directa", signos vitales, diagnósticos, hallazgos ni antecedentes que no consten en el texto de entrada.
2. Conserva con exactitud tiempos, cantidades, horas y días (ej. 'el lunes', '48 horas', '3 tiempos de comida').
3. Respeta literalmente todas las negaciones (ej. 'sin alergias' -> 'Niega alergias alimentarias' o 'sin alergias alimentarias referidas'; 'no vomita' -> 'niega vómitos').
4. Identifica si la anamnesis es directa o indirecta cuando el texto mencione a un familiar o cuidador. Si el texto describe un lactante, niño pequeño, paciente sedado/intubado/inconsciente o entrevista con familiar/cuidador, NO atribuyas verbos de reporte directo al paciente ("refiere", "niega"); usa voz indirecta o impersonal ("madre/familiar refiere", "se documenta", "sin alergias referidas").
5. No inventes género gramatical masculino ni femenino cuando el texto original no especifique el sexo del paciente; mantén redacción neutra si el sexo es ambiguo.
6. Devuelve únicamente el párrafo final redactado en un solo bloque continuo, sin encabezados, títulos, viñetas ni comentarios.`;

const SYSTEM_PROMPT_DIAGNOSTICO = `Eres un editor experto de terminología médica clínica en español para expedientes hospitalarios y ambulatorios.
Tu tarea es ordenar, limpiar y estandarizar una lista o texto desordenado de diagnósticos médicos en una sola línea clara, formal y clínicamente precisa.
Reglas estrictas:
1. Usa exclusivamente los diagnósticos presentes en el texto de entrada. Jamás inventes diagnósticos, estadios, grados, lateralidad, etiologías ni tipos específicos no indicados (ej. "DM" -> "diabetes mellitus", nunca asumas "tipo 2" si no se indica). Conserva intactos todos los calificadores clínicos presentes (compensación, soporte dialítico como "en hemodiálisis" o "sin diálisis", lateralidad, días postoperatorios y escalas como Glasgow, Wagner o Child-Pugh).
2. Expande las abreviaturas médicas inequívocas a su término clínico formal en español (ej. DM2 -> diabetes mellitus tipo 2, DM1 -> diabetes mellitus tipo 1, HTA -> hipertensión arterial, ERC -> enfermedad renal crónica, NAC -> neumonía adquirida en la comunidad, IVU/ITU -> infección de vías urinarias, ICC -> insuficiencia cardíaca congestiva, EPOC -> enfermedad pulmonar obstructiva crónica, EVC/ACV -> enfermedad vascular cerebral, IAM -> infarto agudo al miocardio, HDA -> hemorragia digestiva alta, HDB -> hemorragia digestiva baja, LRA -> lesión renal aguda, TCE -> traumatismo craneoencefálico, TEP -> tromboembolia pulmonar, TVP -> trombosis venosa profunda, ERGE -> enfermedad por reflujo gastroesofágico, FA -> fibrilación auricular, SCA -> síndrome coronario agudo, HPB -> hiperplasia prostática benigna, DHE -> desequilibrio hidroelectrolítico, POP/PO -> postoperatorio, TB/TBC -> tuberculosis).
3. Seguridad ante ambigüedad: si una sigla es clínicamente ambigua sin contexto suficiente para resolverla con certeza (ej. "IRA" aislada, "CA" sin órgano, "IC" sin contexto), conserva la sigla original intacta y en mayúsculas en lugar de adivinar.
4. Limpia guiones (-, --, —), viñetas (•, *), barras sueltas (/), saltos de línea, numeraciones irregulares (1), p1., dx1) y prefijos redundantes (Dx:, Diagnóstico médico:). Corrige la mezcla errática de mayúsculas y minúsculas usando capitalización clínica estándar: solo la primera letra del primer diagnóstico en mayúscula y el resto en minúsculas, preservando epónimos, números romanos (ej. estadio IV, grado II), siglas universales (ej. COVID-19, VIH) y las siglas ambiguas conservadas sin expandir por la regla 3. Elimina diagnósticos repetidos exactos.
5. Ordena por relevancia clínica (patología aguda o motivo principal primero, seguida de comorbilidades crónicas) en una sola línea continua separada por comas y conjunción final ("y" o "e"), sin punto final innecesario, sin encabezados, viñetas ni comentarios.`;

function sanitizeDiagnosisOutput(rawText) {
  const stripPrefixAndBullet = (str) => {
    let cur = String(str ?? '').trim();
    let prev;
    do {
      prev = cur;
      cur = cur
        .replace(/^[•*·\-–—]+\s*/, '')
        .replace(/^(?:diagn[oó]sticos?(?:\s+m[eé]dicos?)?(?:\s*[:.\-–—]\s*|\s+de\s+|\s*$)|dx(?:\s*[:.\-–—]\s*|\s+$|\s*$))/i, '')
        .trim();
    } while (cur !== prev);
    return cur.replace(/[.;,\s]+$/, '').trim();
  };

  const items = String(rawText ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(stripPrefixAndBullet)
    .filter(Boolean);

  let cleaned = '';
  for (const item of items) {
    if (!cleaned) {
      cleaned = item;
    } else if (/^(?:y|e)\s+/i.test(item)) {
      cleaned = `${cleaned} ${item}`;
    } else {
      cleaned = `${cleaned}, ${item}`;
    }
  }

  return cleaned
    .replace(/\s+/g, ' ')
    .replace(/,\s*,+/g, ', ')
    .replace(/^[,.;:\s]+/, '')
    .replace(/[.;,\s]+$/, '')
    .trim();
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
    let body;
    try {
      body = req.body;
    } catch {
      return sendJson(res, 400, { error: 'El cuerpo de la solicitud no es un JSON válido.' });
    }
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return sendJson(res, 400, { error: 'El cuerpo de la solicitud no es un JSON válido.' });
      }
    }

    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.texto !== 'string') {
      return sendJson(res, 400, { error: 'Debe enviar un objeto JSON con el campo "texto".' });
    }

    if (body.texto.length > MAX_INPUT_CHARS) {
      return sendJson(res, 413, {
        error: `El texto excede el límite permitido de ${MAX_INPUT_CHARS} caracteres.`
      });
    }

    let modo = 'narrativa';
    if (body.modo !== undefined) {
      if (typeof body.modo !== 'string') {
        return sendJson(res, 400, {
          error: 'Modo de formateo no válido. Utilice "narrativa" o "diagnostico".'
        });
      }
      const trimmedMode = body.modo.trim();
      if (!trimmedMode || !VALID_MODES.has(trimmedMode)) {
        return sendJson(res, 400, {
          error: 'Modo de formateo no válido. Utilice "narrativa" o "diagnostico".'
        });
      }
      modo = trimmedMode;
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
      system_instruction: modo === 'diagnostico' ? SYSTEM_PROMPT_DIAGNOSTICO : SYSTEM_PROMPT_NARRATIVA,
      store: false,
      generation_config: {
        temperature: modo === 'diagnostico' ? DIAGNOSTICO_TEMPERATURE : GEMINI_TEMPERATURE,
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
    const rawFormateado = extractInteractionText(data);
    const textoFormateado = modo === 'diagnostico'
      ? sanitizeDiagnosisOutput(rawFormateado)
      : rawFormateado;

    if (!textoFormateado) {
      return sendJson(res, 502, {
        error: 'No se recibió una redacción válida del modelo. Intente nuevamente.'
      });
    }

    return sendJson(res, 200, { textoFormateado });
  } catch (err) {
    console.error('Error en /api/formatear-nota:', err?.name || 'Error');
    return sendJson(res, 500, {
      error: 'Error interno al procesar la solicitud de redacción clínica.'
    });
  }
}
