// Motor de Redacción y Generación de Notas de Atención Nutricional Hospitalaria
// Estructura clínica hospitalaria con población dinámica desde los datos registrados del paciente.

import {
  Document,
  Packer,
  Paragraph,
  TextRun
} from 'docx';
import {
  HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS,
  formatHemogramaUnitAscii,
  parseHemogramaNum
} from '../data/hemogramaDatabase.js';
import { RISS_DIETS } from '../data/rissDatabase.js';

const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const f0 = n => n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US');
const f1 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const f2 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(2);
const fs = n => n == null || !Number.isFinite(n) ? '—' : (n > 0.049 ? '+' : n < -0.049 ? '-' : '') + Math.abs(n).toFixed(1);

// Clave de preferencias de nota aislada por cuenta de usuario (segura en equipos compartidos)
export const LEGACY_NOTE_PREFS_KEY = 'nutriclinica_note_prefs_v1';
export function getClinicalNotePrefsKey(userId) {
  const safeId = typeof userId === 'string' && userId.trim() ? userId.trim() : 'local';
  return `nutriclinica_note_prefs_v1_${safeId}`;
}

// Elimina caracteres de control ASCII inválidos en XML 1.0 antes de insertar texto en .docx
export function sanitizeXmlText(str) {
  return String(str ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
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

// Formatea YYYY-MM-DD a DD/MM/YY (formato clínico hospitalario) sin desfase de zona horaria
export function formatDateShortES(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const trimmed = isoDate.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1].slice(-2)}`;
  }
  const dmyMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1]}/${dmyMatch[2]}/${dmyMatch[3].slice(-2)}`;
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

// Acrónimos médicos que deben preservarse en formato clínico oficial al normalizar diagnósticos
const MEDICAL_ACRONYMS = {
  dm: 'DM', dm1: 'DM1', dm2: 'DM2', hta: 'HTA', erc: 'ERC', epoc: 'EPOC',
  vih: 'VIH', sida: 'SIDA', acv: 'ACV', evc: 'EVC', iam: 'IAM', icc: 'ICC',
  tce: 'TCE', imc: 'IMC', tfg: 'TFG', ira: 'IRA', irc: 'IRC', itu: 'ITU',
  ivu: 'IVU', uci: 'UCI', ucia: 'UCIA', ucin: 'UCIN', les: 'LES', tb: 'TB',
  tbc: 'TBC', erge: 'ERGE', sii: 'SII', eii: 'EII', tea: 'TEA', sop: 'SOP',
  tvp: 'TVP', tep: 'TEP', sca: 'SCA', fa: 'FA', bav: 'BAV', saos: 'SAOS',
  pcr: 'PCR', tgo: 'TGO', tgp: 'TGP', ggt: 'GGT', cpk: 'CPK', ldh: 'LDH',
  ldl: 'LDL', hdl: 'HDL', vldl: 'VLDL', tsh: 'TSH', t3: 'T3', t4: 'T4',
  vhb: 'VHB', vhc: 'VHC', 'covid-19': 'COVID-19', 'sars-cov-2': 'SARS-CoV-2',
  glim: 'GLIM', 'nrs-2002': 'NRS-2002', mna: 'MNA', 'mna-sf': 'MNA-SF', riiss: 'RIISS', oms: 'OMS', ops: 'OPS',
  minsal: 'MINSAL', ada: 'ADA', kdoqi: 'KDOQI', aspen: 'ASPEN', espen: 'ESPEN',
  deih: 'DEIH', hba1c: 'HbA1c', nac: 'NAC', g1: 'G1', g2: 'G2', g3a: 'G3a',
  g3b: 'G3b', g4: 'G4', g5: 'G5'
};

const ROMAN_NUMERALS = new Set(['i', 'ii', 'iii', 'iv', 'v', 'vi']);
const ROMAN_CONTEXT = new Set(['grado', 'estadio', 'tipo', 'clase', 'etapa', 'nivel', 'estadio:', 'grado:', 'tipo:']);

function normalizeDiagnosisItem(raw) {
  const cleaned = String(raw || '')
    .replace(/^[\s\-•*·]+/, '')
    .replace(/^(?:p\s*)?\d+(?:[\)\-:]|\.(?!\d))\s*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[.;,\s]+$/, '')
    .trim();
  if (!cleaned) return '';

  // Detectar si el texto viene en MAYÚSCULAS o con mayúsculas desordenadas
  const letters = cleaned.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  const upperCount = (letters.match(/[A-ZÁÉÍÓÚÜÑ]/g) || []).length;
  const isAllOrMostlyCaps = letters.length >= 3 && (upperCount / letters.length) >= 0.65;
  const hasWeirdMixedCaps = /[a-záéíóúüñ][A-ZÁÉÍÓÚÜÑ]/.test(cleaned) && !/HbA1c|pH|mEq|dL/i.test(cleaned);

  if (!isAllOrMostlyCaps && !hasWeirdMixedCaps) {
    return cleaned;
  }

  const formatSubToken = (sub, prevWord) => {
    const match = sub.match(/^([^a-záéíóúüñ0-9]*)([a-záéíóúüñ0-9-]+)([^a-záéíóúüñ0-9]*)$/i);
    if (!match) return sub;
    const [, pre, core, post] = match;
    if (MEDICAL_ACRONYMS[core]) {
      return `${pre}${MEDICAL_ACRONYMS[core]}${post}`;
    }
    if (ROMAN_NUMERALS.has(core) && ROMAN_CONTEXT.has(prevWord)) {
      return `${pre}${core.toUpperCase()}${post}`;
    }
    return `${pre}${core}${post}`;
  };

  const tokens = cleaned.toLowerCase().split(' ');
  return tokens.map((tok, idx) => {
    const prevWord = idx > 0 ? tokens[idx - 1].replace(/[^a-záéíóúüñ:]/g, '') : '';
    if (tok.includes('/')) {
      return tok.split('/').map((part, pIdx) => formatSubToken(part, pIdx === 0 ? prevWord : '')).join('/');
    }
    return formatSubToken(tok, prevWord);
  }).join(' ');
}

function joinSpanishList(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  const last = items[items.length - 1];
  const conj = /^(i|í|hi|hí)/i.test(last) && !/^hie/i.test(last) ? ' e ' : ' y ';
  return items.slice(0, -1).join(', ') + conj + last;
}

// Normaliza y enumera los diagnósticos médicos en formato hospitalario: p1. ..., p2. ..., p3. ...
// Preserva el orden clínico prioritario introducido por el profesional (p1 = diagnóstico principal).
export function formatMedicalDiagnosis(rawDx, options = {}) {
  const { isEmbarazada = false, semGestacional = '' } = options || {};

  const preSplit = String(rawDx || '')
    .replace(/\s+(?=[pP]\s*\d+\s*[\.\):\-])/g, '\n');

  const parts = preSplit
    .split(/[\n;+|•]+|,(?!\d)/)
    .map(normalizeDiagnosisItem)
    .filter(Boolean);

  // Deduplicar preservando el orden clínico original
  const seen = new Set();
  const unique = [];
  for (const item of parts) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  if (isEmbarazada && semGestacional) {
    const hasEmbarazo = unique.some(item => /embaraz|gestaci/i.test(item));
    if (!hasEmbarazo) {
      unique.unshift(`Embarazo de ${String(semGestacional).trim()} semanas`);
    }
  }

  if (unique.length === 0) return '';

  return unique.map((item, idx) => `p${idx + 1}. ${item}`).join(', ');
}

function buildNotaTitularPrefix(rawTitular) {
  const titular = String(rawTitular || '').trim() || 'Licda. Diana Cortez';
  if (/^nota\s+de\b/i.test(titular)) {
    return titular;
  }
  if (/^(licda\.?|dra\.?|ing\.?\s+f|nut\.?\s+f|enf\.?)/i.test(titular)) {
    return `Nota de la ${titular}`;
  }
  if (/^(lic\.?|dr\.?)\b/i.test(titular)) {
    return `Nota del ${titular}`;
  }
  return `Nota de ${titular}`;
}

function normalizeDietWord(str) {
  return String(str || '')
    .replace(/hiperprotéica/gi, 'hiperproteica')
    .replace(/hipoprotéica/gi, 'hipoproteica')
    .trim();
}

function formatSecondaryDietAdjective(id) {
  const fallbackNames = {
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
  if (fallbackNames[id]) return fallbackNames[id];
  const rawName = RISS_DIET_MAP[id] || id;
  return normalizeDietWord(rawName.replace(/^dieta\s+/i, '')).toLowerCase();
}

function resolveAntroEstimationText(rawMethod) {
  const clean = String(rawMethod || '').trim();
  if (!clean) return '';
  if (ANTRO_PRESET_MAP[clean]) return ANTRO_PRESET_MAP[clean];
  return clean.replace(/^\(+/, '').replace(/[\).]+$/, '').trim();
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
  const safeP = p || {};
  const safeC = c || {};
  const opts = options || {};

  const g = safeP.gen || {};
  const a = safeP.antro || {};
  const b = safeP.bio || {};
  const cl = safeP.clin || {};
  const d = safeP.dieta || {};
  const r = safeP.req || {};
  const pl = safeP.plan || {};

  const includeDetailedMacros = Boolean(opts.includeDetailedMacros);
  const includeEducation = Boolean(opts.includeEducation);

  const sexoStr = g.sexo === 'M' ? 'masculino' : g.sexo === 'F' ? 'femenino' : 'no especificado';
  const isFem = g.sexo === 'F';
  const isEmbarazada = isFem && Boolean(safeC.isEmbarazada || g.embarazada === true || g.embarazada === 'true');
  const isPediatrico = Boolean(safeC.isPediatrico);

  // Edad total y umbrales OMS calculados antes de laboratorio y diagnóstico para coherencia total
  const edadAnosNum = parseHemogramaNum(g.edad);
  const edadMesesNum = parseHemogramaNum(g.edadMeses);
  const edadTotalAnos = edadAnosNum != null
    ? edadAnosNum + ((edadMesesNum || 0) / 12)
    : (edadMesesNum != null ? edadMesesNum / 12 : null);
  const isAdultoMayor = edadTotalAnos != null && edadTotalAnos >= 60;
  const isChildUnder5 = !isEmbarazada && edadTotalAnos != null && edadTotalAnos < 5;

  // Puntos de corte OMS (WHO 2011/2024) para anemia y severidad según edad, sexo y gestación
  let anemiaCutoff = 12.0; // Mujer adulta / sexo no especificado
  if (isEmbarazada) {
    anemiaCutoff = 11.0; // OMS gestación
  } else if (edadTotalAnos != null && edadTotalAnos < 15) {
    anemiaCutoff = edadTotalAnos < 5 ? 11.0 : edadTotalAnos < 12 ? 11.5 : 12.0; // OMS pediatría
  } else if (g.sexo === 'M') {
    anemiaCutoff = 13.0; // OMS varón >= 15 años
  }
  const severeAnemiaCutoff = (isEmbarazada || isChildUnder5) ? 7.0 : 8.0;
  const moderateAnemiaCutoff = (isEmbarazada || isChildUnder5) ? 10.0 : 11.0;

  // A. Encabezado hospitalario (3 líneas)
  const titularNota = String(g.titularNota || '').trim() || 'Licda. Diana Cortez';
  const servicio = String(g.servicio || '').trim();
  const cama = String(g.cama || '').trim();
  const expediente = String(g.expediente || '').trim();
  const nombre = String(g.nombre || '').trim();
  const responsable = String(g.responsable || '').trim();

  const notaPrefix = buildNotaTitularPrefix(titularNota);
  let hashToken = '';
  const detailParts = [];
  if (expediente) {
    hashToken = `#${expediente}`;
    if (nombre) detailParts.push(nombre);
    if (servicio && cama) detailParts.push(`${servicio} Cama ${cama}`);
    else if (servicio) detailParts.push(servicio);
    else if (cama) detailParts.push(`Cama ${cama}`);
  } else if (cama) {
    hashToken = `#${cama}`;
    if (servicio) detailParts.push(servicio);
    if (nombre) detailParts.push(nombre);
  } else {
    if (servicio) detailParts.push(servicio);
    if (nombre) detailParts.push(nombre);
  }

  const detailStr = detailParts.join(' · ');
  let headerLine1 = `${notaPrefix} - # –`;
  if (hashToken && detailStr) {
    headerLine1 = `${notaPrefix} - ${hashToken} – ${detailStr}`;
  } else if (hashToken) {
    headerLine1 = `${notaPrefix} - ${hashToken}`;
  } else if (detailStr) {
    headerLine1 = `${notaPrefix} – ${detailStr}`;
  }

  const headerLine2 = responsable ? `Hecho por: ${responsable}` : 'Hecho por:';
  const headerLine3 = 'NUTRICIÓN';

  // B. Párrafo 1: Identificación clínica, estancia (DEIH) y diagnósticos médicos (p1, p2, ...)
  let edadTexto = 'edad no especificada';
  const hasPosYears = edadAnosNum != null && edadAnosNum > 0;
  const hasPosMonths = edadMesesNum != null && edadMesesNum > 0;
  const yrWord = edadAnosNum === 1 ? 'año' : 'años';
  const moWord = edadMesesNum === 1 ? 'mes' : 'meses';

  if (hasPosYears && hasPosMonths) {
    edadTexto = `${g.edad} ${yrWord} y ${g.edadMeses} ${moWord} de edad`;
  } else if (hasPosYears) {
    edadTexto = `${g.edad} ${yrWord} de edad`;
  } else if (hasPosMonths) {
    edadTexto = `${g.edadMeses} ${moWord} de edad`;
  } else if (edadAnosNum === 0 && edadMesesNum === 0) {
    edadTexto = 'recién nacido';
  }

  const cleanDeih = String(g.deih || '').replace(/\s*deih\s*/gi, '').trim();
  const deihSegment = cleanDeih ? ` en su ${cleanDeih} DEIH` : '';

  const cleanDiaEvol = String(g.diaEvolucion || '').replace(/\s*d[ií]a\s*de\s*evoluci[oó]n\s*/gi, '').trim();
  const diaEvolSegment = cleanDiaEvol ? `, en su ${cleanDiaEvol} día de evolución` : '';

  const cleanMotivo = String(g.motivo || '').trim().replace(/[.;\s]+$/, '');
  const motivoSegment = cleanMotivo ? `, con ingreso por ${cleanMotivo}` : '';

  const dxFormatted = formatMedicalDiagnosis(g.dx, {
    isEmbarazada,
    semGestacional: g.semGestacional
  });
  const dxSegment = dxFormatted
    ? ` con diagnóstico médico de ${dxFormatted}.`
    : ' con diagnóstico médico en estudio clínico.';

  const parrafoIntro1 = `Paciente del sexo ${sexoStr} de ${edadTexto}${deihSegment}${diaEvolSegment}${motivoSegment}${dxSegment}`;

  // C. Párrafo 2: Orientación, colaboración y anamnesis alimentaria dinámica
  const orientacionTexto = String(g.orientacion || '').trim().replace(/[.;\s]+$/, '') ||
    (isFem ? 'orientada y colaboradora durante el interrogatorio' : 'orientado y colaborador durante el interrogatorio');

  const anamnesisClauses = [];

  const notasDiet = String(d.notas || '').trim().replace(/[.;\s]+$/, '');
  if (notasDiet) {
    const formattedNotas = /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(notasDiet)
      ? notasDiet.charAt(0).toLowerCase() + notasDiet.slice(1)
      : notasDiet;
    anamnesisClauses.push(formattedNotas);
  }

  if (d.apetito && String(d.apetito).trim()) {
    const ap = String(d.apetito).trim().toLowerCase();
    if (ap.includes('disminuido') || ap.includes('bajo') || ap.includes('hiporexia')) {
      anamnesisClauses.push('apetito disminuido');
    } else if (ap.includes('bueno') || ap.includes('bien') || ap.includes('conservado') || ap.includes('normal')) {
      anamnesisClauses.push('apetito conservado');
    } else {
      anamnesisClauses.push(`apetito ${ap}`);
    }
  }

  if (d.ingesta) {
    if (d.ingesta === '>75') anamnesisClauses.push('ingesta oral adecuada (> 75 % de lo requerido)');
    else if (d.ingesta === '50-75') anamnesisClauses.push('ingesta oral disminuida (50–75 % de lo requerido)');
    else if (d.ingesta === '<50') anamnesisClauses.push('ingesta oral deficiente (< 50 % de lo requerido)');
  }

  const recallFilledCount = d.rec
    ? Object.values(d.rec).filter(meal => meal && String(meal.txt || '').trim()).length
    : 0;
  if (recallFilledCount > 0) {
    anamnesisClauses.push(`realizar ${recallFilledCount} ${recallFilledCount === 1 ? 'tiempo' : 'tiempos'} de comida habituales`);
  }

  if (d.agua && String(d.agua).trim()) {
    anamnesisClauses.push(`consumo de agua de ${String(d.agua).trim().replace(/[.;\s]+$/, '')}`);
  }

  const sintActivos = Object.entries(cl.sint || {}).filter(([_, v]) => Boolean(v)).map(([k]) => {
    const map = {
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
    return map[k] || k;
  });

  if (sintActivos.length > 0) {
    anamnesisClauses.push(`presentar ${joinSpanishList(sintActivos)}`);
  }

  if (d.suplementos && String(d.suplementos).trim() && !/^(ningun|ningún|no\b|niega)/i.test(String(d.suplementos).trim())) {
    anamnesisClauses.push(`uso de suplementos (${String(d.suplementos).trim().replace(/[.;\s]+$/, '')})`);
  }

  let alergiasSentence = '';
  if (d.alergias && String(d.alergias).trim()) {
    const algClean = String(d.alergias).trim().replace(/[.;\s]+$/, '');
    if (/^(ningun|ningún|no\b|niega|sin\b)/i.test(algClean)) {
      alergiasSentence = ' Niega alergias alimentarias.';
    } else {
      alergiasSentence = ` Refiere alergia o intolerancia alimentaria a ${algClean}.`;
    }
  }

  let obstetricosSentence = '';
  if (isFem && g.obstetricos && String(g.obstetricos).trim()) {
    obstetricosSentence = ` Antecedentes gineco-obstétricos: ${String(g.obstetricos).trim().replace(/[.;\s]+$/, '')}.`;
  } else if (isEmbarazada && g.semGestacional) {
    obstetricosSentence = ` Gestación actual de ${String(g.semGestacional).trim()} semanas.`;
  }

  let antecedentesSentence = '';
  if (g.antecedentes && String(g.antecedentes).trim()) {
    antecedentesSentence = ` Antecedentes: ${String(g.antecedentes).trim().replace(/[.;\s]+$/, '')}.`;
  }

  const anamnesisBody = anamnesisClauses.length > 0
    ? `${anamnesisClauses.join(', ')}.`
    : '';

  const parrafoIntro2 = anamnesisBody
    ? `Paciente ${orientacionTexto}, en la anamnesis alimentaria refiere ${anamnesisBody}${alergiasSentence}${obstetricosSentence}${antecedentesSentence}`
    : `Paciente ${orientacionTexto}.${alergiasSentence}${obstetricosSentence}${antecedentesSentence}`;

  // D. Datos de laboratorio (fecha DD/MM/YY al inicio + hemograma + química alfabética sin dos puntos, solo datos rellenados)
  const bioFlagByKey = {};
  (safeC.bio || []).forEach(item => {
    if (item && item.k) bioFlagByKey[item.k] = item.flag || null;
  });
  const isBioAltered = (k) => Boolean(bioFlagByKey[k] && bioFlagByKey[k].level !== 'ok');

  const hemoEntries = [];
  const pushHemo = (text, altered) => hemoEntries.push({ text, isAltered: Boolean(altered) });

  const hemoFilled = Array.isArray(safeC.hemograma?.filledItems) ? safeC.hemograma.filledItems : [];
  const hasHemoHb = hemoFilled.some(it => it.k === 'hemoglobina');

  const legacyHbVal = parseHemogramaNum(b.hemoglobina);
  if (!hasHemoHb && legacyHbVal != null) {
    pushHemo(`Hemoglobina ${legacyHbVal} g/dL`, legacyHbVal < anemiaCutoff || legacyHbVal > 16);
  }
  hemoFilled.forEach(it => {
    const label = HEMO_NOTE_LABELS[it.k] || it.n;
    const unit = formatHemogramaUnitAscii(it.u);
    let altered = Boolean(it.flag && it.flag.level !== 'ok');
    if (it.k === 'hemoglobina' && it.v != null) {
      // Alinear resaltado con los puntos de corte OMS específicos por edad, sexo y gestación
      altered = it.v < anemiaCutoff || it.v > 16;
    } else if (HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS.has(it.k) && it.v > 0) {
      altered = true;
    }
    pushHemo(`${label} ${it.v} ${unit}`, altered);
  });
  if (safeC.hemograma?.rtl) {
    pushHemo(
      `RTL ${f0(safeC.hemograma.rtl.value)} células/mm^3 (${safeC.hemograma.rtl.label})`,
      Boolean(safeC.hemograma.rtl.isDepleted)
    );
  }

  // Química sanguínea y electrolitos en orden alfabético (coincide con el formato hospitalario solicitado)
  const chemEntries = [];
  const pushChem = (label, value, unit, altered) => {
    chemEntries.push({
      sortKey: label,
      text: `${label} ${value} ${unit}`,
      isAltered: Boolean(altered)
    });
  };

  const albVal = num(b.albumina);
  if (num(b.acidoUrico) != null) pushChem('Ácido úrico', b.acidoUrico, 'mg/dL', isBioAltered('acidoUrico'));
  if (albVal != null) pushChem('Albúmina', b.albumina, 'g/dL', isBioAltered('albumina'));
  if (num(b.amilasa) != null) pushChem('Amilasa', b.amilasa, 'U/L', isBioAltered('amilasa'));
  if (num(b.bilirrubinaDirecta) != null) pushChem('Bilirrubina directa', b.bilirrubinaDirecta, 'mg/dL', isBioAltered('bilirrubinaDirecta'));
  if (num(b.bilirrubinaTotal) != null) pushChem('Bilirrubina total', b.bilirrubinaTotal, 'mg/dL', isBioAltered('bilirrubinaTotal'));
  if (num(b.bun) != null) pushChem('BUN', b.bun, 'mg/dL', isBioAltered('bun'));
  if (num(b.calcio) != null) pushChem('Calcio', b.calcio, 'mg/dL', isBioAltered('calcio'));
  if (safeC.caCorregido != null && albVal != null && albVal < 4.0) {
    pushChem('Calcio corregido', f1(safeC.caCorregido), 'mg/dL', Boolean(safeC.caCorregidoFlag && safeC.caCorregidoFlag.level !== 'ok'));
  }
  if (num(b.cloro) != null) pushChem('Cloro', b.cloro, 'mEq/L', isBioAltered('cloro'));
  if (num(b.colesterol) != null) pushChem('Colesterol total', b.colesterol, 'mg/dL', isBioAltered('colesterol'));
  if (num(b.cpk) != null) pushChem('CPK', b.cpk, 'U/L', isBioAltered('cpk'));
  if (num(b.creatinina) != null) pushChem('Creatinina', b.creatinina, 'mg/dL', isBioAltered('creatinina'));
  if (num(b.fosfatasaAlcalina) != null) pushChem('Fosfatasa alcalina', b.fosfatasaAlcalina, 'U/L', isBioAltered('fosfatasaAlcalina'));
  if (num(b.fosforo) != null) pushChem('Fósforo', b.fosforo, 'mg/dL', isBioAltered('fosforo'));
  if (num(b.ggt) != null) pushChem('GGT', b.ggt, 'U/L', isBioAltered('ggt'));
  if (num(b.glucosa) != null) pushChem('Glucosa', b.glucosa, 'mg/dL', isBioAltered('glucosa'));
  if (num(b.glucosaAzar) != null) pushChem('Glucosa al azar', b.glucosaAzar, 'mg/dL', isBioAltered('glucosaAzar'));
  if (num(b.hba1c) != null) pushChem('HbA1c', b.hba1c, '%', isBioAltered('hba1c'));
  if (num(b.hdl) != null) pushChem('HDL', b.hdl, 'mg/dL', isBioAltered('hdl'));
  if (num(b.ldl) != null) pushChem('LDL', b.ldl, 'mg/dL', isBioAltered('ldl'));
  if (num(b.lipasa) != null) pushChem('Lipasa', b.lipasa, 'U/L', isBioAltered('lipasa'));
  if (num(b.magnesio) != null) pushChem('Magnesio', b.magnesio, 'mg/dL', isBioAltered('magnesio'));
  if (num(b.pcr) != null) pushChem('PCR', b.pcr, 'mg/L', isBioAltered('pcr'));
  if (num(b.potasio) != null) pushChem('Potasio', b.potasio, 'mEq/L', isBioAltered('potasio'));
  if (num(b.sodio) != null) pushChem('Sodio', b.sodio, 'mEq/L', isBioAltered('sodio'));
  if (safeC.egfr != null) pushChem('TFG estimada (CKD-EPI 2021)', f1(safeC.egfr), 'mL/min/1.73m²', Boolean(safeC.egfrFlag && safeC.egfrFlag.level !== 'ok'));
  if (num(b.tgo) != null) pushChem('TGO', b.tgo, 'U/L', isBioAltered('tgo'));
  if (num(b.tgp) != null) pushChem('TGP', b.tgp, 'U/L', isBioAltered('tgp'));
  if (num(b.tg) != null) pushChem('Triglicéridos', b.tg, 'mg/dL', isBioAltered('tg'));
  if (num(b.urea) != null) pushChem('Urea', b.urea, 'mg/dL', isBioAltered('urea'));

  chemEntries.sort((x, y) => x.sortKey.localeCompare(y.sortKey, 'es', { sensitivity: 'base' }));

  const labEntries = [
    ...hemoEntries,
    ...chemEntries.map(({ text, isAltered }) => ({ text, isAltered }))
  ];

  const fechaLabsFormateada = formatDateES(b.fecha);
  const labDateShort = formatDateShortES(b.fecha);
  const labHeaderTitle = 'Datos de laboratorio:';

  const datosLaboratorioTexto = labEntries.length > 0
    ? `${labDateShort ? `${labDateShort} ` : ''}${labEntries.map(e => e.text).join(', ')}.`
    : 'Sin resultados de laboratorio registrados al momento de la evaluación.';

  // E. Datos antropométricos + Diagnóstico nutricional (como viñeta final del bloque)
  const metodoEstimacionText = resolveAntroEstimationText(a.metodoEstimacion);
  const antroHeaderTitle = metodoEstimacionText
    ? `Datos antropométricos: (${metodoEstimacionText}).`
    : 'Datos antropométricos:';

  const pesoNum = num(a.peso);
  const tallaNum = num(a.talla);
  const tallaM = tallaNum != null && tallaNum > 0 ? (tallaNum / 100).toFixed(2) : null;
  const antroLines = [
    `Peso: ${pesoNum != null && pesoNum > 0 ? `${a.peso} kg` : '— kg'}`,
    `Talla: ${tallaM != null ? `${tallaM} m` : '— m'}`,
    `IMC: ${safeC.imc != null ? `${f2(safeC.imc)} kg/m²` : '— kg/m²'}`
  ];

  const pesoSecoDisplay = safeC.pesoSeco != null ? f1(safeC.pesoSeco) : (a.pesoSeco || null);
  if (pesoSecoDisplay) {
    antroLines.push(`Peso seco estimado: ${pesoSecoDisplay} kg${safeC.imcSeco != null ? ` (IMC peso seco: ${f2(safeC.imcSeco)} kg/m²)` : ''}`);
  }
  if (a.habitual) {
    antroLines.push(`Peso habitual: ${a.habitual} kg${safeC.cambio != null ? ` (cambio: ${fs(-safeC.cambio)} %)` : ''}`);
  }
  if (a.cb) antroLines.push(`Circunferencia media del brazo (CB): ${a.cb} cm`);
  if (safeC.cmb != null) antroLines.push(`Circunferencia muscular del brazo (CMB): ${f1(safeC.cmb)} cm`);
  if (a.cintura) antroLines.push(`Circunferencia de cintura: ${a.cintura} cm`);
  if (safeC.icc != null) antroLines.push(`Índice cintura/cadera: ${f2(safeC.icc)}`);
  if (a.pc) antroLines.push(`Perímetro cefálico: ${a.pc} cm`);

  let diagNutri = '';
  if (isEmbarazada && safeC.pregnancyEval) {
    diagNutri = `${safeC.pregnancyEval.diagnosis} según la gráfica para evaluación nutricional de la embarazada (Atalah / MINSAL) con ${g.semGestacional || 'gestación activa'} semanas, meta de ganancia ponderal de ${safeC.pregnancyEval.targetGain}`;
  } else if (isPediatrico && safeC.pediatricEval?.primaryDiagnosis) {
    diagNutri = `${safeC.pediatricEval.primaryDiagnosis} según las curvas de crecimiento OMS (MINSAL)`;
  } else if (safeC.imcCl) {
    if (isAdultoMayor) {
      const cleanSeniorLabel = String(safeC.imcCl.label || '')
        .replace(/\s*\(adulto mayor\)\s*/i, '')
        .trim();
      diagNutri = `${cleanSeniorLabel} según el IMC del adulto mayor (OPS)`;
    } else {
      diagNutri = `${safeC.imcCl.label} según el IMC del adulto`;
    }
  } else {
    diagNutri = 'Estado nutricional en evaluación';
  }

  // Hallazgos de tamizaje y clínicos agregados al diagnóstico nutricional
  const hallazgosDiag = [];

  if (safeC.nrs2002?.completed) {
    const pts = safeC.nrs2002.totalScore;
    if (safeC.nrs2002.isAtRisk) {
      hallazgosDiag.push(`riesgo de desnutrición evidenciado por NRS 2002 (${pts} ${pts === 1 ? 'punto' : 'puntos'})`);
    } else if (pts != null) {
      hallazgosDiag.push(`sin riesgo nutricional según NRS 2002 (${pts} ${pts === 1 ? 'punto' : 'puntos'})`);
    } else {
      hallazgosDiag.push('sin riesgo nutricional según tamizaje NRS 2002');
    }
  }
  if (safeC.glim?.completed && safeC.glim.isMalnourished) {
    hallazgosDiag.push(
      safeC.glim.stage === 2
        ? 'desnutrición severa según criterios GLIM (Estadio 2)'
        : 'desnutrición moderada según criterios GLIM (Estadio 1)'
    );
  }
  if (safeC.mna?.completed && (safeC.mna.isAtRisk || safeC.mna.isMalnourished)) {
    const mnaScoreText = safeC.mna.mode === 'full' ? `${safeC.mna.totalScore}/30 puntos` : `${safeC.mna.screenScore}/14 puntos MNA-SF`;
    hallazgosDiag.push(
      safeC.mna.isMalnourished
        ? `malnutrición evidenciada por MNA (${mnaScoreText})`
        : `riesgo de malnutrición evidenciado por MNA (${mnaScoreText})`
    );
  }
  if (safeC.refeeding?.isRisk) {
    hallazgosDiag.push('riesgo de síndrome de realimentación (ASPEN 2020)');
  }

  const hbVal = parseHemogramaNum(
    b.hemograma?.hemoglobina !== '' && b.hemograma?.hemoglobina != null ? b.hemograma.hemoglobina : b.hemoglobina
  );

  if (hbVal != null && hbVal < anemiaCutoff) {
    const morphSuffix = safeC.hemograma?.anemia && (safeC.hemograma.anemia.sizeClass || safeC.hemograma.anemia.chromiaClass)
      ? ` ${[safeC.hemograma.anemia.sizeClass, safeC.hemograma.anemia.chromiaClass].filter(Boolean).join(' ')}`
      : '';
    hallazgosDiag.push(
      hbVal < severeAnemiaCutoff
        ? `anemia severa${morphSuffix}`
        : hbVal < moderateAnemiaCutoff
          ? `anemia moderada${morphSuffix}`
          : `anemia leve${morphSuffix}`
    );
  }
  if (safeC.hemograma?.rtl?.isDepleted) {
    hallazgosDiag.push(`depleción inmunológica nutricional por RTL (${f0(safeC.hemograma.rtl.value)} células/mm^3, ${safeC.hemograma.rtl.label.toLowerCase()})`);
  }
  if (num(b.glucosa) != null && num(b.glucosa) < 70) hallazgosDiag.push('hipoglucemia en ayunas');
  else if (num(b.glucosa) != null && num(b.glucosa) >= 126) hallazgosDiag.push('hiperglucemia en ayunas');
  if (num(b.glucosaAzar) != null && num(b.glucosaAzar) < 70) hallazgosDiag.push('hipoglucemia sin ayunas');
  else if (num(b.glucosaAzar) != null && num(b.glucosaAzar) >= 200) hallazgosDiag.push('hiperglucemia sin ayunas');

  const kVal = num(b.potasio);
  if (kVal != null && kVal > 5.0) hallazgosDiag.push('hiperpotasemia');
  else if (kVal != null && kVal < 3.5) hallazgosDiag.push('hipopotasemia');

  const pVal = num(b.fosforo);
  if (pVal != null && pVal < 2.5) hallazgosDiag.push('hipofosfatemia');

  const mgVal = num(b.magnesio);
  if (mgVal != null && mgVal < 1.7) hallazgosDiag.push('hipomagnesemia');

  if ((num(b.creatinina) != null && num(b.creatinina) > (isFem ? 1.1 : 1.3)) || (safeC.egfr != null && safeC.egfr < 60)) {
    hallazgosDiag.push('compromiso de la función renal');
  }
  if (num(b.acidoUrico) != null && num(b.acidoUrico) > (isFem ? 6.0 : 7.0)) hallazgosDiag.push('hiperuricemia');
  if (
    (num(b.bilirrubinaTotal) != null && num(b.bilirrubinaTotal) > 1.2) ||
    (num(b.bilirrubinaDirecta) != null && num(b.bilirrubinaDirecta) > 0.3) ||
    (num(b.tgo) != null && num(b.tgo) > (isFem ? 32 : 40)) ||
    (num(b.tgp) != null && num(b.tgp) > (isFem ? 33 : 41)) ||
    (num(b.fosfatasaAlcalina) != null && num(b.fosfatasaAlcalina) > (isFem ? 104 : 129)) ||
    (num(b.ggt) != null && num(b.ggt) > (isFem ? 42 : 61))
  ) {
    hallazgosDiag.push('alteración del perfil hepático');
  }
  if ((num(b.amilasa) != null && num(b.amilasa) >= 300) || (num(b.lipasa) != null && num(b.lipasa) >= 180)) {
    hallazgosDiag.push('elevación marcada de enzimas pancreáticas (≥ 3× LSN)');
  }

  // Criterios temporales de pérdida de peso significativa (Blackburn)
  const isSignificantLoss = safeC.cambioCl
    ? (safeC.cambioCl.level === 'warn' || safeC.cambioCl.level === 'crit')
    : (safeC.cambio != null && safeC.cambio >= 5);
  if (isSignificantLoss && safeC.cambio != null && safeC.cambio > 0) {
    const perStr = safeC.per?.l ? ` en ${safeC.per.l.toLowerCase()}` : '';
    hallazgosDiag.push(`pérdida de peso significativa (${f1(safeC.cambio)} %${perStr})`);
  }

  if (hallazgosDiag.length > 0) {
    diagNutri += `, ${hallazgosDiag.join(', ')}`;
  }
  diagNutri += '.';

  // F. Requerimientos nutricionales (sin fabricar valores desde defaults cuando VCT/macros no están calculados)
  const kcalkgNum = num(r.kcalkg);
  const protGkgNum = num(r.gkg?.p);
  const isKgFormula = ['kg', 'kdoqi', 'espen'].includes(r.formula);

  const reqKcal = safeC.vct != null
    ? f0(safeC.vct)
    : (isKgFormula && kcalkgNum != null && kcalkgNum > 0 && pesoNum != null && pesoNum > 0 ? f0(kcalkgNum * pesoNum) : '—');
  const reqProt = safeC.macros?.p?.g != null
    ? f0(safeC.macros.p.g)
    : (r.modo === 'gkg' && protGkgNum != null && protGkgNum > 0 && pesoNum != null && pesoNum > 0 ? f0(protGkgNum * pesoNum) : '—');
  const reqLiq = safeC.liquidos != null ? f0(safeC.liquidos) : '—';

  const reqLines = [];
  if (includeDetailedMacros) {
    let calDetalle = `Calóricos: ${reqKcal} kcal/día`;
    if (safeC.kcalkg != null) calDetalle += ` (${f1(safeC.kcalkg)} kcal/kg/día)`;
    const usesGebEta = !safeC.kgMode && r.formula !== 'riss';
    if (usesGebEta && safeC.geb != null) {
      calDetalle += ` [GEB: ${f0(safeC.geb)} kcal`;
      if (safeC.etaKcal > 0) calDetalle += `, ETA: +${f0(safeC.etaKcal)} kcal (${safeC.etaPct ?? 10}%)`;
      calDetalle += ']';
    }
    reqLines.push(`${calDetalle}.`);
    reqLines.push(
      `Proteicos: ${reqProt} g/día${safeC.macros?.p?.gkg != null ? ` (${f1(safeC.macros.p.gkg)} g/kg/día, ${f1(safeC.macros.p.pct)}% VCT)` : ''}.`
    );
    if (safeC.macros) {
      reqLines.push(`Carbohidratos: ${f0(safeC.macros.c.g)} g/día (${f1(safeC.macros.c.pct)}% VCT).`);
      reqLines.push(`Lípidos: ${f0(safeC.macros.l.g)} g/día (${f1(safeC.macros.l.pct)}% VCT).`);
    }
    if (safeC.liquidos != null) {
      reqLines.push(`Líquidos: ${reqLiq} mL/día.`);
    }
  } else {
    reqLines.push(`Calóricos: ${reqKcal} kcal/día.`);
    reqLines.push(`Proteicos: ${reqProt} g/día.`);
  }

  if (safeC.refeeding?.isRisk) {
    const minK = safeC.refeeding.initialPrescriptionKcalKg?.min ?? 10;
    const maxK = safeC.refeeding.initialPrescriptionKcalKg?.max ?? 20;
    reqLines.push(`Realimentación (ASPEN 2020): inicio progresivo con ${minK}–${maxK} kcal/kg/día y monitoreo/reposición de fósforo, potasio y magnesio.`);
  }

  // G. Prescripción dietoterapéutica (usando nombres oficiales RIISS)
  const primaryDietId = pl.riss?.primaryDiet || '';
  const rawPrimaryName = primaryDietId ? (RISS_DIET_MAP[primaryDietId] || 'Dieta hospitalaria') : 'Dieta normal o corriente';
  const primaryName = normalizeDietWord(rawPrimaryName);
  const rissSec = (pl.riss?.secondaryDiets || []).map(formatSecondaryDietAdjective).filter(Boolean);

  let prescripcionTexto = primaryName;
  if (rissSec.length > 0) {
    prescripcionTexto += `, ${joinSpanishList(rissSec)}`;
  }

  const sCfg = pl.snackConfig;
  if (sCfg === 'none') {
    prescripcionTexto += ' fraccionada en 3 tiempos de comida';
  } else if (sCfg === 'pm_only') {
    prescripcionTexto += ' fraccionada en 4 tiempos de comida (desayuno, almuerzo, merienda PM y cena)';
  } else if (sCfg === 'am_only') {
    prescripcionTexto += ' fraccionada en 4 tiempos de comida (desayuno, merienda AM, almuerzo y cena)';
  } else if (sCfg === 'both' && (primaryDietId || rissSec.length > 0)) {
    prescripcionTexto += ' fraccionada en 5 tiempos de comida';
  }

  if (!prescripcionTexto.endsWith('.')) {
    prescripcionTexto += '.';
  }

  // H. Educación alimentaria y nutricional (opcional, desactivada por defecto para respetar el formato hospitalario conciso)
  const eduParagraphs = [];
  const dxLower = dxFormatted.toLowerCase();
  const hasDiabetes = cl.pat?.dm2 || cl.pat?.dm1 || dxLower.includes('diabet');
  if (hasDiabetes || rissSec.includes('baja en carbohidratos simples')) {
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
  const hasRenal = cl.pat?.erc || dxLower.includes('renal') || (safeC.egfr != null && safeC.egfr < 60);
  if (hasHTA || hasRenal) {
    eduParagraphs.push(
      'Se orienta a disminuir el consumo de sal, consomés, embutidos y enlatados para el control tensional y protección renal.'
    );
  }
  if (hasRenal && rissSec.includes('baja en potasio')) {
    eduParagraphs.push(
      'Para el control del potasio, se instruye en la técnica de remojo prolongado y doble cocción de verduras y tubérculos (descartando el agua de cocción), evitando sustitutos de sal a base de cloruro de potasio.'
    );
  }
  if (g.medList && g.medList.length > 0) {
    const medNotes = g.medList.map(m => {
      let txt = `${m.nombre}`;
      if (m.relacionComidas === 'con_comidas') txt += ' (tomar junto con las comidas principales)';
      else if (m.relacionComidas === 'en_ayunas') txt += ' (tomar en ayunas separado de los alimentos)';
      return txt;
    }).join('; ');
    eduParagraphs.push(`Coordinación farmacológica: sincronizar los medicamentos prescritos (${medNotes}) según los horarios de comida.`);
  }
  if (pl.recs && String(pl.recs).trim()) {
    const rawLines = String(pl.recs).split('\n').map(l => l.trim()).filter(Boolean);
    if (rawLines.length > 0) {
      eduParagraphs.push('Recomendaciones dietoterapéuticas específicas:');
      rawLines.forEach(l => {
        if (l.startsWith('---') || l.startsWith('===')) {
          eduParagraphs.push(`[${l.replace(/[-=]/g, '').trim()}]:`);
        } else {
          eduParagraphs.push(l.startsWith('•') || l.startsWith('-') ? l : `• ${l}`);
        }
      });
    }
  }

  // Texto plano completo (fiel a la estructura hospitalaria solicitada)
  const rawLines = [
    headerLine1,
    headerLine2,
    headerLine3,
    parrafoIntro1,
    parrafoIntro2,
    labHeaderTitle,
    datosLaboratorioTexto,
    antroHeaderTitle,
    ...antroLines.map(line => `* ${line}`),
    `* Diagnóstico nutricional: ${diagNutri}`,
    'Requerimientos nutricionales:',
    ...reqLines.map(line => `* ${line}`),
    'Prescripción dietoterapéutica:',
    `* ${prescripcionTexto}`
  ];

  if (includeEducation && eduParagraphs.length > 0) {
    rawLines.push('', 'Educación alimentaria y nutricional:', ...eduParagraphs);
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
    parrafoIntro1,
    parrafoIntro2,
    labHeaderTitle,
    labDateShort,
    labEntries,
    datosLaboratorioTexto,
    antroHeaderTitle,
    antroMethodText: metodoEstimacionText,
    antroLines,
    diagNutri,
    reqLines,
    prescripcionTexto,
    includeDetailedMacros,
    includeEducation,
    eduParagraphs,
    fullRawText
  };
}

// Helper: divide "Etiqueta: valor" para resaltar solo la etiqueta en negrita
export function splitLabelValue(line) {
  const idx = String(line || '').indexOf(':');
  if (idx === -1) return { label: '', value: String(line || '') };
  return {
    label: line.slice(0, idx + 1) + ' ',
    value: line.slice(idx + 1).trimStart()
  };
}

const SECTION_HEADER_RE = /^(Nota de |Hecho por:|NUTRICIÓN$|Datos de laboratorio:|Datos antropométricos:|Requerimientos nutricionales:|Prescripción dietoterapéutica:|Educación alimentaria y nutricional:)/i;

// Parsea texto editado manualmente en bloques semánticos compartidos por vista previa, impresión y .docx
export function parseRawClinicalNoteLines(rawText) {
  const lines = String(rawText || '').split('\n');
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
      children.push(new Paragraph({
        spacing: { before: 80, after: 40 },
        children: [new TextRun({ text: sanitizeXmlText(block.text), bold: true, size: 22 })]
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

// Genera el documento Word (.docx) nativo con formato hospitalario limpio y sobrio
export async function generateClinicalNoteDocx(p, c, customNoteData = null, rawTextOverride = null) {
  if (typeof rawTextOverride === 'string') {
    if (!rawTextOverride.trim()) {
      throw new Error('La nota editada está vacía. Escriba contenido o restaure la nota automática antes de descargar.');
    }
    const editedDoc = buildDocxFromRawText(rawTextOverride);
    return await Packer.toBlob(editedDoc);
  }

  const note = customNoteData || generateClinicalNoteData(p, c);

  const labRuns = Array.isArray(note.labEntries) && note.labEntries.length > 0
    ? [
        ...(note.labDateShort ? [new TextRun({ text: `${sanitizeXmlText(note.labDateShort)} ` })] : []),
        ...note.labEntries.flatMap((entry, idx) => [
          new TextRun({ text: sanitizeXmlText(entry.text), bold: Boolean(entry.isAltered) }),
          new TextRun({ text: idx < note.labEntries.length - 1 ? ', ' : '.' })
        ])
      ]
    : [new TextRun({ text: sanitizeXmlText(note.datosLaboratorioTexto || '') })];

  const antroTitleRuns = note.antroMethodText
    ? [
        new TextRun({ text: 'Datos antropométricos: ', bold: true, size: 22 }),
        new TextRun({ text: `(${sanitizeXmlText(note.antroMethodText)}).`, size: 21 })
      ]
    : [new TextRun({ text: 'Datos antropométricos:', bold: true, size: 22 })];

  const children = [
    // A. Encabezado hospitalario (3 líneas)
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: sanitizeXmlText(note.headerLine1), bold: true, size: 22 })]
    }),
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: sanitizeXmlText(note.headerLine2), bold: true, size: 21 })]
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun({ text: sanitizeXmlText(note.headerLine3 || 'NUTRICIÓN'), bold: true, size: 22 })]
    }),

    // B. Identificación y anamnesis alimentaria
    new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: sanitizeXmlText(note.parrafoIntro1) })]
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun({ text: sanitizeXmlText(note.parrafoIntro2) })]
    }),

    // C. Datos de laboratorio (exámenes alterados en negrita)
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: sanitizeXmlText(note.labHeaderTitle || 'Datos de laboratorio:'), bold: true, size: 22 })]
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: labRuns
    }),

    // D. Datos antropométricos + Diagnóstico nutricional
    new Paragraph({
      spacing: { after: 40 },
      children: antroTitleRuns
    }),
    ...note.antroLines.map(line => {
      const safeLine = sanitizeXmlText(line);
      const { label, value } = splitLabelValue(safeLine);
      return new Paragraph({
        bullet: { level: 0 },
        spacing: { after: 40 },
        children: label
          ? [new TextRun({ text: label, bold: true }), new TextRun({ text: value })]
          : [new TextRun({ text: safeLine })]
      });
    }),
    new Paragraph({
      bullet: { level: 0 },
      spacing: { after: 140 },
      children: [
        new TextRun({ text: 'Diagnóstico nutricional: ', bold: true }),
        new TextRun({ text: sanitizeXmlText(note.diagNutri) })
      ]
    }),

    // E. Requerimientos nutricionales
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: 'Requerimientos nutricionales:', bold: true, size: 22 })]
    }),
    ...note.reqLines.map(line => {
      const safeLine = sanitizeXmlText(line);
      const { label, value } = splitLabelValue(safeLine);
      return new Paragraph({
        bullet: { level: 0 },
        spacing: { after: 40 },
        children: label
          ? [new TextRun({ text: label, bold: true }), new TextRun({ text: value })]
          : [new TextRun({ text: safeLine })]
      });
    }),

    // F. Prescripción dietoterapéutica
    new Paragraph({
      spacing: { before: 100, after: 40 },
      children: [new TextRun({ text: 'Prescripción dietoterapéutica:', bold: true, size: 22 })]
    }),
    new Paragraph({
      bullet: { level: 0 },
      spacing: { after: 140 },
      children: [new TextRun({ text: sanitizeXmlText(note.prescripcionTexto) })]
    })
  ];

  // G. Educación alimentaria y nutricional (solo si fue activada)
  if (note.includeEducation && Array.isArray(note.eduParagraphs) && note.eduParagraphs.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: 'Educación alimentaria y nutricional:', bold: true, size: 22 })]
      }),
      ...note.eduParagraphs.map(pText => new Paragraph({
        spacing: { after: 120 },
        children: [new TextRun({ text: sanitizeXmlText(pText) })]
      }))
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

  const safePatientName = String(p?.gen?.nombre || '')
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_ ]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60) || 'Paciente';

  const safeDateStr = String(p?.gen?.fecha || '')
    .trim()
    .replace(/[^0-9\-]/g, '')
    .slice(0, 10) || getLocalDateISO();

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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
