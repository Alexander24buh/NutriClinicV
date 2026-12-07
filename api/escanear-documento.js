import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuración de función serverless en Vercel (compatible con techo de 4.5 MB de request body)
export const config = {
  maxDuration: 45
};

// Mismo modelo Gemini Flash configurado en /api/formatear-nota
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TEMPERATURE = 0.1;
const REQUEST_TIMEOUT_MS = 35000;
// 3 MB binarios -> ~4.0 MiB (~4.19 MB) en JSON+Base64, siempre bajo el techo de 4.5 MB de Vercel
const MAX_DECODED_BYTES = 3 * 1024 * 1024;
const MAX_BASE64_CHARS = Math.ceil((MAX_DECODED_BYTES / 3) * 4) + 128;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 12;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf'
]);

const ALLOWED_TYPES = new Set(['laboratorios', 'receta']);

// Campos bioquímicos exactos de Evaluación ABCD (SubB en src/App.jsx)
// Solo bilirrubinaDirecta y pcr admiten legítimamente valor 0; el resto debe ser > 0
const BIO_FIELD_SPECS = {
  glucosa: { label: 'Glucosa en ayunas', unit: 'mg/dL', max: 2000 },
  glucosaAzar: { label: 'Glucosa general sin ayunas', unit: 'mg/dL', max: 2000 },
  hba1c: { label: 'Hemoglobina glucosilada (HbA1c)', unit: '%', max: 25 },
  creatinina: { label: 'Creatinina sérica', unit: 'mg/dL', max: 40 },
  bun: { label: 'Nitrógeno ureico (BUN)', unit: 'mg/dL', max: 300 },
  urea: { label: 'Urea', unit: 'mg/dL', max: 600 },
  acidoUrico: { label: 'Ácido úrico', unit: 'mg/dL', max: 35 },
  bilirrubinaTotal: { label: 'Bilirrubina total', unit: 'mg/dL', max: 60 },
  bilirrubinaDirecta: { label: 'Bilirrubina directa', unit: 'mg/dL', max: 60, allowZero: true },
  tgo: { label: 'Transaminasa TGO / AST', unit: 'U/L', max: 20000 },
  tgp: { label: 'Transaminasa TGP / ALT', unit: 'U/L', max: 20000 },
  fosfatasaAlcalina: { label: 'Fosfatasa alcalina (FA)', unit: 'U/L', max: 5000 },
  ggt: { label: 'Gamma glutamil transferasa (GGT)', unit: 'U/L', max: 5000 },
  amilasa: { label: 'Amilasa en suero', unit: 'U/L', max: 10000 },
  lipasa: { label: 'Lipasa sérica', unit: 'U/L', max: 15000 },
  cpk: { label: 'Creatinfosfokinasa (CPK)', unit: 'U/L', max: 200000 },
  sodio: { label: 'Sodio', unit: 'mEq/L', max: 220 },
  potasio: { label: 'Potasio', unit: 'mEq/L', max: 15 },
  cloro: { label: 'Cloro', unit: 'mEq/L', max: 180 },
  calcio: { label: 'Calcio sérico', unit: 'mg/dL', max: 25 },
  fosforo: { label: 'Fósforo sérico', unit: 'mg/dL', max: 25 },
  magnesio: { label: 'Magnesio sérico', unit: 'mg/dL', max: 15 },
  colesterol: { label: 'Colesterol total', unit: 'mg/dL', max: 1500 },
  ldl: { label: 'Colesterol LDL', unit: 'mg/dL', max: 1200 },
  hdl: { label: 'Colesterol HDL', unit: 'mg/dL', max: 300 },
  tg: { label: 'Triglicéridos', unit: 'mg/dL', max: 10000 },
  albumina: { label: 'Albúmina sérica', unit: 'g/dL', max: 10 },
  pcr: { label: 'Proteína C Reactiva (PCR)', unit: 'mg/L', max: 1000, allowZero: true },
  hemoglobina: { label: 'Hemoglobina', unit: 'g/dL', max: 26 }
};

const BIO_KEYS = Object.keys(BIO_FIELD_SPECS);

// Rate limiter en memoria por IP (priorizando headers confiables de Vercel)
const rateBuckets = new Map();

function getClientIp(req) {
  const vercelFwd = req.headers['x-vercel-forwarded-for'];
  if (typeof vercelFwd === 'string' && vercelFwd.trim()) {
    return vercelFwd.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(req) {
  const ip = getClientIp(req);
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
  const host = req.headers['x-forwarded-host'] || req.headers['host'];
  const origin = req.headers['origin'];
  const referer = req.headers['referer'];
  const isProdVercel = process.env.VERCEL === '1';

  const checkUrlMatchesHost = (urlStr) => {
    if (!urlStr || !host) return false;
    try {
      return new URL(urlStr).host.toLowerCase() === String(host).toLowerCase();
    } catch {
      return false;
    }
  };

  if (origin) {
    return checkUrlMatchesHost(origin);
  }
  if (referer) {
    return checkUrlMatchesHost(referer);
  }
  // En producción Vercel, exigir Origin o Referer del mismo dominio en POST
  if (isProdVercel) {
    return false;
  }
  return true;
}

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

function sanitizeTextField(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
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

function matchesMagicBytes(buf, mimeType) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function buildLabSchema() {
  const valueEntrySchema = {
    type: 'object',
    properties: {
      valor: { type: ['number', 'null'] },
      unidad: { type: ['string', 'null'] }
    },
    required: ['valor', 'unidad'],
    additionalProperties: false
  };

  const valoresProps = {};
  for (const key of BIO_KEYS) {
    valoresProps[key] = valueEntrySchema;
  }

  return {
    type: 'object',
    properties: {
      documentoValido: { type: 'boolean' },
      motivoInvalido: { type: ['string', 'null'] },
      valores: {
        type: 'object',
        properties: valoresProps,
        required: BIO_KEYS,
        additionalProperties: false
      }
    },
    required: ['documentoValido', 'motivoInvalido', 'valores'],
    additionalProperties: false
  };
}

function buildRecipeSchema() {
  return {
    type: 'object',
    properties: {
      documentoValido: { type: 'boolean' },
      motivoInvalido: { type: ['string', 'null'] },
      medicamentos: {
        type: 'array',
        maxItems: 30,
        items: {
          type: 'object',
          properties: {
            nombre: { type: 'string' },
            dosis: { type: ['string', 'null'] },
            frecuencia: { type: ['string', 'null'] },
            via: { type: ['string', 'null'] }
          },
          required: ['nombre', 'dosis', 'frecuencia', 'via'],
          additionalProperties: false
        }
      }
    },
    required: ['documentoValido', 'motivoInvalido', 'medicamentos'],
    additionalProperties: false
  };
}

const LAB_SYSTEM_PROMPT = `Eres un extractor clínico de datos de laboratorio con visión artificial para Nutrición Clínica.
REGLAS ESTRICTAS DE PRIVACIDAD Y EXACTITUD:
1. IGNORA Y OMITE POR COMPLETO nombres de pacientes, apellidos, números de expediente, DUI, teléfonos, direcciones, fechas de nacimiento, firmas o cualquier dato personal identificable que aparezca en el encabezado o cuerpo del documento.
2. Extrae ÚNICAMENTE exámenes en sangre, suero o plasma. IGNORA por completo resultados de Examen General de Orina (EGO), orina de 24 horas, relación albúmina/creatinina urinaria o gases arteriales.
3. Extrae ÚNICAMENTE los valores bioquímicos numéricos del paciente y sus unidades tal como figuran en el documento para las 29 claves permitidas del esquema JSON:
   - glucosa (glucosa sérica en ayunas o glucosa estándar en sangre si no especifica postprandial/azar)
   - glucosaAzar (únicamente si indica explícitamente postprandial, al azar, casual o sin ayunas)
   - hba1c (HbA1c / Hemoglobina glucosilada)
   - creatinina (creatinina sérica)
   - bun (nitrógeno ureico / BUN; NO lo calcules a partir de urea)
   - urea (urea sérica; NO la calcules a partir de BUN)
   - acidoUrico (ácido úrico sérico)
   - bilirrubinaTotal (bilirrubina total)
   - bilirrubinaDirecta (bilirrubina directa / conjugada)
   - tgo (TGO / AST / aspartato aminotransferasa)
   - tgp (TGP / ALT / alanina aminotransferasa)
   - fosfatasaAlcalina (fosfatasa alcalina / ALP / FA)
   - ggt (gamma glutamil transferasa / GGT)
   - amilasa (amilasa sérica)
   - lipasa (lipasa sérica)
   - cpk (creatinfosfokinasa / CPK / CK total)
   - sodio (sodio sérico / Na)
   - potasio (potasio sérico / K)
   - cloro (cloro sérico / Cl)
   - calcio (calcio sérico total ÚNICAMENTE; NUNCA extraer calcio iónico/ionizado; si solo aparece calcio iónico, devolver null)
   - fosforo (fósforo sérico / fosfato)
   - magnesio (magnesio sérico)
   - colesterol (colesterol total)
   - ldl (colesterol LDL)
   - hdl (colesterol HDL)
   - tg (triglicéridos)
   - albumina (albúmina sérica)
   - pcr (Proteína C Reactiva / PCR cuantitativa; NO extraer resultados cualitativos como "positivo/negativo")
   - hemoglobina (hemoglobina / Hb en hemograma; NO confundir con HbA1c ni hematocrito)
4. Si un valor NO aparece en el documento, es cualitativo o es ilegible/borroso, devuelve {"valor": null, "unidad": null}. NUNCA inventes, estimes ni interpoles cifras.
5. Ignora rangos de referencia; extrae únicamente el RESULTADO del paciente.
6. Si la imagen está demasiado borrosa, cortada, oscura o NO corresponde a resultados de laboratorio clínico en sangre/suero/plasma, devuelve "documentoValido": false y explica brevemente en "motivoInvalido" en español, dejando todos los valores en null.`;

const RECIPE_SYSTEM_PROMPT = `Eres un extractor clínico de medicamentos y suplementos a partir de recetas médicas, hojas de indicaciones hospitalarias o listas farmacológicas.
REGLAS ESTRICTAS DE PRIVACIDAD Y EXACTITUD:
1. IGNORA Y OMITE POR COMPLETO nombres de pacientes, apellidos, números de expediente, DUI, direcciones, teléfonos, nombres de médicos o cualquier dato personal identificable.
2. Extrae un arreglo "medicamentos" con cada medicamento o suplemento nutricional indicado, con la estructura exacta:
   {"nombre": "principio activo o nombre comercial", "dosis": "...", "frecuencia": "...", "via": "..."}
3. Si dosis, frecuencia o vía no aparecen o son ilegibles, devuelve null en ese campo específico. NUNCA inventes dosis ni indicaciones que no figuren en el documento.
4. No incluyas diagnósticos, signos vitales, laboratorios ni cuidados de enfermería como medicamentos.
5. Si la imagen está borrosa, ilegible o NO contiene medicamentos ni indicaciones terapéuticas válidas, devuelve "documentoValido": false, explica brevemente en "motivoInvalido" en español y devuelve "medicamentos": [].`;

function normUnit(u) {
  return String(u || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/µ|μ/g, 'u');
}

function roundTo(val, decimals) {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

const isMgDl = (u) => u === 'mg/dl' || u === 'mg%' || u === 'mg/100ml';
const isGDl = (u) => u === 'g/dl' || u === 'g%' || u === 'gr/dl' || u === 'g/100ml' || u === 'gr/100ml';

// Normaliza unidades estándar hacia las unidades exactas de NutriClínica.
// Barrera clínica: si una unidad es incompatible/desconocida, NO autorrellena (valor: null) y la reporta aparte.
function normalizeLabEntry(key, rawEntry) {
  const spec = BIO_FIELD_SPECS[key];
  if (!spec || !rawEntry || typeof rawEntry !== 'object') {
    return { valor: null, unidad: null };
  }

  let val = rawEntry.valor;
  if (typeof val === 'string') {
    val = parseFloat(val.replace(',', '.'));
  }
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return { valor: null, unidad: null };
  }
  if (spec.allowZero ? val < 0 : val <= 0) {
    return { valor: null, unidad: null };
  }

  const rawUnit = sanitizeTextField(rawEntry.unidad, 24);
  const u = normUnit(rawUnit);
  const expectedUnit = spec.unit;
  let finalVal = val;
  let unidadConvertida = false;
  let unidadIncompatible = false;

  if (u) {
    if (key === 'pcr') {
      if (isMgDl(u)) {
        finalVal = roundTo(val * 10, 2);
        unidadConvertida = true;
      } else if (u !== 'mg/l' && u !== 'ug/ml') {
        unidadIncompatible = true;
      }
    } else if (key === 'albumina') {
      if (u === 'g/l') {
        finalVal = roundTo(val / 10, 2);
        unidadConvertida = true;
      } else if (!isGDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'hemoglobina') {
      if (u === 'g/l') {
        finalVal = roundTo(val / 10, 2);
        unidadConvertida = true;
      } else if (u === 'mmol/l') {
        finalVal = roundTo(val * 1.6114, 2);
        unidadConvertida = true;
      } else if (!isGDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'glucosa' || key === 'glucosaAzar') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 18.018, 1);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'creatinina') {
      if (u === 'umol/l') {
        finalVal = roundTo(val / 88.4, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'colesterol' || key === 'ldl' || key === 'hdl') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 38.67, 1);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'tg') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 88.57, 1);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'calcio') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 4.008, 2);
        unidadConvertida = true;
      } else if (u === 'meq/l') {
        finalVal = roundTo(val * 2.004, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'fosforo') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 3.097, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'magnesio') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 2.431, 2);
        unidadConvertida = true;
      } else if (u === 'meq/l') {
        finalVal = roundTo(val * 1.215, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'sodio' || key === 'potasio' || key === 'cloro') {
      // 1 mmol/L === 1 mEq/L para electrolitos monovalentes
      if (u !== 'meq/l' && u !== 'mmol/l') {
        unidadIncompatible = true;
      }
    } else if (key === 'hba1c') {
      if (u === 'mmol/mol') {
        // Ecuación maestra IFCC -> NGSP (%) dentro de rango fisiológico IFCC (15–250 mmol/mol)
        if (val >= 15 && val <= 250) {
          finalVal = roundTo(0.09148 * val + 2.152, 1);
          unidadConvertida = true;
        } else {
          return { valor: null, unidad: null };
        }
      } else if (u !== '%' && u !== 'porciento') {
        unidadIncompatible = true;
      }
    } else if (['tgo', 'tgp', 'fosfatasaAlcalina', 'ggt', 'amilasa', 'lipasa', 'cpk'].includes(key)) {
      if (u === 'ukat/l') {
        finalVal = roundTo(val * 60, 1);
        unidadConvertida = true;
      } else if (u !== 'u/l' && u !== 'ui/l' && u !== 'iu/l') {
        unidadIncompatible = true;
      }
    } else if (key === 'bun') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 2.801, 1);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'urea') {
      if (u === 'mmol/l') {
        finalVal = roundTo(val * 6.006, 1);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'acidoUrico') {
      if (u === 'umol/l') {
        finalVal = roundTo(val / 59.48, 2);
        unidadConvertida = true;
      } else if (u === 'mmol/l') {
        finalVal = roundTo(val * 16.811, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    } else if (key === 'bilirrubinaTotal' || key === 'bilirrubinaDirecta') {
      if (u === 'umol/l') {
        finalVal = roundTo(val / 17.1, 2);
        unidadConvertida = true;
      } else if (!isMgDl(u)) {
        unidadIncompatible = true;
      }
    }
  }

  // Nunca autorrellenar un campo si la unidad reportada no coincide ni tiene conversión verificada
  if (unidadIncompatible) {
    return {
      valor: null,
      unidad: null,
      omitidoPorUnidad: true,
      unidadOriginal: rawUnit
    };
  }

  // Redondeo fijo a máx 3 decimales para impedir notación científica (p. ej. 1e-7)
  finalVal = roundTo(finalVal, 3);

  // Guardia de plausibilidad fisiológica (incluyendo exclusión de 0 en los 27 parámetros que no lo admiten)
  if (!Number.isFinite(finalVal) || (spec.allowZero ? finalVal < 0 : finalVal <= 0) || finalVal > spec.max) {
    return { valor: null, unidad: null };
  }

  const out = {
    valor: finalVal,
    unidad: expectedUnit
  };
  if (rawUnit && unidadConvertida) {
    out.unidadOriginal = rawUnit;
    out.unidadConvertida = true;
  }
  return out;
}

function parseJsonSafe(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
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
      error: 'Demasiados escaneos seguidos. Espere un momento antes de intentar de nuevo.'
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

    if (!body || typeof body !== 'object') {
      return sendJson(res, 400, { error: 'Solicitud inválida.' });
    }

    const tipo = typeof body.tipo === 'string' ? body.tipo.trim() : '';
    if (!ALLOWED_TYPES.has(tipo)) {
      return sendJson(res, 400, { error: 'El campo "tipo" debe ser "laboratorios" o "receta".' });
    }

    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return sendJson(res, 400, {
        error: 'Formato no soportado. Envíe una imagen (JPG, PNG, WEBP) o un documento PDF.'
      });
    }

    if (typeof body.archivoBase64 !== 'string' || !body.archivoBase64.trim()) {
      return sendJson(res, 400, { error: 'Debe adjuntar un archivo válido en Base64.' });
    }

    // Validar tamaño antes de aplicar regex o reemplazar espacios para evitar sobrecarga de CPU/memoria
    if (body.archivoBase64.length > MAX_BASE64_CHARS + 512) {
      return sendJson(res, 413, {
        error: 'El archivo supera el límite máximo permitido de 3 MB para envío seguro.'
      });
    }

    const rawB64 = body.archivoBase64.trim().replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    if (!rawB64 || rawB64.length > MAX_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(rawB64)) {
      return sendJson(res, 400, { error: 'El archivo codificado en Base64 no es válido.' });
    }

    const padding = rawB64.endsWith('==') ? 2 : rawB64.endsWith('=') ? 1 : 0;
    const estimatedBytes = Math.floor((rawB64.length * 3) / 4) - padding;
    if (estimatedBytes <= 0 || estimatedBytes > MAX_DECODED_BYTES) {
      return sendJson(res, 413, {
        error: 'El archivo supera el límite máximo permitido de 3 MB para envío seguro.'
      });
    }

    const decodedBuf = Buffer.from(rawB64, 'base64');
    if (decodedBuf.length === 0 || decodedBuf.length > MAX_DECODED_BYTES) {
      return sendJson(res, 413, {
        error: 'El archivo supera el límite máximo permitido de 3 MB para envío seguro.'
      });
    }

    if (!matchesMagicBytes(decodedBuf, mimeType)) {
      return sendJson(res, 400, {
        error: 'El contenido del archivo no coincide con el formato declarado (imagen o PDF).'
      });
    }

    // Solo variables privadas de servidor (jamás leer claves VITE_* públicas)
    const geminiApiKey = getEnv('GEMINI_API_KEY') || getEnv('GOOGLE_API_KEY');
    if (!geminiApiKey) {
      console.error('Falta GEMINI_API_KEY en /api/escanear-documento.');
      return sendJson(res, 500, {
        error: 'El servicio de escáner clínico no está configurado en el servidor (falta GEMINI_API_KEY).'
      });
    }

    const model = getEnv('GEMINI_MODEL', DEFAULT_GEMINI_MODEL) || DEFAULT_GEMINI_MODEL;
    const endpoint = 'https://generativelanguage.googleapis.com/v1/interactions';

    const mediaBlock =
      mimeType === 'application/pdf'
        ? { type: 'document', data: rawB64, mime_type: 'application/pdf' }
        : { type: 'image', data: rawB64, mime_type: mimeType };

    const userPrompt =
      tipo === 'laboratorios'
        ? 'Analiza este documento de laboratorio clínico en sangre/suero/plasma y extrae únicamente los valores bioquímicos numéricos y unidades del paciente según el esquema JSON. Omite por completo cualquier dato personal y resultados de orina.'
        : 'Analiza esta receta o hoja de indicaciones médicas y extrae únicamente el listado de medicamentos y suplementos indicados (nombre, dosis, frecuencia y vía) según el esquema JSON. Omite por completo cualquier dato personal.';

    const payload = {
      model,
      input: [
        mediaBlock,
        { type: 'text', text: userPrompt }
      ],
      system_instruction: tipo === 'laboratorios' ? LAB_SYSTEM_PROMPT : RECIPE_SYSTEM_PROMPT,
      store: false,
      generation_config: {
        temperature: GEMINI_TEMPERATURE,
        max_output_tokens: 2048
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: tipo === 'laboratorios' ? buildLabSchema() : buildRecipeSchema()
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
          error: 'Tiempo de espera agotado al analizar el documento. Intente con una foto más nítida o liviana.'
        });
      }
      return sendJson(res, 502, {
        error: 'No se pudo conectar con el servicio de análisis de documentos.'
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!geminiRes.ok) {
      console.error('Gemini /api/escanear-documento error HTTP:', geminiRes.status);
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
      if (geminiRes.status === 413) {
        return sendJson(res, 413, {
          error: 'El documento excede el tamaño aceptado por el servicio de análisis.'
        });
      }
      return sendJson(res, 502, {
        error: `El servicio de escáner devolvió un error (${geminiRes.status}).`
      });
    }

    const data = await geminiRes.json().catch(() => null);
    const rawText = extractInteractionText(data);
    const parsed = parseJsonSafe(rawText);

    if (!parsed || typeof parsed !== 'object') {
      console.error('Gemini /api/escanear-documento respuesta no estructurada; status:', data?.status || 'unknown');
      return sendJson(res, 502, {
        error: 'No se pudo interpretar la respuesta del análisis. Intente con una imagen más clara.'
      });
    }

    if (tipo === 'laboratorios') {
      const rawValores = parsed.valores && typeof parsed.valores === 'object' ? parsed.valores : {};
      const valores = {};
      const omitidosPorUnidad = [];
      let detectados = 0;

      for (const key of BIO_KEYS) {
        const norm = normalizeLabEntry(key, rawValores[key]);
        if (norm.omitidoPorUnidad) {
          omitidosPorUnidad.push({
            key,
            label: BIO_FIELD_SPECS[key].label,
            unidadOriginal: norm.unidadOriginal,
            unidadEsperada: BIO_FIELD_SPECS[key].unit
          });
          valores[key] = { valor: null, unidad: null };
        } else {
          valores[key] = norm;
          if (norm.valor !== null) detectados++;
        }
      }

      const documentoValido = Boolean(parsed.documentoValido) && (detectados > 0 || omitidosPorUnidad.length > 0);
      const cleanMotivo = sanitizeTextField(parsed.motivoInvalido, 240);
      const motivoInvalido = !documentoValido
        ? (cleanMotivo ||
            'No se detectaron valores bioquímicos legibles compatibles con el formulario. Verifique que la foto sea nítida y corresponda a exámenes de laboratorio en sangre.')
        : null;

      return sendJson(res, 200, {
        tipo: 'laboratorios',
        documentoValido,
        motivoInvalido,
        detectados,
        omitidosPorUnidad,
        valores
      });
    }

    // tipo === 'receta'
    const rawMeds = Array.isArray(parsed.medicamentos) ? parsed.medicamentos : [];
    const medicamentos = rawMeds
      .slice(0, 30)
      .map(item => {
        if (!item || typeof item !== 'object') return null;
        const nombre = sanitizeTextField(item.nombre, 120);
        if (!nombre) return null;
        const cleanOpt = (v, maxLen) => {
          const s = sanitizeTextField(v, maxLen);
          return s || null;
        };
        return {
          nombre,
          dosis: cleanOpt(item.dosis, 80),
          frecuencia: cleanOpt(item.frecuencia, 120),
          via: cleanOpt(item.via, 40)
        };
      })
      .filter(Boolean);

    const documentoValido = Boolean(parsed.documentoValido) && medicamentos.length > 0;
    const cleanMotivo = sanitizeTextField(parsed.motivoInvalido, 240);
    const motivoInvalido = !documentoValido
      ? (cleanMotivo ||
          'No se identificaron medicamentos ni suplementos legibles en el documento. Verifique que la imagen sea clara y corresponda a una receta o indicaciones médicas.')
      : null;

    return sendJson(res, 200, {
      tipo: 'receta',
      documentoValido,
      motivoInvalido,
      detectados: medicamentos.length,
      medicamentos
    });
  } catch (err) {
    console.error('Error interno en /api/escanear-documento:', err?.name || 'Error');
    return sendJson(res, 500, {
      error: 'Error interno al analizar el documento. Intente nuevamente.'
    });
  }
}
