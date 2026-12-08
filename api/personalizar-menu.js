import {
  createSupabaseAdminClient,
  getServerEnv as getEnv,
  isSameOriginAllowed,
  requireAuthenticatedUser,
} from './_auth.js';

// Configuración de función serverless en Vercel (permite timeout de 20s + fallback sin cortar antes del rollback)
export const config = {
  maxDuration: 30,
};

const MAX_CUSTOM_INSTRUCTIONS_CHARS = 1500;
const MAX_TEXT_FIELD_CHARS = 400;
const REQUEST_TIMEOUT_MS = 20000;

function sendJson(res, statusCode, data) {
  res.setHeader('Cache-Control', 'no-store');
  if (typeof res.status === 'function') {
    return res.status(statusCode).json(data);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function sanitizeText(val, maxLen = MAX_TEXT_FIELD_CHARS) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function toSafeNumber(val, fallback = 0, max = 100000) {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(n, max);
}

/**
 * Reversión segura de cuota IA.
 * Nota: PostgrestBuilder implementa .then() pero NO .catch(); usar siempre try/catch + { error }.
 */
async function safeRevertQuota(adminClient, userId, periodo) {
  if (!adminClient || !userId || !periodo) return;
  try {
    const { error } = await adminClient.rpc('revertir_consumo_uso_ia', {
      p_user_id: userId,
      p_periodo: periodo,
    });
    if (error) {
      console.error('Error revirtiendo cuota IA en Supabase:', error.message);
    }
  } catch (err) {
    console.error('Excepción revirtiendo cuota IA en Supabase:', err?.message || err);
  }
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

  let adminClient = null;
  let userId = null;
  let periodo = null;
  let usoRegistrado = false;

  try {
    // 1. Validar usuario autenticado directamente desde el JWT de Supabase (nunca desde req.body)
    const auth = await requireAuthenticatedUser(req);
    if (!auth.ok) {
      return sendJson(res, auth.status, { error: auth.error });
    }

    userId = auth.user.id;
    periodo = new Date().toISOString().slice(0, 7); // 'YYYY-MM'

    // 2. Parsear y validar req.body ANTES de consumir cuota de IA
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return sendJson(res, 400, { error: 'El cuerpo de la solicitud no es un JSON válido.' });
      }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, { error: 'Solicitud inválida.' });
    }

    const {
      patient = {},
      computed = {},
      exchanges = {},
      mealTime = '',
      rissData = null,
      customInstructions = '',
    } = body;

    if (typeof customInstructions === 'string' && customInstructions.length > MAX_CUSTOM_INSTRUCTIONS_CHARS) {
      return sendJson(res, 400, {
        error: `Las instrucciones personalizadas exceden el límite de ${MAX_CUSTOM_INSTRUCTIONS_CHARS} caracteres.`,
      });
    }

    // 3. Verificar configuración privada de servidor ANTES de consumir cuota
    const geminiApiKey = getEnv('GEMINI_API_KEY') || getEnv('GOOGLE_API_KEY');
    if (!geminiApiKey) {
      console.error('Falta GEMINI_API_KEY en /api/personalizar-menu.');
      return sendJson(res, 500, {
        error: 'El servicio de personalización con IA no está configurado en el servidor (falta GEMINI_API_KEY).',
      });
    }

    adminClient = createSupabaseAdminClient();
    if (!adminClient) {
      console.error('Falta SUPABASE_SERVICE_ROLE_KEY en /api/personalizar-menu.');
      return sendJson(res, 500, {
        error: 'El servicio de cuotas de IA no está configurado en el servidor (falta SUPABASE_SERVICE_ROLE_KEY).',
      });
    }

    // 4. Consumo atómico de cuota mediante RPC en Supabase (anti-condición de carrera)
    const { data: rpcData, error: rpcErr } = await adminClient.rpc('verificar_y_consumir_uso_ia', {
      p_user_id: userId,
      p_periodo: periodo,
      p_limite_defecto: 20,
    });

    if (rpcErr || !rpcData) {
      console.error('Error ejecutando RPC verificar_y_consumir_uso_ia:', rpcErr?.message || 'sin datos');
      return sendJson(res, 503, {
        error: 'No se pudo verificar tu cuota mensual de IA. Asegúrate de haber ejecutado la migración SQL en Supabase.',
      });
    }

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    if (!row?.permitido) {
      return sendJson(res, 429, {
        error: row?.mensaje || 'Has alcanzado tu límite mensual de personalizaciones con IA.',
        usos_actuales: row?.usos_actuales ?? 20,
        limite_mensual: row?.limite_mensual ?? 20,
        usos_restantes: 0,
        periodo,
      });
    }

    usoRegistrado = true;
    const usosActuales = row.usos_actuales;
    const limite = row.limite_mensual;
    const usosRestantes = row.usos_restantes;

    // 5. Construir prompt clínico ANONIMIZADO (sin nombre, expediente ni PII del paciente)
    const safeAge = sanitizeText(String(patient?.age ?? patient?.edad ?? 'Adulto'), 40) || 'Adulto';
    const rawSex = String(patient?.sex ?? patient?.sexo ?? '').trim().toLowerCase();
    const safeSex = rawSex === 'm' ? 'Masculino' : rawSex === 'f' ? 'Femenino' : 'No especificado';
    const safeDiagnoses = sanitizeText(patient?.diagnoses ?? patient?.dx ?? '', 500) || 'Ninguno especificado';
    const safeAllergies = sanitizeText(patient?.allergies ?? patient?.alergias ?? '', 300) || 'Ninguna';
    const rawMeds = Array.isArray(patient?.medications) ? patient.medications : [];
    const safeMeds = rawMeds
      .slice(0, 25)
      .map(m => sanitizeText(typeof m === 'string' ? m : m?.nombre, 80))
      .filter(Boolean)
      .join(', ') || 'Ninguno';

    const safeRissName = sanitizeText(rissData?.nombre ?? rissData?.name ?? '', 180) || 'Dieta General / Normal';
    const safeMealTime = sanitizeText(mealTime, 80);
    const safeCustom = sanitizeText(customInstructions, MAX_CUSTOM_INSTRUCTIONS_CHARS) ||
      'Priorizar ingredientes típicos salvadoreños accesibles y de temporada, respetando estrictamente las porciones y las restricciones médicas.';

    const vct = Math.round(toSafeNumber(computed?.vct ?? computed?.get, 2000, 10000));
    const choG = Math.round(toSafeNumber(computed?.choG ?? computed?.cG, 250, 2000));
    const chonG = Math.round(toSafeNumber(computed?.chonG ?? computed?.pG, 75, 1000));
    const coohG = Math.round(toSafeNumber(computed?.coohG ?? computed?.lG, 55, 1000));

    const ex = exchanges && typeof exchanges === 'object' ? exchanges : {};
    const sumEx = (v) => {
      if (Array.isArray(v)) return v.reduce((acc, item) => acc + toSafeNumber(item, 0, 50), 0);
      return toSafeNumber(v, 0, 50);
    };

    const prompt = `Actúa como un Nutricionista Clínico salvadoreño experto en el Proceso de Atención Nutricional (PAN) y en los Lineamientos Técnicos para la Prescripción de Dietas Hospitalarias (RIISS).

Personaliza una propuesta de menú salvadoreño para el siguiente perfil clínico (anonimizado):
- Edad: ${safeAge} años, Sexo: ${safeSex}.
- Diagnósticos médicos: ${safeDiagnoses}.
- Prescripción dietética / RIISS: ${safeRissName}.
- Alergias o intolerancias: ${safeAllergies}.
- Medicamentos actuales: ${safeMeds}.
- Requerimientos diarios meta: ${vct} kcal (CHO: ${choG}g, Prot: ${chonG}g, Lípidos: ${coohG}g).
${safeMealTime ? `- Tiempo de comida específico a personalizar: ${safeMealTime}` : '- Planificar tiempos de comida del día (Desayuno, Refrigerio Matutino, Almuerzo, Refrigerio Vespertino, Cena).'}

Intercambios de alimentos asignados para esta preparación:
- Cereales/Almidones: ${sumEx(ex.almidones ?? ex.cer)} porciones
- Leguminosas: ${sumEx(ex.leguminosas ?? ex.leg)} porciones
- Carnes/Sustitutos: ${sumEx(ex.carnes ?? ex.car)} porciones
- Verduras: ${sumEx(ex.vegetales ?? ex.ver)} porciones
- Frutas: ${sumEx(ex.frutas ?? ex.fru)} porciones
- Lácteos: ${sumEx(ex.lacteos ?? ex.lac)} porciones
- Grasas: ${sumEx(ex.grasas ?? ex.gra)} porciones
- Azúcares: ${sumEx(ex.azucares ?? ex.azu)} porciones

Instrucciones adicionales del profesional:
${safeCustom}

REGLAS ESTRICTAS DE RESPUESTA:
1. No utilices decimales en las porciones (ejemplo: NO pongas 0.75 tazas, utiliza números enteros prácticos: 1 taza, 2 tortillas, 3 onzas, 1 unidad).
2. Nombra los platillos con su denominación tradicional salvadoreña (ej: casamiento, sopa de res desgrasada, chilaquilas con quesillo bajo en grasa, salpicón magro, plátano sancochado, frijoles volteados o parados).
3. Entrega una redacción clara, apetitosa y profesional lista para entregar al paciente, con la preparación culinaria sugerida y medidas caseras exactas.`;

    // 6. Llamada a Google Gemini API con control de timeout (20 segundos) y API key solo en header
    const geminiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    const geminiPayload = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 2048,
      },
    };

    let geminiRes;
    const abortCtrl = new AbortController();
    const timeoutTimer = setTimeout(() => abortCtrl.abort(), REQUEST_TIMEOUT_MS);

    try {
      geminiRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey,
        },
        body: JSON.stringify(geminiPayload),
        signal: abortCtrl.signal,
      });

      if (!geminiRes.ok && (geminiRes.status === 404 || geminiRes.status === 400)) {
        const fallbackUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';
        const fallbackRes = await fetch(fallbackUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': geminiApiKey,
          },
          body: JSON.stringify(geminiPayload),
          signal: abortCtrl.signal,
        });
        if (fallbackRes.ok) {
          geminiRes = fallbackRes;
        }
      }
    } catch (fetchErr) {
      if (usoRegistrado) {
        await safeRevertQuota(adminClient, userId, periodo);
        usoRegistrado = false;
      }
      const isTimeout = fetchErr?.name === 'AbortError';
      return sendJson(res, 504, {
        error: isTimeout
          ? 'Tiempo de espera agotado al conectar con la IA de Gemini (20s). No se consumió crédito.'
          : 'Error de red conectando con Gemini API. No se consumió crédito.',
      });
    } finally {
      clearTimeout(timeoutTimer);
    }

    if (!geminiRes.ok) {
      if (usoRegistrado) {
        await safeRevertQuota(adminClient, userId, periodo);
        usoRegistrado = false;
      }
      const errText = await geminiRes.text().catch(() => '');
      console.error('Error desde Gemini API:', geminiRes.status, errText.slice(0, 400));
      return sendJson(res, 502, {
        error: `Error al conectar con el servicio de IA de Gemini (${geminiRes.status}). No se consumió crédito de tu cuenta.`,
      });
    }

    const geminiData = await geminiRes.json().catch(() => null);
    const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';

    if (!generatedText) {
      if (usoRegistrado) {
        await safeRevertQuota(adminClient, userId, periodo);
        usoRegistrado = false;
      }
      return sendJson(res, 502, {
        error: 'La IA no devolvió contenido para esta solicitud. No se consumió crédito.',
      });
    }

    return sendJson(res, 200, {
      success: true,
      menuPersonalizado: generatedText,
      usos_actuales: usosActuales,
      limite_mensual: limite,
      usos_restantes: usosRestantes,
      periodo,
    });
  } catch (err) {
    if (usoRegistrado) {
      await safeRevertQuota(adminClient, userId, periodo);
    }
    console.error('Error general en /api/personalizar-menu:', err?.message || err);
    return sendJson(res, 500, {
      error: 'Error interno del servidor procesando la personalización con IA.',
    });
  }
}
