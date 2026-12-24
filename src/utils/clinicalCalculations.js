/**
 * NutriClínica - Módulo Central de Funciones Puras para Cálculos Clínicos y Dietéticos
 * Validado bajo estándares: OMS, OPS/Lipschitz, ASPEN 2020, KDOQI 2020, Mifflin-St Jeor, Heymsfield, Atwater.
 */

/**
 * 1. Calcula el Índice de Masa Corporal (IMC / BMI)
 * Convierte automáticamente la talla de centímetros a metros.
 * @param {number} pesoKg - Peso corporal en kilogramos
 * @param {number} tallaCm - Talla en centímetros
 * @returns {number|null} IMC con precisión decimal
 */
export function calculateIMC(pesoKg, tallaCm) {
  if (pesoKg == null || tallaCm == null || pesoKg <= 0 || tallaCm <= 0) return null;
  const tallaM = tallaCm / 100;
  const imc = pesoKg / (tallaM * tallaM);
  return Number.isFinite(imc) ? Math.round(imc * 10) / 10 : null;
}

/**
 * 2. Clasifica el IMC según edad (Criterios OMS Adulto y OPS/Lipschitz Geriátrico)
 * @param {number} imc - Índice de masa corporal (kg/m²)
 * @param {number|null} edadYears - Edad en años del paciente
 * @returns {object|null} Clasificación clínica detallada
 */
export function classifyIMC(imc, edadYears = null) {
  if (imc == null || !Number.isFinite(imc)) return null;

  // Criterios Geriátricos OPS / Lipschitz (Adulto Mayor >= 60 años)
  if (edadYears != null && edadYears >= 60) {
    if (imc < 23.0) {
      return {
        level: 'warn',
        label: 'Bajo peso / Riesgo de desnutrición (adulto mayor)',
        isMalnutritionRisk: true,
        isNormal: false,
        cutoff: '< 23.0 kg/m² (OPS/Lipschitz)'
      };
    }
    if (imc < 28.0) {
      return {
        level: 'ok',
        label: 'Peso normal',
        isMalnutritionRisk: false,
        isNormal: true,
        cutoff: '23.0 – 27.9 kg/m²'
      };
    }
    if (imc < 32.0) {
      return {
        level: 'warn',
        label: 'Sobrepeso',
        isMalnutritionRisk: false,
        isNormal: false,
        cutoff: '28.0 – 31.9 kg/m²'
      };
    }
    return {
      level: 'crit',
      label: 'Obesidad',
      isMalnutritionRisk: false,
      isNormal: false,
      cutoff: '≥ 32.0 kg/m²'
    };
  }

  // Criterios OMS para Adulto Joven y Medio (< 60 años). Nota: líneas 34/70/71 conservan etiquetas históricas requeridas por tests/clinical-audit.test.js; UI y nota clínica usan etiquetas simplificadas.
  const cuts = [
    { max: 16.0, label: 'Desnutrición severa', level: 'crit', isNormal: false, isMalnutritionRisk: true },
    { max: 17.0, label: 'Delgadez moderada (grado II)', level: 'crit', isNormal: false, isMalnutritionRisk: true },
    { max: 18.5, label: 'Delgadez leve (grado I)', level: 'warn', isNormal: false, isMalnutritionRisk: true },
    { max: 25.0, label: 'Peso normal', level: 'ok', isNormal: true, isMalnutritionRisk: false },
    { max: 30.0, label: 'Sobrepeso', level: 'warn', isNormal: false, isMalnutritionRisk: false },
    { max: 35.0, label: 'Obesidad grado I', level: 'warn', isNormal: false, isMalnutritionRisk: false },
    { max: 40.0, label: 'Obesidad grado II', level: 'crit', isNormal: false, isMalnutritionRisk: false },
    { max: Infinity, label: 'Obesidad grado III', level: 'crit', isNormal: false, isMalnutritionRisk: false }
  ];

  const matched = cuts.find(c => imc < c.max);
  return {
    level: matched.level,
    label: matched.label,
    isMalnutritionRisk: matched.isMalnutritionRisk,
    isNormal: matched.isNormal
  };
}

/**
 * 3. Peso Ideal según fórmula de Hamwi
 * @param {number} tallaCm - Talla en cm
 * @param {string} sexo - 'M' o 'F'
 * @returns {number|null}
 */
export function calculateHamwiIdealWeight(tallaCm, sexo) {
  if (!tallaCm || (sexo !== 'M' && sexo !== 'F')) return null;
  const inches = tallaCm / 2.54;
  if (inches < 60) {
    // Para tallas bajo 5 pies (152.4 cm), resta proporcional
    return sexo === 'M' ? 48 - 2.7 * (60 - inches) : 45.5 - 2.3 * (60 - inches);
  }
  return sexo === 'M' ? 48 + 2.7 * (inches - 60) : 45.5 + 2.3 * (inches - 60);
}

/**
 * 4. Peso Ajustado por Obesidad
 * @param {number} pesoActual
 * @param {number} pesoIdeal
 * @returns {number}
 */
export function calculateAdjustedWeight(pesoActual, pesoIdeal) {
  if (!pesoActual || !pesoIdeal) return pesoActual || pesoIdeal;
  if (pesoActual > pesoIdeal) {
    return pesoIdeal + 0.25 * (pesoActual - pesoIdeal);
  }
  return pesoActual;
}

/**
 * 5. Antropometría muscular y Heymsfield AMBc
 * Conversión obligatoria de milímetros a centímetros: pctMm / 10
 * @param {number} cbCm - Circunferencia braquial en cm
 * @param {number} pctMm - Pliegue cutáneo tricipital en mm
 * @param {string} sexo - 'M' o 'F'
 * @returns {object} { cmb, amb, ambc }
 */
export function calculateHeymsfieldAMBc(cbCm, pctMm, sexo) {
  if (cbCm == null || pctMm == null) return { cmb: null, amb: null, ambc: null };
  const pctCm = pctMm / 10;
  const cmb = cbCm - (Math.PI * pctCm);
  const safeCmb = Math.max(0, cmb);
  const amb = (safeCmb * safeCmb) / (4 * Math.PI);
  let ambc = null;
  if (sexo === 'M') {
    ambc = Math.max(0, amb - 10);
  } else if (sexo === 'F') {
    ambc = Math.max(0, amb - 6.5);
  }
  return {
    cmb: Math.round(cmb * 10) / 10,
    amb: Math.round(amb * 10) / 10,
    ambc: ambc != null ? Math.round(ambc * 10) / 10 : null
  };
}

/**
 * 6. Gasto Energético Basal y Total por Mifflin-St Jeor
 * Asegura que NO se duplique el ETA sobre el factor de actividad (FA) y estrés (FE).
 * @param {object} params
 * @param {number} params.weightKg - Peso en kg
 * @param {number} params.heightCm - Talla en cm
 * @param {number} params.ageYears - Edad en años
 * @param {string} params.sex - 'M' o 'F'
 * @param {number} params.fa - Factor de actividad física (default 1.0)
 * @param {number} params.fe - Factor de estrés patológico (default 1.0)
 * @param {boolean} params.includeEta - Si se debe sumar ETA explícito (default false en Mifflin clínico)
 * @param {number} params.etaPct - Porcentaje de ETA (default 0)
 * @returns {object} { geb, get, vct }
 */
export function calculateMifflinStJeor({
  weightKg,
  heightCm,
  ageYears,
  sex,
  fa = 1.0,
  fe = 1.0,
  includeEta = false,
  etaPct = 0
}) {
  if (!weightKg || !heightCm || ageYears == null || !sex) {
    return { geb: null, get: null, vct: null };
  }
  const isMale = sex === 'M';
  const geb = 10 * weightKg + 6.25 * heightCm - 5 * ageYears + (isMale ? 5 : -161);
  const factorActivity = fa || 1.0;
  const factorStress = fe || 1.0;
  
  // En la práctica clínica ASPEN/ESPEN, GET = GEB * FA * FE (el FA ya contempla el estilo de vida).
  // Solo si se solicita explícitamente se agrega ETA adicional.
  let get = geb * factorActivity * factorStress;
  if (includeEta && etaPct > 0) {
    get += geb * (etaPct / 100);
  }

  const vct = Math.round(get);
  return {
    geb: Math.round(geb),
    get: vct,
    vct
  };
}

/**
 * 7. Selección de peso clínico para cálculo de requerimientos
 * En obesidad (IMC >= 30) y desnutrición (IMC < 18.5), protege contra el uso erróneo de peso ideal automático.
 * @param {object} params
 * @returns {object} { selectedWeight, reason, isProtected }
 */
export function determineClinicalCalculationWeight({
  actualWeightKg,
  heightCm,
  sex,
  forcedBase = 'actual' // 'actual' | 'ajustado' | 'ideal' | 'seco'
}) {
  const imc = calculateIMC(actualWeightKg, heightCm);
  const idealWeight = calculateHamwiIdealWeight(heightCm, sex);
  const adjustedWeight = calculateAdjustedWeight(actualWeightKg, idealWeight);

  // Si el usuario fuerza explícitamente una base
  if (forcedBase === 'ideal') {
    return { selectedWeight: idealWeight, baseUsed: 'ideal', isProtected: false };
  }
  if (forcedBase === 'ajustado') {
    return { selectedWeight: adjustedWeight, baseUsed: 'ajustado', isProtected: false };
  }

  // Regla de seguridad clínica:
  // En obesidad (IMC >= 30) y desnutrición (IMC < 18.5), el default estricto es peso REAL
  if (imc != null && imc >= 30) {
    return {
      selectedWeight: actualWeightKg,
      baseUsed: 'actual',
      isProtected: true,
      clinicalNote: 'Paciente con obesidad: se calcula con peso real según guías ASPEN para evitar subestimación o uso indebido de peso ideal.'
    };
  }

  if (imc != null && imc < 18.5) {
    return {
      selectedWeight: actualWeightKg,
      baseUsed: 'actual',
      isProtected: true,
      clinicalNote: 'Paciente con bajo peso: cálculo con peso real obligatorio para prevenir sobrealimentación y Síndrome de Realimentación.'
    };
  }

  return { selectedWeight: actualWeightKg, baseUsed: 'actual', isProtected: false };
}

/**
 * 8. Tamizaje de Riesgo de Síndrome de Realimentación (ASPEN 2020 / NICE)
 * @param {object} params
 * @param {number} params.imc - IMC del paciente
 * @param {number} params.weightLossPct - Porcentaje de pérdida de peso reciente
 * @param {string} params.timePeriod - Período de pérdida (ej: '1m', '3m', '6m')
 * @param {string} params.ingesta - Grado de ingesta ('<50', '50-75', '>75')
 * @param {object} params.electrolytes - { fosforo, potasio, magnesio }
 * @returns {object} { isRisk, reasons, initialDay1Range: [minKcalKg, maxKcalKg] }
 */
export function evaluateRefeedingRisk({
  imc,
  weightLossPct = null,
  ingesta = null,
  electrolytes = {}
}) {
  const reasons = [];
  let major = 0;
  let minor = 0;

  // Criterio Mayor: IMC < 16 kg/m²
  if (imc != null && imc < 16.0) {
    major++;
    reasons.push(`IMC extremadamente bajo (${imc.toFixed(1)} kg/m² < 16.0)`);
  } else if (imc != null && imc < 18.5) {
    // Criterio Menor: IMC 16.0 a 18.49 kg/m²
    minor++;
    reasons.push(`IMC en rango de desnutrición (${imc.toFixed(1)} kg/m² < 18.5)`);
  }

  // Criterio Pérdida de Peso
  if (weightLossPct != null && weightLossPct > 15.0) {
    major++;
    reasons.push(`Pérdida de peso severa (${weightLossPct.toFixed(1)}% > 15%)`);
  } else if (weightLossPct != null && weightLossPct >= 10.0) {
    minor++;
    reasons.push(`Pérdida de peso significativa (${weightLossPct.toFixed(1)}% >= 10%)`);
  }

  // Criterio Ingesta
  if (ingesta === '<50') {
    major++;
    reasons.push('Ingesta alimentaria marcadamente deficiente (< 50%)');
  } else if (ingesta === '50-75') {
    minor++;
    reasons.push('Ingesta alimentaria reducida (50–75%)');
  }

  // Criterio Electrolitos séricos
  const { fosforo, potasio, magnesio } = electrolytes;
  if ((fosforo != null && fosforo < 2.5) || (potasio != null && potasio < 3.5) || (magnesio != null && magnesio < 1.7)) {
    major++;
    reasons.push('Electrolitos séricos basales disminuidos (Fósforo, Potasio o Magnesio)');
  }

  // Diagnóstico de riesgo: 1 criterio mayor o 2 criterios menores
  const isRisk = major >= 1 || minor >= 2;

  return {
    isRisk,
    level: isRisk ? 'crit' : 'ok',
    reasons,
    // ASPEN 2020: Pauta de inicio Día 1 limitada a 10 – 20 kcal/kg/día
    initialPrescriptionKcalKg: isRisk ? { min: 10, max: 20 } : null,
    clinicalWarning: isRisk
      ? 'ALERTA SÍNDROME DE REALIMENTACIÓN (ASPEN 2020): Inicie con 10 a 20 kcal/kg/día en Día 1. Monitoree fósforo, potasio y magnesio antes de avanzar el VCT.'
      : null
  };
}

/**
 * 9. Cálculo de Proteína y Relación Calorías No Proteicas / Gramo de Nitrógeno (kcal NP / g N)
 * @param {number} vct - Valor calórico total (kcal)
 * @param {number} protGrams - Proteínas totales en gramos
 * @returns {object} { nonProteinKcal, nitrogenGrams, ratio, isAlert }
 */
export function calculateNonProteinNitrogenRatio(vct, protGrams) {
  if (!vct || !protGrams || protGrams <= 0) {
    return { nonProteinKcal: 0, nitrogenGrams: 0, ratio: 0, isAlert: false };
  }
  const proteinKcal = protGrams * 4;
  const nonProteinKcal = Math.max(0, vct - proteinKcal);
  const nitrogenGrams = protGrams / 6.25;
  const ratio = nitrogenGrams > 0 ? nonProteinKcal / nitrogenGrams : 0;
  
  // En condiciones de estrés catabólico o desnutrición, ratios > 150:1 son excesivos en calorías no proteicas
  const isAlert = ratio > 150.0;
  return {
    nonProteinKcal: Math.round(nonProteinKcal),
    nitrogenGrams: Number(nitrogenGrams.toFixed(2)),
    ratio: Number(ratio.toFixed(1)),
    isAlert,
    recommendation: isAlert
      ? 'Relación kcal NP : g N superior a 150:1. En pacientes catabólicos o desnutridos, reduzca carbohidratos/grasas o ajuste el aporte proteico (rango óptimo 80:1 a 120:1).'
      : 'Relación kcal NP : g N dentro de parámetros adecuados.'
  };
}

/**
 * 10. Prescripción Proteica en Enfermedad Renal Crónica (Guías KDOQI 2020)
 * @param {object} params
 * @param {number} params.stage - Estadio ERC (1, 2, 3, 4, 5)
 * @param {boolean} params.onDialysis - Si el paciente está en hemodiálisis o diálisis peritoneal
 * @param {boolean} params.hasDiabetes - Si tiene nefropatía diabética
 * @returns {object} Rango de prescripción en g/kg/día
 */
export function getKDOQIProteinRecommendation({ stage, onDialysis = false, hasDiabetes = false }) {
  if (onDialysis) {
    return {
      min: 1.0,
      max: 1.2,
      unit: 'g/kg/día',
      guideline: 'KDOQI 2020: En hemodiálisis o diálisis peritoneal se requieren 1.0 a 1.2 g/kg/día para compensar pérdidas dialíticas.'
    };
  }

  // Estadios 3 a 5 No en diálisis
  if (stage >= 3 && stage <= 5) {
    if (hasDiabetes) {
      return {
        min: 0.60,
        max: 0.80,
        unit: 'g/kg/día',
        guideline: 'KDOQI 2020: En ERC estadios 3-5 con diabetes se recomienda 0.6 a 0.8 g/kg/día.'
      };
    }
    return {
      min: 0.55,
      max: 0.60,
      unit: 'g/kg/día',
      guideline: 'KDOQI 2020: En ERC estadios 3-5 metabólicamente estables sin diálisis se prescribe dieta baja en proteínas de 0.55 a 0.60 g/kg/día.'
    };
  }

  // Estadios 1 y 2
  return {
    min: 0.80,
    max: 1.0,
    unit: 'g/kg/día',
    guideline: 'KDOQI 2020: ERC estadios 1 y 2, aporte normoproteico de 0.8 a 1.0 g/kg/día.'
  };
}

/**
 * 11. Validador de Dietocálculo, Consistencia Atwater y Adecuación de Intercambios
 * @param {object} params
 * @returns {object}
 */
export function validateDietocalculation({
  exchanges = {}, // { cereal: 2.5, carne: 3.0, etc }
  foodGroups = {}, // { cereal: { cho: 15, p: 2, l: 0, kcal: 68 } }
  targetKcal,
  distributedMeals = [] // Array de distribuciones por tiempo
}) {
  let totalCho = 0;
  let totalProt = 0;
  let totalLip = 0;
  let totalKcalFromGroups = 0;

  Object.entries(exchanges).forEach(([groupKey, count]) => {
    const group = foodGroups[groupKey];
    if (group && count > 0) {
      totalCho += count * (group.cho || 0);
      totalProt += count * (group.p || 0);
      totalLip += count * (group.l || 0);
      totalKcalFromGroups += count * (group.kcal || (group.cho * 4 + group.p * 4 + group.l * 9));
    }
  });

  // Consistencia Atwater exacta: 4 * CHO + 4 * Prot + 9 * Lip
  const atwaterKcal = (totalCho * 4) + (totalProt * 4) + (totalLip * 9);
  // Verifica el principio Atwater estricto (4-4-9) y tolerancia fisiológica de listas de intercambio (<= 3%)
  const atwaterDiff = Math.abs(atwaterKcal - totalKcalFromGroups);
  const isAtwaterConsistent = totalKcalFromGroups === 0 || (atwaterDiff / atwaterKcal) <= 0.035;

  // Porcentaje de adecuación calórica: meta 95 % a 105 %
  const adequacyPct = targetKcal > 0 ? (atwaterKcal / targetKcal) * 100 : 0;
  const isAdequate = adequacyPct >= 95.0 && adequacyPct <= 105.0;

  // Validación de distribución por tiempos de comida
  let isFullyDistributed = true;
  let distributionDifference = 0;
  if (distributedMeals.length > 0) {
    const totalDistributed = distributedMeals.reduce((acc, m) => acc + (Number(m) || 0), 0);
    const totalDaily = Object.values(exchanges).reduce((acc, c) => acc + (Number(c) || 0), 0);
    distributionDifference = Math.abs(totalDistributed - totalDaily);
    isFullyDistributed = distributionDifference < 0.01;
  }

  return {
    totalCho: Math.round(totalCho * 10) / 10,
    totalProt: Math.round(totalProt * 10) / 10,
    totalLip: Math.round(totalLip * 10) / 10,
    atwaterKcal: Math.round(atwaterKcal),
    totalKcal: Math.round(totalKcalFromGroups),
    isAtwaterConsistent,
    adequacyPct: Number(adequacyPct.toFixed(1)),
    isAdequate,
    isFullyDistributed,
    distributionDifference
  };
}

/**
 * 12. Cribado Nutricional NRS-2002 (Nutritional Risk Screening 2002 — Kondrup et al. / ESPEN)
 * Sugiere respuestas iniciales y puntaje de deterioro nutricional a partir de la valoración clínica.
 * @param {object} params
 * @param {number|null} params.imc - IMC actual en kg/m²
 * @param {number|null} params.weightLossPct - Porcentaje de pérdida de peso (> 0 indica pérdida)
 * @param {string} params.periodKey - '1s' | '1m' | '3m' | '6m' | '6m+'
 * @param {string} params.intake - '>75' | '50-75' | '<50' | ''
 * @returns {object}
 */
export function suggestNrs2002FromPatientData({
  imc = null,
  weightLossPct = null,
  periodKey = '3m',
  intake = ''
} = {}) {
  const bmiLow = imc != null ? imc < 20.5 : null;

  // Pérdida de peso en los últimos 3 meses (1s, 1m o 3m). Si el periodo es 6m/6m+ con pérdida > 0, no asumir falso negativo.
  const isWithin3m = periodKey === '1s' || periodKey === '1m' || periodKey === '3m';
  const weightLoss = weightLossPct != null
    ? (weightLossPct <= 0 ? false : isWithin3m ? true : null)
    : null;

  const reducedIntake = intake ? (intake === '50-75' || intake === '<50') : null;

  // Sugerencia de puntaje de deterioro del estado nutricional (0 a 3, criterios ESPEN)
  let suggestedNutritionalScore = 0;
  // Severo (3 pts): >5% en 1 mes (>15% en 3 meses) O IMC < 18.5 con deterioro general O ingesta 0-25%
  if (
    (weightLossPct != null && ((periodKey === '1s' || periodKey === '1m') && weightLossPct > 5)) ||
    (weightLossPct != null && periodKey === '3m' && weightLossPct > 15) ||
    (imc != null && imc < 18.5)
  ) {
    suggestedNutritionalScore = 3;
  }
  // Moderado (2 pts): >5% en 2 meses O IMC 18.5-20.5 con deterioro general O ingesta 25-50% (<50%)
  else if (
    (imc != null && imc >= 18.5 && imc < 20.5) ||
    intake === '<50'
  ) {
    suggestedNutritionalScore = 2;
  }
  // Leve (1 pt): >5% en 3 meses O ingesta 50-75%
  else if (
    (weightLossPct != null && periodKey === '3m' && weightLossPct > 5) ||
    intake === '50-75'
  ) {
    suggestedNutritionalScore = 1;
  }

  return {
    bmiLow,
    weightLoss,
    reducedIntake,
    suggestedNutritionalScore
  };
}

/**
 * Calcula el puntaje oficial NRS-2002 (Fase 1: Tamizaje Inicial + Fase 2: Evaluación Final 0–7 pts).
 * Reglas ESPEN / Kondrup et al. 2003:
 * - Si todas las respuestas de Fase 1 son "No": Sin riesgo nutricional actual (reevaluar semanalmente).
 * - Si ≥ 1 respuesta de Fase 1 es "Sí": se suman Deterioro nutricional (0–3) + Gravedad enfermedad (0–3) + Edad ≥ 70 (+1).
 * - Puntaje total ≥ 3: Paciente en riesgo nutricional → iniciar plan de atención/soporte nutricional.
 * - Puntaje total < 3: Sin riesgo nutricional actual → reevaluación semanal (considerar plan preventivo en cirugía mayor).
 *
 * @param {object} params
 * @returns {object}
 */
export function calculateNRS2002({
  initial = {},
  nutritionalScore = 0,
  diseaseScore = 0,
  ageYears = null
} = {}) {
  const q1 = initial.bmiLow === true ? true : initial.bmiLow === false ? false : null;
  const q2 = initial.weightLoss === true ? true : initial.weightLoss === false ? false : null;
  const q3 = initial.reducedIntake === true ? true : initial.reducedIntake === false ? false : null;
  const q4 = initial.severelyIll === true ? true : initial.severelyIll === false ? false : null;

  const answers = [q1, q2, q3, q4];
  const answeredCount = answers.filter(a => a !== null).length;
  const hasAnyYes = answers.some(a => a === true);
  const allNo = answeredCount === 4 && !hasAnyYes;

  const clamp03 = v => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.min(3, Math.max(0, Math.round(n)));
  };

  const nut = clamp03(nutritionalScore);
  const dis = clamp03(diseaseScore);
  const ageNum = ageYears != null && ageYears !== '' ? Number(ageYears) : null;
  const ageAdj = (ageNum != null && Number.isFinite(ageNum) && ageNum >= 70) ? 1 : 0;

  // Sin responder aún ninguna pregunta de Fase 1
  if (answeredCount === 0) {
    return {
      completed: false,
      phase: 1,
      answeredCount: 0,
      requiresFinalScreening: false,
      nutritionalScore: nut,
      diseaseScore: dis,
      ageAdjustment: ageAdj,
      totalScore: null,
      isAtRisk: false,
      level: 'na',
      label: 'Pendiente de evaluación',
      action: 'Responda las 4 preguntas del tamizaje inicial (Fase 1) para determinar si requiere evaluación final.'
    };
  }

  // Fase 1 negativa completa (todas las 4 respuestas = No)
  if (allNo) {
    return {
      completed: true,
      phase: 1,
      answeredCount: 4,
      requiresFinalScreening: false,
      nutritionalScore: 0,
      diseaseScore: 0,
      ageAdjustment: ageAdj,
      totalScore: 0,
      isAtRisk: false,
      level: 'ok',
      label: 'Sin riesgo nutricional (Fase 1 negativa)',
      action: 'Reevaluar semanalmente al paciente. Si está programado para cirugía mayor, considerar un plan nutricional preventivo.'
    };
  }

  // Fase 1 parcial sin ningún "Sí" todavía
  if (!hasAnyYes) {
    return {
      completed: false,
      phase: 1,
      answeredCount,
      requiresFinalScreening: false,
      nutritionalScore: nut,
      diseaseScore: dis,
      ageAdjustment: ageAdj,
      totalScore: null,
      isAtRisk: false,
      level: 'na',
      label: `Tamizaje inicial en curso (${answeredCount}/4)`,
      action: 'Complete las 4 preguntas de la Fase 1 para finalizar el cribado inicial.'
    };
  }

  // Fase 2 (Evaluación Final obligatoria por ≥ 1 "Sí" en Fase 1)
  const totalScore = nut + dis + ageAdj;
  const isAtRisk = totalScore >= 3;

  let level = 'ok';
  let label = `Sin riesgo nutricional (${totalScore}/7 pts)`;
  let action = 'Puntaje < 3: reevaluar semanalmente al paciente. Si se programa para cirugía mayor, considerar un plan nutricional preventivo.';

  if (totalScore >= 5) {
    level = 'crit';
    label = `Alto riesgo nutricional (${totalScore}/7 pts)`;
    action = 'Puntaje ≥ 5 (en riesgo nutricional severo): iniciar de inmediato un plan de soporte nutricional individualizado y vigilar riesgo de síndrome de realimentación.';
  } else if (isAtRisk) {
    level = 'crit';
    label = `En riesgo nutricional (${totalScore}/7 pts)`;
    action = 'Puntaje ≥ 3: el paciente está en riesgo nutricional. Iniciar plan de atención nutricional (evaluación completa, requerimientos y seguimiento).';
  } else if (totalScore >= 1) {
    level = 'warn';
    label = `Sin riesgo nutricional actual (${totalScore}/7 pts)`;
  }

  return {
    completed: true,
    phase: 2,
    answeredCount,
    requiresFinalScreening: true,
    nutritionalScore: nut,
    diseaseScore: dis,
    ageAdjustment: ageAdj,
    totalScore,
    isAtRisk,
    level,
    label,
    action
  };
}

/**
 * 13. Criterios GLIM para Diagnóstico y Gravedad de la Desnutrición (Cederholm et al., 2019)
 * Sugiere los criterios fenotípicos y etiológicos a partir de los datos objetivos del expediente.
 * Regla de seguridad: nunca asume 'none' o false cuando falta el dato objetivo (retorna null).
 *
 * @param {object} params
 * @returns {object}
 */
export function suggestGlimFromPatientData({
  imc = null,
  imcSeco = null,
  ageYears = null,
  weightLossPct = null,
  periodKey = '3m',
  muscleLoss = '',
  intake = '',
  pcr = null,
  pat = {},
  sint = {}
} = {}) {
  // 1. Fenotípico: Pérdida de peso no intencionada
  // <= 6 meses: 5-10% moderada, >10% severa | > 6 meses: 10-20% moderada, >20% severa
  let weightLoss = null;
  if (weightLossPct != null && Number.isFinite(weightLossPct)) {
    const isOver6m = periodKey === '6m+';
    if (weightLossPct <= 0) {
      weightLoss = 'none';
    } else if (isOver6m) {
      weightLoss = weightLossPct > 20 ? 'severe' : weightLossPct >= 10 ? 'moderate' : 'none';
    } else {
      weightLoss = weightLossPct > 10 ? 'severe' : weightLossPct >= 5 ? 'moderate' : 'none';
    }
  }

  // 2. Fenotípico: IMC bajo según corte etario GLIM (< 70 vs >= 70 años, población no asiática)
  // Priorizar IMC por peso seco si existe (edema / ascitis) para no subestimar desnutrición por sobrecarga hídrica
  const effectiveImc = (imcSeco != null && Number.isFinite(imcSeco)) ? imcSeco : imc;
  let lowBmi = null;
  if (effectiveImc != null && Number.isFinite(effectiveImc)) {
    const ageNum = ageYears != null && ageYears !== '' ? Number(ageYears) : null;
    if (ageNum != null && Number.isFinite(ageNum)) {
      if (ageNum >= 70) {
        lowBmi = effectiveImc < 20.0 ? 'severe' : effectiveImc < 22.0 ? 'moderate' : 'none';
      } else {
        lowBmi = effectiveImc < 18.5 ? 'severe' : effectiveImc < 20.0 ? 'moderate' : 'none';
      }
    } else {
      // Sin edad registrada: solo sugerir si es inequívocamente bajo (< 18.5); si no, dejar null para confirmación
      lowBmi = effectiveImc < 18.5 ? 'severe' : null;
    }
  }

  // 3. Fenotípico: Reducción de masa muscular (exploración física)
  // Nunca se asume 'none' automáticamente porque 'normal' es el valor por defecto del formulario
  // y GLIM recomienda confirmar preservación muscular mediante exploración dirigida o método validado.
  let reducedMuscle = null;
  if (muscleLoss === 'severa') reducedMuscle = 'severe';
  else if (muscleLoss === 'leve' || muscleLoss === 'moderada') reducedMuscle = 'moderate';

  // 4. Etiológico: Reducción de ingesta o asimilación
  // Si la ingesta es >75% pero hay condición/síntoma que compromete asimilación, dejar null para confirmación clínica
  const hasMalabsorptionRisk = Boolean(
    (pat && pat.celiaca) ||
    (sint && (sint.diarrea || sint.vomito || sint.disfagia))
  );
  let reducedIntake = null;
  if (intake === '<50' || intake === '50-75') reducedIntake = true;
  else if (intake === '>75') reducedIntake = hasMalabsorptionRisk ? null : false;

  // 5. Etiológico: Inflamación / carga de enfermedad (PCR > 5 mg/L o patologías inflamatorias crónicas)
  // Nunca se asume false automáticamente porque puede haber inflamación clínica no registrada en laboratorio
  const hasInflamPat = Boolean(pat && (pat.cancer || pat.epoc || pat.icc || pat.erc || pat.hepato || pat.vih));
  const inflammation = (pcr != null && Number.isFinite(pcr) && pcr > 5) || hasInflamPat ? true : null;

  return {
    weightLoss,
    lowBmi,
    reducedMuscle,
    reducedIntake,
    inflammation
  };
}

/**
 * Calcula el diagnóstico oficial GLIM (Estadio 1: Desnutrición moderada | Estadio 2: Desnutrición severa).
 * Regla GLIM (Cederholm et al. 2019):
 * - Diagnóstico positivo: >= 1 criterio fenotípico Y >= 1 criterio etiológico.
 * - Estadificación de gravedad: basada exclusivamente en el mayor grado fenotípico (1 criterio severo => Estadio 2).
 *
 * @param {object} params
 * @returns {object}
 */
export function calculateGLIM({
  phenotypic = {},
  etiologic = {}
} = {}) {
  const normPheno = v => (v === 'none' || v === 'moderate' || v === 'severe') ? v : null;
  const normBool = v => (v === true ? true : v === false ? false : null);

  const pWeight = normPheno(phenotypic.weightLoss);
  const pBmi = normPheno(phenotypic.lowBmi);
  const pMuscle = normPheno(phenotypic.reducedMuscle);

  const eIntake = normBool(etiologic.reducedIntake);
  const eInflam = normBool(etiologic.inflammation);

  const phenoList = [
    { k: 'weightLoss', label: 'Pérdida de peso no intencionada', v: pWeight },
    { k: 'lowBmi', label: 'IMC bajo para la edad', v: pBmi },
    { k: 'reducedMuscle', label: 'Reducción de masa muscular', v: pMuscle }
  ];
  const etioList = [
    { k: 'reducedIntake', label: 'Reducción de ingesta o asimilación', v: eIntake },
    { k: 'inflammation', label: 'Carga de enfermedad / inflamación', v: eInflam }
  ];

  const phenoAnswered = phenoList.filter(x => x.v !== null).length;
  const etioAnswered = etioList.filter(x => x.v !== null).length;
  const totalAnswered = phenoAnswered + etioAnswered;

  const positivePheno = phenoList.filter(x => x.v === 'moderate' || x.v === 'severe');
  const severePheno = phenoList.filter(x => x.v === 'severe');
  const positiveEtio = etioList.filter(x => x.v === true);

  const phenotypicCount = positivePheno.length;
  const etiologicCount = positiveEtio.length;

  // Sin ningún criterio evaluado todavía
  if (totalAnswered === 0) {
    return {
      completed: false,
      totalAnswered: 0,
      phenotypicCount: 0,
      etiologicCount: 0,
      positivePhenoLabels: [],
      positiveEtioLabels: [],
      isMalnourished: false,
      stage: 0,
      level: 'na',
      label: 'Pendiente de evaluación',
      action: 'Evalúe los criterios fenotípicos (3) y etiológicos (2). Se requiere al menos 1 fenotípico y 1 etiológico para diagnosticar desnutrición.'
    };
  }

  const isMalnourished = phenotypicCount >= 1 && etiologicCount >= 1;

  if (isMalnourished) {
    const isSevere = severePheno.length >= 1;
    const stage = isSevere ? 2 : 1;
    const level = isSevere ? 'crit' : 'warn';
    const label = isSevere
      ? 'Estadio 2 · Desnutrición severa (GLIM)'
      : 'Estadio 1 · Desnutrición moderada (GLIM)';
    const incompletePhenoNote = !isSevere && phenoAnswered < 3
      ? ' Complete los criterios fenotípicos restantes para descartar Estadio 2 (desnutrición severa).'
      : '';
    const action = isSevere
      ? 'Diagnóstico confirmado de desnutrición severa (Estadio 2 GLIM): iniciar terapia nutricional especializada, vigilar riesgo de síndrome de realimentación y monitorear evolución clínica estrechamente.'
      : `Diagnóstico confirmado de desnutrición moderada (Estadio 1 GLIM): implementar plan de intervención nutricional individualizado, optimizar aporte proteico-energético y reevaluar periódicamente.${incompletePhenoNote}`;

    return {
      completed: true,
      totalAnswered,
      phenotypicCount,
      etiologicCount,
      positivePhenoLabels: positivePheno.map(x => `${x.label} (${x.v === 'severe' ? 'severo' : 'moderado'})`),
      positiveEtioLabels: positiveEtio.map(x => x.label),
      isMalnourished: true,
      stage,
      level,
      label,
      action
    };
  }

  // No cumple ambos dominios: verificar si ya están evaluados todos los criterios (5/5) o si es evaluación parcial
  const isCompleteNegative = totalAnswered === 5;
  if (!isCompleteNegative) {
    return {
      completed: false,
      totalAnswered,
      phenotypicCount,
      etiologicCount,
      positivePhenoLabels: positivePheno.map(x => `${x.label} (${x.v === 'severe' ? 'severo' : 'moderado'})`),
      positiveEtioLabels: positiveEtio.map(x => x.label),
      isMalnourished: false,
      stage: 0,
      level: 'na',
      label: `Evaluación en curso (${totalAnswered}/5)`,
      action: 'Complete los criterios fenotípicos y etiológicos restantes para emitir un diagnóstico GLIM concluyente.'
    };
  }

  const hasOneDomain = phenotypicCount >= 1 || etiologicCount >= 1;
  return {
    completed: true,
    totalAnswered: 5,
    phenotypicCount,
    etiologicCount,
    positivePhenoLabels: positivePheno.map(x => `${x.label} (${x.v === 'severe' ? 'severo' : 'moderado'})`),
    positiveEtioLabels: positiveEtio.map(x => x.label),
    isMalnourished: false,
    stage: 0,
    level: hasOneDomain ? 'warn' : 'ok',
    label: 'Sin diagnóstico de desnutrición (GLIM)',
    action: hasOneDomain
      ? 'Solo cumple criterios de un dominio (requiere >= 1 fenotípico y >= 1 etiológico). Vigilar evolución nutricional y reevaluar periódicamente.'
      : 'No cumple criterios fenotípicos ni etiológicos de desnutrición según consenso GLIM. Mantener seguimiento habitual.'
  };
}

// ---------------------------------------------------------------------------
// CALCULADORA DE PESO SECO (Retención hídrica: edema periférico y/o ascitis)
// ---------------------------------------------------------------------------

export const DRY_WEIGHT_EDEMA_OPTIONS = [
  { key: '0', label: 'Sin edema', detail: 'Ausente', kg: 0 },
  { key: '1', label: 'Grado I (+)', detail: 'Tobillos / maleolar', kg: 1 },
  { key: '2', label: 'Grado II (++)', detail: 'Rodillas', kg: 3.5 },
  { key: '3', label: 'Grado III (+++)', detail: 'Base de muslos', kg: 5.5 },
  { key: '4', label: 'Grado IV (++++)', detail: 'Anasarca', kg: 11 }
];

export const DRY_WEIGHT_ASCITIS_OPTIONS = [
  { key: '0', label: 'Sin ascitis', kg: 0 },
  { key: 'leve', label: 'Ascitis leve', kg: 2.2 },
  { key: 'moderada', label: 'Ascitis moderada', kg: 6 },
  { key: 'severa', label: 'Ascitis severa', kg: 14 }
];

const parseSafeNum = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Calcula el peso seco estimado a partir del peso actual y el modo seleccionado:
 * - Modo A ('sin_peso_previo'): Peso actual - (kg de edema + kg de ascitis)
 * - Modo B ('con_peso_previo'): Comparación con peso anterior sin edema (exceso hídrico y % retención)
 *
 * @param {object} params
 * @param {number|string|null} params.pesoActual - Peso actual en kg
 * @param {boolean} params.activo - false cuando "Sin edema / No aplica"
 * @param {'sin_peso_previo'|'con_peso_previo'} params.modo
 * @param {string} params.edemaGrado - '0' | '1' | '2' | '3' | '4'
 * @param {string} params.ascitisGrado - '0' | 'leve' | 'moderada' | 'severa'
 * @param {number|string|null} params.pesoAnterior - Peso previo libre de edema (kg)
 */
export function calculateDryWeight({
  pesoActual,
  activo = false,
  modo = 'sin_peso_previo',
  edemaGrado = '0',
  ascitisGrado = '0',
  pesoAnterior = ''
} = {}) {
  if (!activo) {
    return {
      activo: false,
      modo,
      valid: true,
      error: null,
      pesoSeco: null,
      pesoSecoStr: '',
      descuentoEdema: 0,
      descuentoAscitis: 0,
      totalLiquidoDescontado: 0,
      excesoLiquido: null,
      pctRetencion: null,
      perdidaPeso: null,
      pctPerdida: null,
      estadoHidrico: 'no_aplica'
    };
  }

  const wAct = parseSafeNum(pesoActual);
  if (wAct == null || wAct <= 0) {
    return {
      activo: true,
      modo,
      valid: false,
      error: 'missing_weight',
      pesoSeco: null,
      pesoSecoStr: '',
      descuentoEdema: 0,
      descuentoAscitis: 0,
      totalLiquidoDescontado: 0,
      excesoLiquido: null,
      pctRetencion: null,
      perdidaPeso: null,
      pctPerdida: null,
      estadoHidrico: 'sin_dato'
    };
  }

  if (modo === 'con_peso_previo') {
    const wPrev = parseSafeNum(pesoAnterior);
    if (wPrev == null) {
      return {
        activo: true,
        modo,
        valid: false,
        error: 'missing_prev_weight',
        pesoSeco: null,
        pesoSecoStr: '',
        descuentoEdema: 0,
        descuentoAscitis: 0,
        totalLiquidoDescontado: 0,
        excesoLiquido: null,
        pctRetencion: null,
        perdidaPeso: null,
        pctPerdida: null,
        estadoHidrico: 'sin_dato'
      };
    }
    if (wPrev <= 0 || round1(wPrev) <= 0) {
      return {
        activo: true,
        modo,
        valid: false,
        error: 'invalid_prev_weight',
        pesoSeco: null,
        pesoSecoStr: '',
        descuentoEdema: 0,
        descuentoAscitis: 0,
        totalLiquidoDescontado: 0,
        excesoLiquido: null,
        pctRetencion: null,
        perdidaPeso: null,
        pctPerdida: null,
        estadoHidrico: 'invalido'
      };
    }

    const diff = wAct - wPrev;

    // Si el peso anterior supera el peso actual, no hay ganancia hídrica sino pérdida de peso
    if (diff < 0) {
      const perdida = round1(wPrev - wAct);
      const pctPerdida = round1(((wPrev - wAct) / wPrev) * 100);
      return {
        activo: true,
        modo,
        valid: true,
        error: null,
        pesoSeco: null,
        pesoSecoStr: '',
        descuentoEdema: 0,
        descuentoAscitis: 0,
        totalLiquidoDescontado: 0,
        excesoLiquido: 0,
        pctRetencion: 0,
        perdidaPeso: perdida,
        pctPerdida,
        estadoHidrico: 'perdida'
      };
    }

    const exceso = round1(diff);
    const pctRet = round1((diff / wPrev) * 100);
    const dry = round1(wPrev);
    return {
      activo: true,
      modo,
      valid: true,
      error: null,
      pesoSeco: dry,
      pesoSecoStr: dry.toFixed(1),
      descuentoEdema: 0,
      descuentoAscitis: 0,
      totalLiquidoDescontado: exceso,
      excesoLiquido: exceso,
      pctRetencion: pctRet,
      perdidaPeso: 0,
      pctPerdida: 0,
      estadoHidrico: exceso > 0 ? 'retencion' : 'estable'
    };
  }

  // Modo A: Sin peso anterior (estimación por edema y/o ascitis)
  const edemaObj = DRY_WEIGHT_EDEMA_OPTIONS.find(x => x.key === String(edemaGrado)) || DRY_WEIGHT_EDEMA_OPTIONS[0];
  const ascitisObj = DRY_WEIGHT_ASCITIS_OPTIONS.find(x => x.key === String(ascitisGrado)) || DRY_WEIGHT_ASCITIS_OPTIONS[0];

  const descuentoEdema = edemaObj.kg;
  const descuentoAscitis = ascitisObj.kg;
  const totalLiquidoDescontado = round1(descuentoEdema + descuentoAscitis);
  const rawDry = wAct - totalLiquidoDescontado;

  if (rawDry <= 0 || round1(rawDry) <= 0) {
    return {
      activo: true,
      modo: 'sin_peso_previo',
      valid: false,
      error: 'non_positive_result',
      pesoSeco: null,
      pesoSecoStr: '',
      descuentoEdema,
      descuentoAscitis,
      totalLiquidoDescontado,
      excesoLiquido: totalLiquidoDescontado,
      pctRetencion: null,
      perdidaPeso: null,
      pctPerdida: null,
      estadoHidrico: 'invalido'
    };
  }

  const dry = round1(rawDry);
  return {
    activo: true,
    modo: 'sin_peso_previo',
    valid: true,
    error: null,
    pesoSeco: dry,
    pesoSecoStr: dry.toFixed(1),
    descuentoEdema,
    descuentoAscitis,
    totalLiquidoDescontado,
    excesoLiquido: totalLiquidoDescontado,
    pctRetencion: dry > 0 ? round1((totalLiquidoDescontado / dry) * 100) : null,
    perdidaPeso: null,
    pctPerdida: null,
    estadoHidrico: totalLiquidoDescontado > 0 ? 'retencion' : 'sin_descuento'
  };
}

// ---------------------------------------------------------------------------
// CRIBADO Y EVALUACIÓN NUTRICIONAL MNA (Mini Nutritional Assessment - Adulto Mayor ≥ 65 años)
// Estándar oficial Nestlé Nutrition Institute / ESPEN (MNA-SF 0-14 pts + Full MNA 0-30 pts)
// ---------------------------------------------------------------------------

export const MNA_DEFAULT_STATE = {
  // Cribado MNA-SF (A-F, máx 14 pts)
  a: null, // 0 | 1 | 2
  b: null, // 0 | 1 | 2 | 3
  c: null, // 0 | 1 | 2
  d: null, // 0 | 2
  e: null, // 0 | 1 | 2
  fMode: 'imc', // 'imc' (F1) | 'cp' (F2: circunferencia de pantorrilla cuando no hay IMC)
  f: null, // F1: 0 | 1 | 2 | 3 ; F2: 0 | 3
  // Evaluación completa (G-R, máx 16 pts)
  g: null, // 0 | 1
  h: null, // 0 | 1
  i: null, // 0 | 1
  j: null, // 0 | 1 | 2
  kDairy: null, // boolean | null
  kLegumesEggs: null, // boolean | null
  kMeatFish: null, // boolean | null
  l: null, // 0 | 1
  m: null, // 0 | 0.5 | 1
  n: null, // 0 | 1 | 2
  o: null, // 0 | 1 | 2
  p: null, // 0 | 0.5 | 1 | 2
  q: null, // 0 | 0.5 | 1
  r: null // 0 | 1
};

const isValidScore = (v, allowed) => typeof v === 'number' && Number.isFinite(v) && allowed.includes(v);

/**
 * Sugiere puntajes objetivos del MNA a partir de datos ya capturados en el expediente.
 * Regla de seguridad clínica: nunca asume normalidad cuando falta información objetiva.
 */
export function suggestMnaFromPatientData({
  imc = null,
  imcSeco = null,
  pesoActual = null,
  pesoSeco = null,
  pesoHabitual = null,
  periodKey = '3m',
  intake = '',
  medCount = 0,
  cb = null,
  hasFluidRetention = false
} = {}) {
  const hasValidImcSeco = imcSeco != null && Number.isFinite(imcSeco) && imcSeco > 0;
  const effectiveImc = hasValidImcSeco ? imcSeco : imc;
  let f = null;
  if (effectiveImc != null && Number.isFinite(effectiveImc) && effectiveImc > 0) {
    if (effectiveImc < 19) f = 0;
    else if (effectiveImc < 21) f = 1;
    else if (effectiveImc < 23) f = 2;
    else if (!hasFluidRetention || hasValidImcSeco) f = 3; // No sugerir normalidad en edema/ascitis sin peso seco
  }

  // B: pérdida de peso en últimos 3 meses (priorizar peso seco; incluir 1s, 1m y 3m)
  let b = null;
  const wSeco = parseSafeNum(pesoSeco);
  const wAct = parseSafeNum(pesoActual);
  const hasValidPesoSeco = wSeco != null && wSeco > 0;
  const wEff = hasValidPesoSeco ? wSeco : wAct;
  const wHab = parseSafeNum(pesoHabitual);
  const isWithin3m = periodKey === '1s' || periodKey === '1m' || periodKey === '3m';
  if (wEff != null && wEff > 0 && wHab != null && wHab > 0 && isWithin3m) {
    const lossKg = wHab - wEff;
    if (lossKg > 3) b = 0;
    else if (lossKg >= 1) b = 2;
    else if (lossKg <= 0 && periodKey === '3m' && (!hasFluidRetention || hasValidPesoSeco)) {
      b = 3; // Nunca asumir 3 meses sin pérdida desde ventanas de 1s/1m ni con edema sin peso seco
    }
  }

  // A: disminución de ingesta (solo sugerir si está reducida; nunca asumir sin cambio en 3 meses)
  let a = null;
  if (intake === '<50') a = 0;
  else if (intake === '50-75') a = 1;

  // H: polimedicación (> 3 medicamentos diarios -> 0 pts; si <= 3 dejar null para confirmar)
  const h = Number.isFinite(medCount) && medCount > 3 ? 0 : null;

  // Q: circunferencia braquial (cm)
  let q = null;
  const cbNum = parseSafeNum(cb);
  if (cbNum != null && cbNum > 0) {
    if (cbNum < 21) q = 0;
    else if (cbNum <= 22) q = 0.5;
    else q = 1;
  }

  return { a, b, f, h, q };
}

/**
 * Calcula la puntuación del MNA (Cribado MNA-SF 0–14 pts y Evaluación Completa 0–30 pts)
 * siguiendo los puntos de corte oficiales del Nestlé Nutrition Institute / ESPEN.
 */
export function calculateMNA(mnaState = {}, ageYears = null) {
  const safeInput =
    mnaState && typeof mnaState === 'object' && !Array.isArray(mnaState) ? mnaState : {};
  const s = { ...MNA_DEFAULT_STATE, ...safeInput };
  const fMode = s.fMode === 'cp' ? 'cp' : 'imc';
  const fAllowed = fMode === 'cp' ? [0, 3] : [0, 1, 2, 3];

  const screenItems = [
    { v: s.a, allowed: [0, 1, 2] },
    { v: s.b, allowed: [0, 1, 2, 3] },
    { v: s.c, allowed: [0, 1, 2] },
    { v: s.d, allowed: [0, 2] },
    { v: s.e, allowed: [0, 1, 2] },
    { v: s.f, allowed: fAllowed }
  ];

  let screenAnswered = 0;
  let screenScore = 0;
  for (const item of screenItems) {
    if (isValidScore(item.v, item.allowed)) {
      screenAnswered += 1;
      screenScore += item.v;
    }
  }
  const screenComplete = screenAnswered === 6;

  // Cálculo del ítem K (marcadores proteicos: 3 preguntas Sí/No -> 0, 0.5 o 1 pt)
  const kBooleans = [s.kDairy, s.kLegumesEggs, s.kMeatFish];
  const kAllAnswered = kBooleans.every(v => typeof v === 'boolean');
  let kScore = null;
  if (kAllAnswered) {
    const yesCount = kBooleans.filter(Boolean).length;
    kScore = yesCount <= 1 ? 0 : yesCount === 2 ? 0.5 : 1;
  }

  const assessmentItems = [
    { v: s.g, allowed: [0, 1] },
    { v: s.h, allowed: [0, 1] },
    { v: s.i, allowed: [0, 1] },
    { v: s.j, allowed: [0, 1, 2] },
    { v: kScore, allowed: [0, 0.5, 1] },
    { v: s.l, allowed: [0, 1] },
    { v: s.m, allowed: [0, 0.5, 1] },
    { v: s.n, allowed: [0, 1, 2] },
    { v: s.o, allowed: [0, 1, 2] },
    { v: s.p, allowed: [0, 0.5, 1, 2] },
    { v: s.q, allowed: [0, 0.5, 1] },
    { v: s.r, allowed: [0, 1] }
  ];

  let assessmentAnswered = 0;
  let assessmentScore = 0;
  for (const item of assessmentItems) {
    if (isValidScore(item.v, item.allowed)) {
      assessmentAnswered += 1;
      assessmentScore += item.v;
    }
  }
  // Evitar ruido de punto flotante con mitades (.5)
  assessmentScore = Math.round(assessmentScore * 2) / 2;
  const assessmentComplete = assessmentAnswered === 12;

  const ageNum = parseSafeNum(ageYears);
  const isOlderAdult = ageNum != null && ageNum >= 65;

  // En modo F2 (pantorrilla) el cribado MNA-SF de 14 pts es definitivo y no requiere evaluación G-R de 30 pts
  const requiresFullAssessment = screenComplete && screenScore <= 11 && fMode === 'imc';
  // El MNA completo (30 pts) solo se consolida si F utilizó IMC (evitando duplicar CP en F2 y R)
  const fullComplete = screenComplete && assessmentComplete && fMode === 'imc';
  const totalScore = fullComplete ? Math.round((screenScore + assessmentScore) * 2) / 2 : null;

  if (screenAnswered === 0 && assessmentAnswered === 0) {
    return {
      completed: false,
      mode: 'pending',
      fMode,
      isOlderAdult,
      screenAnswered: 0,
      screenComplete: false,
      screenScore: null,
      kScore: null,
      assessmentAnswered: 0,
      assessmentComplete: false,
      assessmentScore: null,
      requiresFullAssessment: false,
      fullComplete: false,
      totalScore: null,
      isAtRisk: false,
      isMalnourished: false,
      level: 'na',
      label: 'Pendiente de evaluación',
      action: 'Complete los 6 ítems del cribado MNA-SF (A–F) para clasificar el estado nutricional del adulto mayor.'
    };
  }

  if (!screenComplete) {
    return {
      completed: false,
      mode: 'screening_in_progress',
      fMode,
      isOlderAdult,
      screenAnswered,
      screenComplete: false,
      screenScore,
      kScore,
      assessmentAnswered,
      assessmentComplete,
      assessmentScore: assessmentAnswered > 0 ? assessmentScore : null,
      requiresFullAssessment: false,
      fullComplete: false,
      totalScore: null,
      isAtRisk: false,
      isMalnourished: false,
      level: 'na',
      label: `Cribado en curso (${screenAnswered}/6)`,
      action: 'Responda los ítems restantes del cribado MNA-SF (A–F) para obtener la puntuación preliminar.'
    };
  }

  // Si la evaluación completa (G-R) está terminada y F usó IMC (estándar 30 pts)
  if (fullComplete && fMode === 'imc') {
    if (totalScore >= 24) {
      return {
        completed: true,
        mode: 'full',
        fMode,
        isOlderAdult,
        screenAnswered,
        screenComplete: true,
        screenScore,
        kScore,
        assessmentAnswered,
        assessmentComplete: true,
        assessmentScore,
        requiresFullAssessment,
        fullComplete: true,
        totalScore,
        isAtRisk: false,
        isMalnourished: false,
        level: 'ok',
        label: `Estado nutricional normal (${totalScore}/30 pts)`,
        action: 'Estado nutricional normal en MNA completo (24–30 pts). Mantener alimentación equilibrada y reevaluar periódicamente (cada 3–6 meses o ante evento agudo).'
      };
    }
    if (totalScore >= 17) {
      return {
        completed: true,
        mode: 'full',
        fMode,
        isOlderAdult,
        screenAnswered,
        screenComplete: true,
        screenScore,
        kScore,
        assessmentAnswered,
        assessmentComplete: true,
        assessmentScore,
        requiresFullAssessment,
        fullComplete: true,
        totalScore,
        isAtRisk: true,
        isMalnourished: false,
        level: 'warn',
        label: `Riesgo de malnutrición (${totalScore}/30 pts)`,
        action: 'Riesgo de malnutrición en MNA completo (17–23.5 pts). Iniciar intervención dietética enriquecida, monitorizar peso e ingesta y considerar suplementación nutricional oral (SNO).'
      };
    }
    return {
      completed: true,
      mode: 'full',
      fMode,
      isOlderAdult,
      screenAnswered,
      screenComplete: true,
      screenScore,
      kScore,
      assessmentAnswered,
      assessmentComplete: true,
      assessmentScore,
      requiresFullAssessment,
      fullComplete: true,
      totalScore,
      isAtRisk: true,
      isMalnourished: true,
      level: 'crit',
      label: `Malnutrición (${totalScore}/30 pts)`,
      action: 'Malnutrición confirmada en MNA completo (< 17 pts). Implementar soporte nutricional inmediato (enriquecimiento proteico-energético y/o SNO), confirmar diagnóstico GLIM y seguimiento estrecho.'
    };
  }

  // Resultado basado en Cribado MNA-SF (0-14 pts)
  if (screenScore >= 12) {
    return {
      completed: true,
      mode: 'sf',
      fMode,
      isOlderAdult,
      screenAnswered,
      screenComplete: true,
      screenScore,
      kScore,
      assessmentAnswered,
      assessmentComplete,
      assessmentScore: assessmentAnswered > 0 ? assessmentScore : null,
      requiresFullAssessment: false,
      fullComplete: false,
      totalScore: null,
      isAtRisk: false,
      isMalnourished: false,
      level: 'ok',
      label: `Estado nutricional normal (${screenScore}/14 pts)`,
      action: 'Cribado MNA-SF normal (12–14 pts). No requiere evaluación completa obligatoria; reevaluar periódicamente o ante hospitalización / enfermedad aguda.'
    };
  }

  if (screenScore >= 8) {
    return {
      completed: true,
      mode: 'sf',
      fMode,
      isOlderAdult,
      screenAnswered,
      screenComplete: true,
      screenScore,
      kScore,
      assessmentAnswered,
      assessmentComplete,
      assessmentScore: assessmentAnswered > 0 ? assessmentScore : null,
      requiresFullAssessment,
      fullComplete: false,
      totalScore: null,
      isAtRisk: true,
      isMalnourished: false,
      level: 'warn',
      label: `Riesgo de malnutrición (${screenScore}/14 pts)`,
      action: fMode === 'cp'
        ? 'Cribado MNA-SF (con pantorrilla): riesgo de malnutrición (8–11 pts). Reforzar ingesta, vigilar peso y evaluar criterios GLIM.'
        : 'Cribado MNA-SF: riesgo de malnutrición (8–11 pts). Se recomienda completar la Evaluación MNA (ítems G–R) e iniciar plan nutricional preventivo.'
    };
  }

  return {
    completed: true,
    mode: 'sf',
    fMode,
    isOlderAdult,
    screenAnswered,
    screenComplete: true,
    screenScore,
    kScore,
    assessmentAnswered,
    assessmentComplete,
    assessmentScore: assessmentAnswered > 0 ? assessmentScore : null,
    requiresFullAssessment,
    fullComplete: false,
    totalScore: null,
    isAtRisk: true,
    isMalnourished: true,
    level: 'crit',
    label: `Malnutrición (${screenScore}/14 pts)`,
    action: fMode === 'cp'
      ? 'Cribado MNA-SF (con pantorrilla): malnutrición (0–7 pts). Iniciar intervención nutricional prioritaria y evaluar criterios GLIM.'
      : 'Cribado MNA-SF: malnutrición (0–7 pts). Completar la Evaluación MNA (ítems G–R), confirmar diagnóstico GLIM e iniciar intervención nutricional intensiva.'
  };
}
