// Motor de Redacción y Generación de Notas de Atención Nutricional Hospitalaria
// Basado en el modelo PAN (Proceso de Atención Nutricional) y estándares clínicos hospitalarios.

import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle
} from 'docx';
import {
  formatHemogramaUnitAscii,
  parseHemogramaNum
} from '../data/hemogramaDatabase.js';

const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const f0 = n => n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US');
const f1 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const f2 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(2);
const fs = n => n == null ? '—' : (n > 0.049 ? '+' : n < -0.049 ? '-' : '') + Math.abs(n).toFixed(1);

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
    .replace(/^\d+[\.)\-:]\s*/, '')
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
    // Respetar el formato del clínico pero limpiar espacios/puntuación y bajar inicial si procede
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

// Ordena, limpia, deduplica y normaliza diagnósticos médicos en MAYÚSCULAS o desordenados
export function formatMedicalDiagnosis(rawDx) {
  if (!rawDx || !String(rawDx).trim()) return 'en estudio clínico';

  const parts = String(rawDx)
    .split(/[\n;+|•]+|,(?!\d)/)
    .map(normalizeDiagnosisItem)
    .filter(Boolean);

  if (parts.length === 0) return 'en estudio clínico';

  // Deduplicar sin distinguir mayúsculas/minúsculas
  const seen = new Set();
  const unique = [];
  for (const item of parts) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  // Si hay múltiples diagnósticos, ordenarlos alfabéticamente para una presentación clínica ordenada
  const ordered = unique.length > 1
    ? [...unique].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
    : unique;

  return joinSpanishList(ordered);
}

// Genera la redacción clínica estructurada en texto plano y secciones
export function generateClinicalNoteData(p, c) {
  const g = p.gen || {};
  const a = p.antro || {};
  const b = p.bio || {};
  const cl = p.clin || {};
  const d = p.dieta || {};
  const r = p.req || {};
  const pl = p.plan || {};

  const sexoStr = g.sexo === 'M' ? 'masculino' : g.sexo === 'F' ? 'femenino' : 'no especificado';
  const isFem = g.sexo === 'F';
  const isEmbarazada = Boolean(c.isEmbarazada || g.embarazada);
  const isPediatrico = Boolean(c.isPediatrico);

  // A. Encabezado institucional
  const servicio = g.servicio || 'Unidad de Cuidados Intermedios Adultos';
  const cama = g.cama ? String(g.cama).padStart(2, '0') : '01';
  const expediente = g.expediente || 'S/N';
  const nombre = g.nombre || 'Paciente sin nombre';
  const responsable = g.responsable || 'Lic. Nutricionista Clínico';

  const headerLine1 = `${servicio} ${cama}`;
  const headerLine2 = `${expediente} ${nombre}----- Hecho por ${responsable} NUTRICIÓN`;

  // B. Información clínica y evaluación nutricional
  // Párrafo 1: Identificación clínica, estancia, motivo y diagnósticos
  let edadTexto = '';
  if (g.edad) {
    edadTexto = `${g.edad} años`;
    if (g.edadMeses) edadTexto += `, ${g.edadMeses} meses`;
  } else if (g.edadMeses) {
    edadTexto = `${g.edadMeses} meses`;
  } else {
    edadTexto = 'edad no especificada';
  }

  const deihTexto = g.deih ? `en su ${g.deih} DEIH` : 'durante su estancia hospitalaria';
  const motivoTexto = g.motivo ? `ingreso hospitalario por ${g.motivo.trim().replace(/[.;\s]+$/, '')}` : 'ingreso hospitalario para manejo y soporte nutricional especializado';
  const diaEvolTexto = g.diaEvolucion ? `, actualmente en su ${g.diaEvolucion} día de evolución de la enfermedad` : '';

  let dxTexto = formatMedicalDiagnosis(g.dx);
  if (isEmbarazada && g.semGestacional && !dxTexto.toLowerCase().includes('embarazo')) {
    dxTexto = dxTexto === 'en estudio clínico'
      ? `embarazo de ${g.semGestacional} semanas`
      : `embarazo de ${g.semGestacional} semanas, ${dxTexto}`;
  }

  const parrafoIntro1 = `Paciente del sexo ${sexoStr} de ${edadTexto}, ${deihTexto}, ${motivoTexto}${diaEvolTexto}, con diagnóstico médico: ${dxTexto}.`;

  // Párrafo 2: Anamnesis alimentaria, apetito, síntomas digestivos, antecedentes y alergias
  const orientacionTexto = g.orientacion ? g.orientacion.trim().replace(/[.;\s]+$/, '') : (isFem ? 'orientada y colaboradora durante el interrogatorio' : 'orientado y colaborador durante el interrogatorio');
  
  let apetitoDesc = 'se encuentra conservado';
  if (d.apetito) {
    const ap = d.apetito.toLowerCase();
    if (ap.includes('disminuido') || ap.includes('bajo') || ap.includes('hiporexia')) apetitoDesc = 'se encuentra disminuido';
    else if (ap.includes('bueno') || ap.includes('bien')) apetitoDesc = 'se encuentra bien';
    else apetitoDesc = `se encuentra ${d.apetito.toLowerCase()}`;
  }

  const sintActivos = Object.entries(cl.sint || {}).filter(([_, v]) => Boolean(v)).map(([k]) => {
    const map = {
      nauseas: 'náuseas',
      vomito: 'vómitos ocasionales',
      diarrea: 'diarrea',
      estrenimiento: 'estreñimiento',
      disfagia: 'dificultad para deglutir (disfagia)',
      odinofagia: 'dolor al tragar (odinofagia)',
      dolor: 'dolor abdominal',
      distension: 'distensión abdominal',
      pirosis: 'pirosis / reflujo gastroesofágico',
      hiporexia: 'hiporexia',
      saciedad: 'saciedad temprana',
      disgeusia: 'alteración del gusto (disgeusia)',
      mucositis: 'lesiones orales / mucositis',
      masticacion: 'dificultad para la masticación'
    };
    return map[k] || k;
  });

  let sintTexto = 'sin síntomas gastrointestinales agudos referidos en el momento de la evaluación';
  if (sintActivos.length > 0) {
    sintTexto = `refiere ${sintActivos.join(', ')} como síntoma gastrointestinal`;
  }

  const numTiempos = pl.menu ? Object.values(pl.menu).filter(v => v && String(v).trim()).length : 0;
  const tiemposTexto = numTiempos >= 4 ? `realizando ${numTiempos} tiempos de comida al día` : 'realizando los 3 tiempos de comida principales al día';

  let obstetricosTexto = '';
  if (isFem && g.obstetricos) {
    obstetricosTexto = ` Con antecedentes gineco-obstétricos de ${g.obstetricos.trim().replace(/[.;\s]+$/, '')}.`;
  } else if (isEmbarazada && g.semGestacional) {
    obstetricosTexto = ` Con gestación actual en evolución de ${g.semGestacional} semanas.`;
  }

  let antecedentesTexto = '';
  if (g.antecedentes && g.antecedentes.trim()) {
    antecedentesTexto = ` Antecedentes: ${g.antecedentes.trim().replace(/[.;\s]+$/, '')}.`;
  }

  const alergiasTexto = d.alergias && d.alergias.trim() && !d.alergias.toLowerCase().includes('ningun')
    ? `Refiere alergia a: ${d.alergias.trim()}.`
    : 'Niega alergias alimentarias.';

  const parrafoIntro2 = `Paciente ${orientacionTexto}, en anamnesis alimentaria refiere que su apetito ${apetitoDesc}, ${tiemposTexto}, sin complicaciones de masticación ni aversión por alimentos específicos; ${sintTexto}.${obstetricosTexto}${antecedentesTexto} ${alergiasTexto}`;

  // C. Datos de laboratorio (con detección exacta de exámenes alterados y fecha)
  const bioFlagByKey = {};
  (c.bio || []).forEach(item => {
    if (item && item.k) bioFlagByKey[item.k] = item.flag || null;
  });
  const isBioAltered = (k) => Boolean(bioFlagByKey[k] && bioFlagByKey[k].level !== 'ok');

  const labEntries = [];
  const pushLab = (text, altered) => labEntries.push({ text, isAltered: Boolean(altered) });

  const hemoFilled = Array.isArray(c.hemograma?.filledItems) ? c.hemograma.filledItems : [];
  const hasHemoHb = hemoFilled.some(it => it.k === 'hemoglobina');

  const legacyHbVal = parseHemogramaNum(b.hemoglobina);
  if (!hasHemoHb && legacyHbVal != null) {
    pushLab(`Hemoglobina: ${legacyHbVal} g/dL`, legacyHbVal < 12 || legacyHbVal > 16);
  }
  hemoFilled.forEach(it => {
    pushLab(`${it.n}: ${it.v} ${formatHemogramaUnitAscii(it.u)}`, Boolean(it.flag && it.flag.level !== 'ok'));
  });
  if (c.hemograma?.rtl) {
    pushLab(
      `RTL: ${f0(c.hemograma.rtl.value)} células/mm^3 (${c.hemograma.rtl.label})`,
      Boolean(c.hemograma.rtl.isDepleted)
    );
  }
  if (num(b.glucosa) != null) pushLab(`Glucosa en ayunas: ${b.glucosa} mg/dL`, isBioAltered('glucosa'));
  if (num(b.glucosaAzar) != null) pushLab(`Glucosa general sin ayunas: ${b.glucosaAzar} mg/dL`, isBioAltered('glucosaAzar'));
  if (num(b.hba1c) != null) pushLab(`HbA1c: ${b.hba1c} %`, isBioAltered('hba1c'));
  if (num(b.creatinina) != null) pushLab(`Creatinina: ${b.creatinina} mg/dL`, isBioAltered('creatinina'));
  if (num(b.bun) != null) pushLab(`BUN: ${b.bun} mg/dL`, isBioAltered('bun'));
  if (num(b.urea) != null) pushLab(`Urea: ${b.urea} mg/dL`, isBioAltered('urea'));
  if (num(b.acidoUrico) != null) pushLab(`Ácido úrico: ${b.acidoUrico} mg/dL`, isBioAltered('acidoUrico'));
  if (c.egfr != null) pushLab(`TFG estimada (CKD-EPI 2021): ${f1(c.egfr)} mL/min/1.73m²`, Boolean(c.egfrFlag && c.egfrFlag.level !== 'ok'));
  if (num(b.bilirrubinaTotal) != null) pushLab(`Bilirrubina total: ${b.bilirrubinaTotal} mg/dL`, isBioAltered('bilirrubinaTotal'));
  if (num(b.bilirrubinaDirecta) != null) pushLab(`Bilirrubina directa: ${b.bilirrubinaDirecta} mg/dL`, isBioAltered('bilirrubinaDirecta'));
  if (num(b.tgo) != null) pushLab(`TGO (AST): ${b.tgo} U/L`, isBioAltered('tgo'));
  if (num(b.tgp) != null) pushLab(`TGP (ALT): ${b.tgp} U/L`, isBioAltered('tgp'));
  if (num(b.fosfatasaAlcalina) != null) pushLab(`Fosfatasa alcalina: ${b.fosfatasaAlcalina} U/L`, isBioAltered('fosfatasaAlcalina'));
  if (num(b.ggt) != null) pushLab(`GGT: ${b.ggt} U/L`, isBioAltered('ggt'));
  if (num(b.amilasa) != null) pushLab(`Amilasa sérica: ${b.amilasa} U/L`, isBioAltered('amilasa'));
  if (num(b.lipasa) != null) pushLab(`Lipasa sérica: ${b.lipasa} U/L`, isBioAltered('lipasa'));
  if (num(b.cpk) != null) pushLab(`CPK: ${b.cpk} U/L`, isBioAltered('cpk'));
  if (num(b.sodio) != null) pushLab(`Sodio: ${b.sodio} mEq/L`, isBioAltered('sodio'));
  if (num(b.potasio) != null) pushLab(`Potasio: ${b.potasio} mEq/L`, isBioAltered('potasio'));
  if (num(b.cloro) != null) pushLab(`Cloro: ${b.cloro} mEq/L`, isBioAltered('cloro'));
  if (num(b.calcio) != null) pushLab(`Calcio: ${b.calcio} mg/dL`, isBioAltered('calcio'));
  if (c.caCorregido != null) pushLab(`Calcio corregido: ${f1(c.caCorregido)} mg/dL`, Boolean(c.caCorregidoFlag && c.caCorregidoFlag.level !== 'ok'));
  if (num(b.fosforo) != null) pushLab(`Fósforo: ${b.fosforo} mg/dL`, isBioAltered('fosforo'));
  if (num(b.magnesio) != null) pushLab(`Magnesio: ${b.magnesio} mg/dL`, isBioAltered('magnesio'));
  if (num(b.albumina) != null) pushLab(`Albúmina: ${b.albumina} g/dL`, isBioAltered('albumina'));
  if (num(b.pcr) != null) pushLab(`PCR: ${b.pcr} mg/L`, isBioAltered('pcr'));
  if (num(b.colesterol) != null) pushLab(`Colesterol total: ${b.colesterol} mg/dL`, isBioAltered('colesterol'));
  if (num(b.ldl) != null) pushLab(`LDL: ${b.ldl} mg/dL`, isBioAltered('ldl'));
  if (num(b.hdl) != null) pushLab(`HDL: ${b.hdl} mg/dL`, isBioAltered('hdl'));
  if (num(b.tg) != null) pushLab(`Triglicéridos: ${b.tg} mg/dL`, isBioAltered('tg'));

  const fechaLabsFormateada = formatDateES(b.fecha);
  const labHeaderTitle = fechaLabsFormateada
    ? `Datos de laboratorio (${fechaLabsFormateada})`
    : 'Datos de laboratorio';

  const datosLaboratorioTexto = labEntries.length > 0
    ? labEntries.map(e => e.text).join(', ') + '.'
    : 'No se cuenta con reporte de exámenes de laboratorio recientes en el expediente al momento de la nota.';

  // D. Datos Antropométricos
  const tallaM = num(a.talla) ? (num(a.talla) / 100).toFixed(2) : (a.talla || '—');
  const antroLines = [
    `Peso actual: ${a.peso ? a.peso + ' kg' : '—'}`,
    `Talla: ${tallaM} mt`,
    `IMC: ${c.imc != null ? f2(c.imc) + ' kg/m²' : '—'}`
  ];
  const pesoSecoDisplay = c.pesoSeco != null ? f1(c.pesoSeco) : (a.pesoSeco || null);
  if (pesoSecoDisplay) antroLines.push(`Peso seco estimado: ${pesoSecoDisplay} kg${c.imcSeco != null ? ' (IMC peso seco: ' + f2(c.imcSeco) + ' kg/m²)' : ''}`);
  if (a.habitual) antroLines.push(`Peso habitual: ${a.habitual} kg${c.cambio != null ? ' (cambio: ' + fs(-c.cambio) + ' %)' : ''}`);
  if (c.pi != null) antroLines.push(`Peso ideal (Hamwi): ${f1(c.pi)} kg`);
  if (c.pAj != null && c.pAj !== num(a.peso)) antroLines.push(`Peso ajustado: ${f1(c.pAj)} kg`);
  if (a.cintura) antroLines.push(`Circunferencia de cintura: ${a.cintura} cm`);
  if (c.icc != null) antroLines.push(`Índice cintura/cadera: ${f2(c.icc)}`);
  if (a.cb) antroLines.push(`Circunferencia de brazo (CMB): ${a.cb} cm`);
  if (a.pc) antroLines.push(`Perímetro cefálico: ${a.pc} cm`);

  // E. Diagnóstico nutricional
  let diagNutri = '';
  if (isEmbarazada && c.pregnancyEval) {
    diagNutri = `${c.pregnancyEval.diagnosis} según la gráfica para evaluación nutricional de la embarazada según índice de masa corporal (MINSAL) con gestación de ${g.semGestacional || 'edad gestacional activa'} semanas; meta de ganancia ponderal recomendada de ${c.pregnancyEval.targetGain}`;
  } else if (isPediatrico && c.pediatricEval?.primaryDiagnosis) {
    diagNutri = `${c.pediatricEval.primaryDiagnosis} según las curvas de crecimiento de la Organización Mundial de la Salud (OMS 2006/2007 - MINSAL)`;
  } else if (c.imcCl) {
    diagNutri = `${c.imcCl.label} según criterios de la Organización Mundial de la Salud (OMS)`;
  } else {
    diagNutri = 'Estado nutricional en evaluación';
  }

  // Hallazgos clínicos agregados al diagnóstico
  const hallazgosDiag = [];
  const hbVal = parseHemogramaNum(
    b.hemograma?.hemoglobina !== '' && b.hemograma?.hemoglobina != null ? b.hemograma.hemoglobina : b.hemoglobina
  );

  // Punto de corte OMS ajustado por contexto fisiológico, edad y sexo (evita falsos positivos)
  const edadAnosNum = parseHemogramaNum(g.edad);
  const edadMesesNum = parseHemogramaNum(g.edadMeses);
  const edadTotalAnos = edadAnosNum != null
    ? edadAnosNum + ((edadMesesNum || 0) / 12)
    : (edadMesesNum != null ? edadMesesNum / 12 : null);

  let anemiaCutoff = 12.0; // Mujer adulta / sexo no especificado / base SIS
  if (isEmbarazada) {
    anemiaCutoff = 11.0; // OMS gestación
  } else if (isPediatrico && edadTotalAnos != null && edadTotalAnos < 15) {
    anemiaCutoff = edadTotalAnos < 5 ? 11.0 : edadTotalAnos < 12 ? 11.5 : 12.0; // OMS pediatría
  } else if (g.sexo === 'M') {
    anemiaCutoff = 13.0; // OMS varón >= 15 años
  }

  if (hbVal != null && hbVal < anemiaCutoff) {
    const morphSuffix = c.hemograma?.anemia && (c.hemograma.anemia.sizeClass || c.hemograma.anemia.chromiaClass)
      ? ` ${[c.hemograma.anemia.sizeClass, c.hemograma.anemia.chromiaClass].filter(Boolean).join(' ')}`
      : '';
    const severeCutoff = isEmbarazada ? 7.0 : 8.0;
    hallazgosDiag.push(
      hbVal < severeCutoff
        ? `anemia severa${morphSuffix}`
        : hbVal < 10
          ? `anemia moderada${morphSuffix}`
          : `anemia leve${morphSuffix}`
    );
  }
  if (c.hemograma?.rtl?.isDepleted) {
    hallazgosDiag.push(`depleción inmunológica nutricional por RTL (${f0(c.hemograma.rtl.value)} células/mm^3, ${c.hemograma.rtl.label.toLowerCase()})`);
  }
  if (num(b.glucosa) != null && num(b.glucosa) < 70) hallazgosDiag.push('hipoglucemia en ayunas');
  else if (num(b.glucosa) != null && num(b.glucosa) >= 126) hallazgosDiag.push('descontrol glucémico en ayunas');
  if (num(b.glucosaAzar) != null && num(b.glucosaAzar) < 70) hallazgosDiag.push('hipoglucemia sin ayunas');
  else if (num(b.glucosaAzar) != null && num(b.glucosaAzar) >= 200) hallazgosDiag.push('hiperglucemia sin ayunas');
  if (num(b.potasio) != null && num(b.potasio) > 5.0) hallazgosDiag.push('hiperpotasemia');
  if (num(b.creatinina) != null && num(b.creatinina) > (isFem ? 1.1 : 1.3)) hallazgosDiag.push('compromiso de la función renal');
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
  if (c.cambio != null && c.cambio >= 5) hallazgosDiag.push(`pérdida de peso significativa (${f1(c.cambio)} %)`);
  if (c.nrs2002?.completed && c.nrs2002.isAtRisk) {
    hallazgosDiag.push(`riesgo nutricional por NRS-2002 (${c.nrs2002.totalScore}/7 pts)`);
  }
  if (c.glim?.completed && c.glim.isMalnourished) {
    hallazgosDiag.push(c.glim.stage === 2 ? 'desnutrición severa según criterios GLIM (Estadio 2)' : 'desnutrición moderada según criterios GLIM (Estadio 1)');
  }
  if (c.mna?.completed && (c.mna.isAtRisk || c.mna.isMalnourished)) {
    const mnaScoreText = c.mna.mode === 'full' ? `${c.mna.totalScore}/30 pts` : `${c.mna.screenScore}/14 pts MNA-SF`;
    hallazgosDiag.push(
      c.mna.isMalnourished
        ? `malnutrición según MNA (${mnaScoreText})`
        : `riesgo de malnutrición según MNA (${mnaScoreText})`
    );
  }

  if (hallazgosDiag.length > 0) {
    diagNutri += `; con ${hallazgosDiag.join(', ')} asociada a cuadro clínico de base`;
  }
  diagNutri += '.';

  // F. Requerimientos nutricionales
  const reqKcal = c.vct != null ? f0(c.vct) : (r.kcalkg && a.peso ? f0(num(r.kcalkg) * num(a.peso)) : '—');
  const reqProt = c.macros?.p?.g != null ? f0(c.macros.p.g) : (r.gkg?.p && a.peso ? f0(num(r.gkg.p) * num(a.peso)) : '—');
  const reqLiq = c.liquidos != null ? f0(c.liquidos) : '—';

  let calDetalle = `Calóricos: ${reqKcal} kcal/día`;
  if (c.kcalkg != null) calDetalle += ` (${f1(c.kcalkg)} kcal/kg/día)`;
  if (c.geb != null) {
    calDetalle += ` [GEB: ${f0(c.geb)} kcal`;
    if (c.etaKcal) calDetalle += `, ETA: +${f0(c.etaKcal)} kcal (${c.etaPct ?? 10}%)`;
    calDetalle += ']';
  }

  const reqLines = [
    calDetalle,
    `Proteicos: ${reqProt} g/día${c.macros?.p?.gkg != null ? ' (' + f1(c.macros.p.gkg) + ' g/kg/día, ' + f1(c.macros.p.pct) + '% VCT)' : ''}`
  ];
  if (c.macros) {
    reqLines.push(`Carbohidratos: ${f0(c.macros.c.g)} g/día (${f1(c.macros.c.pct)}% VCT)`);
    reqLines.push(`Lípidos: ${f0(c.macros.l.g)} g/día (${f1(c.macros.l.pct)}% VCT)`);
  }
  if (c.liquidos != null) {
    reqLines.push(`Líquidos: ${reqLiq} mL/día`);
  }

  // G. Prescripción dietoterapéutica
  const rissName = pl.riss?.primaryDiet ? (pl.riss.primaryDiet === 'blanda' ? 'Dieta Blanda' : pl.riss.primaryDiet === 'embarazada' ? 'Dieta de la Embarazada' : pl.riss.primaryDiet === 'pediatrica' ? 'Dieta Pediátrica' : 'Dieta Hospitalaria') : 'Dieta normal / equilibrada';
  const rissSec = (pl.riss?.secondaryDiets || []).map(s => {
    const names = {
      hipocalorica: 'hipocalórica',
      baja_cho: 'baja en carbohidratos simples',
      hipoproteica: 'hipoprotéica',
      hiperproteica: 'hiperprotéica',
      hiposodica_leve: 'hiposódica leve',
      hiposodica_moderada: 'hiposódica moderada',
      hiposodica_estricta: 'hiposódica estricta',
      baja_grasa: 'baja en grasa',
      baja_potasio: 'baja en potasio',
      baja_fosforo: 'baja en fósforo',
      alta_fibra: 'alta en fibra'
    };
    return names[s] || s;
  });

  let prescripcionTexto = rissName;
  if (rissSec.length > 0) {
    prescripcionTexto += ` (${rissSec.join(', ')})`;
  }

  const sCfg = pl.snackConfig || 'both';
  if (sCfg === 'none') {
    prescripcionTexto += ' con fraccionamiento en 3 tiempos de comida principales según lineamientos hospitalarios RIISS.';
  } else if (sCfg === 'pm_only') {
    prescripcionTexto += ' con fraccionamiento en 4 tiempos de comida (Desayuno, Almuerzo, Merienda PM y Cena) según lineamientos hospitalarios RIISS.';
  } else if (sCfg === 'am_only') {
    prescripcionTexto += ' con fraccionamiento en 4 tiempos de comida (Desayuno, Merienda AM, Almuerzo y Cena) según lineamientos hospitalarios RIISS.';
  } else {
    prescripcionTexto += ' con fraccionamiento en 5 tiempos de comida según lineamientos hospitalarios RIISS.';
  }

  // H. Educación alimentaria y nutricional (Párrafos clínicos naturales como en el ejemplo)
  const eduParagraphs = [];

  // Párrafo 1: Azúcares simples y carbohidratos
  const hasDiabetes = cl.pat?.dm2 || cl.pat?.dm1 || dxTexto.toLowerCase().includes('diabet');
  if (hasDiabetes || rissSec.includes('baja en carbohidratos simples')) {
    eduParagraphs.push(
      'Evitar el consumo de azúcares simples como: refrescos, miel, mermelada, gelatina con azúcar, dulce de panela, dulces, panes dulces o paletas azucaradas.'
    );
    eduParagraphs.push(
      'Se brinda educación alimentaria y nutricional sobre la importancia de realizar los 3 tiempos de comida principales y distribuir los carbohidratos en refrigerios saludables fraccionados para favorecer el control glucémico, prevenir cetosis gestacional o hipoglucemias y mejorar la tolerancia gástrica ante síntomas digestivos.'
    );
  } else {
    eduParagraphs.push(
      'Se brinda educación alimentaria y nutricional sobre la importancia de realizar los 3 tiempos de comida principales y 2 refrigerios saludables fraccionados para asegurar un aporte energético y de nutrientes estable durante el día.'
    );
  }

  // Párrafo 2: Selección de alimentos y proteínas magras
  eduParagraphs.push(
    'Se recomienda priorizar en sus tiempos de comida el consumo de vegetales sin almidón, legumbres, frutas enteras con moderación, cereales integrales y proteínas de alto valor biológico principalmente magras como el pescado, aves sin piel, claras de huevo y lácteos bajos en grasa, moderando el consumo de carnes rojas y embutidos.'
  );

  // Párrafo 3: Selección de grasas y cocción
  eduParagraphs.push(
    'Se orienta sobre la selección de grasas saludables en cantidades moderadas como el aceite de oliva, aguacate o semillas, evitando frituras, manteca y grasas saturadas, tanto para el control metabólico como por precaución ante sobrecarga digestiva y presencia de vómitos o náuseas.'
  );

  // Párrafo 4: Hidratación
  const liqTarget = reqLiq !== '—' ? `${reqLiq} mL/día` : 'abundante';
  eduParagraphs.push(
    `En cuanto a bebidas, se recomienda priorizar el consumo de agua pura (${liqTarget}) y sueros de rehidratación oral sin azúcar si hay pérdidas, evitando estrictamente refrescos, gaseosas, jugos azucarados y bebidas endulzadas.`
  );

  // Párrafo 5: Sodio y prevención cardiovascular/renal
  const hasHTA = cl.pat?.hta || dxTexto.toLowerCase().includes('hipertens');
  const hasRenal = cl.pat?.erc || dxTexto.toLowerCase().includes('renal') || (c.egfr != null && c.egfr < 60);
  if (hasHTA || hasRenal) {
    eduParagraphs.push(
      'Se recomendó disminuir el consumo de sal, consomés, cubitos, embutidos y enlatados debido a sus antecedentes de hipertensión esencial y como medida preventiva para la protección de la función renal y el control tensional.'
    );
  }

  // Párrafo 6: Cuidados de medicamentos o técnicas especiales
  if (hasRenal && rissSec.includes('baja en potasio')) {
    eduParagraphs.push(
      'Para el control del potasio, se instruyó a la paciente/familia en la técnica de remojo prolongado y doble cocción de verduras y tubérculos (descartando el agua de primer hervor), evitando el uso de sales dietéticas formuladas con cloruro de potasio.'
    );
  }

  if (g.medList && g.medList.length > 0) {
    const medNotes = g.medList.map(m => {
      let txt = `${m.nombre}`;
      if (m.relacionComidas === 'con_comidas') txt += ' (tomar estrictamente junto con las comidas principales)';
      else if (m.relacionComidas === 'en_ayunas') txt += ' (tomar en ayunas separado de los alimentos)';
      return txt;
    }).join('; ');
    eduParagraphs.push(`Coordinación farmacológica: Sincronizar los medicamentos prescritos (${medNotes}) según los horarios de comidas establecidos para evitar interferencias en su absorción.`);
  }

  // Párrafo 7: Recomendaciones clínicas específicas prescritas en el plan del paciente
  if (p.plan?.recs && p.plan.recs.trim()) {
    const rawLines = p.plan.recs
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean);

    if (rawLines.length > 0) {
      eduParagraphs.push('Recomendaciones dietoterapéuticas específicas prescritas al paciente:');
      rawLines.forEach(l => {
        if (l.startsWith('---') || l.startsWith('===')) {
          eduParagraphs.push(`[${l.replace(/[-=]/g, '').trim()}]:`);
        } else {
          eduParagraphs.push(l.startsWith('•') || l.startsWith('-') ? l : `• ${l}`);
        }
      });
    }
  }

  // Generar texto plano completo (para visualización, copiado o edición rápida)
  const fullRawText = [
    headerLine1,
    headerLine2,
    '',
    parrafoIntro1,
    '',
    parrafoIntro2,
    '',
    labHeaderTitle,
    datosLaboratorioTexto,
    '',
    'Datos Antropométricos:',
    ...antroLines,
    '',
    `Diagnóstico nutricional: ${diagNutri}`,
    '',
    'Requerimientos nutricionales:',
    ...reqLines,
    '',
    `Prescripción dietoterapéutica: ${prescripcionTexto}`,
    '',
    ...eduParagraphs
  ].join('\n');

  return {
    metadata: { servicio, cama, expediente, nombre, responsable, fechaExamenes: fechaLabsFormateada },
    headerLine1,
    headerLine2,
    parrafoIntro1,
    parrafoIntro2,
    labHeaderTitle,
    labEntries,
    datosLaboratorioTexto,
    antroLines,
    diagNutri,
    reqLines,
    prescripcionTexto,
    eduParagraphs,
    fullRawText
  };
}

// Genera el documento Word (.docx) nativo con formato hospitalario limpio y sobrio
export async function generateClinicalNoteDocx(p, c, customNoteData = null) {
  const note = customNoteData || generateClinicalNoteData(p, c);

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
              after: 120  // 6 pt after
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
              top: 1440,    // 1 inch = 2.54 cm
              bottom: 1440,
              left: 1440,
              right: 1440
            }
          }
        },
        children: [
          // A. Encabezado institucional
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: note.headerLine1,
                bold: true,
                size: 22
              })
            ]
          }),
          new Paragraph({
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: note.headerLine2,
                bold: true,
                size: 22
              })
            ]
          }),

          // B. Información clínica y evaluación nutricional
          new Paragraph({
            spacing: { after: 140 },
            children: [
              new TextRun({ text: note.parrafoIntro1 })
            ]
          }),
          new Paragraph({
            spacing: { after: 180 },
            children: [
              new TextRun({ text: note.parrafoIntro2 })
            ]
          }),

          // C. Datos de laboratorio (con exámenes alterados resaltados en negrita)
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({ text: note.labHeaderTitle || 'Datos de laboratorio', bold: true, size: 22 })
            ]
          }),
          new Paragraph({
            spacing: { after: 180 },
            children: Array.isArray(note.labEntries) && note.labEntries.length > 0
              ? [
                  ...note.labEntries.flatMap((entry, idx) => [
                    new TextRun({ text: entry.text, bold: Boolean(entry.isAltered) }),
                    new TextRun({ text: idx < note.labEntries.length - 1 ? ', ' : '.' })
                  ])
                ]
              : [new TextRun({ text: note.datosLaboratorioTexto || '' })]
          }),

          // D. Datos Antropométricos
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({ text: 'Datos Antropométricos:', bold: true, size: 22 })
            ]
          }),
          ...note.antroLines.map(line => new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: line })
            ]
          })),

          // E. Diagnóstico nutricional
          new Paragraph({
            spacing: { before: 120, after: 180 },
            children: [
              new TextRun({ text: 'Diagnóstico nutricional: ', bold: true }),
              new TextRun({ text: note.diagNutri })
            ]
          }),

          // F. Requerimientos nutricionales
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({ text: 'Requerimientos nutricionales:', bold: true, size: 22 })
            ]
          }),
          ...note.reqLines.map(line => new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: line })
            ]
          })),

          // G. Prescripción dietoterapéutica
          new Paragraph({
            spacing: { before: 120, after: 180 },
            children: [
              new TextRun({ text: 'Prescripción dietoterapéutica: ', bold: true }),
              new TextRun({ text: note.prescripcionTexto })
            ]
          }),

          // H. Educación alimentaria y nutricional
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({ text: 'Educación alimentaria y nutricional:', bold: true, size: 22 })
            ]
          }),
          ...note.eduParagraphs.map(pText => new Paragraph({
            spacing: { after: 140 },
            children: [
              new TextRun({ text: pText })
            ]
          }))
        ]
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  return blob;
}

// Descarga directa del archivo .docx
export async function downloadClinicalNoteDocx(p, c, customNoteData = null) {
  const blob = await generateClinicalNoteDocx(p, c, customNoteData);
  const patientName = (p.gen?.nombre || 'Paciente').replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_ ]/g, '').replace(/\s+/g, '_');
  const dateStr = p.gen?.fecha || new Date().toISOString().slice(0, 10);
  const filename = `Nota_Nutricional_${patientName}_${dateStr}.docx`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
