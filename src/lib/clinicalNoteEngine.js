// Motor de Redacción y Generación de Notas de Atención Nutricional Hospitalaria
// Población 100 % dinámica desde el estado actual del paciente, con renderizado condicional estricto
// y limpieza de prefijos duplicados.

import {
  Document,
  Packer,
  Paragraph,
  TextRun
} from 'docx';
import {
  HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS,
  evaluateHemograma,
  formatHemogramaUnitAscii,
  parseHemogramaNum
} from '../data/hemogramaDatabase.js';
import { RISS_DIETS } from '../data/rissDatabase.js';
import { classifyIMC } from '../utils/clinicalCalculations.js';
import { formatLicenseLabel } from '../utils/professionalProfile.js';

export const DEFAULT_TITULAR_NOTA = 'Licda. Diana Cortez';
export const DEFAULT_AUTHOR_NAME = 'Victor Rosales';

export function getDefaultOrientacion(sexo) {
  return sexo === 'F' ? 'orientada, colaboradora' : 'orientado, colaborador';
}

export function getOrientacionPresets(sexo, { isInfantUnder2 = false, isChildUnder5 = false } = {}) {
  const isFem = sexo === 'F';
  if (isInfantUnder2 || isChildUnder5) {
    return isFem
      ? [
          { label: 'Activa, reactiva (indirecta)', value: 'activa, reactiva, anamnesis indirecta con madre/cuidador' },
          { label: 'Irritable (indirecta)', value: 'irritable, anamnesis indirecta con madre/cuidador' },
          { label: 'Somnolienta (indirecta)', value: 'somnolienta, anamnesis indirecta con madre/cuidador' },
          { label: 'Decaída / hipoactiva', value: 'decaída, hipoactiva, anamnesis indirecta con madre/cuidador' }
        ]
      : [
          { label: 'Activo, reactivo (indirecta)', value: 'activo, reactivo, anamnesis indirecta con madre/cuidador' },
          { label: 'Irritable (indirecta)', value: 'irritable, anamnesis indirecta con madre/cuidador' },
          { label: 'Somnoliento (indirecta)', value: 'somnoliento, anamnesis indirecta con madre/cuidador' },
          { label: 'Decaído / hipoactivo', value: 'decaído, hipoactivo, anamnesis indirecta con madre/cuidador' }
        ];
  }
  return isFem
    ? [
        { label: 'Orientada, colaboradora', value: 'orientada, colaboradora' },
        { label: 'Poco colaboradora (ind.)', value: 'poco colaboradora, anamnesis indirecta' },
        { label: 'Somnolienta (indirecta)', value: 'somnolienta, anamnesis indirecta' },
        { label: 'No verbal (indirecta)', value: 'no verbal, anamnesis indirecta' }
      ]
    : [
        { label: 'Orientado, colaborador', value: 'orientado, colaborador' },
        { label: 'Poco colaborador (ind.)', value: 'poco colaborador, anamnesis indirecta' },
        { label: 'Somnoliento (indirecta)', value: 'somnoliento, anamnesis indirecta' },
        { label: 'No verbal (indirecta)', value: 'no verbal, anamnesis indirecta' }
      ];
}

const INCOMPATIBLE_OBS_RE = /\b(sedad[oa]|sedoanalgesi[aá]|intubad[oa]|ventilaci[oó]n\s+mec[aá]nica|vmi?\b|comatos[oa]|coma|estuporos[oa]|inconsciente|somnolient[oa]|let[aá]rgic[oa]|obnubilad[oa]|desorientad[oa]|confus[oa]|delirium|agitad[oa]|no\s+colabora(?:dor[a]?)?|poco\s+colabora(?:dor[a]?)?|no\s+verbal|af[aá]sic[oa]|mutismo|anamnesis\s+indirecta|no\s+responde)\b/i;
const CRITICAL_DX_RE = /\b(coma|comatos[oa]|estado\s+vegetativo|sedaci[oó]n|sedoanalgesi[aá]|ventilaci[oó]n\s+mec[aá]nica|intubaci[oó]n\s+orotraqueal|encefalopat[ií]a\s+(?:hep[aá]tica\s+(?:grado\s+(?:iii|iv|3|4)|grave|severa)|hip[oó]xic[oa]|severa)|(?:tce|trauma(?:tismo)?\s+craneoencef[aá]lico)\s+(?:grave|severo)|(?:e?status|estado)\s+epil[eé]ptico|(?:choque|shock)\s+s[eé]ptico|glasgow\s*(?:<=|≤|<)\s*8)\b/i;
const ICU_SERVICE_RE = /\b(uci[anpc]?|uti|cuidados\s+intensivos|terapia\s+intensiva|unidad\s+de\s+cuidados\s+cr[ií]ticos)\b/i;
const GENERIC_NORMAL_CLIN_RE = /^(?:normal(?:es)?|ningun[oa]?|ning[uú]n|sin\s+(?:alteraciones|hallazgos|particularidades)|s\/p|n\/a|no\s+aplica)$/i;

export function hasContraindicatedDefaultOrientacion({
  observacionEntrevista = '',
  narrativaClinica = '',
  notasDieteticas = '',
  dx = '',
  servicio = ''
} = {}) {
  const obs = typeof observacionEntrevista === 'string' ? observacionEntrevista : '';
  const narr = typeof narrativaClinica === 'string' ? narrativaClinica : '';
  const diet = typeof notasDieteticas === 'string' ? notasDieteticas : '';
  const dxStr = typeof dx === 'string' ? dx : '';
  const servStr = typeof servicio === 'string' ? servicio : '';
  return Boolean(
    INCOMPATIBLE_OBS_RE.test(obs) ||
    INCOMPATIBLE_OBS_RE.test(narr) ||
    INCOMPATIBLE_OBS_RE.test(diet) ||
    CRITICAL_DX_RE.test(dxStr) ||
    ICU_SERVICE_RE.test(servStr)
  );
}

const ownGet = (map, key) => (
  map && typeof key === 'string' && Object.hasOwn(map, key) ? map[key] : undefined
);

const isPlainObject = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));

const PATOL_NOTE_LABELS = {
  dm2: 'diabetes mellitus tipo 2',
  dm1: 'diabetes mellitus tipo 1',
  hta: 'hipertensión arterial',
  dislipidemia: 'dislipidemia',
  obesidad: 'obesidad',
  erc: 'enfermedad renal crónica',
  hepato: 'hepatopatía',
  icc: 'insuficiencia cardíaca',
  epoc: 'EPOC',
  cancer: 'cáncer',
  gastro: 'gastritis / enfermedad ácido-péptica',
  celiaca: 'enfermedad celíaca',
  tiroides: 'enfermedad tiroidea',
  vih: 'VIH / inmunosupresión',
  ecv: 'enfermedad cardiovascular'
};

const EDEMA_NOTE_LABELS = {
  '+': 'edema leve (+)',
  '++': 'edema moderado (++)',
  '+++': 'edema severo (+++)',
  leve: 'edema leve',
  moderado: 'edema moderado',
  severo: 'edema severo'
};

const safeText = (v) => (typeof v === 'string' ? v.trim() : '');
const safeTextOrNum = (v) => {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
};

const DECIMAL_NUM_RE = /^[+-]?\d+(?:\.\d+)?$/;
const UNSIGNED_DECIMAL_RE = /^\d+(?:\.\d+)?$/;

const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const cleaned = v.trim().replace(',', '.');
  if (!cleaned || !DECIMAL_NUM_RE.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

const parseValidLabValue = (v) => {
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v < 0) return null;
    return { numeric: v, display: String(v) };
  }
  if (typeof v !== 'string') return null;
  const raw = v.trim();
  if (!raw) return null;
  const normalized = raw.replace(',', '.');
  if (!UNSIGNED_DECIMAL_RE.test(normalized)) return null;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return null;
  return { numeric: n, display: normalized };
};

const cleanPositiveDisplay = (v) => {
  const n = num(v);
  if (n == null || n <= 0) return null;
  if (typeof v === 'string') {
    const normalized = v.trim().replace(',', '.');
    if (UNSIGNED_DECIMAL_RE.test(normalized)) return normalized;
  }
  return String(n);
};

const finiteNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const f0 = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : null);
const f1 = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(1) : null);
const f2 = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(2) : null);

// Clave de preferencias de nota aislada por cuenta de usuario (segura en equipos compartidos)
export const LEGACY_NOTE_PREFS_KEY = 'nutriclinica_note_prefs_v1';
export function getClinicalNotePrefsKey(userId) {
  const safeId = typeof userId === 'string' && userId.trim() ? userId.trim() : 'local';
  return `nutriclinica_note_prefs_v1_${safeId}`;
}

// Elimina caracteres de control, no-caracteres (\uFFFE/\uFFFF) y surrogates UTF-16 huérfanos
// inválidos en XML 1.0 antes de insertar texto en .docx (conservando pares válidos como emojis)
export function sanitizeXmlText(str) {
  const raw = String(str ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, '');
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0;
      if (next >= 0xDC00 && next <= 0xDFFF) {
        out += raw[i] + raw[i + 1];
        i++;
      }
      // Surrogate alto huérfano: omitir
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      // Surrogate bajo huérfano: omitir
    } else {
      out += raw[i];
    }
  }
  return out;
}

// Fecha local YYYY-MM-DD sin desfase UTC
function getLocalDateISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Opciones predefinidas de método de estimación antropométrica
export const ANTRO_ESTIMATION_PRESETS = [
  { id: '', label: 'Medición directa (sin estimación)', noteText: '' },
  {
    id: 'altura_rodilla_cmb',
    label: 'Estimados por altura de rodilla y CMB',
    noteText: 'estimados por altura de rodilla y circunferencia media del brazo'
  },
  {
    id: 'altura_rodilla',
    label: 'Estimados por altura de rodilla',
    noteText: 'estimados por altura de rodilla'
  },
  {
    id: 'media_brazada',
    label: 'Estimados por media brazada',
    noteText: 'estimados por media brazada'
  },
  {
    id: 'referido',
    label: 'Referidos por paciente / familiar',
    noteText: 'referidos por el paciente/familiar'
  }
];

const ANTRO_PRESET_MAP = Object.fromEntries(
  ANTRO_ESTIMATION_PRESETS.filter(p => p.id).map(p => [p.id, p.noteText])
);

const RISS_DIET_MAP = Object.fromEntries(RISS_DIETS.map(d => [d.id, d.name]));

// Formatea YYYY-MM-DD o DD/MM/YYYY a DD/MM/AA sin desfase de zona horaria
export function formatDateShortES(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const trimmed = isoDate.trim();
  if (!trimmed) return '';
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1].slice(-2)}`;
  }
  const dmyMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1]}/${dmyMatch[2]}/${dmyMatch[3].slice(-2)}`;
  }
  const shortMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);
  if (shortMatch) {
    return trimmed;
  }
  return trimmed;
}

// Formatea YYYY-MM-DD a DD/MM/YYYY sin desfase de zona horaria
function formatDateES(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function joinSpanishList(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  const last = items[items.length - 1];
  const conj = /^(i|í|hi|hí)/i.test(last) && !/^hie/i.test(last) ? ' e ' : ' y ';
  return items.slice(0, -1).join(', ') + conj + last;
}

// Limpia el texto de diagnóstico médico ingresado (p1., p2., etc.) tal cual sin alterar su contenido
// ni mezclar estado mental o motivo de ingreso.
export function formatMedicalDiagnosis(rawDx) {
  let cleaned = String(rawDx ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim().replace(/^[•*·\-]+\s*/, ''))
    .filter(Boolean)
    .join(', ');

  // Evitar duplicación del prefijo "diagnóstico médico de ..."
  let prev;
  do {
    prev = cleaned;
    cleaned = cleaned.replace(/^(?:con\s+)?diagn[oó]sticos?\s*(?:m[eé]dicos?\s*)?(?:de\s+|:\s*)/i, '').trim();
  } while (cleaned !== prev);

  cleaned = cleaned
    .replace(/\s+/g, ' ')
    .replace(/,\s*,+/g, ', ')
    .replace(/[.;,\s]+$/, '')
    .trim();

  return cleaned;
}

function buildNotaTitularPrefix(rawTitular) {
  let titular = String(rawTitular || '').trim() || DEFAULT_TITULAR_NOTA;
  titular = titular.replace(/^(?:nota\s+de(?:\s+(?:la|el))?\s+){2,}/i, 'Nota de ');
  if (/^nota\s+de(?:l)?\b/i.test(titular)) {
    return titular.replace(/\s+/g, ' ').trim();
  }
  if (/^(licda\.?|dra\.?|ing\.?\s+f|nut\.?\s+f|enf\.?)/i.test(titular)) {
    return `Nota de la ${titular}`;
  }
  if (/^(lic\.?|dr\.?)\b/i.test(titular)) {
    return `Nota del ${titular}`;
  }
  return `Nota de ${titular}`;
}

function cleanAuthorName(rawAuthor) {
  let text = String(rawAuthor ?? '').trim();
  let prev;
  do {
    prev = text;
    text = text.replace(/^hecho\s+por\s*:?\s*/i, '').trim();
  } while (text !== prev);
  return text;
}

function buildBedOrIdentifier({ servicio, cama, expediente }) {
  const cleanServicio = String(servicio ?? '').trim().replace(/\s+/g, ' ');

  let cleanCama = String(cama ?? '').trim();
  cleanCama = cleanCama.replace(/^(?:no\.?\s*|n[uú]mero\s*(?:de\s*)?)?cama\s*[:#\-]?\s*/i, '').replace(/^#+\s*/, '').trim();

  let cleanExp = String(expediente ?? '').trim();
  cleanExp = cleanExp.replace(/^(?:exp(?:ediente)?\.?|reg(?:istro)?\.?|no\.?)\s*[:#\-]?\s*/i, '').replace(/^#+\s*/, '').trim();

  const parts = [];
  if (cleanServicio) parts.push(cleanServicio);
  if (cleanCama) parts.push(`Cama ${cleanCama}`);
  if (cleanExp) parts.push(`#${cleanExp}`);

  return parts.length > 0 ? parts.join(' · ') : '–';
}

// Limpia prefijos repetidos como "Paciente", "El paciente", "La paciente" al inicio de un fragmento
export function stripLeadingPaciente(raw) {
  let text = String(raw ?? '').trim();
  let prev;
  do {
    prev = text;
    text = text.replace(/^(?:(?:el|la)\s+)?pacientes?\b[\s,.:;\-]*/i, '').trim();
  } while (text !== prev);
  return text;
}

// Limpia prefijos repetidos al concatenar notas de anamnesis alimentaria
function stripLeadingAnamnesisPrefix(raw) {
  let text = String(raw ?? '').trim();
  let prev;
  do {
    prev = text;
    text = stripLeadingPaciente(text);
    text = text.replace(
      /^(?:en\s+la\s+anamnesis(?:\s+alimentaria)?\s*[,;:]?\s*)?(?:se\s+)?(?:refiere|reporta|manifiesta|indica)\b[\s,:;\-]*/i,
      ''
    ).trim();
  } while (text !== prev);
  return text;
}

// Limpia prefijos repetidos al concatenar observaciones de la entrevista clínica
function stripLeadingObservacionPrefix(raw) {
  let text = String(raw ?? '').replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim();
  let prev;
  do {
    prev = text;
    text = text.replace(/^durante\s+la\s+entrevista\b[\s,:;\-]*/i, '').trim();
    text = stripLeadingPaciente(text);
    text = text.replace(/^se\s+observa(?:n)?\b[\s,:;\-]*/i, '').trim();
  } while (text !== prev);
  return text;
}

function normalizeSentenceSpacing(paragraph) {
  let clean = String(paragraph ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*\./g, '.')
    .replace(/\.{2,}/g, '.')
    .trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

// Compone en un solo párrafo los campos heredados (estado general, observación y notas dietéticas)
// para hidratar el cuadro unificado del Párrafo 2 sin perder información de expedientes previos.
export function composeLegacyNarrativaClinica({
  orientacion = '',
  observacionEntrevista = '',
  notasDieteticas = ''
} = {}) {
  const estadoRaw = safeText(orientacion).replace(/[.;,\s]+$/, '');
  const estadoClean = lowerFirstIfNotAcronym(stripLeadingPaciente(estadoRaw));

  const obsRaw = safeText(observacionEntrevista).replace(/[.;,\s]+$/, '');
  const obsClean = lowerFirstIfNotAcronym(stripLeadingObservacionPrefix(obsRaw));

  const dietRaw = safeText(notasDieteticas).replace(/[.;,\s]+$/, '');
  const dietClean = lowerFirstIfNotAcronym(stripLeadingAnamnesisPrefix(dietRaw));

  let combined = '';
  if (estadoClean && obsClean && dietClean) {
    combined = `Paciente ${estadoClean}; durante la entrevista se observa ${obsClean}. En la anamnesis alimentaria refiere ${dietClean}.`;
  } else if (estadoClean && obsClean) {
    combined = `Paciente ${estadoClean}; durante la entrevista se observa ${obsClean}.`;
  } else if (estadoClean && dietClean) {
    combined = `Paciente ${estadoClean}, en la anamnesis alimentaria refiere ${dietClean}.`;
  } else if (estadoClean) {
    combined = `Paciente ${estadoClean}.`;
  } else if (obsClean && dietClean) {
    combined = `Durante la entrevista se observa ${obsClean}. En la anamnesis alimentaria refiere ${dietClean}.`;
  } else if (obsClean) {
    combined = `Durante la entrevista se observa ${obsClean}.`;
  } else if (dietClean) {
    combined = `En la anamnesis alimentaria refiere ${dietClean}.`;
  }

  return combined ? normalizeSentenceSpacing(combined) : '';
}

const escapeRegExp = (str) => String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const LEADING_ORIENTACION_CLAUSE_RE = /^(?:(?:el|la)\s+)?pacientes?\s+(?:(?:orientad[oa]|despiert[oa]|consciente|activ[oa]|poco\s+colaborador[a]?|no\s+colaborador[a]?|colaborador[a]?|somnolient[oa]|no\s+verbal|irritable|deca[ií]d[oa]|hipoactiv[oa]|sedad[oa]|let[aá]rgic[oa]|desorientad[oa]|confus[oa]|agitad[oa])[^.;\n]*?)(?:([.;]+)\s*|$)/i;

// Aplica, alterna o reemplaza un preset de estado general al inicio de la narrativa unificada
// sin generar contradicciones clínicas ni duplicar "Paciente ...; Paciente ...".
export function applyOrientacionPresetToNarrativa(currentText = '', presetValue = '', allPresets = []) {
  const current = String(currentText ?? '').trim();
  const cleanPreset = String(presetValue ?? '').trim();
  if (!cleanPreset) return current;

  const ownRe = new RegExp(`^(?:(?:el|la)\\s+)?(?:pacientes?\\s+)?${escapeRegExp(cleanPreset)}(?:[.;,]+\\s*|\\s+|$)`, 'i');
  if (ownRe.test(current)) {
    return current.replace(ownRe, '').trim();
  }

  const presetList = Array.isArray(allPresets) ? allPresets : [];
  for (const preset of presetList) {
    const pVal = typeof preset === 'string' ? preset : preset?.value;
    if (!pVal) continue;
    const otherRe = new RegExp(`^(?:(?:el|la)\\s+)?(?:pacientes?\\s+)?${escapeRegExp(pVal)}([.;,]*)\\s*`, 'i');
    const m = current.match(otherRe);
    if (m) {
      const rest = current.slice(m[0].length).trim();
      const sep = m[1]?.includes('.') ? '.' : ';';
      return rest ? `Paciente ${cleanPreset}${sep} ${rest}` : `Paciente ${cleanPreset}.`;
    }
  }

  // Reemplaza cláusulas iniciales previas de estado general/orientación (ej. texto heredado o ya traducido por IA)
  const genericStateMatch = current.match(LEADING_ORIENTACION_CLAUSE_RE);
  if (genericStateMatch) {
    const rest = current.slice(genericStateMatch[0].length).trim();
    const sep = genericStateMatch[1]?.includes('.') ? '.' : ';';
    return rest ? `Paciente ${cleanPreset}${sep} ${rest}` : `Paciente ${cleanPreset}.`;
  }

  if (!current) {
    return `Paciente ${cleanPreset}. `;
  }

  const withoutLeadingPac = stripLeadingPaciente(current);
  const restNormalized = lowerFirstIfNotAcronym(withoutLeadingPac || current);
  return `Paciente ${cleanPreset}; ${restNormalized}`;
}

function lowerFirstIfNotAcronym(str) {
  if (!str) return '';
  if (/^[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]/.test(str)) {
    return str.charAt(0).toLowerCase() + str.slice(1);
  }
  return str;
}

function capitalizeFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Garantiza que la palabra "Paciente" aparezca únicamente una vez al inicio del párrafo narrativo
// sin dejar preposiciones huérfanas ("hija del paciente" -> "hija").
function ensureSingleLeadingPaciente(paragraph) {
  let clean = String(paragraph ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';

  let body = stripLeadingPaciente(clean);
  if (!body) return '';

  // Después de punto y seguido: ". Paciente niega..." -> ". Niega..."
  body = body.replace(
    /([.;]\s+)(?:(?:el|la)\s+)?pacientes?\b[\s,:-]*([a-záéíóúüñA-ZÁÉÍÓÚÜÑ])/gi,
    (_, sep, nextChar) => `${sep}${nextChar.toUpperCase()}`
  );
  // Después de coma o conector: ", paciente refiere..." -> ", refiere..."
  body = body.replace(
    /(,\s+|;\s+)(?:(?:el|la)\s+)?pacientes?\b[\s,:-]*/gi,
    '$1'
  );
  // Cualquier repetición residual de "paciente" (incluyendo "del paciente", "de la paciente", "al paciente")
  body = body.replace(/(?:\b(?:del|de\s+la|al|el|la)\s+)?\bpacientes?\b[\s,]*/gi, '');

  body = body
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*\./g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[,.;:\s]+/, '')
    .trim();

  if (!body) return '';

  const firstNormalized = lowerFirstIfNotAcronym(body);
  const combined = `Paciente ${firstNormalized}`;
  return /[.!?]$/.test(combined) ? combined : `${combined}.`;
}

function normalizeDietWord(str) {
  return String(str || '')
    .replace(/hiperprotéica/gi, 'hiperproteica')
    .replace(/hipoprotéica/gi, 'hipoproteica')
    .trim();
}

const SECONDARY_DIET_FALLBACK_NAMES = {
  hipocalorica: 'hipocalórica',
  hipercalorica: 'hipercalórica',
  baja_cho: 'baja en carbohidratos simples',
  alta_cho: 'alta en carbohidratos',
  hipoproteica: 'hipoproteica',
  hiperproteica: 'hiperproteica',
  hiposodica_leve: 'hiposódica leve',
  hiposodica_moderada: 'hiposódica moderada',
  hiposodica_estricta: 'hiposódica estricta',
  baja_grasa: 'baja en grasa',
  baja_potasio: 'baja en potasio',
  baja_fosforo: 'baja en fósforo',
  alta_fibra: 'alta en fibra',
  baja_fibra: 'baja en fibra',
  sin_gluten: 'libre de gluten'
};

function formatSecondaryDietAdjective(id) {
  if (typeof id !== 'string') return '';
  const cleanId = id.trim();
  if (!cleanId) return '';
  const fallback = ownGet(SECONDARY_DIET_FALLBACK_NAMES, cleanId);
  if (fallback) return fallback;
  const mapped = ownGet(RISS_DIET_MAP, cleanId);
  const rawName = mapped || cleanId;
  return normalizeDietWord(rawName.replace(/^(?:dieta\s+)+/i, '')).toLowerCase();
}

// Limpia el nombre de la dieta sin duplicar jamás el prefijo "Dieta"
export function formatCleanDietPrescription(rawPrimary, secondaryIds = []) {
  const primaryTrim = typeof rawPrimary === 'string'
    ? rawPrimary.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
  const mappedPrimary = primaryTrim ? (ownGet(RISS_DIET_MAP, primaryTrim) || primaryTrim) : '';
  const cleanSecondary = (Array.isArray(secondaryIds) ? secondaryIds : [])
    .map(formatSecondaryDietAdjective)
    .filter(Boolean);

  if (!mappedPrimary && cleanSecondary.length === 0) {
    return '';
  }

  let baseDiet = '';
  if (mappedPrimary) {
    const normalized = normalizeDietWord(mappedPrimary).replace(/[.;,\s]+$/, '');
    const isNonDietOrder = /^(?:npo\b|nada\s+por\s+(?:boca|v[ií]a\s+oral)|ayuno\b|nutrici[oó]n\s+(?:enteral|parenteral)|f[oó]rmula\s+|alimentaci[oó]n\s+)/i.test(normalized);
    if (isNonDietOrder) {
      baseDiet = normalized;
    } else {
      const withoutDieta = normalized.replace(/^(?:dieta\s+)+/i, '').trim();
      baseDiet = withoutDieta ? `Dieta ${lowerFirstIfNotAcronym(withoutDieta)}` : '';
    }
  }

  const baseLower = baseDiet.toLowerCase();
  const dedupedSecondary = [];
  const seenSec = new Set();
  for (const adj of cleanSecondary) {
    const key = adj.toLowerCase();
    if (!seenSec.has(key) && !baseLower.includes(key)) {
      seenSec.add(key);
      dedupedSecondary.push(adj);
    }
  }

  let result = '';
  if (baseDiet && dedupedSecondary.length > 0) {
    result = `${baseDiet}, ${joinSpanishList(dedupedSecondary)}`;
  } else if (baseDiet) {
    result = baseDiet;
  } else if (dedupedSecondary.length > 0) {
    result = `Dieta ${joinSpanishList(dedupedSecondary)}`;
  }

  if (!result) return '';
  result = result.replace(/\s+/g, ' ').replace(/[.;,\s]+$/, '').trim();
  return `${result}.`;
}

function resolveAntroEstimationText(a = {}) {
  const rawMethod = safeText(a.metodoEstimacion);
  if (rawMethod) {
    if (rawMethod.toLowerCase() === 'directa') return '';
    const preset = ownGet(ANTRO_PRESET_MAP, rawMethod);
    if (preset) return preset;
    return rawMethod.replace(/^\(+/, '').replace(/[\).]+$/, '').trim();
  }
  if (a.esEstimado === true) {
    return ownGet(ANTRO_PRESET_MAP, 'altura_rodilla_cmb') || '';
  }
  return '';
}

const HEMO_NOTE_LABELS = {
  globulosRojos: 'Glóbulos rojos',
  hemoglobina: 'Hemoglobina',
  hematocrito: 'Hematocrito',
  globulosBlancos: 'Glóbulos blancos',
  neutrofilosSegPct: 'Neutrófilos',
  plaquetas: 'Plaquetas'
};

// Genera la redacción clínica estructurada en texto plano y secciones
export function generateClinicalNoteData(p = {}, c = {}, options = {}) {
  const safeP = isPlainObject(p) ? p : {};
  const safeC = isPlainObject(c) ? c : {};
  const opts = isPlainObject(options) ? options : {};

  const g = isPlainObject(safeP.gen) ? safeP.gen : {};
  const a = isPlainObject(safeP.antro) ? safeP.antro : {};
  const b = isPlainObject(safeP.bio) ? safeP.bio : {};
  const cl = isPlainObject(safeP.clin) ? safeP.clin : {};
  const d = isPlainObject(safeP.dieta) ? safeP.dieta : {};
  const r = isPlainObject(safeP.req) ? safeP.req : {};
  const pl = isPlainObject(safeP.plan) ? safeP.plan : {};

  const includeEducationAndDetailedMacros = Boolean(opts.includeEducationAndDetailedMacros);
  const includeDetailedMacros = includeEducationAndDetailedMacros || Boolean(opts.includeDetailedMacros);
  const includeEducation = includeEducationAndDetailedMacros || Boolean(opts.includeEducation);

  const isFem = g.sexo === 'F';
  const isMasc = g.sexo === 'M';
  const sexoStr = isMasc ? 'masculino' : isFem ? 'femenino' : '';
  const isEmbarazada = isFem && Boolean(safeC.isEmbarazada || g.embarazada === true || g.embarazada === 'true');

  // Edad total y clasificación de grupo etario antes de laboratorio y diagnóstico
  const edadAnosNum = parseHemogramaNum(g.edad);
  const edadMesesNum = parseHemogramaNum(g.edadMeses);
  const edadTotalAnos = edadAnosNum != null
    ? edadAnosNum + ((edadMesesNum || 0) / 12)
    : (edadMesesNum != null ? edadMesesNum / 12 : null);

  const isPediatrico = Boolean(
    safeC.isPediatrico || (!isEmbarazada && edadTotalAnos != null && edadTotalAnos < 19)
  );
  const isAdultoMayor = !isEmbarazada && !isPediatrico && edadTotalAnos != null && edadTotalAnos >= 60;
  const isInfantUnder6Months = !isEmbarazada && edadTotalAnos != null && edadTotalAnos < 0.5;
  const isChildUnder5 = !isEmbarazada && edadTotalAnos != null && edadTotalAnos < 5;

  // Puntos de corte OMS (WHO 2011/2024) para anemia y severidad (>= 6 meses)
  let anemiaCutoff = 12.0;
  if (isEmbarazada) {
    anemiaCutoff = 11.0;
  } else if (edadTotalAnos != null && edadTotalAnos < 15) {
    anemiaCutoff = edadTotalAnos < 5 ? 11.0 : edadTotalAnos < 12 ? 11.5 : 12.0;
  } else if (isMasc) {
    anemiaCutoff = 13.0;
  }
  const severeAnemiaCutoff = (isEmbarazada || isChildUnder5) ? 7.0 : 8.0;
  const moderateAnemiaCutoff = (isEmbarazada || isChildUnder5) ? 10.0 : 11.0;

  // A. Encabezado hospitalario (3 líneas exactas)
  const titularNota = safeText(g.titularNota) || DEFAULT_TITULAR_NOTA;
  const servicio = safeText(g.servicio);
  const cama = safeTextOrNum(g.cama);
  const expediente = safeTextOrNum(g.expediente);
  const nombre = safeText(g.nombre);
  const responsable = cleanAuthorName(safeText(g.responsable))
    || cleanAuthorName(safeText(opts.defaultAuthor))
    || DEFAULT_AUTHOR_NAME;

  const notaPrefix = buildNotaTitularPrefix(titularNota);
  const camaOIdentificador = buildBedOrIdentifier({ servicio, cama, expediente });

  const cleanOneLine = (v) => safeText(v).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const profObj = isPlainObject(opts.professionalProfile) ? opts.professionalProfile : {};
  const profFullName = cleanOneLine(profObj.full_name);
  const profTitle = cleanOneLine(profObj.professional_title);
  const rawProfLicense = cleanOneLine(profObj.license_number);
  const profLicenseLabel = formatLicenseLabel(rawProfLicense);
  const profClinic = cleanOneLine(profObj.clinic_name);
  const profContact = cleanOneLine(profObj.contact_info);

  const explicitResp = cleanAuthorName(safeText(g.responsable));
  const isSameAuthorAsProfile = !explicitResp || !profFullName || explicitResp.toLowerCase() === profFullName.toLowerCase();
  const escapedLicense = rawProfLicense.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const licenseTokenRe = rawProfLicense ? new RegExp(`(?:^|[^a-z0-9])${escapedLicense}(?:$|[^a-z0-9])`, 'i') : null;

  const respLower = responsable.toLowerCase();
  const header2Parts = [`Hecho por: ${cleanOneLine(responsable)}`];
  if (isSameAuthorAsProfile) {
    if (profTitle && !respLower.includes(profTitle.toLowerCase())) {
      header2Parts.push(profTitle);
    }
    if (profLicenseLabel && (!licenseTokenRe || !licenseTokenRe.test(responsable))) {
      header2Parts.push(profLicenseLabel);
    }
  }

  const headerLine1 = `${notaPrefix} - ${camaOIdentificador}`;
  const headerLine2 = header2Parts.join(' · ');
  const headerLine3 = profClinic ? `NUTRICIÓN · ${profClinic}` : 'NUTRICIÓN';
  const footerContactLine = profContact ? `Contacto: ${profContact}` : '';

  // B. Párrafo 1: Datos del paciente (nombre, sexo, edad, estancia) con sus diagnósticos médicos
  const hasPosYears = edadAnosNum != null && edadAnosNum > 0;
  const hasPosMonths = edadMesesNum != null && edadMesesNum > 0;
  const yrWord = edadAnosNum === 1 ? 'año' : 'años';
  const moWord = edadMesesNum === 1 ? 'mes' : 'meses';

  let edadSegment = '';
  if (hasPosYears && hasPosMonths) {
    edadSegment = `de ${String(g.edad).trim()} ${yrWord} y ${String(g.edadMeses).trim()} ${moWord} de edad`;
  } else if (hasPosYears) {
    edadSegment = `de ${String(g.edad).trim()} ${yrWord} de edad`;
  } else if (hasPosMonths) {
    edadSegment = `de ${String(g.edadMeses).trim()} ${moWord} de edad`;
  } else if (edadAnosNum === 0 && edadMesesNum === 0) {
    edadSegment = isFem ? 'recién nacida' : 'recién nacido';
  }

  const nombreClean = stripLeadingPaciente(nombre.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ')).replace(/[.;,\s]+$/, '');
  const demoSegment = [sexoStr ? `del sexo ${sexoStr}` : '', edadSegment].filter(Boolean).join(' ');

  const cleanDeih = safeTextOrNum(g.deih).replace(/\s*deih\s*/gi, '').trim();
  const deihSegment = cleanDeih ? `en su ${cleanDeih} DEIH` : '';

  const cleanDiaEvol = safeTextOrNum(g.diaEvolucion).replace(/\s*d[ií]as?\s*(?:de\s*)?evoluci[oó]n\s*/gi, '').trim();
  const diaEvolSegment = cleanDiaEvol ? `en su ${cleanDiaEvol} día de evolución` : '';
  const staySegment = [deihSegment, diaEvolSegment].filter(Boolean).join(', ');

  const dxFormatted = formatMedicalDiagnosis(typeof g.dx === 'string' ? g.dx : '');
  const patObj = isPlainObject(cl.pat) ? cl.pat : {};
  const patActivas = Object.entries(patObj)
    .filter(([_, v]) => Boolean(v))
    .map(([k]) => ownGet(PATOL_NOTE_LABELS, k) || '')
    .filter(Boolean);
  const resolvedDx = dxFormatted || (patActivas.length > 0 ? joinSpanishList(patActivas) : '');

  const rawSemGest = isEmbarazada
    ? safeTextOrNum(g.semGestacional).replace(/\s*semanas?\s*/gi, '').trim()
    : '';
  const semGestNum = num(rawSemGest);
  const semGestClean = semGestNum != null && semGestNum > 0 ? rawSemGest : '';
  const dxMentionsPreg = /embaraz|gestaci/i.test(resolvedDx);
  const needsGestInDx = Boolean(isEmbarazada && !dxMentionsPreg);
  const gestPhrase = semGestClean ? `embarazo de ${semGestClean} semanas` : 'embarazo en curso';

  let dxFullSegment = '';
  if (needsGestInDx && resolvedDx) {
    dxFullSegment = `con ${gestPhrase} y diagnóstico médico de ${resolvedDx}`;
  } else if (resolvedDx) {
    dxFullSegment = `con diagnóstico médico de ${resolvedDx}`;
  } else if (needsGestInDx) {
    dxFullSegment = `con ${gestPhrase}`;
  }

  let parrafoIntro1 = '';
  if (nombreClean) {
    const tail = [demoSegment, staySegment, dxFullSegment].filter(Boolean).join(', ');
    parrafoIntro1 = tail ? `Paciente ${nombreClean}, ${tail}.` : `Paciente ${nombreClean}.`;
  } else if (demoSegment || staySegment || dxFullSegment) {
    const base = ['Paciente', demoSegment].filter(Boolean).join(' ');
    if (diaEvolSegment && demoSegment) {
      const tail = [staySegment, dxFullSegment].filter(Boolean).join(', ');
      parrafoIntro1 = `${base}, ${tail}.`;
    } else if (diaEvolSegment) {
      const tail = [staySegment, dxFullSegment].filter(Boolean).join(', ');
      parrafoIntro1 = `Paciente ${tail}.`;
    } else {
      const rest = [base, staySegment, dxFullSegment].filter(Boolean).join(' ');
      parrafoIntro1 = `${rest}.`;
    }
  }

  // C. Párrafo 2: Narrativa clínica unificada (estado general, entrevista y anamnesis) o campos heredados
  const narrativaClinicaRaw = safeText(g.narrativaClinica);
  const hasUnifiedNarrativa = Boolean(narrativaClinicaRaw);
  const narrativaLower = narrativaClinicaRaw.toLowerCase();

  const estadoGeneralRaw = safeText(g.orientacion).replace(/[.;,\s]+$/, '');
  const customEstadoGeneral = lowerFirstIfNotAcronym(stripLeadingPaciente(estadoGeneralRaw));

  const obsFreeRaw = safeText(g.observacionEntrevista).replace(/[.;,\s]+$/, '');
  const obsFreeClean = lowerFirstIfNotAcronym(stripLeadingObservacionPrefix(obsFreeRaw));
  const obsFreeLower = obsFreeClean.toLowerCase();
  const obsDedupLower = hasUnifiedNarrativa ? narrativaLower : obsFreeLower;

  const clinObsItems = [];
  const pushClinObs = (text, skipPattern, ignoreGenericNormal = false) => {
    if (!text) return;
    if (skipPattern && skipPattern.test(obsDedupLower)) return;
    const normalized = lowerFirstIfNotAcronym(
      stripLeadingPaciente(String(text).replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())
    ).replace(/[.;,\s]+$/, '');
    if (!normalized) return;
    if (ignoreGenericNormal && GENERIC_NORMAL_CLIN_RE.test(normalized)) return;
    if (obsDedupLower && obsDedupLower.includes(normalized.toLowerCase())) return;
    clinObsItems.push(normalized);
  };

  if (cl.hidratacion === 'deshidratacion') {
    pushClinObs('signos de deshidratación', /deshidrat/i);
  } else if (cl.hidratacion === 'sobrecarga') {
    pushClinObs('signos de sobrecarga de líquidos', /sobrecarga/i);
  }
  if (typeof cl.musculo === 'string' && ['leve', 'moderada', 'severa'].includes(cl.musculo)) {
    pushClinObs(`pérdida ${cl.musculo} de masa muscular`, /masa\s+muscular|depleci[oó]n\s+muscular|atrofia\s+muscular|sarcopenia/i);
  }
  if (typeof cl.grasa === 'string' && ['leve', 'moderada', 'severa'].includes(cl.grasa)) {
    pushClinObs(`pérdida ${cl.grasa} de grasa subcutánea`, /grasa\s+subcut|tejido\s+adiposo|pan[ií]culo\s+adiposo/i);
  }
  const edemaLabel = ownGet(EDEMA_NOTE_LABELS, cl.edema);
  if (edemaLabel) {
    pushClinObs(edemaLabel, /\bedema/i);
  }
  if (cl.ascitis === 'si') {
    pushClinObs('ascitis', /\bascitis/i);
  }
  if (cl.fuerza === 'disminuida') {
    pushClinObs('fuerza de prensión disminuida', /prensi[oó]n|dinamometr[ií]a|fuerza\s+muscular/i);
  }
  if (safeText(cl.piel)) pushClinObs(safeText(cl.piel), null, true);
  if (safeText(cl.oral)) pushClinObs(safeText(cl.oral), null, true);
  if (safeText(cl.otros)) pushClinObs(safeText(cl.otros), null, true);

  let observacionBody = '';
  if (obsFreeClean && clinObsItems.length > 0) {
    observacionBody = `${obsFreeClean}, con ${joinSpanishList(clinObsItems)}`;
  } else if (obsFreeClean) {
    observacionBody = obsFreeClean;
  } else if (clinObsItems.length > 0) {
    observacionBody = joinSpanishList(clinObsItems);
  }

  const anamnesisClauses = [];

  if (!hasUnifiedNarrativa) {
    const notasDietRaw = safeText(d.notas).replace(/[.;,\s]+$/, '');
    const notasDietClean = lowerFirstIfNotAcronym(stripLeadingAnamnesisPrefix(notasDietRaw));
    if (notasDietClean) {
      anamnesisClauses.push(notasDietClean);
    }
  }

  const apetitoText = safeText(d.apetito);
  const skipApetito = hasUnifiedNarrativa && /\b(apetit[a-záéíóúüñ]*|hipor[eé]xi[a-záéíóúüñ]*|anor[eé]xi[a-záéíóúüñ]*|inapetent[a-záéíóúüñ]*|inapetenci[a-záéíóúüñ]*|disminuci[oó]n\s+del\s+apetito)\b/i.test(narrativaLower);
  if (apetitoText && !skipApetito) {
    const apRaw = apetitoText.replace(/[.;,\s]+$/, '');
    const apClean = apRaw.replace(/^apetito\s+/i, '').trim().toLowerCase();
    if (apClean) {
      if (apClean.includes('disminuido') || apClean.includes('bajo') || apClean.includes('hiporexia')) {
        anamnesisClauses.push('apetito disminuido');
      } else if (apClean.includes('bueno') || apClean.includes('bien') || apClean.includes('conservado') || apClean.includes('normal')) {
        anamnesisClauses.push('apetito conservado');
      } else {
        anamnesisClauses.push(`apetito ${apClean}`);
      }
    }
  }

  const narrativaSinIngestaNoAlimentaria = narrativaLower.replace(
    /\bingesta\s+(?:h[ií]drica|de\s+(?:agua|l[ií]quidos?|medicamentos?|f[aá]rmacos?|alcohol))\b/gi,
    ''
  );
  const skipIngesta = hasUnifiedNarrativa && /\bingesta\b/i.test(narrativaSinIngestaNoAlimentaria);
  if (d.ingesta && !skipIngesta) {
    if (d.ingesta === '>75') anamnesisClauses.push('ingesta oral adecuada (> 75 % de lo requerido)');
    else if (d.ingesta === '50-75') anamnesisClauses.push('ingesta oral disminuida (50–75 % de lo requerido)');
    else if (d.ingesta === '<50') anamnesisClauses.push('ingesta oral deficiente (< 50 % de lo requerido)');
  }

  const recallFilledCount = isPlainObject(d.rec)
    ? Object.values(d.rec).filter(meal => isPlainObject(meal) && safeText(meal.txt)).length
    : 0;
  const skipRecall = hasUnifiedNarrativa && /\btiempos?\s+de\s+comida\b/i.test(narrativaLower);
  if (recallFilledCount > 0 && !skipRecall) {
    anamnesisClauses.push(`realizar ${recallFilledCount} ${recallFilledCount === 1 ? 'tiempo' : 'tiempos'} de comida habituales`);
  }

  const aguaText = safeTextOrNum(d.agua);
  const skipAgua = hasUnifiedNarrativa && /\b(agua|h[ií]dric\w*|l[ií]quidos?)\b/i.test(narrativaLower);
  if (aguaText && !skipAgua) {
    const aguaClean = aguaText
      .replace(/^(?:consumo\s+de\s+agua\s*(?:de\s*)?|agua\s*(?:de\s*)?)/i, '')
      .replace(/[.;,\s]+$/, '');
    if (aguaClean) {
      anamnesisClauses.push(`consumo de agua de ${aguaClean}`);
    }
  }

  const SINT_NOTE_LABELS = {
    nauseas: 'náuseas',
    vomito: 'vómitos',
    diarrea: 'diarrea',
    estrenimiento: 'estreñimiento',
    disfagia: 'disfagia',
    odinofagia: 'odinofagia',
    dolor: 'dolor abdominal',
    distension: 'distensión abdominal',
    pirosis: 'pirosis / reflujo gastroesofágico',
    hiporexia: 'hiporexia',
    saciedad: 'saciedad temprana',
    disgeusia: 'disgeusia',
    mucositis: 'mucositis oral',
    masticacion: 'dificultad para la masticación'
  };

  const SINT_DEDUP_PATTERNS = {
    nauseas: /n[aá]usea/i,
    vomito: /v[oó]mit|emesis/i,
    diarrea: /diarre/i,
    estrenimiento: /estre[nñ]imient|constipaci/i,
    disfagia: /disfagi/i,
    odinofagia: /odinofagi/i,
    dolor: /dolor\s+abdominal|epigastralgi/i,
    distension: /distensi[oó]n|flatulenci|meteorismo/i,
    pirosis: /pirosis|reflujo|erge\b/i,
    hiporexia: /hipor[eé]xi|apetit[a-záéíóúüñ]*\s+disminuid|disminuci[oó]n\s+del\s+apetito|poco\s+apetito|inapetenci/i,
    saciedad: /saciedad/i,
    disgeusia: /disgeusi/i,
    mucositis: /mucositis/i,
    masticacion: /masticaci[oó]n|masticar/i
  };

  const sintObj = isPlainObject(cl.sint) ? cl.sint : {};
  const sintActivos = Object.entries(sintObj)
    .filter(([_, v]) => Boolean(v))
    .filter(([k]) => {
      if (!hasUnifiedNarrativa) return true;
      const pat = ownGet(SINT_DEDUP_PATTERNS, k);
      return !(pat && pat.test(narrativaLower));
    })
    .map(([k]) => ownGet(SINT_NOTE_LABELS, k) || '')
    .filter(Boolean);

  if (sintActivos.length > 0) {
    anamnesisClauses.push(`presentar ${joinSpanishList(sintActivos)}`);
  }

  const supText = safeText(d.suplementos);
  const skipSup = hasUnifiedNarrativa && /\bsuplement/i.test(narrativaLower);
  if (supText && !skipSup && !/^(ningun|ningún|no\b|niega)/i.test(supText)) {
    const supClean = supText.replace(/[.;,\s]+$/, '');
    if (supClean) {
      anamnesisClauses.push(`uso de suplementos (${supClean})`);
    }
  }

  let alergiasClause = '';
  let alergiasStandalone = '';
  const alergiasText = safeText(d.alergias);
  if (alergiasText) {
    const algRaw = alergiasText.replace(/[.;,\s]+$/, '');
    const isNegatedAlergia = /^(ningun|ningún|no\b|niega|sin\b)/i.test(algRaw);
    if (isNegatedAlergia) {
      const skipNegatedAlergia = hasUnifiedNarrativa && /\bal[eé]rgi/i.test(narrativaLower);
      if (!skipNegatedAlergia) {
        alergiasClause = 'Niega alergias alimentarias.';
        alergiasStandalone = 'niega alergias alimentarias';
      }
    } else {
      const algClean = algRaw.replace(/^(?:refiere\s+)?(?:alergias?\s*(?:o\s*intolerancias?\s*)?(?:alimentarias?\s*)?(?:a\s+|:\s*)?)/i, '').trim() || algRaw;
      const algTokens = algClean
        .toLowerCase()
        .split(/[\s,;/]+|\b(?:y|e|o|de|del|la|el|los|las)\b/)
        .map(t => t.trim())
        .filter(t => t.length >= 4);
      const mentionsAllergen = algTokens.length > 0 && algTokens.every(tok => narrativaLower.includes(tok));
      // Nunca suprimir una alergia positiva solo por "intolerancia" (ej. "intolerancia a la vía oral")
      const skipPositiveAlergia = hasUnifiedNarrativa && (
        mentionsAllergen || /\bal[eé]rgi[a-záéíóúüñ]*\s+alimentari/i.test(narrativaLower)
      );
      if (!skipPositiveAlergia) {
        alergiasClause = `Refiere alergia o intolerancia alimentaria a ${algClean}.`;
        alergiasStandalone = `refiere alergia o intolerancia alimentaria a ${algClean}`;
      }
    }
  }

  let obstetricosSentence = '';
  const obstetricosText = isFem ? safeText(g.obstetricos) : '';
  const skipObstetricos = hasUnifiedNarrativa && /(?:\bgineco(?:l[oó]gic|obst[eé]tric)?|\bobst[eé]tric|\bg\d+\s*[,;/]?\s*(?:p|c|a|v)\d+|\b(?:primi|multi|nuli)gesta)/i.test(narrativaLower);
  if (obstetricosText && !skipObstetricos) {
    const obsClean = stripLeadingPaciente(obstetricosText).replace(/[.;,\s]+$/, '');
    if (obsClean) {
      obstetricosSentence = ` Antecedentes gineco-obstétricos: ${obsClean}.`;
    }
  }

  const anamnesisBody = anamnesisClauses.length > 0 ? anamnesisClauses.join(', ') : '';
  const trailingSentences = `${alergiasClause ? ` ${alergiasClause}` : ''}${obstetricosSentence}`;

  const contraindicatedDefaultOrientacion = hasContraindicatedDefaultOrientacion({
    observacionEntrevista: obsFreeClean,
    narrativaClinica: narrativaClinicaRaw,
    notasDieteticas: safeText(d.notas),
    dx: resolvedDx,
    servicio
  });

  let usedDefaultOrientacion = false;
  let parrafoIntro2 = '';

  if (hasUnifiedNarrativa) {
    // Evitar duplicación literal "Paciente ...; Paciente ..." si ocurrió al combinar fragmentos
    const cleanedNarrativa = narrativaClinicaRaw.replace(
      /(^\s*Paciente\b[^.;\n]*?[.;]\s*)(?:(?:el|la)\s+)?pacientes?\b[\s,:-]*/i,
      '$1'
    );
    const useImpersonalAnamnesis = Boolean(
      isChildUnder5 ||
      contraindicatedDefaultOrientacion ||
      /\b(anamnesis\s+indirecta|madre|padre|familiar|cuidador[a]?)\b/i.test(narrativaLower)
    );
    const unifiedParts = [normalizeSentenceSpacing(cleanedNarrativa)];
    if (clinObsItems.length > 0) {
      unifiedParts.push(
        normalizeSentenceSpacing(`Durante la valoración clínica se observa ${joinSpanishList(clinObsItems)}`)
      );
    }
    if (anamnesisBody) {
      const anamLead = useImpersonalAnamnesis
        ? 'En la anamnesis alimentaria se refiere'
        : 'En la anamnesis alimentaria refiere';
      unifiedParts.push(
        normalizeSentenceSpacing(`${anamLead} ${anamnesisBody}`)
      );
    }
    if (alergiasClause) {
      unifiedParts.push(alergiasClause);
    }
    if (obstetricosSentence.trim()) {
      unifiedParts.push(obstetricosSentence.trim());
    }
    parrafoIntro2 = normalizeSentenceSpacing(unifiedParts.filter(Boolean).join(' '));
  } else {
    const hasPatientInterviewContext = Boolean(
      parrafoIntro1 ||
      customEstadoGeneral ||
      observacionBody ||
      anamnesisBody ||
      alergiasStandalone ||
      obstetricosSentence.trim()
    );
    // Bloquear estado automático "orientado, colaborador" en menores de 5 años (lactantes y preescolares)
    const estadoGeneralClean = customEstadoGeneral
      || (hasPatientInterviewContext && !isChildUnder5 && !contraindicatedDefaultOrientacion
        ? getDefaultOrientacion(g.sexo)
        : '');
    usedDefaultOrientacion = !customEstadoGeneral && Boolean(estadoGeneralClean);

    let rawNarrativa = '';
    let forceLeadingPaciente = true;
    if (estadoGeneralClean && observacionBody && anamnesisBody) {
      rawNarrativa = `Paciente ${estadoGeneralClean}; durante la entrevista se observa ${observacionBody}. En la anamnesis alimentaria refiere ${anamnesisBody}.${trailingSentences}`;
    } else if (estadoGeneralClean && observacionBody) {
      rawNarrativa = `Paciente ${estadoGeneralClean}; durante la entrevista se observa ${observacionBody}.${trailingSentences}`;
    } else if (estadoGeneralClean && anamnesisBody) {
      rawNarrativa = `Paciente ${estadoGeneralClean}, en la anamnesis alimentaria refiere ${anamnesisBody}.${trailingSentences}`;
    } else if (estadoGeneralClean) {
      const suffix = usedDefaultOrientacion ? ' durante la entrevista' : '';
      rawNarrativa = `Paciente ${estadoGeneralClean}${suffix}.${trailingSentences}`;
    } else if (observacionBody && anamnesisBody) {
      forceLeadingPaciente = false;
      rawNarrativa = `Durante la entrevista se observa ${observacionBody}. En la anamnesis alimentaria refiere ${anamnesisBody}.${trailingSentences}`;
    } else if (observacionBody) {
      forceLeadingPaciente = false;
      rawNarrativa = `Durante la entrevista se observa ${observacionBody}.${trailingSentences}`;
    } else if (anamnesisBody) {
      rawNarrativa = `Paciente refiere en la anamnesis alimentaria ${anamnesisBody}.${trailingSentences}`;
    } else if (alergiasStandalone) {
      rawNarrativa = `Paciente ${alergiasStandalone}.${obstetricosSentence}`;
    } else if (obstetricosSentence.trim()) {
      rawNarrativa = `Paciente con ${lowerFirstIfNotAcronym(obstetricosSentence.trim())}`;
    }

    parrafoIntro2 = rawNarrativa
      ? (forceLeadingPaciente ? ensureSingleLeadingPaciente(rawNarrativa) : normalizeSentenceSpacing(rawNarrativa))
      : '';
  }

  // D. Datos de laboratorio (solo parámetros con valor numérico válido; omite sección completa si está vacía)
  const bioFlagByKey = {};
  if (Array.isArray(safeC.bio)) {
    safeC.bio.forEach(item => {
      if (item && item.k) bioFlagByKey[item.k] = item.flag || null;
    });
  }
  const isBioAltered = (k) => Boolean(bioFlagByKey[k] && bioFlagByKey[k].level !== 'ok');

  const hemoEntries = [];
  const pushHemo = (text, altered) => hemoEntries.push({ text, isAltered: Boolean(altered) });

  let resolvedHemo = safeC.hemograma && typeof safeC.hemograma === 'object' ? safeC.hemograma : null;
  if (!resolvedHemo && b.hemograma && typeof b.hemograma === 'object' && !Array.isArray(b.hemograma)) {
    const hasAnyRawHemo = Object.values(b.hemograma).some(v => parseValidLabValue(v) !== null);
    if (hasAnyRawHemo) {
      resolvedHemo = evaluateHemograma(b.hemograma, {
        sexo: g.sexo,
        edad: edadTotalAnos,
        legacyHemoglobina: b.hemoglobina
      });
    }
  }

  const hemoFilled = Array.isArray(resolvedHemo?.filledItems) ? resolvedHemo.filledItems : [];
  const hasHemoHb = hemoFilled.some(it => it && it.k === 'hemoglobina' && parseValidLabValue(it.v) !== null);

  const legacyHb = parseValidLabValue(b.hemoglobina);
  if (!hasHemoHb && legacyHb !== null) {
    const hbAltered = !isInfantUnder6Months && (legacyHb.numeric < anemiaCutoff || legacyHb.numeric > 16);
    pushHemo(`Hemoglobina ${legacyHb.display} g/dL`, hbAltered);
  }

  hemoFilled.forEach(it => {
    if (!it || typeof it !== 'object') return;
    const parsed = parseValidLabValue(it.v);
    if (parsed === null) return;
    const unit = formatHemogramaUnitAscii(it.u);
    let label = ownGet(HEMO_NOTE_LABELS, it.k) || safeText(it.n);
    if (!label) return;
    // Evitar doble "%" en etiquetas como "Linfocitos %" cuando la unidad es "%"
    if (unit === '%') {
      label = String(label).replace(/\s*%+$/, '').trim();
    }
    let altered = Boolean(it.flag && it.flag.level !== 'ok');
    if (it.k === 'hemoglobina') {
      altered = !isInfantUnder6Months && (parsed.numeric < anemiaCutoff || parsed.numeric > 16);
    } else if (HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS.has(it.k) && parsed.numeric > 0) {
      altered = true;
    }
    const unitPart = unit ? ` ${unit}` : '';
    pushHemo(`${label} ${parsed.display}${unitPart}`, altered);
  });

  if (resolvedHemo?.rtl && finiteNum(resolvedHemo.rtl.value) != null) {
    const rtlDisplay = f0(resolvedHemo.rtl.value);
    if (rtlDisplay) {
      const rtlLabel = safeText(resolvedHemo.rtl.label);
      pushHemo(
        rtlLabel ? `RTL ${rtlDisplay} células/mm^3 (${rtlLabel})` : `RTL ${rtlDisplay} células/mm^3`,
        Boolean(resolvedHemo.rtl.isDepleted)
      );
    }
  }

  // Química sanguínea y electrolitos en orden alfabético (únicamente con valor numérico válido)
  const chemEntries = [];
  const pushChemRaw = (label, rawVal, unit, altered) => {
    const parsed = parseValidLabValue(rawVal);
    if (parsed === null) return;
    chemEntries.push({
      sortKey: label,
      text: `${label} ${parsed.display} ${unit}`,
      isAltered: Boolean(altered)
    });
  };

  const albParsed = parseValidLabValue(b.albumina);
  const caParsed = parseValidLabValue(b.calcio);
  const crParsed = parseValidLabValue(b.creatinina);

  pushChemRaw('Ácido úrico', b.acidoUrico, 'mg/dL', isBioAltered('acidoUrico'));
  pushChemRaw('Albúmina', b.albumina, 'g/dL', isBioAltered('albumina'));
  pushChemRaw('Amilasa', b.amilasa, 'U/L', isBioAltered('amilasa'));
  pushChemRaw('Bilirrubina directa', b.bilirrubinaDirecta, 'mg/dL', isBioAltered('bilirrubinaDirecta'));
  pushChemRaw('Bilirrubina total', b.bilirrubinaTotal, 'mg/dL', isBioAltered('bilirrubinaTotal'));
  pushChemRaw('BUN', b.bun, 'mg/dL', isBioAltered('bun'));
  pushChemRaw('Calcio', b.calcio, 'mg/dL', isBioAltered('calcio'));
  if (caParsed !== null && albParsed !== null && albParsed.numeric < 4.0 && finiteNum(safeC.caCorregido) != null) {
    chemEntries.push({
      sortKey: 'Calcio corregido',
      text: `Calcio corregido ${f1(safeC.caCorregido)} mg/dL`,
      isAltered: Boolean(safeC.caCorregidoFlag && safeC.caCorregidoFlag.level !== 'ok')
    });
  }
  pushChemRaw('Cloro', b.cloro, 'mEq/L', isBioAltered('cloro'));
  pushChemRaw('Colesterol total', b.colesterol, 'mg/dL', isBioAltered('colesterol'));
  pushChemRaw('CPK', b.cpk, 'U/L', isBioAltered('cpk'));
  pushChemRaw('Creatinina', b.creatinina, 'mg/dL', isBioAltered('creatinina'));
  pushChemRaw('Fosfatasa alcalina', b.fosfatasaAlcalina, 'U/L', isBioAltered('fosfatasaAlcalina'));
  pushChemRaw('Fósforo', b.fosforo, 'mg/dL', isBioAltered('fosforo'));
  pushChemRaw('GGT', b.ggt, 'U/L', isBioAltered('ggt'));
  pushChemRaw('Glucosa', b.glucosa, 'mg/dL', isBioAltered('glucosa'));
  pushChemRaw('Glucosa al azar', b.glucosaAzar, 'mg/dL', isBioAltered('glucosaAzar'));
  pushChemRaw('HbA1c', b.hba1c, '%', isBioAltered('hba1c'));
  pushChemRaw('HDL', b.hdl, 'mg/dL', isBioAltered('hdl'));
  pushChemRaw('LDL', b.ldl, 'mg/dL', isBioAltered('ldl'));
  pushChemRaw('Lipasa', b.lipasa, 'U/L', isBioAltered('lipasa'));
  pushChemRaw('Magnesio', b.magnesio, 'mg/dL', isBioAltered('magnesio'));
  pushChemRaw('PCR', b.pcr, 'mg/L', isBioAltered('pcr'));
  pushChemRaw('Potasio', b.potasio, 'mEq/L', isBioAltered('potasio'));
  pushChemRaw('Sodio', b.sodio, 'mEq/L', isBioAltered('sodio'));
  if (crParsed !== null && finiteNum(safeC.egfr) != null) {
    chemEntries.push({
      sortKey: 'TFG estimada (CKD-EPI 2021)',
      text: `TFG estimada (CKD-EPI 2021) ${f1(safeC.egfr)} mL/min/1.73m²`,
      isAltered: Boolean(safeC.egfrFlag && safeC.egfrFlag.level !== 'ok')
    });
  }
  pushChemRaw('TGO', b.tgo, 'U/L', isBioAltered('tgo'));
  pushChemRaw('TGP', b.tgp, 'U/L', isBioAltered('tgp'));
  pushChemRaw('Triglicéridos', b.tg, 'mg/dL', isBioAltered('tg'));
  pushChemRaw('Urea', b.urea, 'mg/dL', isBioAltered('urea'));

  chemEntries.sort((x, y) => x.sortKey.localeCompare(y.sortKey, 'es', { sensitivity: 'base' }));

  const labEntries = [
    ...hemoEntries,
    ...chemEntries.map(({ text, isAltered }) => ({ text, isAltered }))
  ];

  const hasLabs = labEntries.length > 0;
  const fechaLabsFormateada = formatDateES(b.fecha);
  const labDateShort = formatDateShortES(b.fecha);
  const labHeaderTitle = hasLabs ? 'Datos de laboratorio:' : '';

  const datosLaboratorioTexto = hasLabs
    ? `${labDateShort ? `${labDateShort} ` : ''}${labEntries.map(e => e.text).join(', ')}.`
    : '';

  // E. Datos antropométricos + Diagnóstico nutricional (estrictamente condicional, sin guiones vacíos)
  const metodoEstimacionText = resolveAntroEstimationText(a);
  const antroHeaderTitle = metodoEstimacionText
    ? `Datos antropométricos: (${metodoEstimacionText}).`
    : 'Datos antropométricos:';

  const pesoNum = num(a.peso);
  const pesoDisplay = cleanPositiveDisplay(a.peso);
  const tallaNum = num(a.talla);
  const tallaMeters = tallaNum != null && tallaNum > 0
    ? (tallaNum > 3 ? tallaNum / 100 : tallaNum)
    : null;
  const tallaM = tallaMeters != null ? tallaMeters.toFixed(2) : null;

  const imcVal = (finiteNum(safeC.imc) != null && safeC.imc > 0)
    ? safeC.imc
    : (pesoNum != null && pesoNum > 0 && tallaMeters != null && tallaMeters > 0
      ? pesoNum / (tallaMeters * tallaMeters)
      : null);

  const antroLines = [];
  if (pesoDisplay != null) {
    antroLines.push(`Peso: ${pesoDisplay} kg`);
  }
  if (tallaM != null) {
    antroLines.push(`Talla: ${tallaM} m`);
  }
  if (imcVal != null) {
    antroLines.push(`IMC: ${f2(imcVal)} kg/m2`);
  }

  // Diagnóstico nutricional dinámico:
  // Jamás aplicar cortes de IMC adulto a población pediátrica (< 19 años) ni embarazadas.
  let baseDiag = '';
  if (isEmbarazada) {
    const pregDiag = safeText(safeC.pregnancyEval?.diagnosis);
    if (pregDiag) {
      const semText = semGestClean ? ` (${semGestClean} semanas)` : '';
      baseDiag = `${pregDiag} según la gráfica para evaluación nutricional de la embarazada (Atalah / MINSAL)${semText}`;
    }
  } else if (isPediatrico) {
    const pedDiag = safeText(safeC.pediatricEval?.primaryDiagnosis);
    if (pedDiag && !safeC.pediatricEval?.error) {
      baseDiag = `${pedDiag} según las curvas de crecimiento OMS (MINSAL)`;
    }
  } else {
    const resolvedImcCl = safeC.imcCl || (imcVal != null ? classifyIMC(imcVal, edadTotalAnos) : null);
    let imcLabel = safeText(resolvedImcCl?.label);
    if (!safeC.imcCl && imcLabel) {
      if (/delgadez\s+severa/i.test(imcLabel)) imcLabel = 'Desnutrición severa';
      else if (/delgadez/i.test(imcLabel)) imcLabel = 'Desnutrición';
      else if (/bajo\s+peso.*desnutrici[oó]n/i.test(imcLabel)) imcLabel = 'Desnutrición';
      else if (/^peso\s+normal$/i.test(imcLabel)) imcLabel = 'Normopeso';
      else if (/^obesidad\s+grado/i.test(imcLabel)) imcLabel = 'Obesidad';
    }
    if (imcLabel) {
      if (isAdultoMayor) {
        const cleanSeniorLabel = imcLabel
          .replace(/\s*\(adulto mayor\)\s*/i, '')
          .trim();
        baseDiag = `${cleanSeniorLabel} según el IMC del adulto mayor (OPS)`;
      } else {
        baseDiag = `${imcLabel} según el IMC del adulto`;
      }
    }
  }

  const tamizajeParts = [];

  if (safeC.nrs2002?.completed) {
    const pts = finiteNum(safeC.nrs2002.totalScore);
    if (safeC.nrs2002.isAtRisk && pts != null) {
      tamizajeParts.push(`riesgo de desnutrición evidenciado por NRS 2002 (${pts} ${pts === 1 ? 'punto' : 'puntos'})`);
    } else if (safeC.nrs2002.isAtRisk) {
      tamizajeParts.push('riesgo de desnutrición evidenciado por NRS 2002');
    } else if (pts != null) {
      tamizajeParts.push(`sin riesgo nutricional según NRS 2002 (${pts} ${pts === 1 ? 'punto' : 'puntos'})`);
    } else {
      tamizajeParts.push('sin riesgo nutricional según NRS 2002');
    }
  }

  if (safeC.mna?.completed) {
    const totalScore = finiteNum(safeC.mna.totalScore);
    const screenScore = finiteNum(safeC.mna.screenScore);
    const isFullMna = safeC.mna.mode === 'full' && totalScore != null;
    const mnaTag = isFullMna ? 'MNA' : 'MNA-SF';
    const mnaScoreText = isFullMna
      ? `${totalScore}/30 puntos`
      : (screenScore != null ? `${screenScore}/14 puntos` : '');
    const scoreSuffix = mnaScoreText ? ` (${mnaScoreText})` : '';
    if (safeC.mna.isMalnourished) {
      tamizajeParts.push(`desnutrición evidenciada por ${mnaTag}${scoreSuffix}`);
    } else if (safeC.mna.isAtRisk) {
      tamizajeParts.push(`riesgo de malnutrición evidenciado por ${mnaTag}${scoreSuffix}`);
    } else {
      tamizajeParts.push(`estado nutricional normal según ${mnaTag}${scoreSuffix}`);
    }
  }

  if (safeC.glim?.completed && safeC.glim.isMalnourished) {
    tamizajeParts.push(
      safeC.glim.stage === 2
        ? 'desnutrición severa según criterios GLIM (Estadio 2)'
        : 'desnutrición moderada según criterios GLIM (Estadio 1)'
    );
  }

  if (safeC.refeeding?.isRisk) {
    tamizajeParts.push('riesgo de síndrome de realimentación (ASPEN 2020)');
  }

  // Hallazgo hematológico nutricional (anemia según umbrales OMS >= 6 meses)
  const hbParsed = parseValidLabValue(b.hemograma?.hemoglobina) ?? parseValidLabValue(b.hemoglobina);
  if (!isInfantUnder6Months && hbParsed !== null && hbParsed.numeric < anemiaCutoff) {
    const morphParts = [safeText(resolvedHemo?.anemia?.sizeClass), safeText(resolvedHemo?.anemia?.chromiaClass)].filter(Boolean);
    const morphSuffix = morphParts.length > 0 ? ` ${morphParts.join(' ')}` : '';
    tamizajeParts.push(
      hbParsed.numeric < severeAnemiaCutoff
        ? `anemia severa${morphSuffix}`
        : hbParsed.numeric < moderateAnemiaCutoff
          ? `anemia moderada${morphSuffix}`
          : `anemia leve${morphSuffix}`
    );
  }

  const diagParts = [baseDiag, ...tamizajeParts].filter(Boolean);
  let diagNutri = '';
  if (diagParts.length > 0) {
    const joined = diagParts.join(', ').replace(/\.+$/, '');
    diagNutri = `${baseDiag ? joined : capitalizeFirst(joined)}.`;
  }

  const hasAntroSection = antroLines.length > 0 || Boolean(diagNutri);

  // F. Requerimientos nutricionales (condicional: no muestra líneas vacías ni fabrica valores)
  const kcalkgNum = num(r.kcalkg);
  const protGkgNum = num(r.gkg?.p);
  const isKgFormula = ['kg', 'kdoqi', 'espen'].includes(r.formula);

  const reqKcalVal = (finiteNum(safeC.vct) != null && safeC.vct > 0)
    ? safeC.vct
    : (isKgFormula && kcalkgNum != null && kcalkgNum > 0 && pesoNum != null && pesoNum > 0
      ? kcalkgNum * pesoNum
      : null);

  const reqProtVal = (finiteNum(safeC.macros?.p?.g) != null && safeC.macros.p.g > 0)
    ? safeC.macros.p.g
    : (r.modo === 'gkg' && protGkgNum != null && protGkgNum > 0 && pesoNum != null && pesoNum > 0
      ? protGkgNum * pesoNum
      : null);

  const reqKcal = f0(reqKcalVal);
  const reqProt = f0(reqProtVal);
  const reqLiq = (finiteNum(safeC.liquidos) != null && safeC.liquidos > 0)
    ? f0(safeC.liquidos)
    : null;

  const reqLines = [];
  if (includeDetailedMacros) {
    if (reqKcal) {
      let calDetalle = `Calóricos: ${reqKcal} kcal/día`;
      if (finiteNum(safeC.kcalkg) != null) {
        calDetalle += ` (${f1(safeC.kcalkg)} kcal/kg/día)`;
      }
      const usesGebEta = !safeC.kgMode && r.formula !== 'riss';
      if (usesGebEta && finiteNum(safeC.geb) != null) {
        calDetalle += ` [GEB: ${f0(safeC.geb)} kcal`;
        const etaKcalVal = finiteNum(safeC.etaKcal);
        if (etaKcalVal != null && etaKcalVal > 0) {
          const etaPctVal = finiteNum(safeC.etaPct);
          calDetalle += `, ETA: +${f0(etaKcalVal)} kcal${etaPctVal != null ? ` (${etaPctVal}%)` : ''}`;
        }
        calDetalle += ']';
      }
      reqLines.push(`${calDetalle}.`);
    }
    if (reqProt) {
      const pGkg = finiteNum(safeC.macros?.p?.gkg);
      const pPct = finiteNum(safeC.macros?.p?.pct);
      const pMeta = [];
      if (pGkg != null) pMeta.push(`${f1(pGkg)} g/kg/día`);
      if (pPct != null) pMeta.push(`${f1(pPct)}% VCT`);
      const protDetail = pMeta.length > 0 ? ` (${pMeta.join(', ')})` : '';
      reqLines.push(`Proteicos: ${reqProt} g/día${protDetail}.`);
    }
    if (finiteNum(safeC.macros?.c?.g) != null) {
      const cPct = finiteNum(safeC.macros?.c?.pct);
      const choPctText = cPct != null ? ` (${f1(cPct)}% VCT)` : '';
      reqLines.push(`Carbohidratos: ${f0(safeC.macros.c.g)} g/día${choPctText}.`);
    }
    if (finiteNum(safeC.macros?.l?.g) != null) {
      const lPct = finiteNum(safeC.macros?.l?.pct);
      const lipPctText = lPct != null ? ` (${f1(lPct)}% VCT)` : '';
      reqLines.push(`Lípidos: ${f0(safeC.macros.l.g)} g/día${lipPctText}.`);
    }
    if (reqLiq) {
      reqLines.push(`Líquidos: ${reqLiq} mL/día.`);
    }
  } else {
    if (reqKcal) reqLines.push(`Calóricos: ${reqKcal} kcal/día.`);
    if (reqProt) reqLines.push(`Proteicos: ${reqProt} g/día.`);
  }

  if (safeC.refeeding?.isRisk && reqLines.length > 0) {
    const minK = finiteNum(safeC.refeeding.initialPrescriptionKcalKg?.min) ?? 10;
    const maxK = finiteNum(safeC.refeeding.initialPrescriptionKcalKg?.max) ?? 20;
    reqLines.push(`Realimentación (ASPEN 2020): inicio progresivo con ${minK}–${maxK} kcal/kg/día y monitoreo/reposición de fósforo, potasio y magnesio.`);
  }

  const hasReqSection = reqLines.length > 0;

  // G. Prescripción dietoterapéutica (una sola línea limpia con "- " sin duplicar "Dieta")
  const primaryDietRaw = pl.riss?.customDiet || pl.riss?.primaryDiet || '';
  const secondaryDietsRaw = Array.isArray(pl.riss?.secondaryDiets) ? pl.riss.secondaryDiets : [];
  const prescripcionTexto = formatCleanDietPrescription(primaryDietRaw, secondaryDietsRaw);
  const hasPrescripcion = Boolean(prescripcionTexto);

  // H. Educación alimentaria y nutricional (desactivada por defecto; detrás del switch opcional)
  const eduParagraphs = [];
  if (includeEducation) {
    const dxLower = dxFormatted.toLowerCase();
    const rissSecLower = secondaryDietsRaw.map(formatSecondaryDietAdjective);
    const hasDiabetes = cl.pat?.dm2 || cl.pat?.dm1 || dxLower.includes('diabet');
    if (hasDiabetes || rissSecLower.includes('baja en carbohidratos simples')) {
      eduParagraphs.push(
        'Evitar el consumo de azúcares simples como refrescos, miel, mermelada, gelatina con azúcar, dulce de panela, dulces, panes dulces o bebidas azucaradas.'
      );
      eduParagraphs.push(
        'Se brinda educación alimentaria y nutricional sobre la importancia de distribuir los carbohidratos complejos en tiempos de comida fraccionados para favorecer el control glucémico y la tolerancia digestiva.'
      );
    } else {
      eduParagraphs.push(
        'Se brinda educación alimentaria y nutricional sobre la importancia de mantener horarios regulares y fraccionamiento adecuado para asegurar un aporte energético y proteico estable durante el día.'
      );
    }

    const hasHTA = cl.pat?.hta || dxLower.includes('hipertens');
    const hasRenal = cl.pat?.erc || dxLower.includes('renal') || (crParsed !== null && finiteNum(safeC.egfr) != null && safeC.egfr < 60);
    if (hasHTA || hasRenal) {
      eduParagraphs.push(
        'Se orienta a disminuir el consumo de sal, consomés, embutidos y enlatados para el control tensional y protección renal.'
      );
    }
    if (hasRenal && rissSecLower.includes('baja en potasio')) {
      eduParagraphs.push(
        'Para el control del potasio, se instruye en la técnica de remojo prolongado y doble cocción de verduras y tubérculos (descartando el agua de cocción), evitando sustitutos de sal a base de cloruro de potasio.'
      );
    }
    if (Array.isArray(g.medList) && g.medList.length > 0) {
      const medNotes = g.medList
        .filter(m => isPlainObject(m) && safeText(m.nombre))
        .map(m => {
          let txt = safeText(m.nombre);
          if (m.relacionComidas === 'con_comidas') txt += ' (tomar junto con las comidas principales)';
          else if (m.relacionComidas === 'en_ayunas') txt += ' (tomar en ayunas separado de los alimentos)';
          return txt;
        })
        .join('; ');
      if (medNotes) {
        eduParagraphs.push(`Coordinación farmacológica: sincronizar los medicamentos prescritos (${medNotes}) según los horarios de comida.`);
      }
    }
    const recsText = safeText(pl.recs);
    if (recsText) {
      const rawRecLines = recsText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (rawRecLines.length > 0) {
        eduParagraphs.push('Recomendaciones dietoterapéuticas específicas:');
        rawRecLines.forEach(l => {
          if (l.startsWith('---') || l.startsWith('===')) {
            eduParagraphs.push(`[${l.replace(/[-=]/g, '').trim()}]:`);
          } else {
            eduParagraphs.push(l.startsWith('•') || l.startsWith('-') ? l : `- ${l}`);
          }
        });
      }
    }
  }

  // Ensamblaje exacto del texto plano (respetando saltos de línea, guiones "- " y puntuación)
  const rawLines = [
    headerLine1,
    headerLine2,
    headerLine3
  ];

  if (parrafoIntro1) rawLines.push(parrafoIntro1);
  if (parrafoIntro2) rawLines.push(parrafoIntro2);

  if (hasLabs) {
    rawLines.push(labHeaderTitle, datosLaboratorioTexto);
  }

  if (hasAntroSection) {
    rawLines.push(antroHeaderTitle);
    antroLines.forEach(line => rawLines.push(`- ${line}`));
    if (diagNutri) rawLines.push(`- Diagnóstico nutricional: ${diagNutri}`);
  }

  if (hasReqSection) {
    rawLines.push('Requerimientos nutricionales:');
    reqLines.forEach(line => rawLines.push(`- ${line}`));
  }

  if (hasPrescripcion) {
    rawLines.push('Prescripción dietoterapéutica:');
    rawLines.push(`- ${prescripcionTexto}`);
  }

  if (includeEducation && eduParagraphs.length > 0) {
    rawLines.push('Educación alimentaria y nutricional:', ...eduParagraphs);
  }

  if (footerContactLine) {
    rawLines.push(footerContactLine);
  }

  const fullRawText = rawLines.join('\n');

  return {
    metadata: {
      titularNota,
      servicio,
      cama,
      expediente,
      nombre,
      responsable,
      fechaExamenes: fechaLabsFormateada,
      fechaExamenesShort: labDateShort,
      metodoEstimacion: metodoEstimacionText
    },
    headerLine1,
    headerLine2,
    headerLine3,
    footerContactLine,
    parrafoIntro1,
    parrafoIntro2,
    usedDefaultOrientacion,
    hasContraindicatedDefaultOrientacion: contraindicatedDefaultOrientacion,
    clinObsItems,
    hasLabs,
    labHeaderTitle,
    labDateShort,
    labEntries,
    datosLaboratorioTexto,
    hasAntroSection,
    antroHeaderTitle,
    antroMethodText: metodoEstimacionText,
    antroLines,
    diagNutri,
    hasReqSection,
    reqLines,
    hasPrescripcion,
    prescripcionTexto,
    includeEducationAndDetailedMacros,
    includeDetailedMacros,
    includeEducation,
    eduParagraphs,
    fullRawText
  };
}

// Helper: divide "Etiqueta: valor" para resaltar solo la etiqueta en negrita
export function splitLabelValue(line) {
  const str = String(line ?? '');
  const idx = str.indexOf(':');
  if (idx === -1) return { label: '', value: str };
  return {
    label: str.slice(0, idx + 1) + ' ',
    value: str.slice(idx + 1).trimStart()
  };
}

const SECTION_HEADER_RE = /^(Nota de |Hecho por:|NUTRICIÓN(?:$|\s·)|Datos de laboratorio:|Datos antropométricos:|Requerimientos nutricionales:|Prescripción dietoterapéutica:|Educación alimentaria y nutricional:)/i;

// Parsea texto editado manualmente en bloques semánticos compartidos por vista previa, impresión y .docx
export function parseRawClinicalNoteLines(rawText) {
  const lines = String(rawText ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let currentList = null;

  const flushList = () => {
    if (currentList) {
      blocks.push(currentList);
      currentList = null;
    }
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      blocks.push({ type: 'blank' });
      return;
    }
    if (/^[\*\-•]\s+/.test(trimmed)) {
      const content = trimmed.replace(/^[\*\-•]\s+/, '');
      if (!currentList) {
        currentList = { type: 'list', items: [] };
      }
      currentList.items.push(content);
      return;
    }
    flushList();
    const isHeader = idx < 3;
    const isSectionHeading = SECTION_HEADER_RE.test(trimmed);
    blocks.push({
      type: isHeader ? 'header' : isSectionHeading ? 'heading' : 'paragraph',
      text: trimmed,
      lineIndex: idx
    });
  });

  flushList();
  return blocks;
}

// Construye un documento Word (.docx) a partir de texto editado manualmente por el profesional
function buildDocxFromRawText(rawText) {
  const blocks = parseRawClinicalNoteLines(sanitizeXmlText(rawText));
  const children = [];

  blocks.forEach((block) => {
    if (block.type === 'blank') {
      children.push(new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: '' })] }));
    } else if (block.type === 'list') {
      block.items.forEach((content) => {
        const safeContent = sanitizeXmlText(content);
        const { label, value } = splitLabelValue(safeContent);
        children.push(new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: label
            ? [new TextRun({ text: label, bold: true }), new TextRun({ text: value })]
            : [new TextRun({ text: safeContent })]
        }));
      });
    } else if (block.type === 'header') {
      children.push(new Paragraph({
        spacing: { after: block.lineIndex < 2 ? 40 : 140 },
        children: [new TextRun({ text: sanitizeXmlText(block.text), bold: true, size: 22 })]
      }));
    } else if (block.type === 'heading') {
      const safeHeading = sanitizeXmlText(block.text);
      const { label, value } = splitLabelValue(safeHeading);
      const hasSuffix = Boolean(label && value);
      children.push(new Paragraph({
        spacing: { before: 80, after: 40 },
        children: hasSuffix
          ? [new TextRun({ text: label, bold: true, size: 22 }), new TextRun({ text: value, size: 21 })]
          : [new TextRun({ text: safeHeading, bold: true, size: 22 })]
      }));
    } else {
      children.push(new Paragraph({
        spacing: { after: 110 },
        children: [new TextRun({ text: sanitizeXmlText(block.text) })]
      }));
    }
  });

  return new Document({
    styles: {
      default: {
        document: {
          run: { font: 'Arial', size: 21, color: '111827' },
          paragraph: { spacing: { line: 276, after: 100 } }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }
          }
        },
        children
      }
    ]
  });
}

// Genera el documento Word (.docx) nativo con formato hospitalario limpio y condicional
export async function generateClinicalNoteDocx(p, c, customNoteData = null, rawTextOverride = null) {
  if (typeof rawTextOverride === 'string') {
    const sanitizedRaw = sanitizeXmlText(rawTextOverride);
    if (!sanitizedRaw.trim()) {
      throw new Error('La nota editada está vacía. Escriba contenido o restaure la nota automática antes de descargar.');
    }
    const editedDoc = buildDocxFromRawText(sanitizedRaw);
    return await Packer.toBlob(editedDoc);
  }

  const note = isPlainObject(customNoteData) ? customNoteData : generateClinicalNoteData(p, c);
  const safeAntroLines = Array.isArray(note.antroLines)
    ? note.antroLines.filter(line => typeof line === 'string' && line.trim())
    : [];
  const safeLabEntries = Array.isArray(note.labEntries)
    ? note.labEntries.filter(entry => isPlainObject(entry) && typeof entry.text === 'string' && entry.text.trim())
    : [];
  const safeReqLines = Array.isArray(note.reqLines)
    ? note.reqLines.filter(line => typeof line === 'string' && line.trim())
    : [];
  const safeEduParagraphs = Array.isArray(note.eduParagraphs)
    ? note.eduParagraphs.filter(parr => typeof parr === 'string' && parr.trim())
    : [];

  const headerLine1 = safeText(note.headerLine1);
  const headerLine2 = safeText(note.headerLine2);
  const headerLine3 = safeText(note.headerLine3) || 'NUTRICIÓN';
  const footerContactLine = safeText(note.footerContactLine);
  const parrafoIntro1 = safeText(note.parrafoIntro1);
  const parrafoIntro2 = safeText(note.parrafoIntro2);
  const labDateShort = safeText(note.labDateShort);
  const labHeaderTitle = safeText(note.labHeaderTitle) || 'Datos de laboratorio:';
  const antroMethodText = safeText(note.antroMethodText);
  const diagNutri = safeText(note.diagNutri);
  const prescripcionTexto = safeText(note.prescripcionTexto);

  const children = [
    // A. Encabezado hospitalario (3 líneas)
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: sanitizeXmlText(headerLine1), bold: true, size: 22 })]
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: sanitizeXmlText(headerLine2), bold: true, size: 21 })]
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun({ text: sanitizeXmlText(headerLine3), bold: true, size: 22 })]
    })
  ];

  // B. Identificación y narrativa clínica
  if (parrafoIntro1) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({ text: sanitizeXmlText(parrafoIntro1) })]
      })
    );
  }
  if (parrafoIntro2) {
    children.push(
      new Paragraph({
        spacing: { after: 140 },
        children: [new TextRun({ text: sanitizeXmlText(parrafoIntro2) })]
      })
    );
  }

  // C. Datos de laboratorio (solo si existen laboratorios con valores válidos)
  if (note.hasLabs && safeLabEntries.length > 0) {
    const labRuns = [
      ...(labDateShort ? [new TextRun({ text: `${sanitizeXmlText(labDateShort)} ` })] : []),
      ...safeLabEntries.flatMap((entry, idx) => [
        new TextRun({ text: sanitizeXmlText(entry.text), bold: Boolean(entry.isAltered) }),
        new TextRun({ text: idx < safeLabEntries.length - 1 ? ', ' : '.' })
      ])
    ];
    children.push(
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: sanitizeXmlText(labHeaderTitle), bold: true, size: 22 })]
      }),
      new Paragraph({
        spacing: { after: 140 },
        children: labRuns
      })
    );
  }

  // D. Datos antropométricos + Diagnóstico nutricional
  if (note.hasAntroSection) {
    const antroTitleRuns = antroMethodText
      ? [
          new TextRun({ text: 'Datos antropométricos: ', bold: true, size: 22 }),
          new TextRun({ text: `(${sanitizeXmlText(antroMethodText)}).`, size: 21 })
        ]
      : [new TextRun({ text: 'Datos antropométricos:', bold: true, size: 22 })];

    children.push(
      new Paragraph({
        spacing: { after: 40 },
        children: antroTitleRuns
      })
    );

    safeAntroLines.forEach((line, idx) => {
      const safeLine = sanitizeXmlText(line);
      const { label, value } = splitLabelValue(safeLine);
      const isLast = !diagNutri && idx === safeAntroLines.length - 1;
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: isLast ? 140 : 40 },
          children: label
            ? [new TextRun({ text: label, bold: true }), new TextRun({ text: value })]
            : [new TextRun({ text: safeLine })]
        })
      );
    });

    if (diagNutri) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 140 },
          children: [
            new TextRun({ text: 'Diagnóstico nutricional: ', bold: true }),
            new TextRun({ text: sanitizeXmlText(diagNutri) })
          ]
        })
      );
    }
  }

  // E. Requerimientos nutricionales
  if (note.hasReqSection && safeReqLines.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: 'Requerimientos nutricionales:', bold: true, size: 22 })]
      })
    );
    safeReqLines.forEach((line, idx) => {
      const safeLine = sanitizeXmlText(line);
      const { label, value } = splitLabelValue(safeLine);
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: idx === safeReqLines.length - 1 ? 120 : 40 },
          children: label
            ? [new TextRun({ text: label, bold: true }), new TextRun({ text: value })]
            : [new TextRun({ text: safeLine })]
        })
      );
    });
  }

  // F. Prescripción dietoterapéutica
  if (note.hasPrescripcion && prescripcionTexto) {
    children.push(
      new Paragraph({
        spacing: { before: 40, after: 40 },
        children: [new TextRun({ text: 'Prescripción dietoterapéutica:', bold: true, size: 22 })]
      }),
      new Paragraph({
        bullet: { level: 0 },
        spacing: { after: 140 },
        children: [new TextRun({ text: sanitizeXmlText(prescripcionTexto) })]
      })
    );
  }

  // G. Educación alimentaria y nutricional (solo si el switch opcional está activado)
  if (note.includeEducation && safeEduParagraphs.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: 'Educación alimentaria y nutricional:', bold: true, size: 22 })]
      }),
      ...safeEduParagraphs.map(pText => new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({ text: sanitizeXmlText(pText) })]
      }))
    );
  }

  if (footerContactLine) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 40 },
        children: [new TextRun({ text: sanitizeXmlText(footerContactLine), size: 19, color: '4B5563' })]
      })
    );
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: 'Arial',
            size: 21, // 10.5 pt
            color: '111827'
          },
          paragraph: {
            spacing: {
              line: 276, // 1.15 line spacing
              after: 100
            }
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440, // 1 inch = 2.54 cm
              bottom: 1440,
              left: 1440,
              right: 1440
            }
          }
        },
        children
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  return blob;
}

// Descarga directa del archivo .docx con sanitización segura de nombre y limpieza diferida de ObjectURL
export async function downloadClinicalNoteDocx(p, c, customNoteData = null, rawTextOverride = null) {
  const blob = await generateClinicalNoteDocx(p, c, customNoteData, rawTextOverride);

  const rawNombre = typeof p?.gen?.nombre === 'string' ? p.gen.nombre : '';
  const safePatientName = rawNombre
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚüÜñÑ_ ]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60) || 'Paciente';

  const rawFecha = typeof p?.gen?.fecha === 'string' ? p.gen.fecha.trim() : '';
  const safeDateStr = /^\d{4}-\d{2}-\d{2}$/.test(rawFecha) ? rawFecha : getLocalDateISO();

  const filename = `Nota_Nutricional_${safePatientName}_${safeDateStr}.docx`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  try {
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
  } finally {
    if (a.parentNode) a.parentNode.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
