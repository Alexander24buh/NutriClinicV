import { describe, it, expect } from 'vitest';
import {
  buildPatientFormulaCatalog,
  buildExchangePlanDerivationsFromPatient,
  buildGrowthChartDerivation,
  buildGrowthChartDerivationFromPatient,
  buildFollowUpRowDerivation,
  ENERGY_FORMULA_META
} from '../src/utils/formulaDerivations.js';
import {
  calculateIMC,
  calculateHamwiIdealWeight,
  calculateAdjustedWeight,
  calculateHeymsfieldAMBc,
  calculateMifflinStJeor,
  calculateDryWeight
} from '../src/utils/clinicalCalculations.js';
import { calculateRTL } from '../src/data/hemogramaDatabase.js';
import { evaluateAdequacy } from '../src/data/exchangeAdequacySolver.js';
import { lookupRiissReference, calculateRiissEnergyAndMacros } from '../src/data/rissFormulas.js';
import { scaleDishToMealExchanges, cleanDecimalsToIntegers } from '../src/data/salvadoranMenuEngine.js';
import { WHO_2_5_YEARS, WHO_5_19_YEARS, getPatientEffectiveAge } from '../src/data/growthChartsData.js';

function makeSamplePatientAndCalc(overrides = {}) {
  const p = {
    id: 'test-1',
    gen: {
      nombre: 'Paciente Prueba',
      edad: '54',
      sexo: 'F',
      embarazada: false,
      semGestacional: '',
      ...(overrides.gen || {})
    },
    antro: {
      peso: '78.5',
      talla: '158',
      habitual: '81',
      periodo: '3m',
      cintura: '98',
      cadera: '108',
      cb: '31',
      pct: '24',
      pbi: '12',
      psub: '28',
      psup: '30',
      pesoSecoCalc: { activo: false, modo: 'sin_peso_previo', edemaGrado: '0', ascitisGrado: '0', pesoAnterior: '' },
      ...(overrides.antro || {})
    },
    bio: {
      creatinina: '0.8',
      calcio: '9.4',
      albumina: '3.2',
      fosforo: '3.6',
      potasio: '4.2',
      magnesio: '2.0',
      ...(overrides.bio || {})
    },
    clin: {
      musculo: 'normal',
      grasa: 'normal',
      edema: 'no',
      ascitis: 'no',
      fuerza: 'normal',
      ...(overrides.clin || {})
    },
    dieta: {
      ingesta: '>75',
      kcalEst: '1600',
      protEst: '70',
      ...(overrides.dieta || {})
    },
    req: {
      formula: 'mifflin',
      pesoBase: 'real',
      kcalkg: '30',
      af: '1.375',
      fe: '1',
      etaPct: '0',
      ajuste: '-400',
      modo: 'pct',
      pct: { p: '20', c: '45', l: '35' },
      liq: '30',
      ...(overrides.req || {})
    },
    plan: {
      totals: { leche_sd: '2', veg_sa: '3', frutas: '2', almidones: '5', prot_magra: '3', prot_sm: '2', grasas: '2' },
      eq: {
        leche_sd: ['1', '0.5', '', '0.5', ''],
        veg_sa: ['', '', '2', '', '1'],
        frutas: ['1', '0.5', '', '0.5', '']
      },
      snackConfig: 'both',
      seg: [{ fecha: '2026-10-01', peso: '80' }],
      ...(overrides.plan || {})
    }
  };

  const peso = parseFloat(p.antro.peso);
  const talla = parseFloat(p.antro.talla);
  const edad = parseFloat(p.gen.edad);
  const sexo = p.gen.sexo;
  const imc = calculateIMC(peso, talla);
  const pi = calculateHamwiIdealWeight(talla, sexo);
  const pAj = calculateAdjustedWeight(peso, pi);
  const { cmb, amb, ambc } = calculateHeymsfieldAMBc(31, 24, sexo);
  const mifflin = calculateMifflinStJeor({ weightKg: peso, heightCm: talla, ageYears: edad, sex: sexo, fa: 1.375, fe: 1.0 });
  const vct = mifflin.get - 400;
  const sum4 = 24 + 12 + 28 + 30;
  // Mujer 54 años (50+): c = 1.1339, m = 0.0645 (Durnin-Womersley + Siri real)
  const dens = 1.1339 - 0.0645 * Math.log10(sum4);
  const gc = (495 / dens) - 450;

  const rtl = calculateRTL({ linfocitosAbs: '1.8' });
  const c = {
    edad,
    sexo,
    peso,
    talla,
    hab: 81,
    imc,
    imcCl: { level: 'warn', label: 'Obesidad grado I', dir: '↑' },
    imcEscala: 'OMS, adulto',
    cambio: ((81 - peso) / 81) * 100,
    cambioCl: { level: 'ok', label: 'Pérdida no significativa', dir: '✓' },
    per: { k: '3m', l: '3 meses', sig: 7.5, sev: 7.5 },
    rango: [18.5 * Math.pow(talla / 100, 2), 24.9 * Math.pow(talla / 100, 2)],
    pi,
    pctPI: (peso / pi) * 100,
    pAj,
    cintura: 98,
    cinturaCl: { level: 'crit', label: 'Riesgo muy aumentado', dir: '↑' },
    icc: 98 / 108,
    iccCl: { level: 'warn', label: 'Obesidad abdominal', dir: '↑' },
    cmb,
    amb,
    ambc,
    sum4,
    gc,
    mg: peso * (gc / 100),
    mlg: peso * (1 - gc / 100),
    pesoSeco: null,
    imcSeco: null,
    dryWeight: null,
    wCalc: peso,
    bio: [{ v: 0.8 }, { v: 9.4 }, { v: 3.2 }],
    hemograma: { filledCount: 1, rtl, anemia: null, values: { linfocitosAbs: '1.8' } },
    egfr: 82.4,
    egfrStage: 'Estadio G2 (Levemente disminuida)',
    egfrFlag: { level: 'ok', label: '60–89 mL/min (G2 · Leve)', dir: '✓' },
    caCorregido: 9.4 + 0.8 * (4.0 - 3.2),
    caCorregidoFlag: { level: 'ok', label: 'Normal', dir: '✓' },
    geb: mifflin.geb,
    af: 1.375,
    fe: 1.0,
    etaPct: 0,
    etaKcal: 0,
    get: mifflin.get,
    ajuste: -400,
    vct,
    kcalkg: vct / peso,
    kgMode: false,
    macros: {
      p: { pct: 20, kcal: vct * 0.2, g: (vct * 0.2) / 4, gkg: (vct * 0.2) / 4 / peso },
      c: { pct: 45, kcal: vct * 0.45, g: (vct * 0.45) / 4, gkg: (vct * 0.45) / 4 / peso },
      l: { pct: 35, kcal: vct * 0.35, g: (vct * 0.35) / 9, gkg: (vct * 0.35) / 9 / peso },
      totalKcal: vct,
      totalPct: 100,
      diff: 0,
      okTotal: true
    },
    fibra: (vct / 1000) * 14,
    liquidos: 30 * peso,
    adecKcal: (1600 / vct) * 100,
    adecProt: (70 / ((vct * 0.2) / 4)) * 100,
    refeeding: { isRisk: false, level: 'ok', reasons: [] },
    tamizaje: { n: 0, level: 'ok', crit: [], extra: [] },
    nrs2002: { completed: true, requiresFinalScreening: true, answeredCount: 4, nutritionalScore: 1, diseaseScore: 1, ageAdjustment: 0, totalScore: 2, level: 'ok', label: 'Sin riesgo nutricional actual (2/7 pts)', action: 'Reevaluar.' },
    mna: { completed: false, screenAnswered: 0, assessmentAnswered: 0, level: 'na', label: 'Pendiente' },
    glim: { completed: false, totalAnswered: 0, phenotypicCount: 0, etiologicCount: 0, isMalnourished: false, level: 'na', label: 'Pendiente' },
    ...(overrides.c || {})
  };

  return { p, c };
}

describe('formulaDerivations — Transparencia de fórmulas y trazabilidad', () => {
  it('incluye metadatos de origen y fórmula para las 11 ecuaciones energéticas', () => {
    const keys = ['mifflin', 'hb', 'hbrev', 'who', 'who_ped', 'embarazo_iom', 'cunning', 'kdoqi', 'espen', 'kg', 'riss'];
    keys.forEach((k) => {
      expect(ENERGY_FORMULA_META[k]).toBeDefined();
      expect(ENERGY_FORMULA_META[k].source.length).toBeGreaterThan(5);
      expect(ENERGY_FORMULA_META[k].equation.length).toBeGreaterThan(5);
    });
  });

  it('genera pasos exactos para IMC, Hamwi, Heymsfield, Durnin-Womersley, CKD-EPI y Payne', () => {
    const { p, c } = makeSamplePatientAndCalc();
    const catalog = buildPatientFormulaCatalog(p, c);

    // IMC
    expect(catalog.byId.imc.result).toBe('31.4 kg/m²');
    expect(catalog.byId.imc.source).toContain('OMS');
    expect(catalog.byId.imc.sourceDetail).toContain('Desnutrición severa');
    expect(catalog.byId.imc.sourceDetail).toContain('Normopeso');
    expect(catalog.byId.imc.sourceDetail).not.toContain('Delgadez');
    expect(catalog.byId.imc.steps.length).toBeGreaterThanOrEqual(3);

    // Hamwi
    expect(catalog.byId.peso_ideal.steps[0].expr).toContain('÷ 2.54');

    // CMB / AMB / AMBc con conversión mm -> cm
    expect(catalog.byId.cmb.steps[0].expr).toContain('24.0 mm ÷ 10');
    expect(catalog.byId.ambc.equation).toContain('6.5');

    // Durnin-Womersley
    expect(catalog.byId.grasa_corporal.steps.length).toBeGreaterThanOrEqual(5);
    expect(catalog.byId.grasa_corporal.source).toContain('Durnin');
    expect(catalog.byId.grasa_corporal.source).toContain('Siri');

    // CKD-EPI 2021 mujer (kappa=0.7, alpha=-0.241, 1.012)
    expect(catalog.byId.egfr.steps[0].expr).toContain('0.7');
    expect(catalog.byId.egfr.steps[0].expr).toContain('-0.241');
    expect(catalog.byId.egfr.steps[0].expr).toContain('1.012');

    // Calcio corregido por albúmina < 4.0 g/dL (Payne)
    expect(catalog.byId.calcio_corregido.result).toBe('10.0 mg/dL');
    expect(catalog.byId.calcio_corregido.steps).toHaveLength(3);
    expect(catalog.byId.calcio_corregido.steps[0].expr).toContain('4.0 − 3.20');

    // RTL
    expect(catalog.byId.rtl.result).toBe('1,800 células/mm³');
    expect(catalog.byId.rtl.source).toContain('Blackburn');

    // VCT & macros
    expect(catalog.byId.geb.steps.length).toBe(5);
    expect(catalog.byId.vct.result).toContain('kcal/día');
    expect(catalog.byId.macros.steps).toHaveLength(4);
  });

  it('no aplica corrección de Payne cuando albúmina >= 4.0 g/dL', () => {
    const { p, c } = makeSamplePatientAndCalc({
      bio: { calcio: '9.4', albumina: '4.3', creatinina: '0.8' },
      c: { caCorregido: 9.4 }
    });
    const catalog = buildPatientFormulaCatalog(p, c);
    expect(catalog.byId.calcio_corregido.steps[0].result).toBe('Sin corrección');
  });

  it('maneja datos vacíos sin producir NaN ni Infinity', () => {
    const emptyP = { gen: {}, antro: {}, bio: {}, clin: {}, dieta: {}, req: { formula: 'mifflin' }, plan: {} };
    const emptyC = {
      imc: null, pesoSeco: null, cambio: null, pi: null, pAj: null, rango: null,
      cintura: null, icc: null, cmb: null, amb: null, ambc: null, sum4: null, gc: null,
      egfr: null, caCorregido: null, hemograma: { filledCount: 0, rtl: null, anemia: null, values: {} },
      geb: null, get: null, vct: null, macros: null, fibra: null, liquidos: null,
      adecKcal: null, adecProt: null, bio: []
    };
    const catalog = buildPatientFormulaCatalog(emptyP, emptyC);
    catalog.items.forEach((it) => {
      const serialized = JSON.stringify(it);
      expect(serialized).not.toContain('NaN');
      expect(serialized).not.toContain('Infinity');
    });
  });

  it('documenta peso seco en Modo A (edema + ascitis) y derivación de dietocálculo', () => {
    const dwRes = calculateDryWeight({
      pesoActual: 75,
      activo: true,
      modo: 'sin_peso_previo',
      edemaGrado: '2',
      ascitisGrado: 'leve'
    });
    const { p, c } = makeSamplePatientAndCalc({
      antro: {
        peso: '75',
        talla: '160',
        pesoSecoCalc: { activo: true, modo: 'sin_peso_previo', edemaGrado: '2', ascitisGrado: 'leve', pesoAnterior: '' }
      },
      c: { pesoSeco: dwRes.pesoSeco, imcSeco: 69.3 / (1.6 * 1.6), dryWeight: dwRes },
      plan: {
        totals: { incaparina: '1', leche_sd: '1', veg_sa: '3', frutas: '2', almidones: '4', prot_magra: '2', grasas: '1' },
        eq: { incaparina: ['1', '', '', '', ''], leche_sd: ['1', '', '', '', ''] },
        snackConfig: 'both'
      }
    });

    const catalog = buildPatientFormulaCatalog(p, c);
    expect(catalog.byId.peso_seco.result).toBe('69.3 kg');
    expect(catalog.byId.peso_seco.steps.some(s => s.result === '−5.7 kg')).toBe(true);

    const ex = buildExchangePlanDerivationsFromPatient(p, c);
    expect(ex.ex_overview.sourceDetail).toContain('12C/4P/1L/70 kcal');
    expect(ex.ex_adequacy.steps.some(s => s.label.includes('Atwater exacto'))).toBe(true);
    expect(ex.ex_step2.equation).toContain('÷ 15');
    expect(ex.ex_step3.equation).toContain('÷ 7');
    expect(ex.ex_step4.equation).toContain('÷ 5');
    expect(ex.ex_autosolver.equation).toContain('Adec_CHO−100');
  });

  it('regresiones clínicas: Incaparina/alcohol unificados, RIISS 15m y baja_cho, who_ped, embarazo_iom, menú lácteos/almidones y OMS 5a', () => {
    // 1. Incaparina unificada (12C / 4P / 1L / 70 kcal -> Atwater 73 kcal) y Alcohol (100 kcal)
    const adecIncap = evaluateAdequacy({ incaparina: '2', alcohol: '1' }, { cho: 24, p: 8, l: 2, kcal: 246 });
    expect(adecIncap.totalCho).toBe(24);
    expect(adecIncap.totalP).toBe(8);
    expect(adecIncap.totalL).toBe(2);
    expect(adecIncap.totalKcal).toBe(246);

    // 2. lookupRiissReference: edad=0, edadMeses=15 -> 1 a 1.9 años (850 kcal), NO 3–5.9m (550 kcal)
    const ref15m = lookupRiissReference(0, 15, 'M');
    expect(ref15m.kcalTotal).toBe(850);
    expect(ref15m.label).toBe('1 a 1.9 años');

    // 3. RIISS baja_cho expone sobrescritura de proteína fija (25%)
    const { p: pRiss, c: cRiss } = makeSamplePatientAndCalc({
      req: { formula: 'riss' },
      plan: { riss: { primaryDiet: 'baja_cho', secondaryDiets: [] } }
    });
    const riissCalc = calculateRiissEnergyAndMacros(pRiss, cRiss);
    expect(riissCalc.protOverridePct).toBe(25);
    expect(riissCalc.macros.p.pct).toBe(25);
    const catRiss = buildPatientFormulaCatalog(pRiss, { ...cRiss, riissCalc, kgMode: false, etaPct: 0, etaKcal: 0 });
    expect(catRiss.byId.geb.steps.some(s => s.label.includes('Sobrescritura normativa'))).toBe(true);
    expect(catRiss.byId.eta.result).toBe('0 kcal (no aplica)');

    // 4. who_ped combina edad + edadMeses (12a 3m = 12.25a, NO 0.25a)
    const { p: pPed, c: cPed } = makeSamplePatientAndCalc({
      gen: { edad: '12', edadMeses: '3', sexo: 'M' },
      req: { formula: 'who_ped' },
      c: { edad: 12, sexo: 'M', wCalc: 45, geb: 17.686 * 45 + 658.2 }
    });
    const catPed = buildPatientFormulaCatalog(pPed, cPed);
    expect(catPed.byId.geb.steps[0].result).toBe('12.25 a');
    expect(catPed.byId.geb.steps[1].label).toContain('10–18 años');

    // 5. embarazo_iom suma +340/+452 al GET sin multiplicar por FA x FE
    const { p: pEmb, c: cEmb } = makeSamplePatientAndCalc({
      gen: { edad: '28', sexo: 'F', embarazada: true, semGestacional: '30' },
      req: { formula: 'embarazo_iom' },
      c: { edad: 28, sexo: 'F', isEmbarazada: true, wCalc: 65, talla: 160, af: 1.375, fe: 1, etaPct: 0, etaKcal: 0, geb: 1349, get: Math.round(1349 * 1.375 + 452) }
    });
    const catEmb = buildPatientFormulaCatalog(pEmb, cEmb);
    expect(catEmb.byId.geb.steps[1].expr).toContain('NO se multiplica por FA × FE');
    expect(catEmb.byId.vct.steps.some(s => s.label.includes('Adición IOM'))).toBe(true);

    // 6. Kcal NP : g N, KDOQI y salvaguarda peso ideal
    const { p: pExtra, c: cExtra } = makeSamplePatientAndCalc({
      req: { formula: 'mifflin', pesoBase: 'ideal' },
      clin: { pat: { erc: true, dm2: true } },
      c: { egfr: 40, imc: 31.4 }
    });
    const catExtra = buildPatientFormulaCatalog(pExtra, cExtra);
    expect(catExtra.byId.kcal_np_n.result).toMatch(/^\d+\.\d:1$/);
    expect(catExtra.byId.kdoqi_prot.result).toBe('0.60–0.80 g/kg/d');
    expect(catExtra.byId.peso_calculo_seguridad.result).toBe('Alerta: ideal manual');

    // 7. Menú salvadoreño: leche entera (160 kcal / 8g L), incaparina y tope exacto en almidones
    const scaled = scaleDishToMealExchanges(
      {
        id: 'd1',
        name: 'Plato',
        ingredients: [
          { name: 'Tortilla', exchangeGroup: 'almidones', unit: 'unidad' },
          { name: 'Frijoles', exchangeGroup: 'almidones', unit: 'taza' },
          { name: 'Arroz', exchangeGroup: 'almidones', unit: 'taza' },
          { name: 'Plátano', exchangeGroup: 'almidones', unit: 'taza' }
        ]
      },
      { almidones: 3, leche_entera: 1, incaparina: 1 }
    );
    const almSum = scaled.ingredients.filter(i => i.group === 'almidones').reduce((s, i) => s + i.exchanges, 0);
    expect(almSum).toBe(3);
    const lecheIng = scaled.ingredients.find(i => i.group === 'leche_entera');
    expect(lecheIng.l).toBe(8);
    expect(lecheIng.kcal).toBe(160);
    const incapIng = scaled.ingredients.find(i => i.group === 'incaparina');
    expect(incapIng.cho).toBe(12);
    expect(incapIng.kcal).toBe(70);
    expect(cleanDecimalsToIntegers('0.5 tazas')).toBe('½ taza');

    // 8. Tablas OMS 5 años -3DE corregidas y frontera 19 años unificada
    expect(WHO_2_5_YEARS.M.heightForAge.find(r => r.y === 5).sd3neg).toBe(96.1);
    expect(WHO_2_5_YEARS.F.heightForAge.find(r => r.y === 5).sd3neg).toBe(95.2);
    expect(WHO_5_19_YEARS.M.heightForAge.find(r => r.y === 5).sd3neg).toBe(96.1);
    expect(WHO_5_19_YEARS.F.heightForAge.find(r => r.y === 5).sd3neg).toBe(95.2);
    expect(getPatientEffectiveAge(19, 0).is5to19).toBe(false);
    expect(getPatientEffectiveAge(19, 0).isAdult).toBe(true);

    // 9. Derivación en vivo curva_activa sin caché stale (pediatría y gestación)
    const livePedCurve = buildGrowthChartDerivationFromPatient(
      { gen: { edad: '6', sexo: 'M' }, antro: { peso: '20', talla: '115' } },
      { imc: 15.1 }
    );
    expect(livePedCurve).not.toBeNull();
    expect(livePedCurve.steps.some(s => s.label.includes('Nodos vecinos'))).toBe(true);

    const liveEmbCurve = buildGrowthChartDerivationFromPatient(
      { gen: { edad: '27', sexo: 'F', embarazada: true, semGestacional: '21', pesoPregestacional: '56' }, antro: { peso: '61.4', talla: '160' } },
      { isEmbarazada: true, imc: 24.0 }
    );
    expect(liveEmbCurve).not.toBeNull();
    expect(liveEmbCurve.steps[0].expr).toContain('Sem 20 ↔ Sem 22');
    expect(liveEmbCurve.result).toBeTruthy();
  });

  it('genera derivación de interpolación para curva gestacional Atalah y seguimiento IMC', () => {
    const pregFx = buildGrowthChartDerivation({
      evaluationModel: 'embarazada',
      pregnancyResult: {
        week: 21,
        imc: 24.0,
        diagnosis: 'Estado nutricional normal',
        level: 'ok',
        cuts: { bajoCut: 20.2, normCut: 26.1, sobreCut: 30.9 },
        pregestImc: 22.0,
        targetGain: '11.5 – 16.0 kg'
      },
      imc: 24.0
    });
    expect(pregFx.steps[0].expr).toContain('Sem 20 ↔ Sem 22');

    const rowFx = buildFollowUpRowDerivation({ fecha: '2026-10-01', peso: '80' }, 160);
    expect(rowFx.result).toBe(`${(80 / Math.pow(160 / 100, 2)).toFixed(1)} kg/m²`);
  });
});
