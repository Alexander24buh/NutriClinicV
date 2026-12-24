/**
 * Perfil Completo de Hemograma (Biometría Hemática) — Formato SIS (MINSAL El Salvador)
 * Contiene los 35 parámetros exactos en 4 subsecciones, evaluación automática de rangos,
 * cálculo del Recuento Total de Linfocitos (RTL / TLC) y clasificación morfológica orientativa de anemia.
 */

export const HEMOGRAMA_SECTIONS = [
  {
    id: 'linea_roja',
    code: 'A',
    label: 'A. Línea Roja',
    shortLabel: 'Línea Roja',
    collapsible: false,
    defaultOpen: true,
    description: 'Serie eritrocitaria e índices hematimétricos.'
  },
  {
    id: 'linea_blanca',
    code: 'B',
    label: 'B. Línea Blanca',
    shortLabel: 'Línea Blanca',
    collapsible: false,
    defaultOpen: true,
    description: 'Leucocitos totales y fórmula diferencial automatizada (% y #).'
  },
  {
    id: 'formula_manual',
    code: 'C',
    label: 'C. Fórmula Manual',
    shortLabel: 'Fórmula Manual',
    collapsible: true,
    defaultOpen: false,
    description: 'Recuento diferencial manual en frotis de sangre periférica (opcional).'
  },
  {
    id: 'linea_plaquetaria',
    code: 'D',
    label: 'D. Línea Plaquetaria',
    shortLabel: 'Línea Plaquetaria',
    collapsible: false,
    defaultOpen: true,
    description: 'Recuento y volumen plaquetario medio.'
  }
];

export const HEMOGRAMA_PARAMS = [
  // A. Línea Roja (9 parámetros)
  { k: 'globulosRojos', section: 'linea_roja', n: 'Glóbulos Rojos', s: 'glóbulos rojos (GR/RBC)', u: '10e⁶/uL', ref: '4.1 - 5.7', min: 4.1, max: 5.7 },
  { k: 'hemoglobina', section: 'linea_roja', n: 'Hemoglobina', s: 'hemoglobina (Hb)', u: 'g/dL', ref: '12 - 16', min: 12, max: 16 },
  { k: 'hematocrito', section: 'linea_roja', n: 'Hematocrito', s: 'hematocrito (Hto/Hct)', u: '%', ref: '36 - 48', min: 36, max: 48 },
  { k: 'mcv', section: 'linea_roja', n: 'MCV', s: 'MCV (VCM)', u: 'fL', ref: '80 - 100', min: 80, max: 100 },
  { k: 'mch', section: 'linea_roja', n: 'MCH', s: 'MCH (HCM)', u: 'pg', ref: '28 - 32', min: 28, max: 32 },
  { k: 'mchc', section: 'linea_roja', n: 'MCHC', s: 'MCHC (CHCM)', u: 'g/dL', ref: '33 - 36', min: 33, max: 36 },
  { k: 'rdwSd', section: 'linea_roja', n: 'RDW-SD', s: 'RDW-SD', u: 'fL', ref: '35.1 - 46.3', min: 35.1, max: 46.3 },
  { k: 'rdwCv', section: 'linea_roja', n: 'RDW-CV', s: 'RDW-CV', u: '%', ref: '11.5 - 14.5', min: 11.5, max: 14.5 },
  { k: 'eritroblastosPct', section: 'linea_roja', n: 'Eritroblastos %', s: 'eritroblastos %', u: '%', ref: '-', min: null, max: null },

  // B. Línea Blanca (13 parámetros)
  { k: 'globulosBlancos', section: 'linea_blanca', n: 'Glóbulos Blancos', s: 'glóbulos blancos (GB/WBC)', u: '10e³/uL', ref: '5 - 10', min: 5, max: 10 },
  { k: 'neutrofilosSegPct', section: 'linea_blanca', n: 'Neutrófilos Segmentados %', s: 'neutrófilos segmentados %', u: '%', ref: '55 - 65', min: 55, max: 65 },
  { k: 'linfocitosPct', section: 'linea_blanca', n: 'Linfocitos %', s: 'linfocitos %', u: '%', ref: '20 - 40', min: 20, max: 40 },
  { k: 'monocitosPct', section: 'linea_blanca', n: 'Monocitos %', s: 'monocitos %', u: '%', ref: '2 - 8', min: 2, max: 8 },
  { k: 'eosinofilosPct', section: 'linea_blanca', n: 'Eosinófilos %', s: 'eosinófilos %', u: '%', ref: '0 - 6', min: 0, max: 6 },
  { k: 'basofilosPct', section: 'linea_blanca', n: 'Basófilos %', s: 'basófilos %', u: '%', ref: '0 - 2', min: 0, max: 2 },
  { k: 'neutrofilosSegAbs', section: 'linea_blanca', n: 'Neutrófilos Segmentados #', s: 'neutrófilos segmentados #', u: '10e³/uL', ref: '1.8 - 7', min: 1.8, max: 7 },
  { k: 'linfocitosAbs', section: 'linea_blanca', n: 'Linfocitos #', s: 'linfocitos #', u: '10e³/uL', ref: '1 - 4.8', min: 1, max: 4.8 },
  { k: 'monocitosAbs', section: 'linea_blanca', n: 'Monocitos #', s: 'monocitos #', u: '10e³/uL', ref: '0 - 0.8', min: 0, max: 0.8 },
  { k: 'eosinofilosAbs', section: 'linea_blanca', n: 'Eosinófilos #', s: 'eosinófilos #', u: '10e³/uL', ref: '0 - 0.4', min: 0, max: 0.4 },
  { k: 'basofilosAbs', section: 'linea_blanca', n: 'Basófilos #', s: 'basófilos #', u: '10e³/uL', ref: '0 - 0.2', min: 0, max: 0.2 },
  { k: 'igPct', section: 'linea_blanca', n: 'IG %', s: 'granulocitos inmaduros IG %', u: '%', ref: '0.5 - 1.5', min: 0.5, max: 1.5 },
  { k: 'igAbs', section: 'linea_blanca', n: 'IG #', s: 'granulocitos inmaduros IG #', u: '10e³/uL', ref: '0 - 0.3', min: 0, max: 0.3 },

  // C. Fórmula Manual (11 parámetros, todos % y rango '-')
  { k: 'manualNeutrofilosPct', section: 'formula_manual', n: 'Neutrófilos %', s: 'neutrófilos % (fórmula manual)', u: '%', ref: '-', min: null, max: null },
  { k: 'manualLinfocitosPct', section: 'formula_manual', n: 'Linfocitos %', s: 'linfocitos % (fórmula manual)', u: '%', ref: '-', min: null, max: null },
  { k: 'manualMonocitosPct', section: 'formula_manual', n: 'Monocitos %', s: 'monocitos % (fórmula manual)', u: '%', ref: '-', min: null, max: null },
  { k: 'manualEosinofilosPct', section: 'formula_manual', n: 'Eosinófilos %', s: 'eosinófilos % (fórmula manual)', u: '%', ref: '-', min: null, max: null },
  { k: 'manualBasofilosPct', section: 'formula_manual', n: 'Basófilos %', s: 'basófilos % (fórmula manual)', u: '%', ref: '-', min: null, max: null },
  { k: 'manualNeutrofilosBandaPct', section: 'formula_manual', n: 'Neutrófilos en Banda %', s: 'neutrófilos en banda %', u: '%', ref: '-', min: null, max: null },
  { k: 'manualMetamielocitosPct', section: 'formula_manual', n: 'Metamielocitos %', s: 'metamielocitos %', u: '%', ref: '-', min: null, max: null },
  { k: 'manualMielocitosPct', section: 'formula_manual', n: 'Mielocitos %', s: 'mielocitos %', u: '%', ref: '-', min: null, max: null },
  { k: 'manualPromielocitosPct', section: 'formula_manual', n: 'Promielocitos %', s: 'promielocitos %', u: '%', ref: '-', min: null, max: null },
  { k: 'manualBlastosPct', section: 'formula_manual', n: 'Blastos %', s: 'blastos %', u: '%', ref: '-', min: null, max: null },
  { k: 'manualLinfocitosAtipicosPct', section: 'formula_manual', n: 'Linfocitos Atípicos %', s: 'linfocitos atípicos %', u: '%', ref: '-', min: null, max: null },

  // D. Línea Plaquetaria (2 parámetros)
  { k: 'plaquetas', section: 'linea_plaquetaria', n: 'Plaquetas', s: 'plaquetas (PLT)', u: '10e³/uL', ref: '150 - 400', min: 150, max: 400 },
  { k: 'vpm', section: 'linea_plaquetaria', n: 'VPM', s: 'VPM (MPV)', u: 'fL', ref: '8.4 - 12.4', min: 8.4, max: 12.4 }
];

export const HEMOGRAMA_DEFAULT_STATE = Object.freeze(
  HEMOGRAMA_PARAMS.reduce((acc, p) => {
    acc[p.k] = '';
    return acc;
  }, {})
);

export const HEMOGRAMA_PARAM_KEYS = Object.freeze(HEMOGRAMA_PARAMS.map(p => p.k));

// Formas inmaduras/patológicas sin rango numérico fijo que son relevantes en PES si > 0
export const HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS = new Set([
  'eritroblastosPct',
  'manualNeutrofilosBandaPct',
  'manualMetamielocitosPct',
  'manualMielocitosPct',
  'manualPromielocitosPct',
  'manualBlastosPct',
  'manualLinfocitosAtipicosPct'
]);

const STRICT_DECIMAL_RE = /^\d+(?:\.\d+)?$/;
const PARTIAL_DECIMAL_RE = /^\d*(?:\.\d*)?$/;

/**
 * Normaliza superíndices Unicode de unidades del hemograma para exportación segura en Word (.docx),
 * PDF (jsPDF Helvetica/WinAnsi) y texto plano hospitalario.
 */
export function formatHemogramaUnitAscii(u) {
  return String(u || '')
    .replace(/⁶/g, '^6')
    .replace(/³/g, '^3');
}

/**
 * Parsea de forma estricta un número decimal no negativo desde number o string.
 * Rechaza objetos, arrays, booleanos, NaN, infinitos, negativos, notación hexadecimal o texto inválido.
 */
export function parseHemogramaNum(v) {
  if (typeof v === 'number') {
    return Number.isFinite(v) && v >= 0 ? v : null;
  }
  if (typeof v !== 'string') return null;
  const cleaned = v.trim().replace(',', '.');
  if (!cleaned || !STRICT_DECIMAL_RE.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Sanitiza un valor crudo para persistencia segura en JSONB / localStorage e inputs numéricos.
 * Preserva decimales en curso de escritura (ej. "12.") y descarta cualquier tipo o cadena corrupta.
 */
function sanitizeHemogramaRawValue(v) {
  if (typeof v === 'number') {
    return Number.isFinite(v) && v >= 0 ? String(v) : '';
  }
  if (typeof v !== 'string') return '';
  const cleaned = v.trim().replace(',', '.');
  if (!cleaned) return '';
  if (!PARTIAL_DECIMAL_RE.test(cleaned)) return '';
  if (cleaned === '.') return '';
  return cleaned;
}

/**
 * Evalúa el estado automático de un parámetro del hemograma según su rango SIS (MINSAL).
 * Retorna null si el valor está vacío o el parámetro no tiene rango fijo ('-').
 */
export function evaluateHemogramaParam(param, rawValue) {
  if (!param) return null;
  const v = parseHemogramaNum(rawValue);
  if (v === null) return null;
  if (param.min === null || param.max === null) return null;
  if (v < param.min) return { level: 'low', label: 'Bajo', dir: '↓' };
  if (v > param.max) return { level: 'warn', label: 'Alto', dir: '↑' };
  return { level: 'ok', label: 'Normal', dir: '✓' };
}

/**
 * Calcula el Recuento Total de Linfocitos (RTL / TLC) en células/mm³ y clasifica
 * el estado inmunológico nutricional:
 * - Prioridad 1: Linfocitos # × 1,000
 * - Prioridad 2: (Glóbulos Blancos × Linfocitos %) × 10 (con Linfocitos % <= 100)
 * - Prioridad 3: (Glóbulos Blancos × Linfocitos % de Fórmula Manual) × 10 (con % <= 100)
 *
 * Puntos de corte:
 * - >= 1,500 células/mm³: Normal
 * - 1,200 – 1,499 células/mm³: Depleción leve
 * - 800 – 1,199 células/mm³: Depleción moderada
 * - < 800 células/mm³: Depleción severa
 */
export function calculateRTL(hemograma = {}) {
  const safe = hemograma && typeof hemograma === 'object' && !Array.isArray(hemograma) ? hemograma : {};
  const linfAbs = parseHemogramaNum(safe.linfocitosAbs);
  const wbc = parseHemogramaNum(safe.globulosBlancos);
  const linfPct = parseHemogramaNum(safe.linfocitosPct);
  const manualLinfPct = parseHemogramaNum(safe.manualLinfocitosPct);

  let rawValue = null;
  let source = null;
  let sourceLabel = '';

  if (linfAbs !== null) {
    rawValue = linfAbs * 1000;
    source = 'abs';
    sourceLabel = 'Linfocitos # × 1,000';
  } else if (wbc !== null && linfPct !== null && linfPct <= 100) {
    rawValue = wbc * linfPct * 10;
    source = 'pct';
    sourceLabel = '(Glóbulos Blancos × Linfocitos %) × 10';
  } else if (wbc !== null && manualLinfPct !== null && manualLinfPct <= 100) {
    rawValue = wbc * manualLinfPct * 10;
    source = 'manual_pct';
    sourceLabel = '(Glóbulos Blancos × Linfocitos % manual) × 10';
  }

  if (rawValue === null || !Number.isFinite(rawValue)) return null;

  const value = Math.round(rawValue);
  let level = 'ok';
  let label = 'Normal';
  let range = '≥ 1,500 células/mm³';
  let isDepleted = false;
  let dir = '✓';

  if (value < 800) {
    level = 'crit';
    label = 'Depleción severa';
    range = '< 800 células/mm³';
    isDepleted = true;
    dir = '↓';
  } else if (value < 1200) {
    level = 'warn';
    label = 'Depleción moderada';
    range = '800 – 1,199 células/mm³';
    isDepleted = true;
    dir = '↓';
  } else if (value < 1500) {
    level = 'warn';
    label = 'Depleción leve';
    range = '1,200 – 1,499 células/mm³';
    isDepleted = true;
    dir = '↓';
  }

  return {
    value,
    unit: 'células/mm³',
    source,
    sourceLabel,
    level,
    label,
    dir,
    range,
    isDepleted,
    flag: { level, label, dir },
    clinicalNote: 'Marcador inmunológico complementario. Las guías actuales (ASPEN, ESPEN, AND) no lo recomiendan para diagnosticar desnutrición, ya que se altera por infección, inflamación, estrés agudo o uso de corticoides.'
  };
}

/**
 * Clasificación morfológica orientativa de anemia cuando Hemoglobina < 12 g/dL (límite inferior SIS).
 * Combina MCV (< 80 microcítica, 80–100 normocítica, > 100 macrocítica)
 * y MCHC (< 33 hipocrómica, 33–36 normocrómica).
 */
export function evaluateAnemiaMorphology(hemograma = {}, options = {}) {
  const safe = hemograma && typeof hemograma === 'object' && !Array.isArray(hemograma) ? hemograma : {};
  const opts = options && typeof options === 'object' ? options : {};
  const legacyHemoglobina = opts.legacyHemoglobina ?? null;

  const hasHemoHb = safe.hemoglobina !== undefined && safe.hemoglobina !== null && safe.hemoglobina !== '';
  const hb = parseHemogramaNum(hasHemoHb ? safe.hemoglobina : legacyHemoglobina);

  if (hb === null || hb >= 12) return null;

  const mcv = parseHemogramaNum(safe.mcv);
  const mchc = parseHemogramaNum(safe.mchc);

  let sizeClass = null;
  if (mcv !== null) {
    if (mcv < 80) sizeClass = 'microcítica';
    else if (mcv <= 100) sizeClass = 'normocítica';
    else sizeClass = 'macrocítica';
  }

  let chromiaClass = null;
  let highMchcNote = false;
  if (mchc !== null) {
    if (mchc < 33) chromiaClass = 'hipocrómica';
    else if (mchc <= 36) chromiaClass = 'normocrómica';
    else {
      chromiaClass = 'hipercrómica';
      highMchcNote = true;
    }
  }

  let title = '';
  let complete = false;
  if (sizeClass && chromiaClass) {
    title = `Anemia ${sizeClass} ${chromiaClass}`;
    complete = true;
  } else if (sizeClass) {
    title = `Anemia ${sizeClass}`;
  } else if (chromiaClass) {
    title = `Anemia ${chromiaClass}`;
  } else {
    title = 'Hemoglobina por debajo del límite inferior (< 12 g/dL)';
  }

  let severityLabel = 'leve';
  let level = 'warn';
  if (hb < 8) {
    severityLabel = 'severa';
    level = 'crit';
  } else if (hb < 10) {
    severityLabel = 'moderada';
    level = 'crit';
  }

  let nutritionalHint = 'Clasificación orientativa; correlacionar con cuadro clínico y estudios complementarios.';
  if (sizeClass === 'macrocítica' && chromiaClass === 'hipocrómica') {
    nutritionalHint = 'Orientación nutricional: patrón dimórfico/mixto orientativo (posible déficit combinado de hierro y vitamina B12/folatos); valorar ferritina, hierro sérico, vitamina B12 y ácido fólico.';
  } else if (sizeClass === 'microcítica' || chromiaClass === 'hipocrómica') {
    nutritionalHint = 'Orientación nutricional: patrón compatible con ferropenia o anemia de enfermedad crónica avanzada; evaluar perfil férrico (ferritina, hierro sérico) y aporte de hierro + vitamina C.';
  } else if (sizeClass === 'macrocítica') {
    nutritionalHint = 'Orientación nutricional: patrón compatible con déficit de vitamina B12 o ácido fólico (anemia megaloblástica), entre otras causas; valorar niveles séricos de B12 y folatos.';
  } else if (sizeClass === 'normocítica' && chromiaClass === 'normocrómica') {
    nutritionalHint = 'Orientación nutricional: patrón frecuente en enfermedad crónica, inflamación sistémica, ERC o pérdida sanguínea aguda; correlacionar con PCR, TFG y estado nutricional.';
  }

  if (highMchcNote) {
    nutritionalHint += ' Nota: MCHC > 36 g/dL; verificar calibración de laboratorio o descartar esferocitosis/interferencia analítica.';
  }

  const missingIndices = [];
  if (mcv === null) missingIndices.push('MCV');
  if (mchc === null) missingIndices.push('MCHC');

  return {
    isAnemia: true,
    hb,
    mcv,
    mchc,
    sizeClass,
    chromiaClass,
    complete,
    missingIndices,
    severityLabel,
    level,
    title,
    shortLabel: `Hb ${hb} g/dL · ${severityLabel}`,
    flag: { level, label: title, dir: '↓' },
    nutritionalHint
  };
}

/**
 * Normaliza un objeto hemograma entrante asegurando las 35 claves exactas, saneando valores corruptos
 * y sincronizando hemoglobina legada.
 */
export function normalizeHemogramaData(hemogramaInput, legacyHemoglobina = '') {
  const safe = hemogramaInput && typeof hemogramaInput === 'object' && !Array.isArray(hemogramaInput)
    ? hemogramaInput
    : {};
  const normalized = { ...HEMOGRAMA_DEFAULT_STATE };
  for (const key of HEMOGRAMA_PARAM_KEYS) {
    normalized[key] = sanitizeHemogramaRawValue(safe[key]);
  }
  if (!normalized.hemoglobina) {
    const cleanLegacy = sanitizeHemogramaRawValue(legacyHemoglobina);
    if (cleanLegacy) {
      normalized.hemoglobina = cleanLegacy;
    }
  }
  return normalized;
}

/**
 * Evalúa el hemograma completo: 35 parámetros, agrupación por 4 subsecciones,
 * conteos, parámetros alterados, RTL y clasificación morfológica orientativa de anemia.
 */
export function evaluateHemograma(hemogramaInput, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const legacyHemoglobina = opts.legacyHemoglobina ?? '';
  const sexo = opts.sexo ?? '';
  const edad = opts.edad ?? null;

  const normalized = normalizeHemogramaData(hemogramaInput, legacyHemoglobina);

  const items = HEMOGRAMA_PARAMS.map(param => {
    const raw = normalized[param.k] ?? '';
    const v = parseHemogramaNum(raw);
    const flag = evaluateHemogramaParam(param, raw);
    return {
      ...param,
      raw,
      v,
      flag,
      isHemograma: true
    };
  });

  const bySection = HEMOGRAMA_SECTIONS.map(sec => {
    const secItems = items.filter(it => it.section === sec.id);
    const filledCount = secItems.filter(it => it.v !== null).length;
    const alteredCount = secItems.filter(it => it.v !== null && it.flag && it.flag.level !== 'ok').length;
    return {
      ...sec,
      items: secItems,
      filledCount,
      alteredCount
    };
  });

  const filledItems = items.filter(it => it.v !== null);
  const alteredItems = items.filter(it => it.v !== null && it.flag && it.flag.level !== 'ok');
  const manualSection = bySection.find(s => s.id === 'formula_manual');
  const manualFilledCount = manualSection ? manualSection.filledCount : 0;

  const rtl = calculateRTL(normalized);
  const anemia = evaluateAnemiaMorphology(normalized, { legacyHemoglobina });

  // Nota informativa OMS solo para varones >= 15 años (o sin edad registrada) con Hb 12.0–12.9 g/dL
  const hbVal = parseHemogramaNum(normalized.hemoglobina);
  const ageNum = parseHemogramaNum(edad);
  const isAdultOrAdolescentMale = sexo === 'M' && (ageNum === null || ageNum >= 15);
  const maleBorderlineHbNote = isAdultOrAdolescentMale && hbVal !== null && hbVal >= 12 && hbVal < 13
    ? 'Nota clínica OMS: en varones ≥ 15 años el punto de corte diagnóstico de anemia OMS es < 13.0 g/dL (el rango institucional SIS MINSAL de esta tabla es 12 – 16 g/dL).'
    : null;

  return {
    values: normalized,
    items,
    bySection,
    filledItems,
    alteredItems,
    filledCount: filledItems.length,
    alteredCount: alteredItems.length,
    manualFilledCount,
    hasAnyData: filledItems.length > 0,
    rtl,
    anemia,
    maleBorderlineHbNote
  };
}
