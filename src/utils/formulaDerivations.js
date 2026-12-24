/**
 * NutriClínica — Motor Central de Trazabilidad y Derivación de Fórmulas (Solo lectura)
 *
 * Documenta para cada cálculo clínico y dietético:
 *  - Origen / referencia bibliográfica y normativa oficial
 *  - Fórmula simbólica exacta
 *  - Proceso paso a paso con sustitución en vivo de los datos del paciente activo
 *  - Criterios evaluados, conversiones de unidad y salvaguardas clínicas
 *
 * Nota: Este módulo NO altera ningún cálculo existente; replica de forma fiel
 * las operaciones ya ejecutadas en App.jsx, clinicalCalculations.js, rissFormulas.js,
 * exchangeDatabase.js, exchangeAdequacySolver.js, hemogramaDatabase.js y growthChartsData.js.
 */

import { EXCHANGE_GROUPS, MEAL_TIMES } from '../data/exchangeDatabase.js';
import { RIISS_PATHOLOGY_MACROS } from '../data/rissFormulas.js';
import {
  DRY_WEIGHT_EDEMA_OPTIONS,
  DRY_WEIGHT_ASCITIS_OPTIONS,
  calculateNonProteinNitrogenRatio,
  getKDOQIProteinRecommendation,
  determineClinicalCalculationWeight
} from './clinicalCalculations.js';
import {
  PREGNANCY_CUTOFFS,
  getPatientEffectiveAge,
  getSuggestedChart,
  evaluateCatalogChart,
  evaluatePregnancyStatus,
  WHO_0_24_MONTHS,
  WHO_2_5_YEARS,
  WHO_5_19_YEARS
} from '../data/growthChartsData.js';

const toNum = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const fmt0 = (n) => (n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'));
const fmt1 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(1));
const fmt2 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(2));
const fmt3 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(3));
const fmt4 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(4));
const fmtSigned = (n) => {
  if (n == null || !Number.isFinite(n)) return '—';
  const sign = n > 0.0001 ? '+' : n < -0.0001 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(1)}`;
};

// Tabla Durnin & Womersley (1974), Br J Nutr 32:77-97
const DW_COEFFS = {
  M: [
    [17, 19, 1.1620, 0.0630],
    [20, 29, 1.1631, 0.0632],
    [30, 39, 1.1422, 0.0544],
    [40, 49, 1.1620, 0.0700],
    [50, 200, 1.1715, 0.0779]
  ],
  F: [
    [17, 19, 1.1549, 0.0678],
    [20, 29, 1.1599, 0.0717],
    [30, 39, 1.1423, 0.0632],
    [40, 49, 1.1333, 0.0612],
    [50, 200, 1.1339, 0.0645]
  ]
};

// Umbrales Blackburn et al. (1977) usados en App.jsx
const PERIOD_THRESHOLDS = {
  '1s': { label: '1 semana', sig: 1, sev: 2 },
  '1m': { label: '1 mes', sig: 5, sev: 5 },
  '3m': { label: '3 meses', sig: 7.5, sev: 7.5 },
  '6m': { label: '6 meses', sig: 10, sev: 10 },
  '6m+': { label: 'Más de 6 meses', sig: 10, sev: 10 }
};

export const FORMULA_GROUPS = [
  { id: 'antropometria', label: 'Antropometría' },
  { id: 'curvas', label: 'Curvas y Crecimiento' },
  { id: 'bioquimica', label: 'Bioquímica y Hemograma' },
  { id: 'clinica', label: 'Clínica y Tamizajes' },
  { id: 'dietetica', label: 'Dietética' },
  { id: 'requerimientos', label: 'Requerimientos' },
  { id: 'intercambios', label: 'Dietocálculo e Intercambios' }
];

/**
 * Metadatos base de las 11 ecuaciones energéticas soportadas en TabReq.
 */
export const ENERGY_FORMULA_META = {
  mifflin: {
    name: 'Mifflin-St Jeor (1990)',
    source: 'Mifflin MD et al. (1990) · Am J Clin Nutr 51:241–247',
    equation: 'H: 10·P + 6.25·T − 5·E + 5  |  M: 10·P + 6.25·T − 5·E − 161',
    shortEquation: '10·P + 6.25·T − 5·E + (+5 H / −161 M)',
    scope: 'Adultos sanos, con sobrepeso u obesidad (ecuación de referencia AND/ASPEN).'
  },
  hb: {
    name: 'Harris-Benedict original (1919)',
    source: 'Harris & Benedict (1919) · Revisión: Roza & Shizgal (1984)',
    equation: 'H: 66.5 + 13.75·P + 5.003·T − 6.775·E  |  M: 655.1 + 9.563·P + 1.850·T − 4.676·E',
    shortEquation: 'H: 66.5 + 13.75P + 5.003T − 6.775E',
    scope: 'Ecuación clásica de gasto energético basal; tiende a sobreestimar el gasto en sobrepeso y obesidad. Priorizar Mifflin-St Jeor (1990) como primera línea en adultos.'
  },
  hbrev: {
    name: 'Harris-Benedict revisada — Roza y Shizgal (1984)',
    source: 'Roza AM & Shizgal HM (1984) · Am J Clin Nutr 40:168–182',
    equation: 'H: 88.362 + 13.397·P + 4.799·T − 5.677·E  |  M: 447.593 + 9.247·P + 3.098·T − 4.330·E',
    shortEquation: 'H: 88.362 + 13.397P + 4.799T − 5.677E',
    scope: 'Reestimación con mayor muestra respecto a Harris-Benedict (1919).'
  },
  who: {
    name: 'Schofield adultos (1985) / FAO-OMS-UNU (2004)',
    source: 'Schofield WN (1985) · Hum Nutr Clin Nutr 39C(Suppl 1):5–41 · Adoptada en FAO/OMS/UNU (2004)',
    equation: 'Ecuación lineal por peso (P), sexo y tramo etario (18–29, 30–60, >60 años)',
    shortEquation: 'a·P + b (según sexo y edad Schofield)',
    scope: 'Coeficientes exactos de Schofield (1985) adoptados en FAO/OMS/UNU (2004, FNTRS 1). El TRS 724 (1985) emplea coeficientes redondeados.'
  },
  who_ped: {
    name: 'FAO/OMS Pediátrico — Schofield (0–18 años)',
    source: 'Schofield WN (1985) · Hum Nutr Clin Nutr 39C(Suppl 1):5–41 / FAO-OMS (2004)',
    equation: 'Ecuación lineal por peso (P), sexo y edad decimal (<3, 3–9.9, 10–18 años); piso mínimo 200 kcal',
    shortEquation: 'a·P + b (mín. 200 kcal · <3, 3–10, 10–18 a)',
    scope: 'Lactantes, preescolares, escolares y adolescentes (0–18 años). Usa edad combinada años + meses.'
  },
  embarazo_iom: {
    name: 'Gestación: Mifflin basal × FA × FE + Adicional IOM',
    source: 'Mifflin-St Jeor (1990) + IOM/DRI (2005/2009) · MINSAL',
    equation: 'GET = [(10·P + 6.25·T − 5·E − 161) × FA × FE] + ETA + Adición (0 T1 | +340 T2 | +452 T3)',
    shortEquation: 'GET = GEB×FA×FE + ETA + (0/+340/+452)',
    scope: 'Gestantes: la adición fetal/placentaria IOM se suma al GET final y NO se multiplica por FA ni FE.'
  },
  cunning: {
    name: 'Cunningham (masa libre de grasa)',
    source: 'Cunningham JJ (1980) · Am J Clin Nutr 33:2372–2374',
    equation: 'GEB = 500 + 22 × MLG(kg), donde MLG = P × (1 − %GC / 100)',
    shortEquation: '500 + 22 × MLG(kg)',
    scope: 'Ideal cuando se dispone de composición corporal (%GC vía Durnin-Womersley / Siri).'
  },
  kdoqi: {
    name: 'KDOQI 2020 — Enfermedad Renal Crónica',
    source: 'Ikizler TA et al. (2020) · KDOQI Clinical Practice Guideline for Nutrition in CKD (AJKD)',
    equation: 'GET = kcal/kg × Peso de cálculo (rango guía 25–35 kcal/kg/día)',
    shortEquation: 'kcal/kg × P (25–35 kcal/kg/d)',
    scope: 'Prescripción directa por peso; no multiplica por FA ni FE.'
  },
  espen: {
    name: 'ESPEN — Paciente hospitalizado / polimórbido',
    source: 'Gomes F et al. (2018) / ESPEN Guidelines on Nutritional Support',
    equation: 'GET = kcal/kg × Peso de cálculo (rango guía 25–30 kcal/kg/día)',
    shortEquation: 'kcal/kg × P (25–30 kcal/kg/d)',
    scope: 'Prescripción directa por peso; no multiplica por FA ni FE.'
  },
  kg: {
    name: 'Cálculo empírico personalizado (kcal/kg)',
    source: 'Criterio clínico individualizado (ASPEN / ESPEN)',
    equation: 'GET = kcal/kg × Peso de cálculo',
    shortEquation: 'kcal/kg × P',
    scope: 'Prescripción libre por kilo de peso; no multiplica por FA ni FE.'
  },
  riss: {
    name: 'RIISS MINSAL (2014) / INCAP (2012)',
    source: 'MINSAL El Salvador (2014) Lineamientos RIISS · Menchú, Torún & Elías (INCAP, 2012)',
    equation: 'Tabla Anexo 1A/1B (por peso o total fijo) + Gestación/Lactancia + Regla patológica',
    shortEquation: 'Tabla INCAP 2012 (Anexo 1A/1B) + patología',
    scope: 'Referencia hospitalaria oficial en El Salvador para energía, proteína, lípidos y CHO por diferencia.'
  }
};

function buildEnergyFormulaSteps(formulaKey, p, c) {
  const r = p?.req || {};
  const g = p?.gen || {};
  const W = c?.wCalc;
  const T = c?.talla;
  const A = c?.edad;
  const sexo = c?.sexo;
  const M = sexo === 'M';
  const semGest = toNum(g.semGestacional);
  const edadMeses = toNum(g.edadMeses);

  if (formulaKey === 'riss') {
    const rr = c?.riissCalc;
    if (!rr) return { steps: [], result: null };
    const ref = rr.refRow || {};
    const mode = rr.baseMode === 'total' ? 'total' : 'peso';
    const steps = [
      {
        label: 'Búsqueda en tabla oficial',
        expr: `${rr.tablaOrigen} → ${rr.grupoLabel}`,
        result: `Peso ref. ${ref.pesoRef ?? '—'} kg`
      },
      {
        label: 'Base energética seleccionada',
        expr: mode === 'total'
          ? `Total fijo tabla (${fmt0(ref.kcalTotal)}) + adición (${fmt0(ref.addKcal || 0)})`
          : `(${fmt1(W)} kg × ${ref.kcalKg ?? '—'} kcal/kg) + adición (${fmt0(ref.addKcal || 0)})`,
        result: `${fmt0(mode === 'total' ? rr.comparative?.kcalByTable : rr.comparative?.kcalByWeight)} kcal`
      }
    ];
    const dietRule = RIISS_PATHOLOGY_MACROS[rr.dietaKey] || RIISS_PATHOLOGY_MACROS.normal;
    if (dietRule.fixedKcal) {
      steps.push({
        label: 'Modificador patológico (fijo)',
        expr: `${rr.dietaNombre} establece energía fija`,
        result: `${fmt0(dietRule.fixedKcal)} kcal`
      });
    } else if (dietRule.kcalModifier) {
      steps.push({
        label: 'Modificador patológico',
        expr: rr.dietaKey === 'hipocalorica'
          ? (W ? `clamp(${fmt1(W)} × 22 = ${fmt0(W * 22)}, 1200, 1600)` : 'Base fija 1,350 kcal (sin peso)')
          : (W ? `max(${fmt1(W)} × 38 = ${fmt0(W * 38)}, 2400)` : 'max(base × 1.25, 2500)'),
        result: `${fmt0(rr.vct)} kcal`
      });
    }
    steps.push({
      label: 'Proteína base (tabla / regla)',
      expr: dietRule.fixedProtG
        ? `Proteína fija normativa (${rr.dietaNombre})`
        : dietRule.protGkgTarget
          ? `${dietRule.protGkgTarget} g/kg × ${fmt1(W)} kg`
          : mode === 'total'
            ? `${ref.protTotal ?? '—'} g tabla + ${ref.addProt || 0} g adición`
            : `(${fmt1(W)} kg × ${ref.protKg ?? '—'} g/kg) + ${ref.addProt || 0} g adición`,
      result: rr.protOverridePct != null
        ? `${fmt1(rr.baseProtBeforeOverride)} g (base)`
        : `${fmt1(rr.macros?.p?.g)} g (${fmt1(rr.macros?.p?.pct)}%)`
    });
    if (rr.protOverridePct != null) {
      steps.push({
        label: `Sobrescritura normativa P (${rr.protOverridePct}% fijo)`,
        expr: `${fmt0(rr.vct)} × ${rr.protOverridePct}% ÷ 4 (reemplaza ${fmt1(rr.baseProtBeforeOverride)} g base)`,
        result: `${fmt1(rr.macros?.p?.g)} g (${fmt1(rr.macros?.p?.pct)}%)`
      });
    }
    if (rr.choClamped) {
      steps.push({
        label: 'Ajuste de seguridad CHO (< 0%)',
        expr: `CHO bruto ${fmt1(rr.rawChoPct)}% < 0 → fijado en 40.0%; lípidos = 100 − ${fmt1(rr.macros?.p?.pct)} − 40`,
        result: `${fmt1(rr.macros?.l?.pct)}% L / 40.0% CHO`
      });
    }
    steps.push({
      label: 'Lípidos por meta normativa',
      expr: `${fmt0(rr.vct)} × ${rr.macros?.l?.pct}% = ${fmt0(rr.macros?.l?.kcal)} kcal ÷ 9`,
      result: `${fmt1(rr.macros?.l?.g)} g (${fmt1(rr.macros?.l?.pct)}%)`
    });
    steps.push({
      label: 'Carbohidratos por diferencia',
      expr: `100 − ${fmt1(rr.macros?.p?.pct)} − ${fmt1(rr.macros?.l?.pct)} = ${fmt1(rr.macros?.c?.pct)}% → ${fmt0(rr.macros?.c?.kcal)} kcal ÷ 4`,
      result: `${fmt1(rr.macros?.c?.g)} g (${fmt1(rr.macros?.c?.pct)}%)`
    });
    return { steps, result: `${fmt0(rr.vct)} kcal/día` };
  }

  if (formulaKey === 'mifflin' && W && T && A != null && sexo) {
    const tW = 10 * W;
    const tT = 6.25 * T;
    const tA = 5 * A;
    const sC = M ? 5 : -161;
    return {
      steps: [
        { label: 'Componente por peso', expr: `10 × ${fmt1(W)} kg`, result: `${fmt1(tW)}` },
        { label: 'Componente por talla', expr: `6.25 × ${fmt1(T)} cm`, result: `+${fmt1(tT)}` },
        { label: 'Componente por edad', expr: `− 5 × ${A} años`, result: `−${fmt1(tA)}` },
        { label: `Constante por sexo (${M ? 'H' : 'M'})`, expr: M ? '+5' : '−161', result: `${sC > 0 ? '+' : '−'}${Math.abs(sC)}` },
        { label: 'Suma final GEB', expr: `${fmt1(tW)} + ${fmt1(tT)} − ${fmt1(tA)} ${sC > 0 ? '+' : '−'} ${Math.abs(sC)}`, result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (formulaKey === 'embarazo_iom' && W && T && A != null) {
    const base = 10 * W + 6.25 * T - 5 * A - 161;
    const semUsed = semGest || 20;
    const trimAdd = semUsed < 14 ? 0 : semUsed < 28 ? 340 : 452;
    const trimLbl = semUsed < 14 ? '1.er trimestre' : semUsed < 28 ? '2.º trimestre' : '3.er trimestre';
    return {
      steps: [
        { label: 'GEB basal materno (Mifflin M)', expr: `10×${fmt1(W)} + 6.25×${fmt1(T)} − 5×${A} − 161`, result: `${fmt0(c.geb ?? base)} kcal/día` },
        { label: `Adición IOM al GET (${trimLbl})`, expr: semGest ? `Semana ${semGest} — NO se multiplica por FA × FE` : 'Sin semana → usa 20 sem (2.º T)', result: `+${trimAdd} kcal` },
        { label: 'GET gestacional resultante', expr: `${fmt0(c.geb ?? base)} × ${c.af} × ${c.fe}${c.etaKcal ? ` + ${fmt0(c.etaKcal)} (ETA)` : ''} + ${trimAdd}`, result: `${fmt0(c.get)} kcal/día` }
      ],
      result: `${fmt0(c.geb ?? base)} kcal GEB (+${trimAdd} GET)`
    };
  }

  if (formulaKey === 'hb' && W && T && A != null && sexo) {
    const b = M ? 66.5 : 655.1;
    const cW = M ? 13.75 : 9.563;
    const cT = M ? 5.003 : 1.850;
    const cA = M ? 6.775 : 4.676;
    return {
      steps: [
        { label: 'Constante + peso', expr: `${b} + (${cW} × ${fmt1(W)})`, result: fmt1(b + cW * W) },
        { label: 'Talla', expr: `+ (${cT} × ${fmt1(T)})`, result: `+${fmt1(cT * T)}` },
        { label: 'Edad', expr: `− (${cA} × ${A})`, result: `−${fmt1(cA * A)}` },
        { label: 'Resultado GEB', expr: 'Suma de términos', result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (formulaKey === 'hbrev' && W && T && A != null && sexo) {
    const b = M ? 88.362 : 447.593;
    const cW = M ? 13.397 : 9.247;
    const cT = M ? 4.799 : 3.098;
    const cA = M ? 5.677 : 4.330;
    return {
      steps: [
        { label: 'Constante + peso', expr: `${b} + (${cW} × ${fmt1(W)})`, result: fmt1(b + cW * W) },
        { label: 'Talla', expr: `+ (${cT} × ${fmt1(T)})`, result: `+${fmt1(cT * T)}` },
        { label: 'Edad', expr: `− (${cA} × ${A})`, result: `−${fmt1(cA * A)}` },
        { label: 'Resultado GEB', expr: 'Suma de términos', result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (formulaKey === 'who' && W && A != null && sexo) {
    let slope;
    let intercept;
    let band;
    if (A < 30) {
      band = '18–29 años';
      slope = M ? 15.057 : 14.818;
      intercept = M ? 692.2 : 486.6;
    } else if (A <= 60) {
      band = '30–60 años';
      slope = M ? 11.472 : 8.126;
      intercept = M ? 873.1 : 845.6;
    } else {
      band = '> 60 años';
      slope = M ? 11.711 : 9.082;
      intercept = M ? 587.7 : 658.5;
    }
    return {
      steps: [
        { label: `Tramo (${M ? 'H' : 'M'}, ${band})`, expr: `${slope} × P + ${intercept}`, result: 'Schofield' },
        { label: 'Sustitución con peso', expr: `(${slope} × ${fmt1(W)}) + ${intercept}`, result: `${fmt1(slope * W)} + ${intercept}` },
        { label: 'Resultado GEB', expr: 'Suma final', result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (formulaKey === 'who_ped' && W && (sexo === 'M' || sexo === 'F')) {
    const effAge = getPatientEffectiveAge(A, edadMeses);
    const mAge = effAge.totalYears != null ? effAge.totalYears : 5;
    let slope;
    let intercept;
    let band;
    if (mAge < 3) {
      band = '< 3 años';
      slope = M ? 59.512 : 58.317;
      intercept = M ? -30.4 : -31.1;
    } else if (mAge < 10) {
      band = '3–9.9 años';
      slope = M ? 22.706 : 20.315;
      intercept = M ? 504.3 : 485.9;
    } else {
      band = '10–18 años';
      slope = M ? 17.686 : 13.384;
      intercept = M ? 658.2 : 692.6;
    }
    const raw = slope * W + intercept;
    const ageExpr = (A != null && edadMeses != null)
      ? `${A} a + (${edadMeses} m ÷ 12)`
      : (edadMeses != null ? `${edadMeses} m ÷ 12` : `${mAge} años`);
    return {
      steps: [
        { label: 'Edad decimal aplicada', expr: ageExpr, result: `${fmt2(mAge)} a` },
        { label: `Tramo (${M ? 'Niño' : 'Niña'}, ${band})`, expr: `${slope} × P ${intercept >= 0 ? '+' : '−'} ${Math.abs(intercept)}`, result: 'Schofield ped.' },
        { label: 'Sustitución + piso mínimo', expr: `max(${fmt1(raw)}, 200)`, result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (formulaKey === 'cunning' && c?.peso && c?.gc != null) {
    const mlgCalc = c.peso * (1 - c.gc / 100);
    return {
      steps: [
        { label: 'Masa libre de grasa (MLG)', expr: `${fmt1(c.peso)} kg × (1 − ${fmt1(c.gc)} / 100)`, result: `${fmt1(mlgCalc)} kg` },
        { label: 'Componente metabólico', expr: `22 × ${fmt1(mlgCalc)}`, result: fmt1(22 * mlgCalc) },
        { label: 'Resultado GEB', expr: `500 + ${fmt1(22 * mlgCalc)}`, result: `${fmt0(c.geb)} kcal/día` }
      ],
      result: `${fmt0(c.geb)} kcal/día`
    };
  }

  if (c?.kgMode) {
    const k = toNum(r.kcalkg);
    if (W && k) {
      return {
        steps: [
          { label: 'Factor energético elegido', expr: `${k} kcal/kg`, result: ENERGY_FORMULA_META[formulaKey]?.name || formulaKey },
          { label: 'Peso de cálculo', expr: `Base: ${r.pesoBase || 'real'}`, result: `${fmt1(W)} kg` },
          { label: 'Multiplicación directa', expr: `${k} × ${fmt1(W)}`, result: `${fmt0(c.geb)} kcal/día` }
        ],
        result: `${fmt0(c.geb)} kcal/día`
      };
    }
  }

  return { steps: [], result: null };
}

/**
 * Construye el catálogo completo de derivaciones transparentes para un paciente.
 */
export function buildPatientFormulaCatalog(p, c) {
  const g = p?.gen || {};
  const a = p?.antro || {};
  const bio = p?.bio || {};
  const r = p?.req || {};
  const d = p?.dieta || {};
  const cl = p?.clin || {};

  const items = [];
  const push = (item) => items.push(item);

  const peso = toNum(a.peso);
  const talla = toNum(a.talla);
  const h = talla && talla > 0 ? talla / 100 : null;
  const hab = toNum(a.habitual);
  const cint = toNum(a.cintura);
  const cad = toNum(a.cadera);
  const cb = toNum(a.cb);
  const pct = toNum(a.pct);
  const pbi = toNum(a.pbi);
  const psub = toNum(a.psub);
  const psup = toNum(a.psup);
  const edad = toNum(g.edad);
  const sexo = g.sexo === 'M' || g.sexo === 'F' ? g.sexo : '';

  // ==== A. ANTROPOMETRÍA ====
  const imcCutoffNote = c?.isEmbarazada
    ? 'Gestante: clasificado con curvas Atalah / MINSAL (semanas 6–42), no con puntos de corte de adulto.'
    : c?.isPediatrico
      ? 'Pediátrico (< 19 años): clasificado con patrones OMS 2006/2007 (DE), no con puntos de corte de adulto.'
      : edad != null && edad >= 60
        ? 'Adulto mayor (≥ 60 años): OPS / Lipschitz — Desnutrición < 23.0 | Normopeso 23.0–27.9 | Sobrepeso 28.0–31.9 | Obesidad ≥ 32.0 kg/m². (Etiquetas clínicas simplificadas; confirmar desnutrición con GLIM / NRS-2002 / MNA).'
        : 'Adulto (< 60 años): cortes OMS con etiquetas clínicas simplificadas — Desnutrición severa < 16.0 | Desnutrición 16.0–18.4 | Normopeso 18.5–24.9 | Sobrepeso 25.0–29.9 | Obesidad ≥ 30.0 kg/m². (Referencia técnica OMS: «thinness» para IMC < 18.5; confirmar desnutrición con GLIM / NRS-2002).';

  push({
    id: 'imc',
    group: 'antropometria',
    title: 'Índice de Masa Corporal (IMC)',
    source: edad != null && edad >= 60
      ? 'Quetelet · OPS / Lipschitz (1994)'
      : c?.isEmbarazada
        ? 'Quetelet · Atalah et al. (1997) / MINSAL'
        : c?.isPediatrico
          ? 'Quetelet · OMS 2006 / 2007'
          : 'Quetelet (1832) · OMS (1995, Tech Rep 854)',
    sourceDetail: imcCutoffNote,
    equation: 'IMC = Peso (kg) ÷ [Talla (m)]²',
    shortEquation: 'Peso ÷ (Talla/100)²',
    result: c?.imc != null ? `${fmt1(c.imc)} kg/m²` : null,
    flag: c?.imcCl || null,
    missingText: 'Ingrese peso actual (kg) y talla (cm) en Antropometría.',
    steps: peso > 0 && h
      ? (() => {
          const hDec = talla % 1 !== 0 ? fmt3(h) : fmt2(h);
          return [
            { label: 'Convertir talla a metros', expr: `${fmt1(talla)} cm ÷ 100`, result: `${hDec} m` },
            { label: 'Talla al cuadrado', expr: `${hDec} × ${hDec}`, result: `${fmt4(h * h)} m²` },
            { label: 'División peso ÷ talla²', expr: `${fmt1(peso)} ÷ ${fmt4(h * h)}`, result: `${fmt1(c.imc)} kg/m²` },
            ...(c?.imcCl ? [{ label: `Clasificación (${c.imcEscala})`, expr: 'Comparación con puntos de corte', result: c.imcCl.label }] : [])
          ];
        })()
      : [],
    notes: [imcCutoffNote]
  });

  // Peso seco
  const dwCfg = a.pesoSecoCalc || {};
  const dw = c?.dryWeight;
  const dwEdema = DRY_WEIGHT_EDEMA_OPTIONS.find(x => x.key === String(dwCfg.edemaGrado ?? '0')) || DRY_WEIGHT_EDEMA_OPTIONS[0];
  const dwAsc = DRY_WEIGHT_ASCITIS_OPTIONS.find(x => x.key === String(dwCfg.ascitisGrado ?? '0')) || DRY_WEIGHT_ASCITIS_OPTIONS[0];
  const wPrev = toNum(dwCfg.pesoAnterior);

  push({
    id: 'peso_seco',
    group: 'antropometria',
    title: 'Peso seco estimado (corrección hídrica)',
    source: 'Criterio clínico ESPEN / KDOQI / Guías hepatología',
    sourceDetail: 'Edema: + (1 kg), ++ (3.5 kg), +++ (5.5 kg), ++++ (11 kg). Ascitis: leve (2.2 kg), moderada (6 kg), severa (14 kg).',
    equation: dwCfg.modo === 'con_peso_previo'
      ? 'Exceso = P_actual − P_previo  |  % retención = (Exceso ÷ P_previo) × 100'
      : 'Peso seco = P_actual − (kg Edema + kg Ascitis)  |  % retención = (Líquido ÷ Peso seco) × 100',
    shortEquation: dwCfg.modo === 'con_peso_previo' ? 'P_act − P_previo (exceso hídrico)' : 'P_act − (Edema + Ascitis)',
    result: c?.pesoSeco != null ? `${fmt1(c.pesoSeco)} kg` : null,
    missingText: 'Active la Calculadora de Peso Seco (con edema/ascitis o peso previo sin edema).',
    steps: dwCfg.activo && peso > 0
      ? dwCfg.modo === 'con_peso_previo'
        ? (wPrev != null && wPrev > 0
          ? dw?.estadoHidrico === 'perdida'
            ? [
                { label: 'Comparación ponderal', expr: `${fmt1(wPrev)} − ${fmt1(peso)}`, result: `Pérdida ${fmt1(dw.perdidaPeso)} kg` },
                { label: '% de pérdida respecto al previo', expr: `(${fmt1(dw.perdidaPeso)} ÷ ${fmt1(wPrev)}) × 100`, result: `${fmt1(dw.pctPerdida)} %` }
              ]
            : [
                { label: 'Exceso hídrico estimado', expr: `${fmt1(peso)} − ${fmt1(wPrev)}`, result: `${fmt1(dw?.excesoLiquido)} kg` },
                { label: '% retención sobre peso seco', expr: `(${fmt1(dw?.excesoLiquido)} ÷ ${fmt1(wPrev)}) × 100`, result: `${fmt1(dw?.pctRetencion)} %` },
                ...(c?.imcSeco != null && h ? [{ label: 'IMC con peso seco', expr: `${fmt1(c.pesoSeco)} ÷ ${fmt4(h * h)}`, result: `${fmt1(c.imcSeco)} kg/m²` }] : [])
              ]
          : [])
        : [
            { label: `Edema (${dwEdema.label})`, expr: dwEdema.detail, result: `−${fmt1(dwEdema.kg)} kg` },
            { label: `Ascitis (${dwAsc.label})`, expr: 'Líquido intraabdominal estimado', result: `−${fmt1(dwAsc.kg)} kg` },
            { label: 'Descuento total acumulado', expr: `${fmt1(dwEdema.kg)} + ${fmt1(dwAsc.kg)}`, result: `−${fmt1(dw?.totalLiquidoDescontado)} kg` },
            ...(dw?.valid && dw?.pesoSeco != null
              ? [
                  { label: 'Peso seco resultante', expr: `${fmt1(peso)} − ${fmt1(dw.totalLiquidoDescontado)}`, result: `${fmt1(dw.pesoSeco)} kg` },
                  { label: '% retención respecto al peso seco', expr: `(${fmt1(dw.totalLiquidoDescontado)} ÷ ${fmt1(dw.pesoSeco)}) × 100`, result: `${fmt1(dw.pctRetencion)} %` },
                  ...(c?.imcSeco != null && h ? [{ label: 'IMC con peso seco', expr: `${fmt1(c.pesoSeco)} ÷ ${fmt4(h * h)}`, result: `${fmt1(c.imcSeco)} kg/m²` }] : [])
                ]
              : [])
          ]
      : c?.pesoSeco != null
        ? [{ label: 'Peso seco heredado', expr: 'Registrado previamente en el expediente', result: `${fmt1(c.pesoSeco)} kg` }]
        : [],
    notes: [
      'En Modo B, si el peso anterior supera al actual no se calcula retención hídrica negativa; se reporta pérdida ponderal.',
      'Valores fijos (edema 1/3.5/5.5/11 kg; ascitis 2.2/6/14 kg) son aproximaciones empíricas adaptadas (James 1989 / guías hepatología y nefrología) para adultos no gestantes; individualizar clínicamente.'
    ]
  });

  // Cambio de peso (Blackburn)
  const per = PERIOD_THRESHOLDS[a.periodo] || PERIOD_THRESHOLDS['3m'];
  push({
    id: 'cambio_peso',
    group: 'antropometria',
    title: 'Porcentaje de cambio de peso',
    source: 'Blackburn GL et al. (1977) · JPEN 1:11–22',
    sourceDetail: 'Umbrales: 1 sem (≥1% sig., >2% sev.) · 1 mes (≥5% sig., >5% sev.) · 3 meses (≥7.5%) · ≥6 meses (≥10%).',
    equation: '% pérdida = [(Peso habitual − Peso actual) ÷ Peso habitual] × 100',
    shortEquation: '[(P_hab − P_act) ÷ P_hab] × 100',
    result: c?.cambio != null ? `${fmtSigned(-c.cambio)} %` : null,
    flag: c?.cambioCl || null,
    missingText: 'Ingrese peso habitual (kg) y peso actual (kg).',
    steps: peso > 0 && hab > 0
      ? [
          { label: 'Diferencia ponderal', expr: `${fmt1(hab)} − ${fmt1(peso)}`, result: `${fmt1(hab - peso)} kg ${hab - peso >= 0 ? 'perdidos' : 'ganados'}` },
          { label: 'Proporción respecto al habitual', expr: `${fmt1(hab - peso)} ÷ ${fmt1(hab)} × 100`, result: `${fmt1(c.cambio)} % pérdida` },
          { label: `Umbral (${per.label})`, expr: `Significativa ≥ ${per.sig}% · Severa > ${per.sev}%`, result: c?.cambioCl?.label || '—' }
        ]
      : [],
    notes: ['Signo negativo (−) en la tarjeta indica pérdida respecto al peso habitual; signo positivo (+) indica ganancia.']
  });

  // Peso ideal Hamwi
  const inch = talla > 0 ? talla / 2.54 : null;
  const hamwiBase = sexo === 'M' ? 48 : 45.5;
  const hamwiSlope = sexo === 'M' ? 2.7 : 2.3;
  push({
    id: 'peso_ideal',
    group: 'antropometria',
    title: 'Peso ideal (Hamwi)',
    source: 'Hamwi (1964) · Alternativa clínica: Peso por IMC objetivo (OMS)',
    sourceDetail: 'Hombres: 48 kg para los primeros 5 pies (60 pulg) + 2.7 kg/pulg adicional. Mujeres: 45.5 kg + 2.3 kg/pulg.',
    equation: 'H: 48 + 2.7 × (Talla_pulg − 60)  |  M: 45.5 + 2.3 × (Talla_pulg − 60)',
    shortEquation: sexo === 'F' ? '45.5 + 2.3 × (Talla_pulg − 60)' : '48 + 2.7 × (Talla_pulg − 60)',
    result: c?.pi != null ? `${fmt1(c.pi)} kg` : null,
    missingText: 'Ingrese talla (cm) y sexo del paciente.',
    steps: talla > 0 && sexo
      ? [
          { label: 'Convertir talla a pulgadas', expr: `${fmt1(talla)} cm ÷ 2.54`, result: `${fmt2(inch)} pulg` },
          { label: 'Diferencia sobre 5 pies (60 pulg)', expr: `${fmt2(inch)} − 60`, result: `${fmt2(inch - 60)} pulg` },
          { label: `Ajuste (${sexo === 'M' ? 'H' : 'M'})`, expr: `${hamwiBase} + ${hamwiSlope} × (${fmt2(inch - 60)})`, result: `${fmt1(c.pi)} kg` },
          ...(c?.pctPI != null ? [{ label: '% del peso ideal', expr: `(${fmt1(peso)} ÷ ${fmt1(c.pi)}) × 100`, result: `${fmt0(c.pctPI)} %` }] : [])
        ]
      : [],
    notes: [
      'Regla empírica tradicional de estimación rápida en ámbito hospitalario. Carece de validación poblacional moderna; en práctica actual suele sustituirse o contrastarse con un peso basado en IMC objetivo (22–25 kg/m²).',
      'Si la talla es menor de 60 pulg (152.4 cm), el término (pulg − 60) es negativo y resta proporcionalmente.'
    ]
  });

  // Rango de peso saludable
  push({
    id: 'rango_saludable',
    group: 'antropometria',
    title: 'Rango de peso saludable',
    source: 'OMS (1995) · Rango IMC normal adulto (18.5–24.9 kg/m²)',
    sourceDetail: 'Despeje algebraico de IMC = P / h² usando límites inferior (18.5) y superior (24.9).',
    equation: 'Mín = 18.5 × (Talla_m)²  |  Máx = 24.9 × (Talla_m)²',
    shortEquation: '[18.5 × h² , 24.9 × h²]',
    result: c?.rango ? `${fmt1(c.rango[0])} – ${fmt1(c.rango[1])} kg` : null,
    missingText: 'Ingrese talla (cm) en Antropometría.',
    steps: h
      ? [
          { label: 'Talla al cuadrado', expr: `(${fmt1(talla)} ÷ 100)²`, result: `${fmt4(h * h)} m²` },
          { label: 'Límite inferior', expr: `18.5 × ${fmt4(h * h)}`, result: `${fmt1(18.5 * h * h)} kg` },
          { label: 'Límite superior', expr: `24.9 × ${fmt4(h * h)}`, result: `${fmt1(24.9 * h * h)} kg` }
        ]
      : [],
    notes: edad != null && edad >= 60 ? ['Nota geriátrica: en ≥ 60 años OPS/Lipschitz define IMC normal entre 23.0 y 27.9 kg/m².'] : []
  });

  // Peso ajustado
  push({
    id: 'peso_ajustado',
    group: 'antropometria',
    title: 'Peso ajustado (por exceso ponderal)',
    source: 'Karkeck (1984) · Contraste: AND / ASPEN',
    sourceDetail: 'Considera que ~25 % del exceso de masa grasa es metabólicamente activo; no se ajusta si el peso actual ≤ peso ideal.',
    equation: 'Si P_actual > PI: PI + 0.25 × (P_actual − PI)  |  Si no: P_actual',
    shortEquation: 'PI + 0.25 × (P_act − PI)',
    result: c?.pAj != null ? `${fmt1(c.pAj)} kg` : null,
    missingText: 'Ingrese peso actual (kg), talla (cm) y sexo.',
    steps: c?.pi != null && peso > 0
      ? peso > c.pi
        ? [
            { label: 'Exceso sobre peso ideal', expr: `${fmt1(peso)} − ${fmt1(c.pi)}`, result: `${fmt1(peso - c.pi)} kg` },
            { label: 'Fracción metabólica (25 %)', expr: `0.25 × ${fmt1(peso - c.pi)}`, result: `+${fmt1(0.25 * (peso - c.pi))} kg` },
            { label: 'Peso ajustado final', expr: `${fmt1(c.pi)} + ${fmt1(0.25 * (peso - c.pi))}`, result: `${fmt1(c.pAj)} kg` }
          ]
        : [
            { label: 'Comparación con PI', expr: `${fmt1(peso)} kg ≤ ${fmt1(c.pi)} kg`, result: 'No aplica ajuste' },
            { label: 'Resultado', expr: 'Se conserva el peso actual', result: `${fmt1(c.pAj)} kg` }
          ]
      : [],
    notes: ['Fórmula empírica de uso tradicional en obesidad con evidencia limitada. Las guías vigentes prefieren peso real en Mifflin-St Jeor para energía y peso ideal para estimar requerimientos proteicos.']
  });

  // Cintura
  push({
    id: 'cintura',
    group: 'antropometria',
    title: 'Riesgo cardiometabólico por cintura',
    source: 'OMS (2008) · Waist Circumference and Waist-Hip Ratio',
    sourceDetail: 'Hombres: < 94 sin riesgo · 94–101 aumentado · ≥ 102 muy aumentado. Mujeres: < 80 · 80–87 · ≥ 88 cm.',
    equation: 'H: [94, 102] cm  |  M: [80, 88] cm',
    shortEquation: 'H: 94/102 cm · M: 80/88 cm',
    result: cint != null ? `${fmt1(cint)} cm` : null,
    flag: c?.cinturaCl || null,
    missingText: 'Ingrese circunferencia de cintura (cm) y sexo.',
    steps: cint != null && sexo
      ? [
          { label: 'Valor registrado', expr: 'Circunferencia de cintura', result: `${fmt1(cint)} cm` },
          { label: `Puntos de corte (${sexo === 'M' ? 'H' : 'M'})`, expr: sexo === 'M' ? 'Aumentado ≥ 94 · Muy aumentado ≥ 102' : 'Aumentado ≥ 80 · Muy aumentado ≥ 88', result: c?.cinturaCl?.label || '—' }
        ]
      : []
  });

  // ICC
  push({
    id: 'icc',
    group: 'antropometria',
    title: 'Índice cintura / cadera (ICC)',
    source: 'OMS (2008) · Waist Circumference and Waist-Hip Ratio',
    sourceDetail: 'Riesgo de obesidad abdominal: H > 0.90 | M > 0.85.',
    equation: 'ICC = Cintura (cm) ÷ Cadera (cm)',
    shortEquation: 'Cintura ÷ Cadera',
    result: c?.icc != null ? fmt2(c.icc) : null,
    flag: c?.iccCl || null,
    missingText: 'Ingrese cintura (cm) y cadera (cm).',
    steps: cint > 0 && cad > 0
      ? [
          { label: 'División de perímetros', expr: `${fmt1(cint)} cm ÷ ${fmt1(cad)} cm`, result: fmt2(c.icc) },
          ...(sexo ? [{ label: `Criterio OMS (${sexo === 'M' ? 'H' : 'M'})`, expr: `Límite normal ≤ ${sexo === 'M' ? '0.90' : '0.85'}`, result: c?.iccCl?.label || '—' }] : [])
        ]
      : []
  });

  // CMB
  const pctCm = pct != null ? pct / 10 : null;
  push({
    id: 'cmb',
    group: 'antropometria',
    title: 'Circunferencia muscular del brazo (CMB)',
    source: 'Jelliffe (1966) · Percentiles: Frisancho (1990 / 2008)',
    sourceDetail: 'Asume un brazo cilíndrico; descuenta el grosor del pliegue cutáneo tricipital convertido de mm a cm.',
    equation: 'CMB = CB (cm) − [π × (PCT (mm) ÷ 10)]',
    shortEquation: 'CB − (π × PCT/10)',
    result: c?.cmb != null ? `${fmt1(c.cmb)} cm` : null,
    missingText: 'Ingrese circunferencia del brazo (cm) y pliegue tricipital (mm).',
    steps: cb != null && pct != null
      ? [
          { label: 'Convertir PCT de mm a cm', expr: `${fmt1(pct)} mm ÷ 10`, result: `${fmt2(pctCm)} cm` },
          { label: 'Aporte graso periférico', expr: `3.1416 × ${fmt2(pctCm)}`, result: `${fmt2(Math.PI * pctCm)} cm` },
          { label: 'Resta sobre CB', expr: `${fmt1(cb)} − ${fmt2(Math.PI * pctCm)}`, result: `${fmt1(c.cmb)} cm` }
        ]
      : [],
    notes: ['Indicador indirecto de reserva proteica muscular. Interpretar con percentiles actualizados (Frisancho 1990/2008) y valorar con cautela en presencia de edema o alteraciones hídricas.']
  });

  // AMB
  push({
    id: 'amb',
    group: 'antropometria',
    title: 'Área muscular del brazo (AMB)',
    source: 'Gurney JM & Jelliffe DB (1973) · Am J Clin Nutr 26:912–915',
    sourceDetail: 'Estima la sección transversal muscular (incluyendo el hueso humeral) a partir de la CMB.',
    equation: 'AMB = CMB² ÷ (4 × π)',
    shortEquation: 'CMB² ÷ (4π)',
    result: c?.amb != null ? `${fmt1(c.amb)} cm²` : null,
    missingText: 'Requiere CB (cm) y PCT (mm) para derivar la CMB.',
    steps: c?.cmb != null
      ? (() => {
          const rawCmb = cb != null && pct != null ? Math.max(0, cb - Math.PI * (pct / 10)) : Math.max(0, c.cmb);
          return [
            { label: 'CMB al cuadrado (piso ≥ 0)', expr: `(${fmt2(rawCmb)})²`, result: `${fmt2(Math.pow(rawCmb, 2))}` },
            { label: 'División entre 4π (12.5664)', expr: 'CMB² ÷ 12.5664', result: `${fmt1(c.amb)} cm²` }
          ];
        })()
      : []
  });

  // AMBc Heymsfield
  push({
    id: 'ambc',
    group: 'antropometria',
    title: 'AMB corregida sin hueso (AMBc)',
    source: 'Heymsfield SB et al. (1982) · Am J Clin Nutr 36:680–690',
    sourceDetail: 'Descuenta el área transversal media del húmero (10.0 cm² en hombres; 6.5 cm² en mujeres).',
    equation: 'H: max(0, AMB − 10.0)  |  M: max(0, AMB − 6.5)',
    shortEquation: sexo === 'F' ? 'max(0, AMB − 6.5)' : 'max(0, AMB − 10)',
    result: c?.ambc != null ? `${fmt1(c.ambc)} cm²` : null,
    missingText: 'Requiere CB (cm), PCT (mm) y sexo del paciente.',
    steps: c?.amb != null && sexo
      ? [
          { label: 'AMB sin corregir', expr: 'Gurney & Jelliffe', result: `${fmt1(c.amb)} cm²` },
          { label: `Descuento óseo (${sexo === 'M' ? 'H' : 'M'})`, expr: `max(0, ${fmt1(c.amb)} − ${sexo === 'M' ? '10.0' : '6.5'})`, result: `${fmt1(c.ambc)} cm²` }
        ]
      : []
  });

  // Grasa corporal Durnin-Womersley + Siri (sin huecos decimales en tramos etarios)
  const all4Folds = [pct, pbi, psub, psup].every(x => x != null);
  const dwRow = sexo && edad != null && edad >= 17
    ? (edad < 20 ? DW_COEFFS[sexo][0] : edad < 30 ? DW_COEFFS[sexo][1] : edad < 40 ? DW_COEFFS[sexo][2] : edad < 50 ? DW_COEFFS[sexo][3] : DW_COEFFS[sexo][4])
    : null;
  const sum4 = c?.sum4;
  const dens = dwRow && sum4 > 0 ? dwRow[2] - dwRow[3] * Math.log10(sum4) : null;
  push({
    id: 'grasa_corporal',
    group: 'antropometria',
    title: '% Grasa corporal (Durnin-Womersley + Siri)',
    source: 'Durnin JV & Womersley J (1974) · Br J Nutr 32:77–97 · Siri WE (1956)',
    sourceDetail: 'Estima la densidad corporal (D) desde log₁₀(Σ4 pliegues) por sexo/edad y convierte a %GC con ecuación bicompartimental de Siri.',
    equation: 'D = c − m·log₁₀(Σ4)  →  %GC = (495 ÷ D) − 450',
    shortEquation: '(495 ÷ [c − m·log₁₀(Σ4)]) − 450',
    result: c?.gc != null ? `${fmt1(c.gc)} %` : null,
    missingText: 'Ingrese los 4 pliegues cutáneos (mm), edad (≥ 17 años) y sexo.',
    steps: all4Folds && sum4 > 0 && dwRow
      ? [
          { label: 'Suma de 4 pliegues (Σ4)', expr: `${fmt1(pct)} + ${fmt1(pbi)} + ${fmt1(psub)} + ${fmt1(psup)}`, result: `${fmt1(sum4)} mm` },
          { label: 'Logaritmo decimal', expr: `log₁₀(${fmt1(sum4)})`, result: fmt4(Math.log10(sum4)) },
          { label: `Coeficientes (${sexo === 'M' ? 'H' : 'M'}, ${dwRow[1] === 200 ? '50+ a' : `${dwRow[0]}–${dwRow[1]} a`})`, expr: `c = ${dwRow[2]} · m = ${dwRow[3]}`, result: 'Tabla D-W' },
          { label: 'Densidad corporal (D)', expr: `${dwRow[2]} − (${dwRow[3]} × ${fmt4(Math.log10(sum4))})`, result: `${fmt4(dens)} g/mL` },
          { label: 'Ecuación de Siri', expr: `(495 ÷ ${fmt4(dens)}) − 450`, result: `${fmt1(c.gc)} %` },
          ...(c?.mg != null ? [{ label: 'Masa grasa y libre de grasa', expr: `MG = ${fmt1(peso)} × ${fmt1(c.gc)}% · MLG = P − MG`, result: `${fmt1(c.mg)} / ${fmt1(c.mlg)} kg` }] : [])
        ]
      : [],
    notes: ['Válida en adultos ≥ 17 años; es una estimación antropométrica y no reemplaza DXA/BIA.']
  });

  // ==== B. BIOQUÍMICA Y HEMOGRAMA ====
  const cr = toNum(bio.creatinina);
  const isFem = sexo === 'F';
  const kappa = isFem ? 0.7 : 0.9;
  const alpha = isFem ? -0.241 : -0.302;
  const crK = cr && cr > 0 ? cr / kappa : null;
  push({
    id: 'egfr',
    group: 'bioquimica',
    title: 'Tasa de Filtración Glomerular (CKD-EPI 2021)',
    source: 'Inker LA et al. (2021) · N Engl J Med 385:1737–1749 · KDIGO',
    sourceDetail: 'Ecuación CKD-EPI de creatinina sin coeficiente racial. Estadificación KDIGO: G1 ≥90, G2 60–89, G3a 45–59, G3b 30–44, G4 15–29, G5 <15.',
    equation: '142 × min(Cr/κ, 1)^α × max(Cr/κ, 1)^(−1.200) × 0.9938^edad × (1.012 si M)',
    shortEquation: '142·min(Cr/κ,1)^α·max(Cr/κ,1)^−1.2·0.9938^E·(1.012 M)',
    result: c?.egfr != null ? `${fmt1(c.egfr)} mL/min/1.73 m²` : null,
    flag: c?.egfrFlag || null,
    missingText: 'Requiere creatinina sérica (mg/dL), edad ≥ 18 años y sexo.',
    steps: c?.egfr != null && crK != null
      ? [
          { label: `Constantes (${isFem ? 'Mujer' : 'Hombre'})`, expr: `κ = ${kappa} · α = ${alpha} · sexo = ${isFem ? '1.012' : '1.0'}`, result: 'CKD-EPI 2021' },
          { label: 'Razón Cr / κ', expr: `${fmt2(cr)} ÷ ${kappa}`, result: fmt3(crK) },
          { label: 'Término min(Cr/κ, 1)^α', expr: `(${fmt3(Math.min(crK, 1))})^(${alpha})`, result: fmt3(Math.pow(Math.min(crK, 1), alpha)) },
          { label: 'Término max(Cr/κ, 1)^(−1.2)', expr: `(${fmt3(Math.max(crK, 1))})^(−1.200)`, result: fmt3(Math.pow(Math.max(crK, 1), -1.2)) },
          { label: 'Factor por edad', expr: `0.9938^${edad}`, result: fmt3(Math.pow(0.9938, edad)) },
          { label: 'Producto final TFGe', expr: `142 × términos × ${isFem ? '1.012' : '1.0'}`, result: `${fmt1(c.egfr)} mL/min` }
        ]
      : [],
    notes: [c?.egfrStage || 'Aplicable a adultos ≥ 18 años con creatinina en estado estable.']
  });

  const ca = toNum(bio.calcio);
  const alb = toNum(bio.albumina);
  push({
    id: 'calcio_corregido',
    group: 'bioquimica',
    title: 'Calcio corregido por albúmina (Payne)',
    source: 'Payne et al. (1973) · Precaución: KDIGO (2017)',
    sourceDetail: 'Solo aplica corrección cuando la albúmina sérica es menor a 4.0 g/dL (hipoalbuminemia). Rango normal: 8.5–10.2 mg/dL.',
    equation: 'Si Alb < 4.0: Ca_corr = Ca + 0.8 × (4.0 − Alb)  |  Si Alb ≥ 4.0: Ca_corr = Ca',
    shortEquation: 'Ca + 0.8 × (4.0 − Alb) si Alb < 4.0',
    result: c?.caCorregido != null ? `${fmt1(c.caCorregido)} mg/dL` : null,
    flag: c?.caCorregidoFlag || null,
    missingText: 'Ingrese calcio sérico (mg/dL) y albúmina sérica (g/dL).',
    steps: ca != null
      ? alb != null && alb < 4.0
        ? [
            { label: 'Déficit de albúmina bajo 4.0', expr: `4.0 − ${fmt2(alb)}`, result: `${fmt2(4.0 - alb)} g/dL` },
            { label: 'Ajuste de calcio', expr: `0.8 × ${fmt2(4.0 - alb)}`, result: `+${fmt2(0.8 * (4.0 - alb))} mg/dL` },
            { label: 'Calcio corregido', expr: `${fmt2(ca)} + ${fmt2(0.8 * (4.0 - alb))}`, result: `${fmt1(c.caCorregido)} mg/dL` }
          ]
        : [
            { label: 'Evaluación de albúmina', expr: alb != null ? `Alb = ${fmt2(alb)} g/dL (≥ 4.0)` : 'Sin dato de albúmina', result: 'Sin corrección' },
            { label: 'Resultado', expr: 'Se mantiene el calcio sérico medido', result: `${fmt1(c.caCorregido)} mg/dL` }
          ]
      : [],
    notes: ['Cálculo orientativo. Suele sobrestimar el calcio sérico en pacientes con hipoalbuminemia severa o ERC; en esos escenarios, preferir siempre la medición de calcio iónico.']
  });

  // RTL
  const rtl = c?.hemograma?.rtl;
  const hemoVals = c?.hemograma?.values || {};
  push({
    id: 'rtl',
    group: 'bioquimica',
    title: 'Recuento Total de Linfocitos (RTL / TLC)',
    source: 'Blackburn et al. (1977) · Contraste: ASPEN/AND (2012)',
    sourceDetail: 'Prioridad 1: Linfocitos # × 1,000. Prioridad 2/3: GB × Linfocitos % × 10 (equivale a GB × 1,000 × %/100). Cortes: ≥1,500 Normal | 1,200–1,499 Leve | 800–1,199 Moderada | <800 Severa.',
    equation: 'Linf # (10³/uL) × 1,000   ó   GB (10³/uL) × Linf (%) × 10',
    shortEquation: rtl?.sourceLabel || 'Linf# × 1,000  ó  GB × Linf% × 10',
    result: rtl ? `${fmt0(rtl.value)} células/mm³` : null,
    flag: rtl?.flag || null,
    missingText: 'Ingrese Linfocitos # o Glóbulos Blancos + Linfocitos % en Hemograma.',
    steps: rtl
      ? rtl.source === 'abs'
        ? [
            { label: 'Prioridad 1: recuento absoluto', expr: `${hemoVals.linfocitosAbs} (10³/uL) × 1,000`, result: `${fmt0(rtl.value)} cél/mm³` },
            { label: 'Clasificación inmunonutricional', expr: rtl.range, result: rtl.label }
          ]
        : [
            {
              label: rtl.source === 'manual_pct' ? 'Prioridad 3: fórmula manual (%)' : 'Prioridad 2: fórmula automatizada (%)',
              expr: `(${hemoVals.globulosBlancos} × 1,000) × (${rtl.source === 'manual_pct' ? hemoVals.manualLinfocitosPct : hemoVals.linfocitosPct} ÷ 100)  [equiv. GB × Linf × 10]`,
              result: `${fmt0(rtl.value)} cél/mm³`
            },
            { label: 'Equivalencia de unidades', expr: '10³/uL × (%/100) × 1,000 = ×10', result: 'cél/mm³' },
            { label: 'Clasificación inmunonutricional', expr: rtl.range, result: rtl.label }
          ]
      : [],
    notes: ['Marcador inmunológico complementario. Las guías actuales (ASPEN, ESPEN, AND) no lo recomiendan para diagnosticar desnutrición, ya que se altera por infección, inflamación, estrés agudo o uso de corticoides.']
  });

  // Anemia morfológica
  const anemia = c?.hemograma?.anemia;
  const anemiaShortResult = anemia
    ? (anemia.sizeClass && anemia.chromiaClass
        ? `Hb ${anemia.hb} · ${anemia.severityLabel}`
        : `Hb ${anemia.hb} g/dL (${anemia.severityLabel})`)
    : (toNum(hemoVals.hemoglobina) != null ? `Hb ${hemoVals.hemoglobina} g/dL (≥ 12)` : null);
  push({
    id: 'anemia',
    group: 'bioquimica',
    title: 'Clasificación morfológica de anemia',
    source: 'SIS MINSAL El Salvador · Índices de Wintrobe (vs OMS 2011/2024)',
    sourceDetail: 'Activación SIS: Hb < 12 g/dL. MCV: <80 micro | 80–100 normo | >100 macro. MCHC: <33 hipo | 33–36 normo | >36 hiper. Severidad mostrada (criterio institucional local): <8 severa, 8–9.9 moderada, 10–11.9 leve. Nota OMS (2011/2024) adultos no gestantes ≥15 a: leve 11.0–11.9 (M) / 11.0–12.9 (H), moderada 8.0–10.9, severa <8.0 (gestación: <7.0 / 7.0–9.9 / 10.0–10.9).',
    equation: 'Hb < 12 → Tamaño (MCV) + Cromía (MCHC)',
    shortEquation: 'Hb < 12 · MCV (80–100) · MCHC (33–36)',
    result: anemiaShortResult,
    flag: anemia?.flag || null,
    missingText: 'Ingrese Hemoglobina (y MCV / MCHC para completar morfología).',
    steps: anemia
      ? [
          { label: 'Clasificación integrada', expr: anemia.title, result: `Severidad ${anemia.severityLabel}` },
          { label: 'Tamiz de Hemoglobina', expr: `${anemia.hb} g/dL < 12.0 g/dL (SIS)`, result: `Criterio local: ${anemia.severityLabel}` },
          { label: 'Tamaño eritrocitario (MCV)', expr: anemia.mcv != null ? `${anemia.mcv} fL (ref. 80–100)` : 'Sin dato', result: anemia.sizeClass || 'Pendiente' },
          { label: 'Hemoglobina corpuscular (MCHC)', expr: anemia.mchc != null ? `${anemia.mchc} g/dL (ref. 33–36)` : 'Sin dato', result: anemia.chromiaClass || 'Pendiente' }
        ]
      : c?.hemograma?.maleBorderlineHbNote
        ? [{ label: 'Nota clínica OMS', expr: 'Varón ≥ 15 años con Hb 12.0–12.9 g/dL', result: 'Corte OMS < 13.0' }]
        : [],
    notes: anemia ? [anemia.nutritionalHint] : (c?.hemograma?.maleBorderlineHbNote ? [c.hemograma.maleBorderlineHbNote] : [])
  });

  // Origen de rangos bioquímicos y hemograma
  push({
    id: 'bio_rangos',
    group: 'bioquimica',
    title: 'Origen de rangos bioquímicos',
    source: 'IFCC · ADA (Glucosa/HbA1c) · KDOQI (Renal/Electrolitos) · ACC/AHA (Lípidos)',
    sourceDetail: 'Rangos estándar para adultos no gestantes. Ajuste automático por sexo en: creatinina, ácido úrico, TGO, TGP, FA, GGT, CPK y HDL.',
    equation: 'Bajo (< mín.) · Normal (mín. – máx.) · Alto (> máx.)',
    shortEquation: 'Comparación contra límite inferior/superior',
    result: `${(c?.bio || []).filter(b => b.v != null).length} registrados`,
    steps: [
      { label: 'Glucémico (ADA)', expr: 'Gluc. ayunas 70–99 · HbA1c <5.7% · Prediab. 5.7–6.4% · DM ≥6.5%', result: 'ADA' },
      { label: 'Renal y electrolitos', expr: 'Creat. ajust. sexo · Na 135–145 · K 3.5–5.0 · P 2.5–4.5 · Mg 1.7–2.4', result: 'KDOQI' },
      { label: 'Lipídico', expr: 'CT <200 · LDL <100 óptimo · HDL ≥40 H / ≥50 M · TG <150', result: 'ACC/AHA' },
      { label: 'Proteico / inflamación', expr: 'Albúmina 3.5–5.0 g/dL · PCR <5.0 mg/L', result: 'IFCC' }
    ]
  });

  push({
    id: 'hemo_rangos',
    group: 'bioquimica',
    title: 'Origen de rangos de Hemograma (SIS)',
    source: 'Sistema Integrado de Salud (SIS) · MINSAL El Salvador',
    sourceDetail: '35 parámetros exactos divididos en A. Línea Roja (9), B. Línea Blanca (13), C. Fórmula Manual opcional (11) y D. Línea Plaquetaria (2).',
    equation: 'Comparación directa contra límites institucionales SIS',
    shortEquation: 'Valores ref. reporte SIS MINSAL',
    result: `${c?.hemograma?.filledCount || 0} / 35 datos`,
    steps: [
      { label: 'A. Línea Roja', expr: 'GR 4.1–5.7 · Hb 12–16 · Hto 36–48 · MCV 80–100 · MCHC 33–36', result: '9 parám.' },
      { label: 'B. Línea Blanca', expr: 'GB 5–10 · Neutr. 55–65% · Linf. 20–40% · absolutos (#)', result: '13 parám.' },
      { label: 'C. Fórmula Manual', expr: 'Sin rango fijo (—); útil para bandas/blastos y RTL fallback', result: '11 parám.' },
      { label: 'D. Plaquetaria', expr: 'Plaquetas 150–400 · VPM 8.4–12.4 fL', result: '2 parám.' }
    ]
  });

  // ==== C. CLÍNICA Y TAMIZAJES ====
  const nrs = c?.nrs2002;
  push({
    id: 'nrs2002',
    group: 'clinica',
    title: 'Cribado Nutricional NRS-2002',
    source: 'Kondrup J et al. (2003) · Clin Nutr 22:321–336 (ESPEN) · Alto riesgo ≥ 5: ASPEN (2016)',
    sourceDetail: 'Fase 1: 4 preguntas filtro. Si ≥ 1 es "Sí", pasa a Fase 2: Deterioro nutricional (0–3) + Gravedad enfermedad (0–3) + Edad ≥ 70 (+1). Riesgo ≥ 3 (Kondrup 2003); Alto riesgo ≥ 5 (ASPEN 2016).',
    equation: 'Total = Nutricional (0–3) + Enfermedad (0–3) + Ajuste Edad (0 o +1)',
    shortEquation: 'Nut (0–3) + Enf (0–3) + Edad≥70 (+1)',
    result: nrs?.totalScore != null ? `${nrs.totalScore} / 7 pts` : null,
    flag: nrs ? { level: nrs.level, label: nrs.label } : null,
    missingText: 'Responda la Fase 1 de NRS-2002 en Valoración C.',
    steps: nrs?.completed
      ? nrs.requiresFinalScreening
        ? [
            { label: 'Fase 1 (tamizaje inicial)', expr: `${nrs.answeredCount}/4 respondidas con ≥ 1 «Sí»`, result: 'Activa Fase 2' },
            { label: 'Deterioro nutricional', expr: 'Pérdida peso / IMC / ingesta', result: `${nrs.nutritionalScore} pts` },
            { label: 'Gravedad enfermedad', expr: 'Estrés metabólico clínico', result: `${nrs.diseaseScore} pts` },
            { label: 'Ajuste por edad', expr: edad != null ? `${edad} años (${edad >= 70 ? '≥ 70' : '< 70'})` : 'Sin edad', result: `+${nrs.ageAdjustment} pt` },
            { label: 'Suma total', expr: `${nrs.nutritionalScore} + ${nrs.diseaseScore} + ${nrs.ageAdjustment}`, result: `${nrs.totalScore}/7 pts` }
          ]
        : [
            { label: 'Fase 1 completa negativa', expr: '4 de 4 respuestas = «No»', result: '0 pts · Sin riesgo' }
          ]
      : nrs?.answeredCount > 0
        ? [
            { label: 'Fase 1 en curso', expr: `${nrs.answeredCount}/4 preguntas filtro respondidas`, result: nrs.requiresFinalScreening ? 'Requiere Fase 2' : 'Pendiente' },
            ...(nrs.requiresFinalScreening
              ? [{ label: 'Puntaje parcial Fase 2', expr: 'Complete nutricional y enfermedad', result: `${nrs.nutritionalScore ?? '—'} + ${nrs.diseaseScore ?? '—'} + ${nrs.ageAdjustment ?? 0}` }]
              : [])
          ]
        : [],
    notes: nrs?.action ? [nrs.action] : []
  });

  const mna = c?.mna;
  push({
    id: 'mna',
    group: 'clinica',
    title: 'Mini Nutritional Assessment (MNA / MNA-SF)',
    source: 'Vellas B et al. (1999) · Kaiser MJ et al. (2009, MNA-SF pantorrilla) · Nestlé / ESPEN',
    sourceDetail: 'Cribado MNA-SF (A–F: 0–14 pts; 12–14 Normal, 8–11 Riesgo, 0–7 Malnutrición). Completo (G–R: +16 pts = 30 pts; 24–30 Normal, 17–23.5 Riesgo, <17 Malnutrición). En F2 (pantorrilla) solo aplica SF.',
    equation: 'MNA-SF = Σ(A..F)  |  MNA Completo = MNA-SF + Σ(G..R)  [solo si F1 = IMC]',
    shortEquation: 'SF (0–14) + Eval. G–R (0–16) = 30 pts',
    result: mna?.mode === 'full' && mna.totalScore != null
      ? `${mna.totalScore} / 30 pts`
      : mna?.screenScore != null
        ? `${mna.screenScore} / 14 pts`
        : null,
    flag: mna ? { level: mna.level, label: mna.label } : null,
    missingText: 'Complete los ítems A–F del MNA en Valoración C.',
    steps: (mna?.screenAnswered > 0 || mna?.assessmentAnswered > 0)
      ? [
          { label: `Cribado MNA-SF (A–F${mna.fMode === 'cp' ? ', CP' : ', IMC'})`, expr: `${mna.screenAnswered || 0}/6 ítems`, result: `${mna.screenScore ?? '—'}/14 pts` },
          ...(mna.kScore != null ? [{ label: 'Ítem K (proteínas)', expr: '0–1 Sí = 0 · 2 Sí = 0.5 · 3 Sí = 1', result: `${mna.kScore} pt` }] : []),
          ...(mna.assessmentAnswered > 0 ? [{ label: 'Evaluación G–R', expr: `${mna.assessmentAnswered}/12 ítems`, result: `${mna.assessmentScore ?? '—'}/16 pts` }] : []),
          ...(mna.fullComplete ? [{ label: 'Total consolidado', expr: `${mna.screenScore} + ${mna.assessmentScore}`, result: `${mna.totalScore}/30 pts` }] : [])
        ]
      : [],
    notes: mna?.action ? [mna.action] : []
  });

  const glim = c?.glim;
  push({
    id: 'glim',
    group: 'clinica',
    title: 'Diagnóstico GLIM (2019)',
    source: 'Cederholm T et al. (2019) · Clin Nutr 38:1–9 · JPEN 43:32–40',
    sourceDetail: 'Diagnóstico positivo: ≥ 1 criterio fenotípico Y ≥ 1 etiológico. Gravedad definida por el mayor grado fenotípico (moderado = Estadio 1; ≥ 1 severo = Estadio 2). Cortes de IMC implementados corresponden a población no asiática (<20 / <18.5 en <70 a; <22 / <20 en ≥70 a).',
    equation: 'Desnutrición ⇔ (Fenotípicos ≥ 1) ∧ (Etiológicos ≥ 1)',
    shortEquation: '≥1 Fenotípico Y ≥1 Etiológico',
    result: glim?.completed ? `Est. ${glim.stage} (${glim.phenotypicCount}F · ${glim.etiologicCount}E)` : null,
    flag: glim ? { level: glim.level, label: glim.label } : null,
    missingText: 'Evalúe los 3 criterios fenotípicos y 2 etiológicos en Valoración C.',
    steps: glim?.totalAnswered > 0
      ? [
          { label: 'Dominio fenotípico', expr: 'Pérdida peso · IMC bajo no asiático (<70 vs ≥70 a) · Masa muscular', result: `${glim.phenotypicCount}/3 pos.` },
          { label: 'Dominio etiológico', expr: 'Ingesta/asimilación · Inflamación (PCR >5 o crónica)', result: `${glim.etiologicCount}/2 pos.` },
          { label: 'Regla diagnóstica', expr: `(${glim.phenotypicCount} ≥ 1) Y (${glim.etiologicCount} ≥ 1)`, result: glim.isMalnourished ? `Positivo · Estadio ${glim.stage}` : glim.completed ? 'Negativo' : 'En curso' }
        ]
      : [],
    notes: glim?.action ? [glim.action] : []
  });

  const rf = c?.refeeding;
  push({
    id: 'refeeding',
    group: 'clinica',
    title: 'Tamizaje de Síndrome de Realimentación',
    source: 'NICE CG32 (2006) · ASPEN Consensus (da Silva et al., 2020)',
    sourceDetail: 'Adaptación clínica simplificada: riesgo si cumple ≥ 1 criterio mayor O ≥ 2 criterios menores. Pauta inicial recomendada: 10–20 kcal/kg/día (ASPEN 2020; iniciar ≤ 10 kcal/kg/día en riesgo muy alto NICE CG32) con tiamina previa y control de P, K y Mg cada 12–24 h.',
    equation: 'Riesgo ⇔ (Mayores ≥ 1) ∨ (Menores ≥ 2)',
    shortEquation: '≥1 Mayor O ≥2 Menores · 10–20 kcal/kg/d',
    result: rf ? (rf.isRisk ? 'Riesgo detectado' : 'Sin riesgo actual') : null,
    flag: rf ? { level: rf.level, label: rf.isRisk ? 'Riesgo alto' : 'Bajo riesgo' } : null,
    steps: [
      { label: 'Criterios mayores (adapt. simplificada)', expr: 'IMC <16 (<−3 DE ped.) · Pérd. >15% · Ingesta <50% · P<2.5 / K<3.5 / Mg<1.7', result: '≥ 1 activa alerta' },
      { label: 'Criterios menores (adapt. simplificada)', expr: 'IMC 16–18.4 (<−2 DE ped.) · Pérd. 10–15% · Ingesta 50–75%', result: '≥ 2 activa alerta' },
      { label: 'Factores en este paciente', expr: rf?.reasons?.length ? rf.reasons.join('; ') : 'Ninguno detectado', result: rf?.isRisk ? 'ALERTA' : 'OK' }
    ],
    notes: ['Nota: la regla automática no evalúa duración exacta de ayuno ni caída porcentual secuencial de electrolitos; confirme clínicamente según ASPEN 2020 y NICE CG32.']
  });

  const tam = c?.tamizaje;
  push({
    id: 'aspen_and',
    group: 'clinica',
    title: 'Características de desnutrición ASPEN / AND',
    source: 'White JV et al. (2012) · JPEN / J Acad Nutr Diet (adaptación simplificada)',
    sourceDetail: 'Adaptación de 6 características clínicas; cumplir ≥ 2 sugiere compatibilidad con desnutrición (apoyo diagnóstico, no sustituye juicio clínico).',
    equation: 'Desnutrición compatible ⇔ N_características ≥ 2 de 6',
    shortEquation: '≥ 2 de 6 características clínicas',
    result: tam ? `${tam.n} / 6 características` : null,
    flag: tam ? { level: tam.level, label: `${tam.n} de 6` } : null,
    steps: [
      { label: '1. Ingesta energética insuficiente', expr: d.ingesta ? `Ingesta: ${d.ingesta}` : 'Sin dato', result: d.ingesta && d.ingesta !== '>75' ? 'Positivo' : '—' },
      { label: '2. Pérdida de peso significativa', expr: c?.cambio != null ? `${fmt1(c.cambio)}% vs umbral ≥${per.sig}% (${per.label})` : 'Sin dato', result: c?.cambio != null && c.cambio >= per.sig ? 'Positivo' : '—' },
      { label: '3. Pérdida de grasa subcutánea', expr: `Estado: ${cl.grasa || 'no evaluado'}`, result: cl.grasa && cl.grasa !== 'normal' ? 'Positivo' : '—' },
      { label: '4. Pérdida de masa muscular', expr: `Estado: ${cl.musculo || 'no evaluado'}`, result: cl.musculo && cl.musculo !== 'normal' ? 'Positivo' : '—' },
      { label: '5. Acumulación de líquidos', expr: `Edema: ${cl.edema || 'no'} · Ascitis: ${cl.ascitis || 'no'}`, result: (cl.edema && cl.edema !== 'no') || (cl.ascitis && cl.ascitis !== 'no') ? 'Positivo' : '—' },
      { label: '6. Disminución de fuerza funcional', expr: `Fuerza de prensión: ${cl.fuerza || 'no evaluada'}`, result: cl.fuerza === 'disminuida' ? 'Positivo' : '—' }
    ]
  });

  // ==== D. DIETÉTICA ====
  const ke = toNum(d.kcalEst);
  const pe = toNum(d.protEst);
  push({
    id: 'adec_kcal_ingesta',
    group: 'dietetica',
    title: 'Adecuación energética habitual',
    source: 'Evaluación dietética clínica estándar',
    sourceDetail: 'Clasificación en UI: < 75 % Baja · 75–110 % Adecuada · > 110 % Excesiva.',
    equation: '% Adec. Energía = (kcal estimadas ÷ VCT) × 100',
    shortEquation: '(kcal_est ÷ VCT) × 100',
    result: c?.adecKcal != null ? `${fmt0(c.adecKcal)} %` : null,
    missingText: 'Ingrese energía estimada (Dietética D) y calcule el VCT (Requerimientos).',
    steps: ke != null && c?.vct
      ? [
          { label: 'Cociente sobre VCT', expr: `(${fmt0(ke)} ÷ ${fmt0(c.vct)}) × 100`, result: `${fmt1(c.adecKcal)} %` }
        ]
      : []
  });

  push({
    id: 'adec_prot_ingesta',
    group: 'dietetica',
    title: 'Adecuación proteica habitual',
    source: 'Evaluación dietética clínica estándar',
    sourceDetail: 'Clasificación en UI: < 75 % Baja · 75–125 % Adecuada · > 125 % Alta.',
    equation: '% Adec. Proteína = (g proteína estimada ÷ g proteína meta) × 100',
    shortEquation: '(Prot_est ÷ Prot_meta) × 100',
    result: c?.adecProt != null ? `${fmt0(c.adecProt)} %` : null,
    missingText: 'Ingrese proteína estimada (Dietética D) y calcule macronutrientes.',
    steps: pe != null && c?.macros?.p?.g
      ? [
          { label: 'Cociente sobre meta proteica', expr: `(${fmt1(pe)} ÷ ${fmt1(c.macros.p.g)}) × 100`, result: `${fmt1(c.adecProt)} %` }
        ]
      : []
  });

  // ==== REQUERIMIENTOS ====
  const fKey = r.formula || 'mifflin';
  const fMeta = ENERGY_FORMULA_META[fKey] || ENERGY_FORMULA_META.mifflin;
  const gebBuild = buildEnergyFormulaSteps(fKey, p, c);
  push({
    id: 'geb',
    group: 'requerimientos',
    title: `Fórmula activa: ${fMeta.name}`,
    source: fMeta.source,
    sourceDetail: fMeta.scope,
    equation: fMeta.equation,
    shortEquation: fMeta.shortEquation,
    result: gebBuild.result,
    missingText: 'Complete peso, talla, edad y sexo (o pliegues para Cunningham) en Antropometría.',
    steps: gebBuild.steps
  });

  if (fKey !== 'riss') {
    const rissBuild = buildEnergyFormulaSteps('riss', p, c);
    push({
      id: 'riss_energy',
      group: 'requerimientos',
      title: 'Referencia RIISS MINSAL (2014) / INCAP (2012)',
      source: ENERGY_FORMULA_META.riss.source,
      sourceDetail: ENERGY_FORMULA_META.riss.scope,
      equation: ENERGY_FORMULA_META.riss.equation,
      shortEquation: ENERGY_FORMULA_META.riss.shortEquation,
      result: rissBuild.result,
      steps: rissBuild.steps
    });
  } else {
    push({
      id: 'riss_energy',
      group: 'requerimientos',
      title: 'Referencia RIISS MINSAL (2014) / INCAP (2012)',
      source: ENERGY_FORMULA_META.riss.source,
      sourceDetail: ENERGY_FORMULA_META.riss.scope,
      equation: ENERGY_FORMULA_META.riss.equation,
      shortEquation: ENERGY_FORMULA_META.riss.shortEquation,
      result: gebBuild.result,
      steps: gebBuild.steps
    });
  }

  const noEtaMode = Boolean(c?.kgMode || fKey === 'riss');
  push({
    id: 'eta',
    group: 'requerimientos',
    title: 'Efecto Térmico de los Alimentos (ETA / TEF)',
    source: 'Termogénesis inducida por la dieta · Práctica ASPEN/ESPEN',
    sourceDetail: 'Valor predeterminado 0 % porque el Factor de Actividad (FA) ya contempla el gasto diario habitual; en fórmulas por kcal/kg y RIISS no se suma ETA.',
    equation: noEtaMode ? 'No aplica en fórmulas por kcal/kg ni RIISS (0 kcal)' : 'ETA (kcal) = redondear(GEB × [ETA% ÷ 100])',
    shortEquation: noEtaMode ? 'No aplica (0 kcal)' : 'GEB × (ETA% ÷ 100)',
    result: c?.geb != null ? (noEtaMode ? '0 kcal (no aplica)' : `+${fmt0(c.etaKcal)} kcal (${c.etaPct ?? 0}%)`) : null,
    steps: c?.geb != null
      ? (noEtaMode
          ? [{ label: 'Exclusión por modo de cálculo', expr: `${fMeta.name} ya entrega energía total`, result: '0 kcal (no aplica)' }]
          : [{ label: 'Cálculo directo sobre GEB', expr: `${fmt0(c.geb)} × (${c.etaPct ?? 0} ÷ 100)`, result: `+${fmt0(c.etaKcal)} kcal` }])
      : []
  });

  const pregSem = toNum(g.semGestacional) || 20;
  const pregAddIom = fKey === 'embarazo_iom' ? (pregSem < 14 ? 0 : pregSem < 28 ? 340 : 452) : 0;
  push({
    id: 'vct',
    group: 'requerimientos',
    title: 'Gasto Energético Total (GET) y VCT',
    source: 'ASPEN / ESPEN · Balance energético clínico',
    sourceDetail: 'En fórmulas por kcal/kg y RIISS, el valor obtenido equivale directamente al GET (sin multiplicar por FA ni FE). En Gestación IOM, la adición trimestral se suma al GET final.',
    equation: noEtaMode
      ? 'VCT = GET + Ajuste calórico'
      : pregAddIom > 0
        ? 'GET = (GEB × FA × FE + ETA) + Adición IOM  |  VCT = GET + Ajuste'
        : 'GET = GEB × FA × FE + ETA  |  VCT = GET + Ajuste',
    shortEquation: noEtaMode ? 'GET + Ajuste' : pregAddIom > 0 ? 'GEB×FA×FE + ETA + IOM + Ajuste' : '(GEB × FA × FE + ETA) + Ajuste',
    result: c?.vct != null ? `${fmt0(c.vct)} kcal/día` : null,
    missingText: 'Calcule primero el GEB / energía base.',
    steps: c?.geb != null
      ? [
          ...(noEtaMode
            ? [{ label: 'Energía base directa (GET)', expr: fKey === 'riss' ? 'Tabla RIISS / INCAP' : `${r.kcalkg} kcal/kg × ${fmt1(c.wCalc)} kg`, result: `${fmt0(c.get)} kcal` }]
            : [
                { label: 'GEB base', expr: fMeta.name, result: `${fmt0(c.geb)} kcal` },
                { label: 'Producto × FA × FE', expr: `${fmt0(c.geb)} × ${c.af} × ${c.fe}`, result: `${fmt0(c.geb * c.af * c.fe)} kcal` },
                { label: '+ ETA', expr: `+${fmt0(c.etaKcal)} kcal (${c.etaPct ?? 0}%)`, result: `${fmt0(c.geb * c.af * c.fe + (c.etaKcal || 0))} kcal` },
                ...(pregAddIom > 0 ? [{ label: '+ Adición IOM al GET', expr: `Semana ${pregSem} (sin multiplicar por FA × FE)`, result: `GET = ${fmt0(c.get)} kcal` }] : [])
              ]),
          { label: 'Ajuste por objetivo', expr: `${c.ajuste >= 0 ? '+' : '−'}${fmt0(Math.abs(c.ajuste))} kcal`, result: `VCT = ${fmt0(c.vct)} kcal` },
          ...(c.kcalkg != null ? [{ label: 'Densidad energética relativa', expr: `${fmt0(c.vct)} ÷ ${fmt1(c.wCalc)} kg`, result: `${fmt1(c.kcalkg)} kcal/kg` }] : [])
        ]
      : []
  });

  // Macronutrientes Atwater
  const m = c?.macros;
  push({
    id: 'macros',
    group: 'requerimientos',
    title: 'Distribución de macronutrientes (Atwater)',
    source: 'Atwater (1900) · Ratificación vigente: FAO (2003)',
    sourceDetail: '1 g proteína = 4 kcal · 1 g carbohidrato = 4 kcal · 1 g lípido = 9 kcal. Tolerancia de cierre: ±max(25 kcal, 1% del VCT).',
    equation: r.modo === 'pct'
      ? 'kcal_i = VCT × (%_i ÷ 100)  |  g_i = kcal_i ÷ factor(4|4|9)  |  g/kg = g_i ÷ P_calc'
      : 'kcal_i = (g/kg)_i × P_calc × factor(4|4|9)  |  %_i = (kcal_i ÷ VCT) × 100',
    shortEquation: '4 kcal/g P · 4 kcal/g CHO · 9 kcal/g L',
    result: m ? `${fmt0(m.totalKcal)} kcal (${fmt1(m.totalPct)}%)` : null,
    missingText: 'Calcule el VCT y el peso de cálculo para derivar macronutrientes.',
    steps: m && c?.vct && c?.wCalc
      ? [
          {
            label: 'Proteínas (× 4 kcal/g)',
            expr: r.modo === 'pct'
              ? `${fmt0(c.vct)} × ${fmt1(m.p.pct)}% = ${fmt0(m.p.kcal)} kcal ÷ 4`
              : `${fmt2(m.p.gkg)} × ${fmt1(c.wCalc)} kg × 4 = ${fmt0(m.p.kcal)} kcal`,
            result: `${fmt1(m.p.g)} g (${fmt2(m.p.gkg)} g/kg)`
          },
          {
            label: 'Carbohidratos (× 4 kcal/g)',
            expr: r.modo === 'pct'
              ? `${fmt0(c.vct)} × ${fmt1(m.c.pct)}% = ${fmt0(m.c.kcal)} kcal ÷ 4`
              : `${fmt2(m.c.gkg)} × ${fmt1(c.wCalc)} kg × 4 = ${fmt0(m.c.kcal)} kcal`,
            result: `${fmt1(m.c.g)} g (${fmt2(m.c.gkg)} g/kg)`
          },
          {
            label: 'Lípidos (× 9 kcal/g)',
            expr: r.modo === 'pct'
              ? `${fmt0(c.vct)} × ${fmt1(m.l.pct)}% = ${fmt0(m.l.kcal)} kcal ÷ 9`
              : `${fmt2(m.l.gkg)} × ${fmt1(c.wCalc)} kg × 9 = ${fmt0(m.l.kcal)} kcal`,
            result: `${fmt1(m.l.g)} g (${fmt2(m.l.gkg)} g/kg)`
          },
          {
            label: 'Verificación de cierre con VCT',
            expr: `${fmt0(m.totalKcal)} − ${fmt0(c.vct)}`,
            result: `${m.diff >= 0 ? '+' : '−'}${fmt0(Math.abs(m.diff))} kcal ${m.okTotal ? '✓' : '⚠'}`
          }
        ]
      : [],
    notes: ['Factores fisiológicos universales de conversión energética (4 kcal/g proteína, 4 kcal/g CHO, 9 kcal/g lípidos). Estándar vigente para el cálculo dietético y la distribución de macronutrientes.']
  });

  // Fibra y líquidos
  push({
    id: 'fibra',
    group: 'requerimientos',
    title: 'Fibra dietética sugerida',
    source: 'IOM / Dietary Reference Intakes (DRI)',
    sourceDetail: 'Ingesta adecuada de referencia: 14 g de fibra total por cada 1,000 kcal.',
    equation: 'Fibra (g/día) = (VCT ÷ 1,000) × 14',
    shortEquation: '(VCT ÷ 1,000) × 14 g',
    result: c?.fibra != null ? `${fmt0(c.fibra)} g/día` : null,
    steps: c?.vct
      ? [{ label: 'Cálculo proporcional', expr: `(${fmt0(c.vct)} ÷ 1,000) × 14`, result: `${fmt1(c.fibra)} g/día` }]
      : []
  });

  const liqRate = toNum(r.liq);
  push({
    id: 'liquidos',
    group: 'requerimientos',
    title: 'Requerimiento hídrico (líquidos)',
    source: 'Regla clínica estándar (30–35 mL/kg) · IOM (gestación +300 mL)',
    sourceDetail: 'Se multiplica por el peso actual registrado (no por peso ideal/ajustado); en gestación se añaden +300 mL/día.',
    equation: c?.isEmbarazada
      ? 'Líquidos (mL) = (mL/kg × Peso actual) + 300 mL'
      : 'Líquidos (mL) = mL/kg × Peso actual',
    shortEquation: c?.isEmbarazada ? '(mL/kg × P_act) + 300 mL' : 'mL/kg × P_act',
    result: c?.liquidos != null ? `${fmt0(c.liquidos)} mL/día` : null,
    steps: liqRate && peso
      ? [
          { label: 'Base hídrica', expr: `${liqRate} mL/kg × ${fmt1(peso)} kg`, result: `${fmt0(liqRate * peso)} mL` },
          ...(c?.isEmbarazada ? [{ label: 'Adición gestacional IOM', expr: '+300 mL/día', result: `${fmt0(c.liquidos)} mL/día` }] : [])
        ]
      : [],
    notes: ['Individualizar con peso seco y balance hídrico en presencia de edema, ascitis, insuficiencia cardíaca congestiva o ERC oligúrica.']
  });

  // Relación kcal no proteicas / g de Nitrógeno
  const npn = c?.vct && m?.p?.g > 0 ? calculateNonProteinNitrogenRatio(c.vct, m.p.g) : null;
  push({
    id: 'kcal_np_n',
    group: 'requerimientos',
    title: 'Relación calorías no proteicas / g Nitrógeno',
    source: 'Soporte nutricional clínico · ASPEN / ESPEN (factor N = P ÷ 6.25)',
    sourceDetail: 'Evalúa si las calorías no proteicas protegen adecuadamente el nitrógeno. Óptimo en estrés/catabolismo: 80:1 a 120:1; valores > 150:1 alertan exceso relativo de kcal no proteicas.',
    equation: 'kcal NP / g N = (VCT − Proteína_g × 4) ÷ (Proteína_g ÷ 6.25)',
    shortEquation: '(VCT − P×4) ÷ (P ÷ 6.25)',
    result: npn ? `${fmt1(npn.ratio)}:1` : null,
    flag: npn ? { level: npn.isAlert ? 'warn' : 'ok', label: npn.isAlert ? 'Alerta > 150:1' : 'Adecuada' } : null,
    missingText: 'Calcule el VCT y las proteínas (g) en Requerimientos.',
    steps: npn
      ? [
          { label: 'Calorías no proteicas (kcal NP)', expr: `${fmt0(c.vct)} − (${fmt1(m.p.g)} × 4)`, result: `${fmt0(npn.nonProteinKcal)} kcal` },
          { label: 'Gramos de nitrógeno (g N)', expr: `${fmt1(m.p.g)} g ÷ 6.25`, result: `${fmt2(npn.nitrogenGrams)} g N` },
          { label: 'Razón kcal NP : g N', expr: `${fmt0(npn.nonProteinKcal)} ÷ ${fmt2(npn.nitrogenGrams)}`, result: `${fmt1(npn.ratio)}:1` }
        ]
      : [],
    notes: npn ? [npn.recommendation] : []
  });

  // Recomendación proteica KDOQI 2020 (ERC)
  const pat = cl.pat || {};
  const hasErc = Boolean(pat.erc || (c?.egfr != null && c.egfr < 60));
  const onDialysis = Boolean(pat.dialisis || pat.hd || pat.dp || /di[aá]lis|hemodi/i.test(`${g.dx || ''} ${g.antecedentes || ''}`));
  const hasDm = Boolean(pat.dm1 || pat.dm2 || pat.dm || pat.diabetes || /diabet/i.test(`${g.dx || ''} ${g.antecedentes || ''}`));
  const ercStage = c?.egfr != null
    ? (c.egfr < 15 ? 5 : c.egfr < 30 ? 4 : c.egfr < 60 ? 3 : c.egfr < 90 ? 2 : 1)
    : (pat.erc ? 3 : null);
  const kdoqiProt = (hasErc || onDialysis) && ercStage != null
    ? getKDOQIProteinRecommendation({ stage: ercStage, onDialysis, hasDiabetes: hasDm })
    : null;
  push({
    id: 'kdoqi_prot',
    group: 'requerimientos',
    title: 'Recomendación proteica ERC (KDOQI 2020)',
    source: 'Ikizler TA et al. (2020) · KDOQI Clinical Practice Guideline for Nutrition in CKD',
    sourceDetail: 'Criterio independiente del VCT: ERC 3–5 estable sin diálisis 0.55–0.60 g/kg/d (con DM: 0.60–0.80 g/kg/d); hemodiálisis o diálisis peritoneal: 1.0–1.2 g/kg/d.',
    equation: 'Proteína (g/día) = [rango g/kg/d KDOQI] × Peso de cálculo',
    shortEquation: ktoqiShortLabel(kdoqiProt),
    result: kdoqiProt ? `${fmt2(kdoqiProt.min)}–${fmt2(kdoqiProt.max)} g/kg/d` : 'Sin ERC activa',
    flag: kdoqiProt ? { level: 'ok', label: onDialysis ? 'Diálisis' : `ERC G${ercStage}` } : null,
    steps: kdoqiProt
      ? [
          { label: 'Estadio / condición renal', expr: onDialysis ? 'Hemodiálisis / Diálisis peritoneal' : `ERC estadio ${ercStage}${hasDm ? ' con diabetes' : ' sin diabetes'}`, result: `${fmt2(kdoqiProt.min)}–${fmt2(kdoqiProt.max)} g/kg/d` },
          ...(c?.wCalc ? [{ label: 'Rango en gramos/día', expr: `(${fmt2(kdoqiProt.min)} a ${fmt2(kdoqiProt.max)}) × ${fmt1(c.wCalc)} kg`, result: `${fmt1(kdoqiProt.min * c.wCalc)}–${fmt1(kdoqiProt.max * c.wCalc)} g/d` }] : [])
        ]
      : [{ label: 'Condición no detectada', expr: 'No se registra ERC estadio 3–5, diálisis ni TFGe < 60', result: 'N/A' }],
    notes: kdoqiProt ? [kdoqiProt.guideline] : ['Se activa automáticamente al registrar patología ERC, diálisis o TFGe < 60 mL/min/1.73 m².']
  });

  // Salvaguarda de peso de cálculo
  const wCheck = peso > 0 && talla > 0 && sexo
    ? determineClinicalCalculationWeight({ actualWeightKg: peso, heightCm: talla, sex: sexo, forcedBase: r.pesoBase || 'actual' })
    : null;
  const manualIdealRisk = r.pesoBase === 'ideal' && c?.imc != null && (c.imc < 18.5 || c.imc >= 30);
  push({
    id: 'peso_calculo_seguridad',
    group: 'requerimientos',
    title: 'Salvaguarda de peso de cálculo (ASPEN)',
    source: 'Guías ASPEN / AND · Seguridad contra sobre/subestimación',
    sourceDetail: 'En desnutrición (IMC < 18.5) y obesidad (IMC ≥ 30) se recomienda peso real como base por defecto para evitar sobrealimentación (realimentación) o subestimación energética.',
    equation: 'Base elegida ∈ {real, seco, ideal, ajustado}',
    shortEquation: `Base: ${r.pesoBase || 'actual'} (${fmt1(c?.wCalc)} kg)`,
    result: manualIdealRisk ? 'Alerta: ideal manual' : (c?.wCalc != null ? `${fmt1(c.wCalc)} kg (${r.pesoBase || 'actual'})` : null),
    flag: manualIdealRisk ? { level: 'warn', label: 'Revisar base' } : wCheck?.isProtected ? { level: 'ok', label: 'Protegido' } : null,
    steps: [
      { label: 'IMC y base seleccionada', expr: `IMC ${c?.imc != null ? fmt1(c.imc) : '—'} kg/m² · Base: ${r.pesoBase || 'actual'}`, result: `${fmt1(c?.wCalc)} kg` },
      { label: 'Evaluación de riesgo', expr: manualIdealRisk ? (c.imc < 18.5 ? 'Peso ideal seleccionado con IMC < 18.5: riesgo de sobreestimar energía y realimentación' : 'Peso ideal seleccionado con IMC ≥ 30: riesgo de subestimar requerimientos') : (wCheck?.clinicalNote || 'Base coherente con guías clínicas.'), result: manualIdealRisk ? 'ALERTA' : 'OK' }
    ]
  });

  // Seguimiento IMC
  const segList = Array.isArray(p?.plan?.seg) ? p.plan.seg : [];
  const lastSeg = segList.length ? segList[segList.length - 1] : null;
  const lastSegW = lastSeg ? toNum(lastSeg.peso) : null;
  push({
    id: 'seg_imc',
    group: 'antropometria',
    title: 'IMC en controles de seguimiento',
    source: 'Quetelet · OMS',
    sourceDetail: 'Recalcula el IMC de cada control histórico utilizando la talla actual del expediente.',
    equation: 'IMC_control = Peso_control (kg) ÷ (Talla_cm ÷ 100)²',
    shortEquation: 'Peso_control ÷ (Talla/100)²',
    result: lastSegW && h ? `${fmt1(lastSegW / (h * h))} kg/m²` : null,
    steps: lastSegW && h
      ? [{ label: `Último control (${lastSeg.fecha})`, expr: `${fmt1(lastSegW)} ÷ (${fmt2(h)})²`, result: `${fmt1(lastSegW / (h * h))} kg/m²` }]
      : []
  });

  const byId = {};
  items.forEach((it) => { byId[it.id] = it; });
  return { byId, items };
}

/**
 * Calcula un resumen fiel de Dietocálculo desde p y c (permite ver las fórmulas
 * de intercambios en el catálogo global desde cualquier módulo, incluso fuera de Plan).
 */
export function buildExchangePlanDerivationsFromPatient(p, c) {
  const m = c?.macros || null;
  const vctMeta = c?.vct || 0;
  const choMetaG = m ? m.c.g : 0;
  const chonMetaG = m ? m.p.g : 0;
  const coohMetaG = m ? m.l.g : 0;
  const tMap = p?.plan?.totals || {};
  const eqs = p?.plan?.eq || {};
  const snackConfig = p?.plan?.snackConfig || 'both';

  const getGroupTotal = (gk) => {
    if (tMap[gk] !== undefined && tMap[gk] !== '') {
      return toNum(tMap[gk]) || 0;
    }
    const eqRow = eqs[gk] || [];
    return eqRow.reduce((acc, v) => acc + (toNum(v) || 0), 0);
  };

  const byGroup = {};
  EXCHANGE_GROUPS.forEach((g) => {
    const nInt = getGroupTotal(g.k);
    byGroup[g.k] = {
      ...g,
      nInt,
      cho: nInt * g.cho,
      p: nInt * g.p,
      l: nInt * g.l,
      kcal: nInt * g.kcal
    };
  });

  const sumStep = (stepNums) => {
    const res = { nInt: 0, cho: 0, p: 0, l: 0, kcal: 0 };
    EXCHANGE_GROUPS.filter(g => stepNums.includes(g.step)).forEach((g) => {
      const it = byGroup[g.k];
      res.nInt += it.nInt;
      res.cho += it.cho;
      res.p += it.p;
      res.l += it.l;
      res.kcal += it.kcal;
    });
    return res;
  };

  const step1 = sumStep([1]);
  const choRestante = choMetaG - step1.cho;
  const almidonesSugeridos = choRestante / 15;
  const step2Only = sumStep([2]);
  const cumStep2 = {
    nInt: step2Only.nInt,
    cho: step1.cho + step2Only.cho,
    p: step1.p + step2Only.p,
    l: step1.l + step2Only.l,
    kcal: step1.kcal + step2Only.kcal
  };
  const chonRestante = chonMetaG - cumStep2.p;
  const protSugeridas = chonRestante / 7;
  const step3Only = sumStep([3]);
  const cumStep3 = {
    nInt: step3Only.nInt,
    cho: cumStep2.cho + step3Only.cho,
    p: cumStep2.p + step3Only.p,
    l: cumStep2.l + step3Only.l,
    kcal: cumStep2.kcal + step3Only.kcal
  };
  const coohRestante = coohMetaG - cumStep3.l;
  const grasasSugeridas = coohRestante / 5;
  const step4Only = sumStep([4]);
  const totalGeneral = {
    nInt: step1.nInt + step2Only.nInt + step3Only.nInt + step4Only.nInt,
    cho: cumStep3.cho + step4Only.cho,
    p: cumStep3.p + step4Only.p,
    l: cumStep3.l + step4Only.l,
    kcal: cumStep3.kcal + step4Only.kcal
  };

  const adecCho = choMetaG > 0 ? (totalGeneral.cho / choMetaG) * 100 : null;
  const adecChon = chonMetaG > 0 ? (totalGeneral.p / chonMetaG) * 100 : null;
  const adecCooh = coohMetaG > 0 ? (totalGeneral.l / coohMetaG) * 100 : null;
  const adecKcal = vctMeta > 0 ? (totalGeneral.kcal / vctMeta) * 100 : null;
  const diffKcal = vctMeta > 0 ? vctMeta - totalGeneral.kcal : null;

  const isActive = (mk) => {
    if (mk === 'c1') return snackConfig === 'both' || snackConfig === 'am_only';
    if (mk === 'c2') return snackConfig === 'both' || snackConfig === 'pm_only';
    return true;
  };
  const mealTotals = MEAL_TIMES.map((mt, i) => {
    const active = isActive(mt.k);
    let inter = 0;
    let kcal = 0;
    EXCHANGE_GROUPS.forEach((g) => {
      const cnt = toNum((eqs[g.k] || [])[i]) || 0;
      inter += cnt;
      kcal += cnt * g.kcal;
    });
    const baseKcal = vctMeta > 0 ? vctMeta : (totalGeneral.kcal || 1);
    return {
      ...mt,
      active,
      inter,
      kcal,
      pctVct: baseKcal > 0 ? (kcal / baseKcal) * 100 : 0,
      rangeLabel: active ? mt.rangeLabel : 'Inactiva (0%)'
    };
  });
  const totalDistributedInt = mealTotals.reduce((a, x) => a + x.inter, 0);
  const totalDistributedKcal = mealTotals.reduce((a, x) => a + x.kcal, 0);
  const totalRemainingInt = totalGeneral.nInt - totalDistributedInt;

  return buildExchangePlanDerivations({
    p,
    c,
    m,
    snackConfig,
    excelCalc: {
      byGroup,
      step1,
      choRestante,
      almidonesSugeridos,
      step2Only,
      cumStep2,
      chonRestante,
      protSugeridas,
      step3Only,
      cumStep3,
      coohRestante,
      grasasSugeridas,
      step4Only,
      totalGeneral,
      adecCho,
      adecChon,
      adecCooh,
      adecKcal,
      diffKcal
    },
    distCalc: {
      mealTotals,
      totalDistributedInt,
      totalDistributedKcal,
      totalRemainingInt
    }
  });
}

/**
 * Construye derivaciones en vivo para el módulo de Dietocálculo e Intercambios.
 */
export function buildExchangePlanDerivations({ p, c, excelCalc, distCalc, snackConfig = 'both', m }) {
  if (!excelCalc) return {};
  const vctMeta = c?.vct || 0;
  const choMeta = m ? m.c.g : 0;
  const chonMeta = m ? m.p.g : 0;
  const coohMeta = m ? m.l.g : 0;

  const activeStep1Rows = EXCHANGE_GROUPS
    .filter(g => g.step === 1 && excelCalc.byGroup[g.k]?.nInt > 0)
    .map(g => {
      const r = excelCalc.byGroup[g.k];
      return {
        label: `${g.n} (×${fmt1(r.nInt)})`,
        expr: `${fmt1(r.nInt)}×(${g.cho}C/${g.p}P/${g.l}G/${g.kcal})`,
        result: `${fmt1(r.cho)}C · ${fmt1(r.p)}P · ${fmt1(r.l)}G · ${fmt0(r.kcal)} kcal`
      };
    });

  const totalAlcoholKcal = excelCalc.byGroup.alcohol ? (excelCalc.byGroup.alcohol.nInt * 100) : 0;
  const totalAtwaterKcal =
    excelCalc.totalGeneral.cho * 4 +
    excelCalc.totalGeneral.p * 4 +
    excelCalc.totalGeneral.l * 9 +
    totalAlcoholKcal;
  const diffTableAtwater = totalAtwaterKcal - excelCalc.totalGeneral.kcal;
  const pctTableAtwater = excelCalc.totalGeneral.kcal > 0 ? (Math.abs(diffTableAtwater) / excelCalc.totalGeneral.kcal) * 100 : 0;

  const out = {
    ex_overview: {
      id: 'ex_overview',
      group: 'intercambios',
      title: 'Dietocálculo completo por intercambios (Pasos 1 → 4)',
      source: 'Listas de Intercambio (ADA / AND) · Adaptación clínica',
      sourceDetail: 'Cada grupo aporta CHO, proteína, lípidos y kcal fijos por 1 intercambio (fuente única: tabla de referencia por grupo de intercambio, incluyendo Incaparina 12C/4P/1L/70 kcal y Alcohol 100 kcal). Se cuadran en cascada: (1) Base → (2) Almidones (÷15 g CHO) → (3) Proteínas (÷7 g CHON) → (4) Grasas (÷5 g COOH).',
      equation: 'Total = Σ (N_grupo × aporte_unitario)  |  Adecuación = (Total ÷ Meta) × 100',
      shortEquation: 'Paso 1 → CHO÷15 → CHON÷7 → COOH÷5',
      result: excelCalc.adecKcal != null ? `${fmt0(excelCalc.totalGeneral.kcal)} kcal (${fmt1(excelCalc.adecKcal)}%)` : `${fmt0(excelCalc.totalGeneral.kcal)} kcal`,
      steps: [
        { label: 'Paso 1 (Base)', expr: 'Incaparina + Leches + Veg. S/A + Frutas', result: `${fmt1(excelCalc.step1.cho)}C · ${fmt1(excelCalc.step1.p)}P · ${fmt1(excelCalc.step1.l)}G` },
        { label: 'Paso 2 (Almidones / Otros CHO)', expr: `CHO rest = ${fmt1(choMeta)} − ${fmt1(excelCalc.step1.cho)} = ${fmt1(excelCalc.choRestante)} ÷ 15`, result: `${fmt1(excelCalc.almidonesSugeridos)} int. sug.` },
        { label: 'Paso 3 (Proteínas)', expr: `CHON rest = ${fmt1(chonMeta)} − ${fmt1(excelCalc.cumStep2.p)} = ${fmt1(excelCalc.chonRestante)} ÷ 7`, result: `${fmt1(excelCalc.protSugeridas)} int. sug.` },
        { label: 'Paso 4 (Grasas)', expr: `COOH rest = ${fmt1(coohMeta)} − ${fmt1(excelCalc.cumStep3.l)} = ${fmt1(excelCalc.coohRestante)} ÷ 5`, result: `${fmt1(excelCalc.grasasSugeridas)} int. sug.` },
        { label: 'Total general del plan', expr: `${fmt1(excelCalc.totalGeneral.nInt)} int. totales`, result: `${fmt0(excelCalc.totalGeneral.kcal)} kcal` }
      ],
      notes: [
        'Planificación dietética basada en grupos de alimentos equivalentes en aporte energético y de macronutrientes.',
        'Rango objetivo de adecuación clínica: 95 % a 105 % en CHO, CHON, COOH y kcal (±100 kcal aplica solo como referencia en dietas de ~2,000 kcal).'
      ]
    },

    ex_step1: {
      id: 'ex_step1',
      group: 'intercambios',
      title: 'Paso 1 — Base de Lácteos, Vegetales y Frutas',
      source: 'Listas de Intercambio ADA (tabla_intercambios)',
      sourceDetail: 'Suma los intercambios fijos iniciales cuyos CHO, proteínas y grasas se descuentan antes de calcular almidones.',
      equation: 'Subtotal_1 = Σ (N_grupo × macro_unitario) para grupo ∈ Paso 1',
      shortEquation: 'Σ N_i × (C, P, L, kcal)_i',
      result: `${fmt0(excelCalc.step1.kcal)} kcal (${fmt1(excelCalc.step1.nInt)} int.)`,
      steps: activeStep1Rows.length
        ? [
            ...activeStep1Rows,
            { label: 'Subtotal Paso 1', expr: 'Suma de filas activas', result: `${fmt1(excelCalc.step1.cho)}C · ${fmt1(excelCalc.step1.p)}P · ${fmt1(excelCalc.step1.l)}G` }
          ]
        : [{ label: 'Sin intercambios asignados', expr: 'Agregue porciones en el Paso 1', result: '0 kcal' }],
      notes: []
    },

    ex_step2: {
      id: 'ex_step2',
      group: 'intercambios',
      title: 'Paso 2 — Cuadre de Almidones (CHO)',
      source: 'Listas de Intercambio ADA · 1 intercambio almidón = 15 g CHO',
      sourceDetail: 'Se calcula restando los carbohidratos ya aportados por lácteos, vegetales sin almidón, frutas e incaparina a la meta de CHO.',
      equation: 'Almidones sug. = (CHO_meta − CHO_paso1) ÷ 15',
      shortEquation: '(CHO_meta − CHO_1) ÷ 15 g',
      result: `${fmt1(excelCalc.almidonesSugeridos)} int. sugeridos`,
      steps: [
        { label: 'CHO restante por cubrir', expr: `${fmt1(choMeta)} g − ${fmt1(excelCalc.step1.cho)} g`, result: `${fmt1(excelCalc.choRestante)} g` },
        { label: 'División por 15 g CHO/int.', expr: `${fmt1(excelCalc.choRestante)} ÷ 15`, result: `${fmt1(excelCalc.almidonesSugeridos)} int.` },
        { label: 'Acumulado tras Paso 2', expr: `Incluye ${fmt1(excelCalc.step2Only.nInt)} int. asignados`, result: `${fmt1(excelCalc.cumStep2.cho)}C · ${fmt1(excelCalc.cumStep2.p)}P · ${fmt1(excelCalc.cumStep2.l)}G` }
      ],
      notes: ['Cada intercambio de almidón aporta además 3 g de proteína y 1 g de grasa (80 kcal).']
    },

    ex_step3: {
      id: 'ex_step3',
      group: 'intercambios',
      title: 'Paso 3 — Cuadre de Proteínas (CHON)',
      source: 'Listas de Intercambio ADA · 1 intercambio proteína = 7 g CHON',
      sourceDetail: 'Descuenta la proteína vegetal/láctea ya aportada en los Pasos 1 y 2 antes de asignar carnes, huevo o quesos.',
      equation: 'Proteínas sug. = (CHON_meta − CHON_acum2) ÷ 7',
      shortEquation: '(CHON_meta − CHON_2) ÷ 7 g',
      result: `${fmt1(excelCalc.protSugeridas)} int. sugeridos`,
      steps: [
        { label: 'CHON restante por cubrir', expr: `${fmt1(chonMeta)} g − ${fmt1(excelCalc.cumStep2.p)} g`, result: `${fmt1(excelCalc.chonRestante)} g` },
        { label: 'División por 7 g CHON/int.', expr: `${fmt1(excelCalc.chonRestante)} ÷ 7`, result: `${fmt1(excelCalc.protSugeridas)} int.` },
        { label: 'Acumulado tras Paso 3', expr: `Incluye ${fmt1(excelCalc.step3Only.nInt)} int. asignados`, result: `${fmt1(excelCalc.cumStep3.cho)}C · ${fmt1(excelCalc.cumStep3.p)}P · ${fmt1(excelCalc.cumStep3.l)}G` }
      ],
      notes: ['Magra: 2 g grasa (45 kcal) · Semimagra: 5 g grasa (75 kcal) · Grasa: 8 g grasa (100 kcal).']
    },

    ex_step4: {
      id: 'ex_step4',
      group: 'intercambios',
      title: 'Paso 4 — Cuadre de Grasas (COOH)',
      source: 'Listas de Intercambio ADA · 1 intercambio grasa = 5 g lípidos',
      sourceDetail: 'Descuenta los lípidos contenidos en lácteos, almidones y proteínas (Pasos 1–3) para obtener las raciones libres de grasa.',
      equation: 'Grasas sug. = (COOH_meta − COOH_acum3) ÷ 5',
      shortEquation: '(COOH_meta − COOH_3) ÷ 5 g',
      result: `${fmt1(excelCalc.grasasSugeridas)} int. sugeridos`,
      steps: [
        { label: 'Lípidos restantes por cubrir', expr: `${fmt1(coohMeta)} g − ${fmt1(excelCalc.cumStep3.l)} g`, result: `${fmt1(excelCalc.coohRestante)} g` },
        { label: 'División por 5 g grasa/int.', expr: `${fmt1(excelCalc.coohRestante)} ÷ 5`, result: `${fmt1(excelCalc.grasasSugeridas)} int.` }
      ]
    },

    ex_adequacy: {
      id: 'ex_adequacy',
      group: 'intercambios',
      title: 'Porcentaje de adecuación y diferencia calórica',
      source: 'Criterio clínico de cuadre dietético (95 % – 105 %)',
      sourceDetail: 'Verifica simultáneamente los tres macronutrientes y la energía total frente a la prescripción en Requerimientos.',
      equation: '% Adec_x = (Total_x ÷ Meta_x) × 100  |  Dif_kcal = VCT_meta − Kcal_plan',
      shortEquation: '(Total ÷ Meta) × 100 [95–105%]',
      result: excelCalc.adecKcal != null ? `${fmt1(excelCalc.adecKcal)} % VCT` : null,
      steps: [
        { label: 'CHO', expr: `${fmt1(excelCalc.totalGeneral.cho)} ÷ ${fmt1(choMeta)} × 100`, result: excelCalc.adecCho != null ? `${fmt1(excelCalc.adecCho)} %` : '—' },
        { label: 'CHON', expr: `${fmt1(excelCalc.totalGeneral.p)} ÷ ${fmt1(chonMeta)} × 100`, result: excelCalc.adecChon != null ? `${fmt1(excelCalc.adecChon)} %` : '—' },
        { label: 'Grasas (COOH)', expr: `${fmt1(excelCalc.totalGeneral.l)} ÷ ${fmt1(coohMeta)} × 100`, result: excelCalc.adecCooh != null ? `${fmt1(excelCalc.adecCooh)} %` : '—' },
        { label: 'Energía tabla (Σ N_i × kcal_i)', expr: `${fmt0(excelCalc.totalGeneral.kcal)} ÷ ${fmt0(vctMeta)} × 100`, result: excelCalc.adecKcal != null ? `${fmt1(excelCalc.adecKcal)} %` : '—' },
        { label: 'Comparación Atwater exacto vs tabla', expr: `4·CHO + 4·P + 9·L${totalAlcoholKcal > 0 ? ' + alcohol' : ''} = ${fmt0(totalAtwaterKcal)} kcal vs ${fmt0(excelCalc.totalGeneral.kcal)} kcal`, result: `${diffTableAtwater >= 0 ? '+' : '−'}${fmt0(Math.abs(diffTableAtwater))} kcal (${fmt1(pctTableAtwater)}%)` },
        { label: 'Diferencia calórica vs meta', expr: `${fmt0(vctMeta)} − ${fmt0(excelCalc.totalGeneral.kcal)}`, result: excelCalc.diffKcal != null ? `${fmtSigned(-excelCalc.diffKcal)} kcal` : '—' }
      ],
      notes: [
        'La tabla principal evalúa kcal sumando los valores tabulares redondeados de cada grupo; el solver automático evalúa únicamente Atwater exacto (4·CHO + 4·P + 9·L + alcohol).',
        ...(pctTableAtwater > 3.5 ? ['Diferencia > 3.5% entre Atwater exacto y kcal de tabla por valores redondeados de intercambios; verifique ambos totales.'] : [])
      ]
    },

    ex_autosolver: {
      id: 'ex_autosolver',
      group: 'intercambios',
      title: 'Algoritmo «Recalcular y cuadrar (95–105 %)»',
      source: 'Motor de optimización dietética (Vi) · Rango clínico (95–105%)',
      sourceDetail: 'Usa los grupos de intercambio configurados como fuente única de verdad (Incaparina 12C/4P/1L/70 kcal; Alcohol 100 kcal). Explora combinaciones válidas de lácteo (descremada en baja grasa/renal), vegetales y frutas; resuelve almidones, proteínas (0% SM si baja grasa, 40% SM estándar) y grasas, minimizando el error cuadrático.',
      equation: 'Minimizar  D = (Adec_CHO−100)² + (Adec_P−100)² + (Adec_L−100)² + (Adec_kcal−100)²',
      shortEquation: 'min Σ (Adec_i − 100)² en 95–105%',
      result: excelCalc.adecKcal != null ? `Actual: ${fmt1(excelCalc.adecKcal)}% kcal` : null,
      steps: [
        { label: '1. Selección lácteo', expr: 'baja_grasa / renal → leche_dc; resto → leche_sd', result: 'Grilla válida' },
        { label: '2. Almidones', expr: '⌊, round, ⌈ de (CHO_meta − CHO_base) ÷ 15 en pasos de 0.5', result: 'Candidatos' },
        { label: '3. Proteínas', expr: 'round0.5((P_meta − P_acum) ÷ 7); 40% SM / 60% magra (0% SM si baja grasa)', result: 'Reparto P' },
        { label: '4. Grasas', expr: '⌊, round, ⌈ de (L_meta − L_acum) ÷ 5 en pasos de 0.5', result: 'Mín. error' },
        { label: '5. Diagnóstico si choca', expr: 'Detecta saturación proteica renal, restricción <23% lípidos, baja CHO o <1400 kcal', result: 'Sugerencia' }
      ],
      notes: [
        'Algoritmo interno que ajusta las porciones por grupo de intercambio para aproximar el plan a las metas diarias de energía y macronutrientes.',
        'Botón «Cuadre secuencial»: fija leche_sd (2 si ≥1800 kcal, si no 1), veg_sa (4 si ≥2000, si no 3), frutas (3 si ≥1800, si no 2) y usa piso Math.max(1, ...) en almidones y proteínas.'
      ]
    },

    ex_distribution: {
      id: 'ex_distribution',
      group: 'intercambios',
      title: 'Distribución por tiempos de comida',
      source: 'Método del mayor residuo (Hamilton) · Esquema 3 / 4 / 5 tiempos',
      sourceDetail: 'Reparte los intercambios de la Tabla 1 según pesos por grupo y tiempo de comida, redondeando a 0.5 (o enteros si el total es entero) para que la suma sea exacta.',
      equation: '% VCT_tiempo = (kcal_tiempo ÷ VCT_meta) × 100  |  Por distribuir = N_Tabla1 − Σ N_tiempos',
      shortEquation: 'kcal_tiempo ÷ VCT_meta × 100',
      result: distCalc ? `${fmt0(distCalc.totalDistributedKcal)} kcal · resta ${fmt1(distCalc.totalRemainingInt)} int.` : null,
      steps: [
        { label: `Esquema activo (${snackConfig})`, expr: snackConfig === 'both' ? 'Des 30–35% · AM 5–10% · Alm 25–30% · PM 5–10% · Cen 20–25%' : snackConfig === 'none' ? 'Des 30–35% · Alm 35–40% · Cen 25–30%' : 'Merienda única 10–15% · Des/Alm 30–35% · Cen 20–25%', result: 'Rangos meta' },
        ...(distCalc?.mealTotals || []).map(mt => ({
          label: mt.n,
          expr: `${fmt1(mt.inter)} int. · ${fmt0(mt.kcal)} kcal (meta ${mt.rangeLabel})`,
          result: mt.active ? `${fmt1(mt.pctVct)}%` : 'Inactiva'
        }))
      ],
      notes: ['Tolerancia visual de rango por tiempo: ± 0.5 % respecto al límite mínimo/máximo mostrado. Valores ingresados en cuartos (0.25) se redondean al múltiplo de 0.5 al auto-repartir.']
    },

    ex_menu_scaling: {
      id: 'ex_menu_scaling',
      group: 'intercambios',
      title: 'Escalado del Menú Salvadoreño',
      source: 'Catálogo alimentario local (Vi) · Referencia: TCA INCAP + RIISS 2014',
      sourceDetail: 'Convierte los intercambios asignados a cada tiempo en medidas caseras claras (preserva fracciones ½, ⅓, ¼), diferenciando leche descremada/semidescremada/entera, incaparina y alcohol.',
      equation: 'kcal_platillo = 4·CHO + 4·P + 9·L (+ alcohol kcal)',
      shortEquation: 'Medidas caseras · Atwater 4–4–9',
      result: 'Menú 7 días',
      steps: [
        { label: 'Almidones', expr: 'Reparte exacto entre tortilla y acompañantes sin exceder total asignado', result: '15C·3P·1G' },
        { label: 'Proteínas', expr: '1 int. = 1 oz (30 g) carne/pollo/pescado/queso o 1 huevo', result: '7P·(2/5/8)G' },
        { label: 'Lácteos diferenciados', expr: 'DC: 100 kcal/2G · SD: 120 kcal/5G · Entera: 160 kcal/8G', result: '12C·8P' },
        { label: 'Vegetales / Frutas / Incaparina', expr: 'Veg 25 kcal · Fruta 60 kcal · Incaparina 12C/4P/1G (70 kcal)', result: 'Exacto' },
        { label: 'Grasas', expr: '1 int. = 1 cdta aceite o 2 Cdas aguacate (omite aguacate en baja K)', result: '5G · 45 kcal' }
      ],
      notes: [
        'Estructuración de menús con alimentos y preparaciones culturalmente pertinentes para El Salvador, con base en composición nutricional regional.',
        'Rotación de proteínas en almuerzos de 7 días: aves → res → pescado → vegetariano/huevo → aves → leguminosa/lácteo → res.'
      ]
    }
  };

  return out;
}

function ktoqiShortLabel(kdoqiProt) {
  if (!kdoqiProt) return 'ERC 3–5: 0.55–0.60 | Diálisis: 1.0–1.2 g/kg';
  return `${kdoqiProt.min.toFixed(2)}–${kdoqiProt.max.toFixed(2)} g/kg/d × P`;
}

function getPediatricBracketInfo(chartId, gender, ptX) {
  if (!chartId || ptX == null) return null;
  let table = null;
  let xKey = 'm';
  let unit = 'm';
  if (chartId === 'g1_w_age') { table = WHO_0_24_MONTHS[gender]?.weightForAge; xKey = 'm'; unit = 'm'; }
  else if (chartId === 'g1_l_age') { table = WHO_0_24_MONTHS[gender]?.lengthForAge; xKey = 'm'; unit = 'm'; }
  else if (chartId === 'g1_hc_age') { table = WHO_0_24_MONTHS[gender]?.hcForAge; xKey = 'm'; unit = 'm'; }
  else if (chartId === 'g2_w_age') { table = WHO_2_5_YEARS[gender]?.weightForAge; xKey = 'y'; unit = 'a'; }
  else if (chartId === 'g2_w_h') { table = WHO_2_5_YEARS[gender]?.weightForHeight; xKey = 'h'; unit = 'cm'; }
  else if (chartId === 'g2_h_age') { table = WHO_2_5_YEARS[gender]?.heightForAge; xKey = 'y'; unit = 'a'; }
  else if (chartId === 'g3_bmi_age') { table = WHO_5_19_YEARS[gender]?.bmiForAge; xKey = 'y'; unit = 'a'; }
  else if (chartId === 'g3_h_age') { table = WHO_5_19_YEARS[gender]?.heightForAge; xKey = 'y'; unit = 'a'; }
  if (!Array.isArray(table) || table.length === 0) return null;
  let low = table[0];
  let high = table[table.length - 1];
  if (ptX <= table[0][xKey]) { low = table[0]; high = table[0]; }
  else if (ptX >= table[table.length - 1][xKey]) { low = table[table.length - 1]; high = table[table.length - 1]; }
  else {
    for (let i = 0; i < table.length - 1; i++) {
      if (ptX >= table[i][xKey] && ptX <= table[i + 1][xKey]) {
        low = table[i];
        high = table[i + 1];
        break;
      }
    }
  }
  const f = high[xKey] === low[xKey] ? 0 : (ptX - low[xKey]) / (high[xKey] - low[xKey]);
  return { x0: low[xKey], x1: high[xKey], f, unit };
}

/**
 * Construye derivación transparente de interpolación lineal para curvas OMS 2006/2007 y Atalah/MINSAL.
 */
export function buildGrowthChartDerivation({ evaluationModel, chartEval, pregnancyResult, effectiveAge, sexo, peso, talla, pc, imc }) {
  if (evaluationModel === 'embarazada') {
    const week = pregnancyResult?.week;
    let steps = [];
    if (week != null && week >= 6 && week <= 42) {
      const sorted = [...PREGNANCY_CUTOFFS].sort((a, b) => a.week - b.week);
      let cLow = sorted[0];
      let cHigh = sorted[0];
      for (let i = 0; i < sorted.length - 1; i++) {
        if (week >= sorted[i].week && week <= sorted[i + 1].week) {
          cLow = sorted[i];
          cHigh = sorted[i + 1];
          break;
        }
      }
      const factor = cHigh.week === cLow.week ? 0 : (week - cLow.week) / (cHigh.week - cLow.week);
      steps = [
        { label: 'Semanas vecinas tabla Atalah', expr: `Sem ${cLow.week} ↔ Sem ${cHigh.week} (f = ${fmt2(factor)})`, result: `Sem ${week}` },
        { label: 'Cortes interpolados', expr: `Bajo < ${fmt1(pregnancyResult.cuts.bajoCut)} · Norm < ${fmt1(pregnancyResult.cuts.normCut)} · Sobr < ${fmt1(pregnancyResult.cuts.sobreCut)}`, result: `IMC ${fmt1(imc)}` },
        { label: 'Diagnóstico', expr: 'Comparación IMC vs cortes interpolados', result: pregnancyResult.diagnosis },
        { label: 'Meta ganancia IOM', expr: pregnancyResult.pregestImc ? `IMC pregest. ${fmt1(pregnancyResult.pregestImc)}` : `Estimada con IMC actual ${fmt1(imc)} (idealmente usar pregestacional)`, result: pregnancyResult.targetGain }
      ];
    }
    return {
      id: 'curva_activa',
      group: 'curvas',
      title: 'Interpolación Curva Gestacional Atalah / MINSAL',
      source: 'Atalah E et al. (1997) · MINSAL El Salvador · IOM (2009)',
      sourceDetail: 'Interpolación lineal entre los cortes oficiales de semanas pares (6 a 42 semanas) para Bajo Peso, Normal, Sobrepeso y Obesidad.',
      equation: 'corte(sem) = c₀ + [(sem − sem₀) ÷ (sem₁ − sem₀)] × (c₁ − c₀)',
      shortEquation: 'Interpolación lineal Atalah + IOM',
      result: pregnancyResult ? pregnancyResult.diagnosis : null,
      flag: pregnancyResult ? { level: pregnancyResult.level, label: pregnancyResult.diagnosis } : null,
      missingText: 'Ingrese semana gestacional (6–42), peso y talla.',
      steps,
      notes: [
        'La meta oficial IOM de ganancia ponderal requiere el IMC pregestacional cuando está disponible.',
        'Referencia de adición proteica/calórica gestacional: IOM (+340/+452 kcal al GET y +25 g/d proteína) vs INCAP 2012/RIISS (+360/+475 kcal y +13 g T2 / +42 g T3).'
      ]
    };
  }

  if (evaluationModel === 'pediatrico' && chartEval) {
    const { chartMeta, chartGroup, ptX, ptY, interp, diagnosis, level } = chartEval;
    const gender = sexo === 'F' ? 'F' : 'M';
    const bracket = getPediatricBracketInfo(chartMeta?.id, gender, ptX);
    const steps = [];
    if (ptX != null && ptY != null && interp) {
      steps.push(
        { label: 'Coordenada del paciente', expr: `${chartMeta.xLabel}: ${fmt2(ptX)} ${chartMeta.unitX} · ${chartMeta.yLabel}: ${fmt2(ptY)} ${chartMeta.unitY}`, result: chartMeta.shortCode },
        ...(bracket ? [{ label: 'Nodos vecinos y factor f', expr: `${bracket.x0} ↔ ${bracket.x1} ${bracket.unit} (f = ${fmt2(bracket.f)})`, result: 'Interpolación lineal' }] : []),
        { label: 'Valores DE interpolados', expr: `${interp.sd3neg != null ? `−3DE: ${fmt1(interp.sd3neg)} · ` : ''}−2DE: ${fmt1(interp.sd2neg)} · Mediana: ${fmt1(interp.m0)}${interp.sd1pos != null ? ` · +1DE: ${fmt1(interp.sd1pos)}` : ''} · +2DE: ${fmt1(interp.sd2pos)}${interp.sd3pos != null ? ` · +3DE: ${fmt1(interp.sd3pos)}` : ''}`, result: chartGroup.norma },
        { label: 'Clasificación OMS', expr: `${fmt2(ptY)} vs curvas DE`, result: diagnosis }
      );
    }
    return {
      id: 'curva_activa',
      group: 'curvas',
      title: `Interpolación ${chartMeta.name} (${chartMeta.shortCode})`,
      source: `${chartGroup.norma} · Patrones de Crecimiento Infantil OMS`,
      sourceDetail: `${chartGroup.groupName} (${gender === 'F' ? 'Femenino' : 'Masculino'}). Edad efectiva: ${effectiveAge?.formattedAge || '—'}.`,
      equation: 'y(x) = y₀ + [(x − x₀) ÷ (x₁ − x₀)] × (y₁ − y₀)',
      shortEquation: 'Interpolación lineal entre curvas DE',
      result: ptX != null && ptY != null ? diagnosis : null,
      flag: ptX != null && ptY != null ? { level, label: diagnosis } : null,
      missingText: 'Complete edad, sexo, peso, talla (y perímetro cefálico en 0–24 m).',
      steps
    };
  }

  return null;
}

/**
 * Deriva en vivo la curva de crecimiento activa directamente desde p y c (sin caché stale).
 */
export function buildGrowthChartDerivationFromPatient(p, c) {
  const g = p?.gen || {};
  const a = p?.antro || {};
  const edadAnos = toNum(g.edad);
  const edadMeses = toNum(g.edadMeses);
  const semGest = toNum(g.semGestacional);
  const pesoPregest = toNum(g.pesoPregestacional);
  const peso = toNum(a.peso);
  const talla = toNum(a.talla);
  const pc = toNum(a.pc);
  const sexo = g.sexo === 'F' ? 'F' : 'M';
  const heightM = talla && talla > 0 ? talla / 100 : null;
  const imcVal = c?.imc ?? (peso && heightM ? peso / (heightM * heightM) : null);
  const effectiveAge = getPatientEffectiveAge(edadAnos, edadMeses);
  const isEmb = Boolean(c?.isEmbarazada || (sexo === 'F' && (g.embarazada || (semGest != null && semGest > 0))));
  if (isEmb) {
    const pregnancyResult = semGest != null && imcVal != null
      ? evaluatePregnancyStatus(semGest, imcVal, pesoPregest, heightM)
      : null;
    return buildGrowthChartDerivation({
      evaluationModel: 'embarazada',
      pregnancyResult,
      effectiveAge,
      sexo,
      peso,
      talla,
      pc,
      imc: imcVal
    });
  }
  if (effectiveAge.totalYears != null && effectiveAge.totalYears < 19) {
    const suggested = getSuggestedChart(effectiveAge, sexo);
    const chartEval = suggested?.defaultChartId
      ? evaluateCatalogChart(suggested.defaultChartId, {
          ageYears: edadAnos,
          ageMonths: edadMeses,
          sex: sexo,
          weightKg: peso,
          heightCm: talla,
          hcCm: pc
        })
      : null;
    return buildGrowthChartDerivation({
      evaluationModel: 'pediatrico',
      chartEval,
      effectiveAge,
      sexo,
      peso,
      talla,
      pc,
      imc: imcVal
    });
  }
  return null;
}

export function buildFollowUpRowDerivation(entry, tallaCm) {
  const w = toNum(entry?.peso);
  const h = tallaCm && tallaCm > 0 ? tallaCm / 100 : null;
  const imcVal = w && h ? w / (h * h) : null;
  return {
    id: 'seg_imc',
    group: 'antropometria',
    title: `IMC del control (${entry?.fecha || 'sin fecha'})`,
    source: 'Quetelet · OMS',
    sourceDetail: 'Cálculo individual sobre el peso registrado en seguimiento usando la talla actual del expediente.',
    equation: 'IMC = Peso_control (kg) ÷ (Talla_cm ÷ 100)²',
    shortEquation: 'Peso_control ÷ (Talla/100)²',
    result: imcVal != null ? `${fmt1(imcVal)} kg/m²` : null,
    steps: w && h
      ? [
          { label: 'Talla en metros', expr: `${fmt1(tallaCm)} cm ÷ 100`, result: `${fmt2(h)} m` },
          { label: 'División', expr: `${fmt1(w)} ÷ ${fmt4(h * h)}`, result: `${fmt1(imcVal)} kg/m²` }
        ]
      : []
  };
}
