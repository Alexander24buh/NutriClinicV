import { describe, it, expect } from 'vitest';
import {
  calculateIMC,
  classifyIMC,
  calculateHamwiIdealWeight,
  calculateAdjustedWeight,
  calculateHeymsfieldAMBc,
  calculateMifflinStJeor,
  determineClinicalCalculationWeight,
  evaluateRefeedingRisk,
  calculateNonProteinNitrogenRatio,
  getKDOQIProteinRecommendation,
  validateDietocalculation
} from '../src/utils/clinicalCalculations.js';
import { EXCHANGE_GROUPS } from '../src/data/exchangeDatabase.js';

describe('Auditoría Matemática Clínica de NutriClínica (Batería de 10 Casos)', () => {

  // Caso 1: IMC y conversión de unidades
  it('1. IMC y conversión de unidades: Paciente de 49 kg y 173 cm da IMC = 16.4 kg/m² y Delgadez moderada (grado II)', () => {
    const imc = calculateIMC(49, 173);
    expect(imc).toBe(16.4);

    const clasif = classifyIMC(imc, 25);
    expect(clasif).not.toBeNull();
    expect(clasif.label).toBe('Delgadez moderada (grado II)');
    expect(clasif.isNormal).toBe(false);
    expect(clasif.isMalnutritionRisk).toBe(true);
  });

  // Caso 2: Corte geriátrico (Adulto Mayor)
  it('2. Corte geriátrico (Adulto Mayor): Paciente de 82 años con IMC 21.0 kg/m² debe clasificarse con riesgo de desnutrición (corte OPS/Lipschitz < 23.0), nunca como Normal', () => {
    const clasif = classifyIMC(21.0, 82);
    expect(clasif).not.toBeNull();
    expect(clasif.isNormal).toBe(false);
    expect(clasif.isMalnutritionRisk).toBe(true);
    expect(clasif.label).toContain('Bajo peso');
    expect(clasif.label).not.toBe('Peso normal');
  });

  // Caso 3: Mifflin-St Jeor sin duplicar ETA
  it('3. Mifflin-St Jeor sin duplicar ETA: Cálculo exacto GEB * FA * FE asegurando que NO sume un 10 % adicional de ETA', () => {
    // Ejemplo clínico: Varón de 70 kg, 175 cm, 30 años, FA = 1.3 (sedentario activo), FE = 1.0
    // GEB = 10 * 70 + 6.25 * 175 - 5 * 30 + 5 = 700 + 1093.75 - 150 + 5 = 1648.75 kcal
    // GET esperado sin duplicar ETA = 1648.75 * 1.3 * 1.0 = 2143.375 -> 2143 kcal
    // Si duplicara ETA (+10 %): 1648.75 * 1.3 + 164.88 = 2308 kcal (ERROR)
    const resM = calculateMifflinStJeor({
      weightKg: 70,
      heightCm: 175,
      ageYears: 30,
      sex: 'M',
      fa: 1.3,
      fe: 1.0,
      includeEta: false
    });

    expect(resM.geb).toBe(1649);
    expect(resM.get).toBe(2143);
    // Verificamos matemáticamente que GET es exactamente GEB * FA * FE sin el 10 % adicional
    const expectedGet = Math.round(1648.75 * 1.3 * 1.0);
    expect(resM.get).toBe(expectedGet);
    expect(resM.get).not.toBe(Math.round(expectedGet + 1648.75 * 0.10));

    // Mismo cálculo para Mujer de 60 kg, 160 cm, 28 años, FA = 1.2, FE = 1.0
    // GEB = 10 * 60 + 6.25 * 160 - 5 * 28 - 161 = 600 + 1000 - 140 - 161 = 1299 kcal
    // GET esperado = 1299 * 1.2 = 1558.8 -> 1559 kcal
    const resF = calculateMifflinStJeor({
      weightKg: 60,
      heightCm: 160,
      ageYears: 28,
      sex: 'F',
      fa: 1.2,
      fe: 1.0,
      includeEta: false
    });
    expect(resF.geb).toBe(1299);
    expect(resF.get).toBe(1559);
  });

  // Caso 4: Obesidad en Mifflin-St Jeor
  it('4. Obesidad en Mifflin-St Jeor: Paciente con IMC 36 debe calcularse usando peso real, nunca peso ideal', () => {
    // Paciente varón: 110 kg, 175 cm (IMC = 35.92 ~ 36.0 kg/m²), edad 40
    const pesoReal = 110;
    const talla = 175;
    const idealWeight = calculateHamwiIdealWeight(talla, 'M'); // ~72.05 kg
    const imc = calculateIMC(pesoReal, talla);

    expect(imc).toBeGreaterThanOrEqual(35.9);
    expect(idealWeight).toBeLessThan(80);

    const weightDecision = determineClinicalCalculationWeight({
      actualWeightKg: pesoReal,
      heightCm: talla,
      sex: 'M',
      forcedBase: 'actual'
    });

    // En guías clínicas modernas (ASPEN), Mifflin-St Jeor en obesidad utiliza el peso actual
    expect(weightDecision.selectedWeight).toBe(pesoReal);
    expect(weightDecision.selectedWeight).not.toBe(idealWeight);
    expect(weightDecision.baseUsed).toBe('actual');
  });

  // Caso 5: Desnutrición severa/moderada
  it('5. Desnutrición severa/moderada: Paciente con IMC 16.4 no debe usar peso ideal automático para inflar el VCT', () => {
    // Paciente mujer: 49 kg, 173 cm (IMC = 16.4 kg/m²), edad 25
    const pesoReal = 49;
    const talla = 173;
    const idealWeight = calculateHamwiIdealWeight(talla, 'F'); // ~64.15 kg
    const imc = calculateIMC(pesoReal, talla);

    expect(imc).toBe(16.4);
    expect(idealWeight).toBeGreaterThan(60);

    const weightDecision = determineClinicalCalculationWeight({
      actualWeightKg: pesoReal,
      heightCm: talla,
      sex: 'F',
      forcedBase: 'actual'
    });

    // Proteger contra peso ideal automático para no inflar calorías y desencadenar realimentación
    expect(weightDecision.selectedWeight).toBe(pesoReal);
    expect(weightDecision.selectedWeight).not.toBe(idealWeight);
    expect(weightDecision.isProtected).toBe(true);
  });

  // Caso 6: Alerta de Síndrome de Realimentación (ASPEN 2020)
  it('6. Alerta de Síndrome de Realimentación (ASPEN 2020): Paciente con IMC 16.4 y pérdida de peso reciente activa riesgo y limita Día 1 a 10-20 kcal/kg/día', () => {
    const refeedingEval = evaluateRefeedingRisk({
      imc: 16.4,
      weightLossPct: 12.0, // pérdida de peso significativa en semanas recientes
      ingesta: '50-75'
    });

    expect(refeedingEval.isRisk).toBe(true);
    expect(refeedingEval.level).toBe('crit');
    expect(refeedingEval.initialPrescriptionKcalKg).toBeDefined();
    expect(refeedingEval.initialPrescriptionKcalKg.min).toBe(10);
    expect(refeedingEval.initialPrescriptionKcalKg.max).toBe(20);

    // Para una paciente de 49 kg, el Día 1 NO debe exceder 49 * 20 = 980 kcal/día
    const maxDay1Kcal = 49 * refeedingEval.initialPrescriptionKcalKg.max;
    expect(maxDay1Kcal).toBe(980);
  });

  // Caso 7: Proteína en g/kg y relación kcal NP/g N
  it('7. Proteína en g/kg y relación kcal NP/g N: Verifica cálculo independiente y alerta si ratio supera 150:1 en estrés o desnutrición', () => {
    // Paciente con VCT = 2200 kcal y prescripción proteica baja de 40 g
    // Calorías no proteicas = 2200 - (40 * 4) = 2040 kcal
    // Nitrógeno = 40 / 6.25 = 6.4 g N
    // Relación kcal NP / g N = 2040 / 6.4 = 318.75:1 -> Supera con creces 150:1 (DEBE alertar)
    const ratioHigh = calculateNonProteinNitrogenRatio(2200, 40);
    expect(ratioHigh.nonProteinKcal).toBe(2040);
    expect(ratioHigh.nitrogenGrams).toBe(6.4);
    expect(ratioHigh.ratio).toBe(318.8);
    expect(ratioHigh.isAlert).toBe(true);

    // Paciente metabólicamente optimizado: VCT 1800 kcal y 90 g de proteína
    // Kcal NP = 1800 - 360 = 1440 kcal; N = 90 / 6.25 = 14.4 g N
    // Ratio = 1440 / 14.4 = 100:1 (dentro del rango óptimo 80-120:1, sin alerta)
    const ratioOptimal = calculateNonProteinNitrogenRatio(1800, 90);
    expect(ratioOptimal.ratio).toBe(100.0);
    expect(ratioOptimal.isAlert).toBe(false);
  });

  // Caso 8: Ajuste renal KDOQI
  it('8. Ajuste renal KDOQI: Paciente con ERC estadios 3 a 5 sin diálisis debe recibir prescripción proteica entre 0.55 y 0.60 g/kg/día', () => {
    const kdoqiSt3 = getKDOQIProteinRecommendation({ stage: 3, onDialysis: false, hasDiabetes: false });
    expect(kdoqiSt3.min).toBe(0.55);
    expect(kdoqiSt3.max).toBe(0.60);

    const kdoqiSt4 = getKDOQIProteinRecommendation({ stage: 4, onDialysis: false, hasDiabetes: false });
    expect(kdoqiSt4.min).toBe(0.55);
    expect(kdoqiSt4.max).toBe(0.60);

    const kdoqiSt5 = getKDOQIProteinRecommendation({ stage: 5, onDialysis: false, hasDiabetes: false });
    expect(kdoqiSt5.min).toBe(0.55);
    expect(kdoqiSt5.max).toBe(0.60);

    // Comparación: En diálisis aumenta a 1.0 - 1.2 g/kg/día
    const kdoqiDialysis = getKDOQIProteinRecommendation({ stage: 5, onDialysis: true });
    expect(kdoqiDialysis.min).toBe(1.0);
    expect(kdoqiDialysis.max).toBe(1.2);
  });

  // Caso 9: Conversión mm a cm en AMBc (Heymsfield)
  it('9. Conversión mm a cm en AMBc (Heymsfield): Verifica que PCT en milímetros se divida entre 10 antes de calcular CMB', () => {
    // Varón con CB = 28.0 cm y PCT = 15.0 mm
    // Si se divide entre 10: PCT_cm = 1.5 cm
    // CMB = 28.0 - (π * 1.5) = 28.0 - 4.71238898 = 23.2876... -> 23.3 cm
    // AMB = 23.28761^2 / (4 * π) = 542.3128 / 12.56637 = 43.1558... -> 43.2 cm²
    // AMBc varón = 43.1558 - 10 = 33.1558... -> 33.2 cm²
    const resM = calculateHeymsfieldAMBc(28.0, 15.0, 'M');
    expect(resM.cmb).toBe(23.3);
    expect(resM.amb).toBe(43.2);
    expect(resM.ambc).toBe(33.2);

    // Si NO se dividiera entre 10 (usando 15 cm de pliegue):
    // 28 - (π * 15) = 28 - 47.12 = -19.12 (Valor biológicamente imposible)
    const cmbErroneo = 28.0 - Math.PI * 15.0;
    expect(cmbErroneo).toBeLessThan(0);
    expect(resM.cmb).toBeGreaterThan(0);
  });

  // Caso 10: Dietocálculo e intercambios
  it('10. Dietocálculo e intercambios: Multiplicación con medias porciones (0.5 y 1.5), consistencia Atwater, adecuación 95-105% y cuadre de distribución al 100%', () => {
    // Alimentos según tabla oficial de NutriClínica (src/data/exchangeDatabase.js)
    const groupsMap = {};
    EXCHANGE_GROUPS.forEach(g => { groupsMap[g.k] = g; });

    // Prescripción de prueba con medias porciones exactas
    const exchanges = {
      almidones: 6.5,   // 6.5 * (15C, 3P, 1L, 80 kcal) = 97.5C, 19.5P, 6.5L, 520 kcal
      frutas: 3.0,      // 3.0 * (15C, 0P, 0L, 60 kcal) = 45C, 0P, 0L, 180 kcal
      veg_sa: 4.0,      // 4.0 * (5C, 2P, 0L, 25 kcal)  = 20C, 8P, 0L, 100 kcal
      leche_dc: 1.5,    // 1.5 * (12C, 8P, 2L, 100 kcal) = 18C, 12P, 3L, 150 kcal
      prot_magra: 4.5,  // 4.5 * (0C, 7P, 2L, 45 kcal)  = 0C, 31.5P, 9L, 202.5 kcal
      prot_sm: 2.0,     // 2.0 * (0C, 7P, 5L, 75 kcal)  = 0C, 14P, 10L, 150 kcal
      grasas: 5.5       // 5.5 * (0C, 0P, 5L, 45 kcal)  = 0C, 0P, 27.5L, 247.5 kcal
    };

    // Total de intercambios diarios pautados = 6.5 + 3.0 + 4.0 + 1.5 + 4.5 + 2.0 + 5.5 = 27.0
    const totalDailyExchanges = Object.values(exchanges).reduce((a, b) => a + b, 0);
    expect(totalDailyExchanges).toBe(27.0);

    // Distribución en los 5 tiempos de comida (Desayuno, Colación 1, Almuerzo, Colación 2, Cena)
    const distributedMealSums = [7.0, 3.0, 9.5, 2.5, 5.0];
    const sumDistributed = distributedMealSums.reduce((a, b) => a + b, 0);
    expect(sumDistributed).toBe(27.0); // 100 % de concordancia

    // Meta calórica: 1550 kcal
    const targetKcal = 1550;
    const validation = validateDietocalculation({
      exchanges,
      foodGroups: groupsMap,
      targetKcal,
      distributedMeals: distributedMealSums
    });

    // 1. Multiplicación exacta con 0.5 y 1.5
    expect(validation.totalCho).toBe(180.5);
    expect(validation.totalProt).toBe(85.0);
    expect(validation.totalLip).toBe(56.0);

    // 2. Consistencia Atwater exacta: 180.5*4 + 85*4 + 56*9 = 722 + 340 + 504 = 1566 kcal
    expect(validation.atwaterKcal).toBe(1566);
    expect(validation.isAtwaterConsistent).toBe(true);

    // 3. Adecuación calórica clínica (95% a 105%)
    // (1566 / 1550) * 100 = 101.03 % -> Dentro de la meta
    expect(validation.adequacyPct).toBe(101.0);
    expect(validation.isAdequate).toBe(true);

    // 4. Suma de porciones distribuidas al 100%
    expect(validation.isFullyDistributed).toBe(true);
    expect(validation.distributionDifference).toBe(0);
  });
});
