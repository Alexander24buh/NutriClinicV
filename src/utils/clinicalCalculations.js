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

  // Criterios OMS para Adulto Joven y Medio (< 60 años)
  const cuts = [
    { max: 16.0, label: 'Delgadez severa (grado III)', level: 'crit', isNormal: false, isMalnutritionRisk: true },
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
  const amb = (cmb * cmb) / (4 * Math.PI);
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
