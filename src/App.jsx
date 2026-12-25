import React, { useState, useMemo, useEffect, useCallback, useContext, createContext, useRef } from 'react';
import {
  Plus, Trash2, Copy, Check as CheckIcon, Sun, Moon, Cloud, CloudOff,
  Download, Upload, Search, AlertTriangle, RefreshCw, X, ExternalLink, Activity,
  FileDown, Printer, CheckCircle2, FileText, User, Menu,
  Camera, Loader2, RotateCcw, LogOut
} from 'lucide-react';
import {
  isSupabaseEnvConfigured, getVerifiedSession, onAuthStateChange, signOutUser,
  fetchUserProfile, savePatientToCloud, syncAllPatientsToCloud, fetchAllPatientsFromCloud,
  softDeletePatientInCloud
} from './lib/supabase.js';
import {
  EXCHANGE_GROUPS, MEAL_TIMES, generateMealMenuFromExchanges
} from './data/exchangeDatabase.js';
import { RISS_DIETS, evaluateRissDietRecommendation } from './data/rissDatabase.js';
import { evaluatePregnancyStatus, evaluatePediatricNutrition, getPatientEffectiveAge } from './data/growthChartsData.js';
import { evaluateMedicationAlerts } from './data/drugFoodInteractions.js';
import GrowthChartsView from './components/GrowthChartsView.jsx';
import MedicationsSection from './components/MedicationsSection.jsx';
import ExchangePlanSection from './components/ExchangePlanSection.jsx';
import ClinicalNoteModal from './components/ClinicalNoteModal.jsx';
import { getClinicalNotePrefsKey, LEGACY_NOTE_PREFS_KEY } from './lib/clinicalNoteEngine.js';
import PatientRecommendationsSection from './components/PatientRecommendationsSection.jsx';
import Nrs2002Card from './components/Nrs2002Card.jsx';
import GlimCard from './components/GlimCard.jsx';
import MnaCard from './components/MnaCard.jsx';
import DryWeightCalculator from './components/DryWeightCalculator.jsx';
import ClinicalTextRewriteField from './components/ClinicalTextRewriteField.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import AccountModal from './components/AccountModal.jsx';
import MigrationModal from './components/MigrationModal.jsx';
import PatientFilesSection from './components/PatientFilesSection.jsx';
import StickyPatientSummary from './components/StickyPatientSummary.jsx';
import AppDrawer from './components/AppDrawer.jsx';
import HemogramaSection from './components/HemogramaSection.jsx';
import VLogo from './components/VLogo.jsx';
import VSplashScreen from './components/VSplashScreen.jsx';
import {
  HEMOGRAMA_DEFAULT_STATE,
  HEMOGRAMA_PARAM_KEYS,
  HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS,
  evaluateHemograma,
  normalizeHemogramaData,
  formatHemogramaUnitAscii
} from './data/hemogramaDatabase.js';
import { calculateRiissEnergyAndMacros } from './data/rissFormulas.js';
import {
  calculateNRS2002,
  calculateGLIM,
  calculateMNA,
  MNA_DEFAULT_STATE,
  calculateDryWeight,
  calculateNonProteinNitrogenRatio,
  getKDOQIProteinRecommendation,
  determineClinicalCalculationWeight
} from './utils/clinicalCalculations.js';
import { scanClinicalDocument } from './utils/documentScanner.js';
import { exportClinicalReportPDF } from './lib/pdfExport.js';
import {
  EMPTY_PROFESSIONAL_PROFILE,
  clearLocalProfessionalProfile,
  formatLicenseLabel,
  formatProfessionalSignatureLines,
  hasProfessionalProfileDetails,
  loadLocalProfessionalProfile,
  resolveProfessionalProfile
} from './utils/professionalProfile.js';
import { FormulaInspectorProvider, FxBtn, FxLine, useFormulaInspector } from './components/FormulaTrace.jsx';
import { buildFollowUpRowDerivation } from './utils/formulaDerivations.js';

// ==== LOGIC START ====
const KEY = 'nutriclinica.v1';
const THEME_KEY = 'nutriclinica_theme';
const MEALS = MEAL_TIMES.map(m => [m.k, m.n]);
const RECALL = [...MEALS, ['noc', 'Otros / nocturno']];
const uid = () => Math.random().toString(36).slice(2, 10);
const pad2 = n => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
};
const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const f0 = n => n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US');
const f1 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const f2 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(2);
const fs = n => n == null ? '—' : (n > 0.049 ? '+' : n < -0.049 ? '−' : '') + Math.abs(n).toFixed(1);
const lv = (level, label, dir = '') => ({ level, label, dir });
const rng = (v, lo, hi) => v < lo ? lv('low', 'Bajo', '↓') : v > hi ? lv('warn', 'Alto', '↑') : lv('ok', 'Normal', '✓');
const getIn = (o, path) => path.split('.').reduce((x, k) => x == null ? x : x[k], o);
const setIn = (o, path, val) => {
  const ks = path.split('.');
  const rec = (obj, i) => {
    const k = ks[i];
    const base = Array.isArray(obj) ? [...obj] : { ...(obj && typeof obj === 'object' ? obj : {}) };
    base[k] = i === ks.length - 1 ? val : rec(obj ? obj[k] : undefined, i + 1);
    return base;
  };
  return rec(o, 0);
};
const merge = (a, b) => {
  if (b === undefined) return a;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) return b;
  const o = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
  for (const k in b) o[k] = merge(o[k], b[k]);
  return o;
};
const round05 = x => Math.round(x * 2) / 2;

const PERIODOS = [
  { k: '1s', l: '1 semana', sig: 1, sev: 2 },
  { k: '1m', l: '1 mes', sig: 5, sev: 5 },
  { k: '3m', l: '3 meses', sig: 7.5, sev: 7.5 },
  { k: '6m', l: '6 meses', sig: 10, sev: 10 },
  { k: '6m+', l: 'Más de 6 meses', sig: 10, sev: 10 }
];

const BIO_CATS = [
  { id: 'glucemico', label: 'Perfil glucémico' },
  { id: 'renal', label: 'Función renal y ácido úrico' },
  { id: 'hepatico', label: 'Perfil hepático y biliar' },
  { id: 'enzimas', label: 'Enzimas pancreáticas y musculares' },
  { id: 'electrolitos', label: 'Electrolitos y minerales' },
  { id: 'lipidico', label: 'Perfil lipídico' },
  { id: 'proteico', label: 'Proteínas e inflamación' },
];

const BIO = [
  // Perfil glucémico
  { k: 'glucosa', cat: 'glucemico', n: 'Glucosa en ayunas', s: 'glucosa en ayunas', u: 'mg/dL', ref: () => '70 – 99', f: v => v < 54 ? lv('crit', 'Hipoglucemia clínicamente significativa (Nivel 2)', '↓') : v < 70 ? lv('low', 'Baja (hipoglucemia)', '↓') : v < 100 ? lv('ok', 'Normal', '✓') : v < 126 ? lv('warn', 'Elevada (prediabetes)', '↑') : lv('crit', 'Alta (rango diabético)', '↑') },
  { k: 'glucosaAzar', cat: 'glucemico', n: 'Glucosa general sin ayunas', s: 'glucosa sin ayunas', u: 'mg/dL', ref: () => '70 – 139', f: v => v < 54 ? lv('crit', 'Hipoglucemia clínicamente significativa (Nivel 2)', '↓') : v < 70 ? lv('low', 'Baja (hipoglucemia)', '↓') : v < 140 ? lv('ok', 'Normal', '✓') : v < 200 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (rango diabético)', '↑') },
  { k: 'hba1c', cat: 'glucemico', n: 'Hemoglobina glucosilada (HbA1c)', s: 'HbA1c', u: '%', ref: () => '< 5.7', f: v => v < 5.7 ? lv('ok', 'Normal', '✓') : v < 6.5 ? lv('warn', 'Prediabetes', '↑') : v < 7 ? lv('warn', 'Rango diabético', '↑') : lv('crit', 'Sobre la meta (≥ 7 %)', '↑') },

  // Función renal y ácido úrico
  { k: 'creatinina', cat: 'renal', n: 'Creatinina sérica', s: 'creatinina', u: 'mg/dL', ref: s => s === 'M' ? '0.7 – 1.3' : s === 'F' ? '0.6 – 1.1' : '0.6 – 1.3', f: (v, s) => s === 'M' ? rng(v, 0.7, 1.3) : s === 'F' ? rng(v, 0.6, 1.1) : rng(v, 0.6, 1.3) },
  { k: 'bun', cat: 'renal', n: 'Nitrógeno ureico (BUN)', s: 'BUN', u: 'mg/dL', ref: () => '7 – 20', f: v => rng(v, 7, 20) },
  { k: 'urea', cat: 'renal', n: 'Urea', s: 'urea', u: 'mg/dL', ref: () => '15 – 45', f: v => rng(v, 15, 45) },
  { k: 'acidoUrico', cat: 'renal', n: 'Ácido úrico', s: 'ácido úrico', u: 'mg/dL', ref: s => s === 'M' ? '3.4 – 7.0' : s === 'F' ? '2.4 – 6.0' : '2.4 – 7.0', f: (v, s) => { const lo = s === 'M' ? 3.4 : 2.4; const hi = s === 'F' ? 6.0 : 7.0; return v < lo ? lv('low', 'Bajo', '↓') : v <= hi ? lv('ok', 'Normal', '✓') : v <= 9.0 ? lv('warn', 'Hiperuricemia', '↑') : lv('crit', 'Hiperuricemia severa', '↑'); } },

  // Perfil hepático y biliar
  { k: 'bilirrubinaTotal', cat: 'hepatico', n: 'Bilirrubina total', s: 'bilirrubina total', u: 'mg/dL', ref: () => '0.1 – 1.2', f: v => v <= 1.2 ? lv('ok', 'Normal', '✓') : v <= 2.5 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (hiperbilirrubinemia)', '↑') },
  { k: 'bilirrubinaDirecta', cat: 'hepatico', n: 'Bilirrubina directa', s: 'bilirrubina directa', u: 'mg/dL', ref: () => '0.0 – 0.3', f: v => v <= 0.3 ? lv('ok', 'Normal', '✓') : v <= 1.0 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (colestasis / hepatopatía)', '↑') },
  { k: 'tgo', cat: 'hepatico', n: 'Transaminasa glutámico oxalacética (TGO / AST)', s: 'TGO (AST)', u: 'U/L', ref: s => s === 'M' ? '≤ 40' : s === 'F' ? '≤ 32' : '≤ 40 (H) / ≤ 32 (M)', f: (v, s) => { const hi = s === 'F' ? 32 : 40; return v <= hi ? lv('ok', 'Normal', '✓') : v <= hi * 3 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (> 3× LSN)', '↑'); } },
  { k: 'tgp', cat: 'hepatico', n: 'Transaminasa glutámico pirúvica (TGP / ALT)', s: 'TGP (ALT)', u: 'U/L', ref: s => s === 'M' ? '≤ 41' : s === 'F' ? '≤ 33' : '≤ 41 (H) / ≤ 33 (M)', f: (v, s) => { const hi = s === 'F' ? 33 : 41; return v <= hi ? lv('ok', 'Normal', '✓') : v <= hi * 3 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (> 3× LSN)', '↑'); } },
  { k: 'fosfatasaAlcalina', cat: 'hepatico', n: 'Fosfatasa alcalina (FA)', s: 'fosfatasa alcalina', u: 'U/L', ref: s => s === 'M' ? '40 – 129' : s === 'F' ? '35 – 104' : '35 – 129', f: (v, s) => { const lo = s === 'M' ? 40 : 35; const hi = s === 'F' ? 104 : 129; return v < lo ? lv('low', 'Baja', '↓') : v <= hi ? lv('ok', 'Normal', '✓') : v <= hi * 2 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (colestasis / ósea)', '↑'); } },
  { k: 'ggt', cat: 'hepatico', n: 'Gamma glutamil transferasa (GGT)', s: 'GGT', u: 'U/L', ref: s => s === 'M' ? '10 – 61' : s === 'F' ? '6 – 42' : '6 – 61', f: (v, s) => { const hi = s === 'F' ? 42 : 61; return v <= hi ? lv('ok', 'Normal', '✓') : v <= hi * 3 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (> 3× LSN)', '↑'); } },

  // Enzimas pancreáticas y musculares
  { k: 'amilasa', cat: 'enzimas', n: 'Amilasa en suero', s: 'amilasa sérica', u: 'U/L', ref: () => '28 – 100', f: v => v < 28 ? lv('low', 'Baja', '↓') : v <= 100 ? lv('ok', 'Normal', '✓') : v < 300 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (≥ 3× LSN · alerta pancreatitis)', '↑') },
  { k: 'lipasa', cat: 'enzimas', n: 'Lipasa sérica', s: 'lipasa sérica', u: 'U/L', ref: () => '13 – 60', f: v => v < 13 ? lv('low', 'Baja', '↓') : v <= 60 ? lv('ok', 'Normal', '✓') : v < 180 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Alta (≥ 3× LSN · alerta pancreatitis)', '↑') },
  { k: 'cpk', cat: 'enzimas', n: 'Creatinfosfokinasa (CPK)', s: 'CPK', u: 'U/L', ref: s => s === 'M' ? '39 – 308' : s === 'F' ? '26 – 192' : '26 – 308', f: (v, s) => { const lo = s === 'M' ? 39 : 26; const hi = s === 'F' ? 192 : 308; return v < lo ? lv('low', 'Baja', '↓') : v <= hi ? lv('ok', 'Normal', '✓') : v <= hi * 5 ? lv('warn', 'Elevada', '↑') : lv('crit', 'Muy alta (daño muscular)', '↑'); } },

  // Electrolitos y minerales
  { k: 'sodio', cat: 'electrolitos', n: 'Sodio', s: 'sodio', u: 'mEq/L', ref: () => '135 – 145', f: v => rng(v, 135, 145) },
  { k: 'potasio', cat: 'electrolitos', n: 'Potasio', s: 'potasio', u: 'mEq/L', ref: () => '3.5 – 5.0', f: v => rng(v, 3.5, 5.0) },
  { k: 'cloro', cat: 'electrolitos', n: 'Cloro', s: 'cloro', u: 'mEq/L', ref: () => '98 – 107', f: v => v < 98 ? lv('low', 'Hipocloremia', '↓') : v > 107 ? lv('warn', 'Hipercloremia', '↑') : lv('ok', 'Normal', '✓') },
  { k: 'calcio', cat: 'electrolitos', n: 'Calcio sérico', s: 'calcio', u: 'mg/dL', ref: () => '8.5 – 10.2', f: v => v < 8.5 ? lv('warn', 'Hipocalcemia', '↓') : v > 10.2 ? lv('warn', 'Hipercalcemia', '↑') : lv('ok', 'Normal', '✓') },
  { k: 'fosforo', cat: 'electrolitos', n: 'Fósforo sérico', s: 'fósforo', u: 'mg/dL', ref: () => '2.5 – 4.5', f: v => v < 2.5 ? lv('crit', 'Hipofosfatemia (alerta realimentación)', '↓') : v > 4.5 ? lv('warn', 'Hiperfosfatemia', '↑') : lv('ok', 'Normal', '✓') },
  { k: 'magnesio', cat: 'electrolitos', n: 'Magnesio sérico', s: 'magnesio', u: 'mg/dL', ref: () => '1.7 – 2.4', f: v => v < 1.7 ? lv('warn', 'Hipomagnesemia', '↓') : v > 2.4 ? lv('warn', 'Hipermagnesemia', '↑') : lv('ok', 'Normal', '✓') },

  // Perfil lipídico
  { k: 'colesterol', cat: 'lipidico', n: 'Colesterol total', s: 'colesterol total', u: 'mg/dL', ref: () => '< 200', f: v => v < 200 ? lv('ok', 'Deseable', '✓') : v < 240 ? lv('warn', 'Limítrofe', '↑') : lv('crit', 'Alto', '↑') },
  { k: 'ldl', cat: 'lipidico', n: 'Colesterol LDL', s: 'LDL', u: 'mg/dL', ref: () => '< 100', f: v => v < 100 ? lv('ok', 'Óptimo', '✓') : v < 130 ? lv('ok', 'Cercano al óptimo', '✓') : v < 160 ? lv('warn', 'Limítrofe alto', '↑') : v < 190 ? lv('crit', 'Alto', '↑') : lv('crit', 'Muy alto', '↑') },
  { k: 'hdl', cat: 'lipidico', n: 'Colesterol HDL', s: 'HDL', u: 'mg/dL', ref: s => s === 'M' ? '≥ 40' : s === 'F' ? '≥ 50' : '≥ 40 (H) / ≥ 50 (M)', f: (v, s) => { const lo = s === 'F' ? 50 : 40; return v < lo ? lv('warn', 'Bajo', '↓') : v >= 60 ? lv('ok', 'Alto (protector)', '✓') : lv('ok', 'Aceptable', '✓'); } },
  { k: 'tg', cat: 'lipidico', n: 'Triglicéridos', s: 'triglicéridos', u: 'mg/dL', ref: () => '< 150', f: v => v < 150 ? lv('ok', 'Normal', '✓') : v < 200 ? lv('warn', 'Limítrofe', '↑') : v < 500 ? lv('crit', 'Alto', '↑') : lv('crit', 'Muy alto', '↑') },

  // Proteínas e inflamación
  { k: 'albumina', cat: 'proteico', n: 'Albúmina sérica', s: 'albúmina', u: 'g/dL', ref: () => '3.5 – 5.0', f: v => v > 5 ? lv('warn', 'Alta', '↑') : v >= 3.5 ? lv('ok', 'Normal', '✓') : v >= 2.8 ? lv('warn', 'Hipoalbuminemia leve', '↓') : v >= 2.1 ? lv('crit', 'Hipoalbuminemia moderada', '↓') : lv('crit', 'Hipoalbuminemia grave', '↓') },
  { k: 'pcr', cat: 'proteico', n: 'Proteína C Reactiva (PCR)', s: 'PCR', u: 'mg/L', ref: () => '< 5.0', f: v => v > 10 ? lv('crit', 'Inflamación aguda / severa', '↑') : v > 5 ? lv('warn', 'Elevada (inflamación leve)', '↑') : lv('ok', 'Normal', '✓') },
];

const SINT = [['nauseas', 'Náuseas'], ['vomito', 'Vómito'], ['diarrea', 'Diarrea'], ['estrenimiento', 'Estreñimiento'], ['disfagia', 'Disfagia'], ['odinofagia', 'Odinofagia'], ['dolor', 'Dolor abdominal'], ['distension', 'Distensión / flatulencia'], ['pirosis', 'Pirosis / reflujo'], ['hiporexia', 'Anorexia / hiporexia'], ['saciedad', 'Saciedad temprana'], ['disgeusia', 'Disgeusia (alteración del gusto)'], ['mucositis', 'Mucositis / lesiones orales'], ['masticacion', 'Dificultad para masticar']];
const PATOL = [['dm2', 'Diabetes mellitus tipo 2'], ['dm1', 'Diabetes mellitus tipo 1'], ['hta', 'Hipertensión arterial'], ['dislipidemia', 'Dislipidemia'], ['obesidad', 'Obesidad'], ['erc', 'Enfermedad renal crónica'], ['hepato', 'Hepatopatía'], ['icc', 'Insuficiencia cardíaca'], ['epoc', 'EPOC'], ['cancer', 'Cáncer'], ['gastro', 'Gastritis / enfermedad ácido-péptica'], ['celiaca', 'Celiaquía / intolerancias'], ['tiroides', 'Enfermedad tiroidea'], ['vih', 'VIH / inmunosupresión'], ['ecv', 'Enfermedad cardiovascular']];
const SEV = [['normal', 'Sin pérdida'], ['leve', 'Leve'], ['moderada', 'Moderada'], ['severa', 'Severa']];
const EDEMA = [['no', 'Ausente'], ['+', '+ (leve)'], ['++', '++ (moderado)'], ['+++', '+++ (severo)'], ['++++', '++++ (anasarca)']];
const FREC = [['d', 'Diario'], ['w46', '4–6 veces/sem'], ['w13', '1–3 veces/sem'], ['r', 'Rara vez / nunca']];
const GRUPOS_FREC = [['cer', 'Cereales y tubérculos'], ['ver', 'Verduras'], ['fru', 'Frutas'], ['lac', 'Lácteos'], ['car', 'Carnes, pescado y huevo'], ['leg', 'Leguminosas'], ['gra', 'Grasas y frituras'], ['azu', 'Azúcares y bebidas azucaradas'], ['ult', 'Ultraprocesados y comida rápida']];
const INGESTA = [['', 'Sin dato'], ['>75', 'Mayor al 75 % de lo requerido'], ['50-75', 'Entre 50 y 75 %'], ['<50', 'Menor al 50 %']];

const FORMULAS = [
  { k: 'mifflin', n: 'Mifflin-St Jeor', d: 'Estima el gasto en reposo en adultos; muy usada en población general y con sobrepeso.' },
  { k: 'riss', n: 'RIISS MINSAL (Dietas Hospitalarias El Salvador)', d: 'Norma Oficial RIISS 2014: Adjudica calorías y proteínas según edad, sexo y patología (Anexos 1A y 1B), y calcula automáticamente carbohidratos y lípidos.', isRiiss: true },
  { k: 'hb', n: 'Harris-Benedict (1919)', d: 'Ecuación clásica de gasto energético basal; tiende a sobreestimar el gasto en sobrepeso y obesidad. Priorizar Mifflin-St Jeor (1990) como primera línea en adultos.' },
  { k: 'hbrev', n: 'Harris-Benedict revisada (Roza-Shizgal)', d: 'Actualización de 1984 de la ecuación original.' },
  { k: 'who', n: 'FAO/OMS/UNU (Schofield)', d: 'Usa solo peso, sexo y grupo de edad (18–30, 30–60, más de 60 años).' },
  { k: 'who_ped', n: 'FAO/OMS Pediátrico / Schofield (0–18 años)', d: 'Ecuación estándar internacional por peso y sexo para lactantes, niños y adolescentes.' },
  { k: 'embarazo_iom', n: 'Gestación: IOM / FAO-OMS (+ Trimestre)', d: 'Calcula GEB basal materno y adiciona automáticamente el gasto del trimestre (+0 T1, +340 T2, +452 T3).' },
  { k: 'cunning', n: 'Cunningham (masa libre de grasa)', d: 'Requiere porcentaje de grasa; se calcula con los 4 pliegues (Durnin-Womersley).' },
  { k: 'kdoqi', n: 'KDOQI: enfermedad renal crónica (kcal/kg)', d: 'KDOQI 2020 sugiere 25–35 kcal/kg/día según edad, actividad y estado nutricional. No usa factores de actividad ni estrés.', kg: true, def: '30' },
  { k: 'espen', n: 'ESPEN: paciente enfermo (kcal/kg)', d: 'Referencia de 25–30 kcal/kg/día para pacientes hospitalizados o polimórbidos. No usa factores de actividad ni estrés.', kg: true, def: '27' },
  { k: 'kg', n: 'kcal/kg personalizado', d: 'Defina libremente las kcal por kilo de peso de cálculo.', kg: true, def: '25' },
];
const ACT = [['res', 'Sin factor de actividad', 1.0], ['sed', 'Sedentario', 1.2], ['lig', 'Ligera (1–3 días/sem)', 1.375], ['mod', 'Moderada (3–5 días/sem)', 1.55], ['int', 'Intensa (6–7 días/sem)', 1.725], ['muy', 'Muy intensa o trabajo físico', 1.9], ['custom', 'Personalizado', null]];
const EST = [['none', 'Sin estrés metabólico', 1.0], ['cirm', 'Cirugía menor o electiva', 1.1], ['canc', 'Cáncer o inflamación crónica', 1.2], ['frac', 'Fractura o trauma menor', 1.25], ['sepsis', 'Infección grave o sepsis', 1.3], ['trau', 'Politrauma o TCE', 1.4], ['quem', 'Quemaduras moderadas', 1.5], ['custom', 'Personalizado', null]];
const PRESETS = [
  { n: 'RIISS 2014 (15/57/28)', p: 15, c: 57, l: 28 },
  { n: 'Balanceada 15/55/30', p: 15, c: 55, l: 30 },
  { n: 'Hiperproteica 25/45/30', p: 25, c: 45, l: 30 },
  { n: 'Control glucémico 20/45/35', p: 20, c: 45, l: 35 }
];

const GRUPOS = EXCHANGE_GROUPS.map(g => ({
  k: g.k,
  n: g.n,
  p: g.p,
  c: g.cho,
  l: g.l,
  kcal: g.kcal
}));
const PROBLEMAS = [
  ['Ingesta', ['Ingesta deficiente de energía', 'Ingesta excesiva de energía', 'Ingesta oral inadecuada', 'Ingesta inadecuada de líquidos', 'Ingesta inadecuada de proteína', 'Ingesta excesiva de proteína', 'Ingesta excesiva de carbohidratos', 'Ingesta excesiva de grasa', 'Ingesta inadecuada de fibra', 'Ingesta excesiva de sodio', 'Ingesta excesiva de alcohol', 'Aumento de las necesidades de energía o nutrientes']],
  ['Clínico', ['Dificultad para deglutir', 'Dificultad para masticar', 'Alteración de la función gastrointestinal', 'Alteración de valores de laboratorio relacionados con la nutrición', 'Interacción alimento-medicamento', 'Bajo peso', 'Pérdida de peso involuntaria', 'Sobrepeso', 'Obesidad', 'Ganancia de peso involuntaria', 'Desnutrición', 'Ganancia de peso gestacional insuficiente', 'Ganancia de peso gestacional excesiva', 'Retardo en el crecimiento (pediatría)', 'Desnutrición infantil (baja longitud/peso)', 'Utilización alterada de nutrientes']],
  ['Conductual y ambiental', ['Conocimientos deficientes relacionados con la alimentación y la nutrición', 'Creencias y actitudes alimentarias inadecuadas', 'Poca disposición para el cambio en la dieta o el estilo de vida', 'Selección inadecuada de alimentos', 'Actividad física insuficiente', 'Acceso limitado a alimentos o agua']],
];
const OTRO = '__otro__';
const ETIO_SUG = [
  'ingesta oral limitada por náuseas, disgeusia y saciedad temprana',
  'consumo frecuente de bebidas azucaradas y alimentos ricos en grasa, con baja actividad física',
  'desequilibrio entre la ingesta y el gasto energético',
  'conocimientos insuficientes sobre alimentación saludable',
  'incremento de las necesidades por estado catabólico',
  'aumento de los requerimientos nutricionales por estado de gestación',
  'ingesta energética y proteica insuficiente para el crecimiento ponderal infantil',
  'restricciones dietéticas impuestas por la enfermedad',
  'acceso limitado a alimentos',
  'actividad física insuficiente'
];
const REC_SUG = ['Fraccionar la alimentación en 5 tiempos de comida al día.', 'Preferir cereales integrales y tubérculos cocidos en porciones medidas.', 'Sustituir las bebidas azucaradas por agua natural.', 'Aumentar el consumo de verduras y frutas enteras.', 'Limitar el sodio a menos de 2,000 mg al día y no agregar sal en la mesa.', 'Preferir preparaciones al horno, asadas o hervidas en lugar de fritas.', 'Acompañar cada tiempo principal con una fuente de proteína de alto valor biológico.', 'Realizar al menos 150 minutos de actividad física moderada por semana, según tolerancia.', 'Registrar peso y glucosa capilar y llevar el registro a la siguiente consulta.'];

const DW = {
  M: [[17, 19, 1.1620, 0.0630], [20, 29, 1.1631, 0.0632], [30, 39, 1.1422, 0.0544], [40, 49, 1.1620, 0.0700], [50, 200, 1.1715, 0.0779]],
  F: [[17, 19, 1.1549, 0.0678], [20, 29, 1.1599, 0.0717], [30, 39, 1.1423, 0.0632], [40, 49, 1.1333, 0.0612], [50, 200, 1.1339, 0.0645]]
};

function clasifIMC(imc, edad) {
  if (imc == null) return null;
  if (edad != null && edad >= 60) {
    if (imc < 23) return lv('warn', 'Desnutrición', '↓');
    if (imc < 28) return lv('ok', 'Normopeso', '✓');
    if (imc < 32) return lv('warn', 'Sobrepeso', '↑');
    return lv('crit', 'Obesidad', '↑');
  }
  const t = [
    [16, 'Desnutrición severa', 'crit', '↓'],
    [17, 'Desnutrición', 'crit', '↓'],
    [18.5, 'Desnutrición', 'warn', '↓'],
    [25, 'Normopeso', 'ok', '✓'],
    [30, 'Sobrepeso', 'warn', '↑'],
    [35, 'Obesidad', 'warn', '↑'],
    [40, 'Obesidad', 'crit', '↑'],
    [Infinity, 'Obesidad', 'crit', '↑']
  ];
  const r = t.find(x => imc < x[0]);
  return lv(r[2], r[1], r[3]);
}
const gv = (p, g) => {
  const o = (p.plan.vals && p.plan.vals[g.k]) || {};
  const pick = f => {
    const n = num(o[f]);
    return n == null ? g[f] : n;
  };
  const P = pick('p'), C = pick('c'), L = pick('l');
  const hasCustom = (o.p !== undefined && o.p !== '') || (o.c !== undefined && o.c !== '') || (o.l !== undefined && o.l !== '');
  const kcal = hasCustom ? (4 * P + 4 * C + 9 * L) : (g.kcal ?? (4 * P + 4 * C + 9 * L));
  return { P, C, L, kcal };
};

function planTotals(p) {
  const eqs = p.plan.eq || {};
  const rows = GRUPOS.map(g => {
    const v = gv(p, g);
    const eq = MEALS.map((m, i) => num((eqs[g.k] || [])[i]) || 0);
    const tot = eq.reduce((a, b) => a + b, 0);
    return { g, v, eq, tot, kcal: tot * v.kcal, P: tot * v.P, C: tot * v.C, L: tot * v.L };
  });
  const meal = MEALS.map((m, i) => {
    const s = { kcal: 0, P: 0, C: 0, L: 0 };
    rows.forEach(r => {
      s.kcal += r.eq[i] * r.v.kcal;
      s.P += r.eq[i] * r.v.P;
      s.C += r.eq[i] * r.v.C;
      s.L += r.eq[i] * r.v.L;
    });
    return s;
  });
  const tot = { kcal: 0, P: 0, C: 0, L: 0, eq: 0 };
  rows.forEach(r => {
    tot.kcal += r.kcal;
    tot.P += r.P;
    tot.C += r.C;
    tot.L += r.L;
    tot.eq += r.tot;
  });
  return { rows, meal, tot };
}

function calc(p) {
  const g = p.gen, a = p.antro, r = p.req, d = p.dieta, cl = p.clin;
  const edad = num(g.edad), sexo = g.sexo || '';
  const peso = num(a.peso), talla = num(a.talla), hab = num(a.habitual);
  const o = { edad, sexo, peso, talla, hab };
  const h = talla > 0 ? talla / 100 : null;
  o.imc = peso > 0 && h ? peso / (h * h) : null;

  // Detección de condición fisiológica: Gestación, Pediatría o Adulto
  const semGest = num(g.semGestacional);
  const pesoPregest = num(g.pesoPregestacional);
  const edadMeses = num(g.edadMeses);

  // Determinación del modelo: automático y estricto según edad/gestación
  const effAgeGlobal = getPatientEffectiveAge(edad, edadMeses);
  let modelo = g.modeloEvaluacion || 'auto';
  if (sexo === 'F' && (g.embarazada === true || g.embarazada === 'true' || (semGest != null && semGest > 0))) {
    modelo = 'embarazada';
  } else if (effAgeGlobal.totalYears != null && effAgeGlobal.totalYears < 19) {
    // Menores de 19 años -> evaluación mediante gráficas de crecimiento OMS (0 a 19 años)
    modelo = 'pediatrico';
  } else if (effAgeGlobal.totalYears != null && effAgeGlobal.totalYears >= 19) {
    // Mayores o iguales a 19 años -> evaluación mediante IMC de adulto
    modelo = 'adulto';
  } else if (modelo === 'auto') {
    modelo = 'adulto';
  }

  const isEmbarazada = modelo === 'embarazada' && sexo === 'F';
  const isPediatrico = modelo === 'pediatrico';
  const isAdulto = modelo === 'adulto';

  o.modeloEvaluacion = modelo;
  o.isEmbarazada = isEmbarazada;
  o.isPediatrico = isPediatrico;
  o.isAdulto = isAdulto;
  o.semGestacional = semGest;
  o.pesoPregestacional = pesoPregest;
  o.edadMeses = edadMeses;

  // Evaluación de estado nutricional según modelo (jamás aplicar IMC adulto a gestantes o pediátricos)
  if (isEmbarazada) {
    if (semGest != null && o.imc != null) {
      const pregEval = evaluatePregnancyStatus(semGest, o.imc, pesoPregest, h);
      o.pregnancyEval = pregEval;
      if (pregEval) {
        o.imcCl = lv(pregEval.level, `${pregEval.diagnosis} (Sem ${semGest})`, pregEval.level === 'ok' ? '✓' : '↑');
        o.imcEscala = 'Atalah / MINSAL El Salvador (Gestacional)';
      } else {
        o.imcCl = null;
        o.imcEscala = 'Atalah / MINSAL El Salvador (semanas 6–42)';
      }
    } else {
      o.imcCl = null;
      o.imcEscala = 'Atalah / MINSAL El Salvador (requiere semanas gestacionales e IMC)';
    }
  } else if (isPediatrico) {
    const effAge = getPatientEffectiveAge(edad, edadMeses);
    const pedEval = evaluatePediatricNutrition({
      ageYears: edad,
      ageMonths: edadMeses,
      sex: sexo,
      weightKg: peso,
      heightCm: talla,
      hcCm: num(a.pc)
    });
    o.pediatricEval = pedEval;
    if (pedEval && pedEval.primaryDiagnosis && !pedEval.error) {
      o.imcCl = lv(pedEval.level, pedEval.primaryDiagnosis, pedEval.level === 'ok' ? '✓' : '↓');
      o.imcEscala = effAge.isUnder2
        ? 'OMS 2006 (0–24 meses)'
        : effAge.is2to5
        ? 'OMS 2006 (2–5 años)'
        : 'OMS 2007 (5–19 años)';
    } else {
      o.imcCl = null;
      o.imcEscala = 'OMS Pediátrico (requiere edad, sexo, peso y talla)';
    }
  } else {
    o.imcCl = clasifIMC(o.imc, edad);
    o.imcEscala = edad != null && edad >= 60 ? 'OPS / Lipschitz, adulto mayor' : 'OMS, adulto';
  }
  const per = PERIODOS.find(x => x.k === a.periodo) || PERIODOS[2];
  o.per = per;
  o.cambio = peso > 0 && hab > 0 ? (hab - peso) / hab * 100 : null;
  o.cambioCl = null;
  if (o.cambio != null) {
    o.cambioCl = o.cambio > per.sev ? lv('crit', 'Pérdida severa', '↓') : o.cambio >= per.sig ? lv('warn', 'Pérdida significativa', '↓') : o.cambio > 0 ? lv('ok', 'Pérdida no significativa', '✓') : lv('ok', 'Sin pérdida', '✓');
  }
  o.rango = (h && !isPediatrico && !isEmbarazada)
    ? (edad != null && edad >= 60 ? [23.0 * h * h, 27.9 * h * h] : [18.5 * h * h, 24.9 * h * h])
    : null;
  o.rangoLabel = edad != null && edad >= 60 ? 'IMC 23.0 a 27.9 (OPS/Lipschitz ≥60 a)' : 'IMC de 18.5 a 24.9 (OMS adulto)';
  o.pi = null;
  if (talla > 0 && (sexo === 'M' || sexo === 'F')) {
    const inch = talla / 2.54;
    o.pi = sexo === 'M' ? 48 + 2.7 * (inch - 60) : 45.5 + 2.3 * (inch - 60);
  }
  o.pctPI = o.pi && peso ? peso / o.pi * 100 : null;
  o.pAj = o.pi && peso ? (peso > o.pi ? o.pi + 0.25 * (peso - o.pi) : peso) : null;
  const cint = num(a.cintura), cad = num(a.cadera);
  o.cintura = cint;
  o.cinturaCl = null;
  if (cint != null && cint > 0 && sexo) {
    const t = sexo === 'M' ? [94, 102] : [80, 88];
    o.cinturaCl = cint >= t[1] ? lv('crit', 'Riesgo muy aumentado', '↑') : cint >= t[0] ? lv('warn', 'Riesgo aumentado', '↑') : lv('ok', 'Sin riesgo', '✓');
  }
  o.icc = cint > 0 && cad > 0 ? cint / cad : null;
  o.iccCl = null;
  if (o.icc != null && sexo) {
    const lim = sexo === 'M' ? 0.90 : 0.85;
    o.iccCl = o.icc > lim ? lv('warn', 'Obesidad abdominal', '↑') : lv('ok', 'Normal', '✓');
  }

  // Antropometría muscular y Heymsfield AMBc
  const cb = num(a.cb), tri = num(a.pct);
  o.cmb = cb != null && tri != null ? cb - Math.PI * tri / 10 : null;
  o.amb = o.cmb != null ? Math.pow(Math.max(0, o.cmb), 2) / (4 * Math.PI) : null;
  o.ambc = null;
  if (o.amb != null && (sexo === 'M' || sexo === 'F')) {
    o.ambc = sexo === 'M' ? Math.max(0, o.amb - 10) : Math.max(0, o.amb - 6.5);
  }

  const pl = [a.pct, a.pbi, a.psub, a.psup].map(num);
  o.sum4 = pl.every(x => x != null) ? pl.reduce((s, x) => s + x, 0) : null;
  o.gc = null;
  if (o.sum4 > 0 && edad != null && edad >= 17 && sexo) {
    const row = DW[sexo].find(q => edad >= q[0] && edad <= q[1]);
    if (row) {
      const D = row[2] - row[3] * Math.log10(o.sum4);
      o.gc = 495 / D - 450;
    }
  }
  o.mg = o.gc != null && peso ? peso * o.gc / 100 : null;
  o.mlg = o.mg != null ? peso - o.mg : null;

  // Peso seco para pacientes con retención de líquidos / edema / ascitis / diálisis
  const dryCalcCfg = a.pesoSecoCalc;
  const dryWeightRes = dryCalcCfg?.activo
    ? calculateDryWeight({ pesoActual: a.peso, ...dryCalcCfg })
    : null;
  o.dryWeight = dryWeightRes;
  const legacyPesoSeco = num(a.pesoSeco);
  const pesoSeco = dryCalcCfg?.activo
    ? (dryWeightRes?.valid && dryWeightRes?.pesoSeco != null ? dryWeightRes.pesoSeco : null)
    : (legacyPesoSeco != null && legacyPesoSeco > 0 ? legacyPesoSeco : null);
  o.pesoSeco = pesoSeco;
  o.imcSeco = pesoSeco > 0 && h ? pesoSeco / (h * h) : null;

  // peso de cálculo
  o.wCalc = r.pesoBase === 'seco' ? (pesoSeco || peso) : r.pesoBase === 'ideal' ? o.pi : r.pesoBase === 'ajustado' ? o.pAj : peso;

  // bioquímica básica (guardia defensiva ante p.bio nulo o corrupto)
  const bio = p?.bio && typeof p.bio === 'object' && !Array.isArray(p.bio) ? p.bio : {};
  o.bio = BIO.map(b => {
    const v = num(bio[b.k]);
    return { k: b.k, cat: b.cat, n: b.n, s: b.s, u: b.u, ref: b.ref(sexo), v, flag: v == null ? null : b.f(v, sexo) };
  });

  // Hemograma completo (Biometría Hemática — formato SIS MINSAL)
  o.hemograma = evaluateHemograma(bio.hemograma, {
    legacyHemoglobina: bio.hemoglobina,
    sexo,
    edad
  });

  // TFG estimada (CKD-EPI 2021)
  const cr = num(bio.creatinina);
  o.egfr = null;
  o.egfrStage = null;
  o.egfrFlag = null;
  if (cr != null && cr > 0 && edad != null && edad >= 18 && (sexo === 'M' || sexo === 'F')) {
    const isFem = sexo === 'F';
    const kappa = isFem ? 0.7 : 0.9;
    const alpha = isFem ? -0.241 : -0.302;
    const crK = cr / kappa;
    const minCr = Math.min(crK, 1);
    const maxCr = Math.max(crK, 1);
    const egfrVal = 142 * Math.pow(minCr, alpha) * Math.pow(maxCr, -1.200) * Math.pow(0.9938, edad) * (isFem ? 1.012 : 1.0);
    o.egfr = egfrVal;

    if (egfrVal >= 90) {
      o.egfrStage = 'Estadio G1 (Normal / Alto)';
      o.egfrFlag = lv('ok', '≥ 90 mL/min (G1 · Normal)', '✓');
    } else if (egfrVal >= 60) {
      o.egfrStage = 'Estadio G2 (Levemente disminuida)';
      o.egfrFlag = lv('ok', '60–89 mL/min (G2 · Leve)', '✓');
    } else if (egfrVal >= 45) {
      o.egfrStage = 'Estadio G3a (Disminución leve-moderada)';
      o.egfrFlag = lv('warn', '45–59 mL/min (G3a)', '↓');
    } else if (egfrVal >= 30) {
      o.egfrStage = 'Estadio G3b (Disminución moderada-grave)';
      o.egfrFlag = lv('warn', '30–44 mL/min (G3b)', '↓');
    } else if (egfrVal >= 15) {
      o.egfrStage = 'Estadio G4 (Disminución grave)';
      o.egfrFlag = lv('crit', '15–29 mL/min (G4 · Grave)', '↓');
    } else {
      o.egfrStage = 'Estadio G5 (Falla renal terminal)';
      o.egfrFlag = lv('crit', '< 15 mL/min (G5 · Falla)', '↓');
    }
  }

  // Calcio Corregido por Albúmina
  const ca = num(bio.calcio);
  const alb = num(bio.albumina);
  o.caCorregido = null;
  o.caCorregidoFlag = null;
  if (ca != null) {
    if (alb != null && alb < 4.0) {
      o.caCorregido = ca + 0.8 * (4.0 - alb);
    } else {
      o.caCorregido = ca;
    }
    o.caCorregidoFlag = o.caCorregido < 8.5 ? lv('warn', 'Hipocalcemia corregida', '↓') : o.caCorregido > 10.2 ? lv('warn', 'Hipercalcemia corregida', '↑') : lv('ok', 'Normal', '✓');
  }

  // Siempre calcular la referencia normativa RIISS 2014 / INCAP 2012 (para uso directo o comparativo)
  const riissRes = calculateRiissEnergyAndMacros(p, o, { baseMode: r.rissBaseMode });
  o.riissCalc = riissRes;

  // Gasto energético
  const F = r.formula, W = o.wCalc, A = edad, M = sexo === 'M';
  o.kgMode = !!(FORMULAS.find(x => x.k === F) || {}).kg;
  let geb = null;
  let pregTrimAdd = 0;
  if (F === 'riss') {
    geb = riissRes.vct;
  } else if (F === 'embarazo_iom' && W && talla && A != null) {
    // GEB basal materno (Mifflin mujer); adición IOM (0 / +340 / +452) se suma al GET, NO se multiplica por FA × FE
    geb = 10 * W + 6.25 * talla - 5 * A - 161;
    const sem = semGest || 20;
    pregTrimAdd = sem < 14 ? 0 : sem < 28 ? 340 : 452;
  } else if (F === 'who_ped' && W && (sexo === 'M' || sexo === 'F')) {
    const effPed = getPatientEffectiveAge(A, edadMeses);
    const mAge = effPed.totalYears != null ? effPed.totalYears : 5;
    if (M) {
      geb = mAge < 3 ? 59.512 * W - 30.4 : mAge < 10 ? 22.706 * W + 504.3 : 17.686 * W + 658.2;
    } else {
      geb = mAge < 3 ? 58.317 * W - 31.1 : mAge < 10 ? 20.315 * W + 485.9 : 13.384 * W + 692.6;
    }
    geb = Math.max(geb, 200);
  } else if (F === 'mifflin' && W && talla && A != null && sexo) geb = 10 * W + 6.25 * talla - 5 * A + (M ? 5 : -161);
  else if (F === 'hb' && W && talla && A != null && sexo) geb = M ? 66.5 + 13.75 * W + 5.003 * talla - 6.775 * A : 655.1 + 9.563 * W + 1.850 * talla - 4.676 * A;
  else if (F === 'hbrev' && W && talla && A != null && sexo) geb = M ? 88.362 + 13.397 * W + 4.799 * talla - 5.677 * A : 447.593 + 9.247 * W + 3.098 * talla - 4.330 * A;
  else if (F === 'who' && W && A != null && sexo) { geb = A < 30 ? (M ? 15.057 * W + 692.2 : 14.818 * W + 486.6) : A <= 60 ? (M ? 11.472 * W + 873.1 : 8.126 * W + 845.6) : (M ? 11.711 * W + 587.7 : 9.082 * W + 658.5); }
  else if (F === 'cunning' && peso && o.gc != null) geb = 500 + 22 * peso * (1 - o.gc / 100);
  else if (o.kgMode) { const k = num(r.kcalkg); if (W && k) geb = k * W; }
  o.geb = geb;
  o.pregTrimAdd = pregTrimAdd;
  o.af = num(r.actVal) ?? 1;
  o.fe = num(r.estVal) ?? 1;

  // Factor Térmico de los Alimentos (ETA / TEF: 0 % por defecto para evitar duplicación sobre GEB × FA × FE)
  const etaPct = r.etaPct !== undefined && r.etaPct !== '' ? (num(r.etaPct) ?? 0) : 0;
  o.etaPct = etaPct;
  o.etaKcal = geb == null || o.kgMode || F === 'riss' ? 0 : Math.round(geb * (etaPct / 100));

  o.get = geb == null ? null : (o.kgMode || F === 'riss') ? geb : Math.round(geb * o.af * o.fe + o.etaKcal + pregTrimAdd);
  o.ajuste = num(r.ajuste) || 0;
  o.vct = o.get == null ? null : o.get + o.ajuste;
  o.kcalkg = o.vct && W ? o.vct / W : null;

  // Macronutrientes
  o.macros = null;
  if (o.vct && W) {
    const m = {};
    if (r.modo === 'pct') {
      const q = { p: num(r.pct.p) || 0, c: num(r.pct.c) || 0, l: num(r.pct.l) || 0 };
      m.p = { pct: q.p, kcal: o.vct * q.p / 100 };
      m.c = { pct: q.c, kcal: o.vct * q.c / 100 };
      m.l = { pct: q.l, kcal: o.vct * q.l / 100 };
    } else {
      const q = { p: num(r.gkg.p) || 0, c: num(r.gkg.c) || 0, l: num(r.gkg.l) || 0 };
      m.p = { kcal: q.p * W * 4 };
      m.c = { kcal: q.c * W * 4 };
      m.l = { kcal: q.l * W * 9 };
      ['p', 'c', 'l'].forEach(k => { m[k].pct = m[k].kcal / o.vct * 100; });
    }
    m.p.g = m.p.kcal / 4;
    m.c.g = m.c.kcal / 4;
    m.l.g = m.l.kcal / 9;
    ['p', 'c', 'l'].forEach(k => { m[k].gkg = m[k].g / W; });
    m.totalKcal = m.p.kcal + m.c.kcal + m.l.kcal;
    m.totalPct = m.p.pct + m.c.pct + m.l.pct;
    m.diff = m.totalKcal - o.vct;
    m.okTotal = Math.abs(m.diff) <= Math.max(25, o.vct * 0.01);
    o.macros = m;
  }
  o.fibra = o.vct ? o.vct / 1000 * 14 : null;
  const liq = num(r.liq);
  let baseLiq = liq && peso ? liq * peso : null;
  if (isEmbarazada && baseLiq != null) {
    baseLiq += 300; // Adición hídrica gestacional recomendada (IOM / MINSAL)
  }
  o.liquidos = baseLiq;

  // Dieta
  const ke = num(d.kcalEst), pe = num(d.protEst);
  o.adecKcal = ke != null && o.vct ? ke / o.vct * 100 : null;
  o.adecProt = pe != null && o.macros ? pe / o.macros.p.g * 100 : null;

  // Tamizaje (criterios ASPEN/AND)
  const crit = [];
  let datos = 0;
  if (d.ingesta) { datos++; if (d.ingesta !== '>75') crit.push('Ingesta energética insuficiente'); }
  if (o.cambio != null) { datos++; if (o.cambio >= per.sig) crit.push('Pérdida de peso significativa'); }
  datos++;
  if (cl.grasa && cl.grasa !== 'normal') crit.push('Pérdida de grasa subcutánea');
  if (cl.musculo && cl.musculo !== 'normal') crit.push('Pérdida de masa muscular');
  if ((cl.edema && cl.edema !== 'no') || cl.ascitis === 'si') crit.push('Acumulación de líquidos');
  if (cl.fuerza) { datos++; if (cl.fuerza === 'disminuida') crit.push('Fuerza de prensión disminuida'); }

  const extra = [];
  const isLowImcByCutoff =
    o.imc != null && (
      (o.imcCl && /bajo peso|desnutrici[oó]n/i.test(o.imcCl.label)) ||
      (!isPediatrico && !isEmbarazada && (edad != null && edad >= 60 ? o.imc < 23.0 : o.imc < 18.5))
    );
  if (isLowImcByCutoff) {
    extra.push(
      !isPediatrico && !isEmbarazada && edad != null && edad >= 60
        ? 'IMC en rango de desnutrición (OPS ≥ 60 a: < 23.0 kg/m²)'
        : 'IMC en rango de desnutrición'
    );
  }
  if (alb != null && alb < 3.5) extra.push('Albúmina baja (marcador de inflamación sistémica)');

  o.tamizaje = {
    crit,
    n: crit.length,
    extra,
    msg: crit.length >= 2 ? 'Cumple 2 o más de las 6 características: compatible con desnutrición (criterios ASPEN/AND). Confirme con el juicio clínico.' : crit.length === 1 ? 'Cumple 1 característica. Vigile la evolución y reevalúe.' : 'Sin características de desnutrición con los datos ingresados.',
    level: crit.length >= 2 ? 'crit' : crit.length === 1 ? 'warn' : 'ok'
  };

  // Cribado Nutricional NRS-2002 (Kondrup et al. / ESPEN)
  o.nrs2002 = calculateNRS2002({
    initial: cl.nrs2002 || {},
    nutritionalScore: cl.nrs2002?.nutritionalScore ?? 0,
    diseaseScore: cl.nrs2002?.diseaseScore ?? 0,
    ageYears: edad
  });

  // Diagnóstico y Gravedad de la Desnutrición GLIM (Cederholm et al., 2019)
  o.glim = calculateGLIM({
    phenotypic: cl.glim || {},
    etiologic: cl.glim || {}
  });

  // Cribado y Evaluación Nutricional MNA (Adulto Mayor ≥ 65 años - Nestlé / ESPEN)
  o.mna = calculateMNA(cl.mna || {}, edad);

  // Alerta de Síndrome de Realimentación (Criterios NICE / ASPEN)
  const pFos = num(bio.fosforo);
  const pK = num(bio.potasio);
  const pMg = num(bio.magnesio);
  const refeedingReasons = [];
  let majorCriteria = 0;
  let minorCriteria = 0;

  if (!isPediatrico) {
    if (o.imc != null && o.imc < 16) { majorCriteria++; refeedingReasons.push(`IMC extremadamente bajo (${f1(o.imc)} kg/m² < 16)`); }
    else if (o.imc != null && o.imc < 18.5) { minorCriteria++; refeedingReasons.push(`IMC en bajo peso (${f1(o.imc)} kg/m² < 18.5)`); }
  } else if (o.pediatricEval && !o.pediatricEval.error && o.pediatricEval.indicators) {
    const pedInd = o.pediatricEval.indicators.weightForHeight
      || o.pediatricEval.indicators.bmiForAge
      || o.pediatricEval.indicators.weightForAge;
    if (pedInd?.interp && pedInd.value != null) {
      if (pedInd.interp.sd3neg != null && pedInd.value < pedInd.interp.sd3neg) {
        majorCriteria++;
        refeedingReasons.push(`${pedInd.name} por debajo de -3 DE (OMS pediátrico)`);
      } else if (pedInd.interp.sd2neg != null && pedInd.value < pedInd.interp.sd2neg) {
        minorCriteria++;
        refeedingReasons.push(`${pedInd.name} por debajo de -2 DE (OMS pediátrico)`);
      }
    }
  }

  if (o.cambio != null && o.cambio > 15) { majorCriteria++; refeedingReasons.push(`Pérdida de peso severa (${f1(o.cambio)} % en ${per.l})`); }
  else if (o.cambio != null && o.cambio >= 10) { minorCriteria++; refeedingReasons.push(`Pérdida de peso moderada (${f1(o.cambio)} % en ${per.l})`); }

  if (d.ingesta === '<50') { majorCriteria++; refeedingReasons.push('Ingesta alimentaria muy deficiente (< 50 %)'); }
  else if (d.ingesta === '50-75') { minorCriteria++; refeedingReasons.push('Ingesta alimentaria reducida (50–75 %)'); }

  if ((pFos != null && pFos < 2.5) || (pK != null && pK < 3.5) || (pMg != null && pMg < 1.7)) {
    majorCriteria++;
    refeedingReasons.push('Electrolitos séricos basales disminuidos (Fósforo, Potasio o Magnesio)');
  }

  const isHighRefeeding = majorCriteria >= 1 || minorCriteria >= 2;
  o.refeeding = {
    isRisk: isHighRefeeding,
    level: isHighRefeeding ? 'crit' : 'ok',
    reasons: refeedingReasons
  };

  o.plan = planTotals(p);
  o.riss = evaluateRissDietRecommendation(p, o);
  o.medAlerts = evaluateMedicationAlerts(p, o);
  return o;
}

function evidencias(p, o) {
  const E = [];
  if (o.pregnancyEval) {
    E.push(`Atalah Gestacional Sem ${o.pregnancyEval.week}: ${o.pregnancyEval.diagnosis} (meta ganancia total: ${o.pregnancyEval.targetGain})`);
  } else if (o.pediatricEval && o.pediatricEval.primaryDiagnosis) {
    E.push(`Evaluación Pediátrica OMS: ${o.pediatricEval.primaryDiagnosis}`);
  } else if (o.imc != null && o.imcCl) {
    E.push(`IMC ${f1(o.imc)} kg/m² (${o.imcCl.label.toLowerCase()})`);
  }
  if (o.cambio != null && o.cambio > 0) E.push(`pérdida de peso de ${f1(o.cambio)} % en ${o.per.l.toLowerCase()}`);
  if (o.cintura != null) E.push(`circunferencia de cintura de ${f0(o.cintura)} cm${o.cinturaCl && o.cinturaCl.level !== 'ok' ? ' (' + o.cinturaCl.label.toLowerCase() + ')' : ''}`);
  if (o.egfr != null) E.push(`TFG estimada ${f0(o.egfr)} mL/min/1.73m² (${o.egfrStage})`);
  o.bio.forEach(b => {
    if (b.v != null && b.flag && b.flag.level !== 'ok') E.push(`${b.s} ${b.v} ${b.u} (${b.flag.label.toLowerCase()})`);
  });
  if (o.hemograma) {
    if (o.hemograma.anemia) {
      const an = o.hemograma.anemia;
      const idxParts = [`Hb ${an.hb} g/dL`];
      if (an.mcv != null) idxParts.push(`MCV ${an.mcv} fL`);
      if (an.mchc != null) idxParts.push(`MCHC ${an.mchc} g/dL`);
      if (an.sizeClass || an.chromiaClass) {
        const morphDesc = [an.sizeClass, an.chromiaClass].filter(Boolean).join(' ');
        E.push(`anemia ${morphDesc} orientativa (${idxParts.join(', ')})`);
      } else {
        E.push(`hemoglobina baja (${an.hb} g/dL < 12 g/dL)`);
      }
    }
    if (o.hemograma.rtl?.isDepleted) {
      E.push(`RTL ${f0(o.hemograma.rtl.value)} células/mm³ (${o.hemograma.rtl.label.toLowerCase()})`);
    }
    o.hemograma.alteredItems.forEach(it => {
      E.push(`${it.n} ${it.v} ${it.u} (${it.flag.label.toLowerCase()})`);
    });
    o.hemograma.filledItems.forEach(it => {
      if (HEMOGRAMA_PATHOLOGIC_RANGELESS_KEYS.has(it.k) && it.v > 0) {
        E.push(`${it.n} ${it.v} ${it.u}`);
      }
    });
  }
  if (o.adecKcal != null) E.push(`ingesta energética estimada de ${f0(num(p.dieta.kcalEst))} kcal/día (${f0(o.adecKcal)} % del VCT)`);
  else if (p.dieta.ingesta && p.dieta.ingesta !== '>75') E.push(`ingesta ${p.dieta.ingesta === '<50' ? 'menor al 50 %' : 'entre 50 y 75 %'} de lo requerido`);
  const s = SINT.filter(x => p.clin.sint[x[0]]).map(x => x[1].toLowerCase());
  if (s.length) E.push('síntomas: ' + s.join(', '));
  if (p.clin.musculo && p.clin.musculo !== 'normal') E.push(`pérdida de masa muscular ${p.clin.musculo}`);
  if (p.clin.grasa && p.clin.grasa !== 'normal') E.push(`pérdida de grasa subcutánea ${p.clin.grasa}`);
  if (p.clin.edema && p.clin.edema !== 'no') E.push(`edema ${p.clin.edema}`);
  if (o.nrs2002 && o.nrs2002.completed && o.nrs2002.isAtRisk) {
    E.push(`cribado NRS-2002: ${o.nrs2002.label.toLowerCase()}`);
  }
  if (o.glim && o.glim.completed && o.glim.isMalnourished) {
    E.push(`criterios GLIM: ${o.glim.label.toLowerCase()}`);
  }
  if (o.mna && o.mna.completed && (o.mna.isAtRisk || o.mna.isMalnourished)) {
    E.push(`tamizaje/evaluación MNA: ${o.mna.label.toLowerCase()}`);
  }

  // Evidencias de alertas farmacológicas y sinergias nutricionales para el formato PES
  if (o.medAlerts && o.medAlerts.alerts && o.medAlerts.alerts.length > 0) {
    o.medAlerts.alerts.slice(0, 3).forEach(al => {
      E.push(`Fármaco-dieta: ${al.titulo} (${al.med})`);
    });
  }
  return E;
}

const pesText = it => {
  const pr = it.problema === OTRO ? (it.custom || '') : it.problema;
  const clean = s => (s || '').trim().replace(/[.;,\s]+$/, '');
  return `${clean(pr) || '[problema]'} relacionado con ${clean(it.etio) || '[etiología]'}, evidenciado por ${clean(it.signos) || '[signos y síntomas]'}.`;
};

function split05(total, w) {
  const units = Math.round(total * 2);
  const sw = w.reduce((a, b) => a + b, 0);
  if (!units || !sw) return w.map(() => 0);
  const raw = w.map(x => x / sw * units);
  const fl = raw.map(Math.floor);
  const rest = units - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; j < rest; j++) fl[order[j % order.length][1]]++;
  return fl.map(u => u / 2);
}

function suggestPlan(o) {
  const m = o.macros;
  if (!m) return null;
  const kc = o.vct;
  const leche_sd = kc >= 1800 ? 2 : 1;
  const veg_sa = kc >= 2000 ? 4 : 3;
  const frutas = kc >= 1800 ? 3 : 2;

  const choStep1 = leche_sd * 12 + veg_sa * 5 + frutas * 15;
  const pStep1 = leche_sd * 8 + veg_sa * 2;
  const lStep1 = leche_sd * 5;

  const almidones = Math.max(1, Math.round(Math.max(0, m.c.g - choStep1) / 15));
  const pCum2 = pStep1 + almidones * 3;
  const lCum2 = lStep1 + almidones * 1;

  const totalProt = Math.max(1, Math.round(Math.max(0, m.p.g - pCum2) / 7));
  const prot_sm = Math.min(totalProt, Math.max(1, Math.floor(totalProt * 0.5)));
  const prot_magra = Math.max(0, totalProt - prot_sm);

  const lCum3 = lCum2 + prot_magra * 2 + prot_sm * 5;
  const grasas = Math.max(0, Math.round(Math.max(0, m.l.g - lCum3) / 5));

  const tot = {
    incaparina: 0,
    leche_dc: 0,
    leche_sd,
    leche_entera: 0,
    veg_sa,
    frutas,
    almidones,
    otros_cho: 0,
    prot_magra,
    prot_sm,
    prot_grasa: 0,
    grasas,
    alcohol: 0
  };

  const W = {
    incaparina: [0.5, 0.25, 0, 0, 0.25],
    leche_dc: [0.45, 0.15, 0, 0.15, 0.25],
    leche_sd: [0.45, 0.15, 0, 0.15, 0.25],
    leche_entera: [0.5, 0.2, 0, 0, 0.3],
    veg_sa: [0.25, 0, 0.45, 0, 0.30],
    frutas: [0.30, 0.35, 0, 0.35, 0],
    almidones: [0.32, 0.07, 0.31, 0.07, 0.23],
    otros_cho: [0.3, 0.3, 0.2, 0.2, 0],
    prot_magra: [0.25, 0, 0.45, 0, 0.30],
    prot_sm: [0.35, 0, 0.35, 0, 0.30],
    prot_grasa: [0.4, 0, 0.3, 0, 0.3],
    grasas: [0.35, 0.05, 0.32, 0.05, 0.23],
    alcohol: [0, 0, 0.5, 0, 0.5]
  };

  const eq = {};
  for (const k in tot) {
    eq[k] = split05(tot[k], W[k]).map(x => x ? String(x) : '');
  }
  return eq;
}

const blankPatient = () => ({
  id: uid(),
  ejemplo: false,
  gen: { nombre: '', edad: '', edadMeses: '', sexo: '', fecha: today(), expediente: '', dx: '', motivo: '', servicio: '', cama: '', deih: '', diaEvolucion: '', titularNota: '', responsable: '', orientacion: '', observacionEntrevista: '', narrativaClinica: '', obstetricos: '', modeloEvaluacion: 'auto', meds: '', medList: [], antecedentes: '', embarazada: false, semGestacional: '', pesoPregestacional: '' },
  antro: {
    peso: '',
    pesoSeco: '',
    pesoSecoCalc: { activo: false, modo: 'sin_peso_previo', edemaGrado: '0', ascitisGrado: '0', pesoAnterior: '' },
    talla: '',
    habitual: '',
    periodo: '3m',
    cintura: '',
    cadera: '',
    cb: '',
    pct: '',
    pbi: '',
    psub: '',
    psup: '',
    pc: '',
    longitudTipo: 'de_pie',
    metodoEstimacion: ''
  },
  bio: {
    fecha: '',
    glucosa: '', glucosaAzar: '', hba1c: '',
    creatinina: '', bun: '', urea: '', acidoUrico: '',
    bilirrubinaTotal: '', bilirrubinaDirecta: '', tgo: '', tgp: '', fosfatasaAlcalina: '', ggt: '',
    amilasa: '', lipasa: '', cpk: '',
    sodio: '', potasio: '', cloro: '', calcio: '', fosforo: '', magnesio: '',
    colesterol: '', ldl: '', hdl: '', tg: '',
    albumina: '', pcr: '', hemoglobina: '',
    hemograma: { ...HEMOGRAMA_DEFAULT_STATE }
  },
  clin: {
    sint: {}, pat: {}, musculo: 'normal', grasa: 'normal', edema: 'no', ascitis: 'no',
    fuerza: '', hidratacion: '', piel: '', oral: '', otros: '',
    nrs2002: { bmiLow: null, weightLoss: null, reducedIntake: null, severelyIll: null, nutritionalScore: 0, diseaseScore: 0 },
    glim: { weightLoss: null, lowBmi: null, reducedMuscle: null, reducedIntake: null, inflammation: null },
    mna: { ...MNA_DEFAULT_STATE }
  },
  dieta: { rec: {}, ingesta: '', kcalEst: '', protEst: '', agua: '', alcohol: '', tabaco: '', suplementos: '', alergias: '', apetito: '', actividad: '', frec: {}, notas: '' },
  req: { formula: 'mifflin', pesoBase: 'real', kcalkg: '30', actKey: 'sed', actVal: '1.2', estKey: 'none', estVal: '1', etaPct: '0', ajuste: '0', modo: 'pct', pct: { p: '15', c: '55', l: '30' }, gkg: { p: '1', c: '4', l: '1' }, liq: '30' },
  pes: { items: [] },
  plan: { totals: {}, eq: {}, vals: {}, menu: {}, objetivos: '', recs: '', indicadores: '', proxima: '', seg: [], costLevel: 'regular', snackConfig: 'both', riss: { primaryDiet: '', secondaryDiets: [], justificacion: '' } },
});

function seedPatients() {
  const mk = o => migrateLegacyPlan(merge(blankPatient(), o));
  const a = mk({
    ejemplo: true,
    gen: {
      nombre: 'María Elena Rivas',
      edad: '54',
      sexo: 'F',
      expediente: 'EJ-0001',
      servicio: 'Medicina Interna Mujeres',
      cama: '12',
      deih: '4°',
      diaEvolucion: '6°',
      responsable: 'Lic. Alexa / Nutricionista Clínico',
      orientacion: 'orientada y colaboradora durante la evaluación nutricional',
      obstetricos: 'G2, P2, A0, V2',
      dx: 'Diabetes mellitus tipo 2, obesidad grado I e hipertensión arterial',
      motivo: 'Control glucémico y reducción de peso',
      meds: 'Metformina 850 mg cada 12 h; losartán 50 mg al día',
      medList: [
        { id: 'm1', nombre: 'Metformina', categoria: 'Hipoglucemiante / Insulina', dosisFrecuencia: '850 mg cada 12 h', relacionComidas: 'con_comidas', tiemposComida: ['des', 'cen'], observacion: 'Tomar con alimentos principales para reducir síntomas gastrointestinales.' },
        { id: 'm2', nombre: 'Losartán', categoria: 'Antihipertensivo', dosisFrecuencia: '50 mg al día', relacionComidas: 'indiferente', tiemposComida: ['des'], observacion: 'Vigilar potasio sérico; no usar sustitutos de sal con KCl.' }
      ],
      antecedentes: 'Madre con diabetes tipo 2.'
    },
    antro: { peso: '78.5', talla: '158', habitual: '81', periodo: '3m', cintura: '98', cadera: '108', cb: '31', pct: '24', pbi: '12', psub: '28', psup: '30' },
    bio: { glucosa: '142', hba1c: '7.8', creatinina: '0.8', bun: '14', urea: '30', albumina: '4.1', fosforo: '3.6', calcio: '9.4', magnesio: '2.0', pcr: '6.2', colesterol: '218', ldl: '138', hdl: '44', tg: '195', potasio: '4.2', sodio: '139', hemoglobina: '12.8' },
    clin: { sint: { pirosis: true, distension: true }, pat: { dm2: true, hta: true, dislipidemia: true, obesidad: true }, fuerza: 'normal', hidratacion: 'normal' },
    dieta: { rec: { des: { hora: '07:00', txt: '2 tortillas de maíz, 1 huevo revuelto con aceite, 1 taza de café con 2 cucharadas de azúcar' }, c1: { hora: '10:00', txt: '1 pan dulce y 1 gaseosa de 355 mL' }, alm: { hora: '13:00', txt: '1 taza de arroz, 1 muslo de pollo frito, ensalada pequeña, 1 vaso de refresco natural con azúcar' }, c2: { hora: '16:30', txt: '1 banano' }, cen: { hora: '19:30', txt: '3 pupusas de queso con curtido, 1 taza de café con azúcar' } }, ingesta: '>75', kcalEst: '2300', protEst: '78', agua: '4 vasos al día', alcohol: 'No', tabaco: 'No', suplementos: 'Ninguno', alergias: 'Ninguna conocida', apetito: 'Conservado', actividad: 'Caminata ocasional, menos de 30 min, 2 veces por semana', frec: { cer: 'd', ver: 'w13', fru: 'w13', lac: 'w13', car: 'd', leg: 'w13', gra: 'd', azu: 'd', ult: 'w13' } },
    req: { formula: 'mifflin', pesoBase: 'real', actKey: 'lig', actVal: '1.375', ajuste: '-400', modo: 'pct', pct: { p: '20', c: '45', l: '35' } },
    pes: {
      items: [
        { id: uid(), problema: 'Obesidad', custom: '', etio: 'consumo frecuente de bebidas azucaradas y alimentos ricos en grasa, con baja actividad física', signos: 'IMC 31.4 kg/m²; circunferencia de cintura de 98 cm; HbA1c 7.8 %; ingesta estimada de 2,300 kcal/día' },
        { id: uid(), problema: 'Conocimientos deficientes relacionados con la alimentación y la nutrición', custom: '', etio: 'falta de orientación nutricional previa para el manejo de la diabetes', signos: 'consumo diario de azúcares simples y porciones grandes de carbohidratos; glucosa en ayunas de 142 mg/dL' },
      ]
    },
    plan: {
      costLevel: 'economico',
      riss: {
        primaryDiet: 'blanda',
        secondaryDiets: ['hipocalorica', 'baja_cho', 'baja_grasa', 'hiposodica_leve'],
        justificacion: 'Paciente con DM2 descompensada (HbA1c 7.8%), obesidad grado I (IMC 31.4 kg/m²), dislipidemia mixta e HTA. Según lineamientos RISS se prescribe dieta baja en carbohidratos, hipocalórica con déficit de 400 kcal, baja en grasa (<25%) e hiposódica leve.'
      },
      objetivos: 'Mejorar el control glucémico (HbA1c menor de 7 %), reducir entre 5 y 7 % del peso corporal en 6 meses y mejorar el perfil lipídico.',
      recs: 'Fraccionar la alimentación en 5 tiempos de comida al día.\nSustituir las bebidas azucaradas por agua natural.\nPreferir cereales integrales y tubérculos cocidos en porciones medidas.\nPreferir preparaciones al horno, asadas o hervidas en lugar de fritas.',
      indicadores: 'Peso, circunferencia de cintura, glucosa capilar en ayunas, HbA1c a los 3 meses y perfil lipídico.',
      proxima: '2026-11-10',
      menu: { des: '2 tortillas de maíz, 1 huevo cocido, ½ taza de frijoles, café sin azúcar', c1: '1 manzana pequeña', alm: '½ taza de arroz, 90 g de pollo a la plancha, ensalada libre, agua natural', c2: '1 yogur natural descremado', cen: '2 pupusas de frijol con queso, curtido, té sin azúcar' },
      seg: [{ id: uid(), fecha: '2026-07-14', peso: '81.0', nota: 'Consulta inicial' }, { id: uid(), fecha: '2026-09-01', peso: '79.8', nota: 'Inicio del plan de alimentación' }]
    }
  });
  a.plan.eq = suggestPlan(calc(a));
  const b = mk({
    ejemplo: true,
    gen: {
      nombre: 'Carlos Alberto Méndez',
      edad: '71',
      sexo: 'M',
      expediente: 'EJ-0002',
      servicio: 'Nefrología / Hospitalización Adultos',
      cama: '08',
      deih: '2°',
      diaEvolucion: '4°',
      responsable: 'Lic. Alexa / Nutricionista Clínico',
      orientacion: 'orientado y colaborador durante el interrogatorio clínico',
      dx: 'Enfermedad renal crónica estadio 4 sin diálisis e hipertensión arterial',
      motivo: 'Pérdida de peso y disminución del apetito en los últimos 3 meses',
      meds: 'Amlodipino 5 mg al día; carbonato de calcio; eritropoyetina',
      medList: [
        { id: 'm1', nombre: 'Amlodipino', categoria: 'Antihipertensivo', dosisFrecuencia: '5 mg al día', relacionComidas: 'indiferente', tiemposComida: ['des'], observacion: 'Evitar consumo de toronja.' },
        { id: 'm2', nombre: 'Carbonato de calcio', categoria: 'Quelante de fósforo', dosisFrecuencia: '500 mg cada 8 h con comidas', relacionComidas: 'con_comidas', tiemposComida: ['des', 'alm', 'cen'], observacion: 'Tomar estrictamente con el primer bocado de comida para quelar fósforo.' },
        { id: 'm3', nombre: 'Eritropoyetina (EPO)', categoria: 'Estimulante de eritropoyesis', dosisFrecuencia: '4000 UI SC semanal', relacionComidas: 'indiferente', tiemposComida: [], observacion: 'Requiere cofactores hematopoyéticos (hierro, ácido fólico, B12).' }
      ],
      antecedentes: 'Antecedentes familiares de nefropatía hipertensiva.'
    },
    antro: { peso: '58', talla: '170', habitual: '66', periodo: '3m', cintura: '84', cadera: '94', cb: '24', pct: '8', pbi: '5', psub: '10', psup: '9' },
    bio: { glucosa: '96', hba1c: '5.6', creatinina: '3.4', bun: '58', urea: '124', albumina: '3.0', fosforo: '5.2', calcio: '8.2', magnesio: '2.1', pcr: '12.5', colesterol: '170', ldl: '92', hdl: '38', tg: '140', potasio: '5.3', sodio: '138', hemoglobina: '10.2' },
    clin: { sint: { nauseas: true, hiporexia: true, disgeusia: true, saciedad: true }, pat: { erc: true, hta: true }, musculo: 'moderada', grasa: 'leve', edema: '+', ascitis: 'no', fuerza: 'disminuida', hidratacion: 'normal' },
    dieta: { rec: { des: { hora: '07:30', txt: '1 pan francés con frijoles molidos, café sin azúcar' }, alm: { hora: '13:00', txt: '½ taza de arroz, 1 trozo pequeño de pollo guisado, ½ tortilla' }, cen: { hora: '19:00', txt: '1 taza de atol de maíz y 1 pan' } }, ingesta: '<50', kcalEst: '1100', protEst: '38', agua: '1 litro al día (restricción indicada)', alcohol: 'No', tabaco: 'Exfumador', apetito: 'Muy disminuido, con saciedad temprana', actividad: 'Sedentario; camina dentro de casa', frec: { cer: 'd', ver: 'w13', fru: 'r', lac: 'w13', car: 'w46', leg: 'w46', gra: 'w13', azu: 'r', ult: 'w13' } },
    req: { formula: 'kdoqi', kcalkg: '32', actKey: 'sed', actVal: '1.2', ajuste: '0', modo: 'gkg', gkg: { p: '0.8', c: '4.95', l: '1' }, liq: '17' },
    pes: {
      items: [
        { id: uid(), problema: 'Ingesta oral inadecuada', custom: '', etio: 'náuseas, disgeusia y saciedad temprana asociadas a uremia', signos: 'ingesta estimada menor al 50 % de los requerimientos; pérdida de peso de 12.1 % en 3 meses; albúmina 3.0 g/dL' },
        { id: uid(), problema: 'Alteración de valores de laboratorio relacionados con la nutrición', custom: '', etio: 'disminución de la función renal', signos: 'creatinina 3.4 mg/dL; BUN 58 mg/dL; potasio 5.3 mEq/L' },
      ]
    },
    plan: {
      costLevel: 'economico',
      riss: {
        primaryDiet: 'blanda',
        secondaryDiets: ['hipoproteica', 'baja_potasio', 'baja_fosforo', 'hiposodica_moderada'],
        justificacion: 'ERC estadio 4 sin diálisis (TFG 18 mL/min/1.73m²) con hiperpotasemia (K 5.3 mEq/L), hiperfosfatemia (P 5.2 mg/dL) y uremia. Se prescribe dieta hipoprotéica (0.8 g/kg) con >60% AVB, baja en potasio con técnica de doble cocción, baja en fósforo e hiposódica moderada según lineamientos hospitalarios de la RISS.'
      },
      objetivos: 'Frenar la pérdida de peso, cubrir al menos el 90 % de los requerimientos y controlar potasio y fósforo.',
      recs: 'Fraccionar la alimentación en 5 o 6 tiempos pequeños.\nAcompañar cada tiempo principal con una fuente de proteína de alto valor biológico.\nLimitar alimentos ricos en potasio y fósforo según indicación del nefrólogo.\nRegistrar peso y glucosa capilar y llevar el registro a la siguiente consulta.',
      indicadores: 'Peso, ingesta (recordatorio), albúmina, potasio, fósforo y hemoglobina.',
      proxima: '2026-10-27'
    }
  });
  b.plan.eq = suggestPlan(calc(b));
  return [a, b];
}

function migrateLegacyPlan(pt) {
  if (!pt || typeof pt !== 'object' || Array.isArray(pt)) {
    return blankPatient();
  }
  let out = pt;

  // Guardia defensiva si out.bio es nulo, primitivo o arreglo corrupto
  const hasValidBioObj = Boolean(out.bio && typeof out.bio === 'object' && !Array.isArray(out.bio));
  const bio = hasValidBioObj ? out.bio : blankPatient().bio;
  const normalizedHemo = normalizeHemogramaData(bio.hemograma, bio.hemoglobina);
  const syncedHb = normalizedHemo.hemoglobina !== '' ? normalizedHemo.hemoglobina : '';

  const rawHemo = bio.hemograma;
  const rawHemoIsPlain = Boolean(rawHemo && typeof rawHemo === 'object' && !Array.isArray(rawHemo));
  const rawHemoKeys = rawHemoIsPlain ? Object.keys(rawHemo) : [];
  const hemoDiffers =
    !rawHemoIsPlain ||
    rawHemoKeys.length !== HEMOGRAMA_PARAM_KEYS.length ||
    HEMOGRAMA_PARAM_KEYS.some(k => rawHemo[k] !== normalizedHemo[k]);

  const needsBioSync = !hasValidBioObj || hemoDiffers || (bio.hemoglobina ?? '') !== syncedHb;

  if (needsBioSync) {
    out = {
      ...out,
      bio: {
        ...bio,
        hemoglobina: syncedHb,
        hemograma: normalizedHemo
      }
    };
  }

  const eq = out.plan && out.plan.eq;
  if (!eq) return out;
  const legacyMap = {
    cer: 'almidones',
    ver: 'veg_sa',
    fru: 'frutas',
    aoa: 'prot_magra',
    lac: 'leche_sd',
    gra: 'grasas',
    azu: 'otros_cho'
  };
  let migrated = false;
  const newEq = { ...eq };
  for (const oldK in legacyMap) {
    if (Array.isArray(eq[oldK]) && eq[oldK].some(Boolean)) {
      const newK = legacyMap[oldK];
      if (!newEq[newK] || !newEq[newK].some(Boolean)) {
        newEq[newK] = eq[oldK];
      }
      delete newEq[oldK];
      migrated = true;
    }
  }
  if (migrated) {
    return { ...out, plan: { ...out.plan, eq: newEq } };
  }
  return out;
}

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.patients) && s.patients.length) {
        const patients = s.patients.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
        return { patients, activeId: patients.some(x => x.id === s.activeId) ? s.activeId : patients[0].id };
      }
    }
  } catch (e) {
    // Ignore error
  }
  const patients = seedPatients();
  return { patients, activeId: patients[0].id };
}

function reportText(p, o, professionalProfile = null) {
  const L = [];
  const g = p.gen;
  const lab = (map, list) => list.filter(x => map[x[0]]).map(x => x[1]);
  L.push('FICHA DE VALORACIÓN Y PLAN NUTRICIONAL');
  if (professionalProfile?.clinic_name) L.push(`Clínica / Hospital: ${professionalProfile.clinic_name}`);
  const edadTxt = (g.edad !== '' && g.edad != null && g.edadMeses !== '' && g.edadMeses != null)
    ? `${g.edad} años ${g.edadMeses} meses`
    : (g.edad !== '' && g.edad != null)
      ? `${g.edad} años`
      : (g.edadMeses !== '' && g.edadMeses != null)
        ? `${g.edadMeses} meses`
        : '—';
  L.push(`Paciente: ${g.nombre || '—'} | Edad: ${edadTxt} | Sexo: ${g.sexo === 'M' ? 'Masculino' : g.sexo === 'F' ? 'Femenino' : '—'} | Fecha: ${g.fecha || '—'}`);
  L.push(`Diagnóstico médico: ${g.dx || '—'}`);
  L.push(`Motivo de consulta: ${g.motivo || '—'}`);
  L.push('');
  L.push('A. ANTROPOMETRÍA');
  L.push(`Peso ${p.antro.peso || '—'} kg${o.pesoSeco != null ? ' | Peso seco: ' + f1(o.pesoSeco) + ' kg' : ''} | Talla ${p.antro.talla || '—'} cm | Peso habitual ${p.antro.habitual || '—'} kg`);
  L.push(`IMC ${f1(o.imc)} kg/m²${o.imcCl ? ' (' + o.imcCl.label + ')' : ''}`);
  if (o.cambio != null) L.push(`Cambio de peso: ${fs(-o.cambio)} % en ${o.per.l.toLowerCase()}${o.cambioCl ? ' (' + o.cambioCl.label + ')' : ''}`);
  if (o.pi) L.push(`Peso ideal (Hamwi) ${f1(o.pi)} kg (${f0(o.pctPI)} % del ideal)`);
  if (o.cintura != null) L.push(`Cintura ${f1(o.cintura)} cm${o.cinturaCl ? ' (' + o.cinturaCl.label + ')' : ''}${o.icc != null ? ' | ICC ' + f2(o.icc) : ''}`);
  if (o.cmb != null) L.push(`CMB ${f1(o.cmb)} cm | AMB ${f1(o.amb)} cm²${o.ambc != null ? ' | AMBc (Heymsfield) ' + f1(o.ambc) + ' cm²' : ''}`);
  if (o.gc != null) L.push(`Grasa corporal estimada (Durnin-Womersley) ${f1(o.gc)} %`);
  L.push('');
  L.push('B. BIOQUÍMICA');
  if (o.egfr != null) L.push(`Tasa de Filtración Glomerular (CKD-EPI 2021): ${f1(o.egfr)} mL/min/1.73m² (${o.egfrStage})`);
  if (o.caCorregido != null) L.push(`Calcio corregido por albúmina: ${f1(o.caCorregido)} mg/dL (${o.caCorregidoFlag.label})`);
  const bs = o.bio.filter(b => b.v != null);
  const hemoFilled = o.hemograma?.filledItems || [];
  if (!bs.length && !hemoFilled.length) L.push('Sin datos de laboratorio.');
  bs.forEach(b => L.push(`${b.n}: ${b.v} ${b.u} (ref. ${b.ref}) ${b.flag.dir} ${b.flag.label}`));
  if (hemoFilled.length > 0) {
    L.push('Hemograma (Biometría Hemática — SIS MINSAL):');
    if (o.hemograma.rtl) {
      L.push(`Recuento Total de Linfocitos (RTL): ${f0(o.hemograma.rtl.value)} células/mm³ (${o.hemograma.rtl.label})`);
    }
    if (o.hemograma.anemia) {
      L.push(`Interpretación morfológica orientativa: ${o.hemograma.anemia.title}`);
    }
    hemoFilled.forEach(it => {
      const statusTxt = it.flag ? ` ${it.flag.dir} ${it.flag.label}` : '';
      L.push(`${it.n}: ${it.v} ${formatHemogramaUnitAscii(it.u)} (ref. ${it.ref})${statusTxt}`);
    });
  }
  L.push('');
  L.push('C. CLÍNICA');
  L.push(`Síntomas digestivos: ${lab(p.clin.sint, SINT).join(', ') || 'ninguno referido'}`);
  L.push(`Patologías coexistentes: ${lab(p.clin.pat, PATOL).join(', ') || 'ninguna registrada'}`);
  L.push(`Exploración física: masa muscular ${p.clin.musculo}; grasa subcutánea ${p.clin.grasa}; edema ${p.clin.edema === 'no' ? 'ausente' : p.clin.edema}; ascitis ${p.clin.ascitis === 'si' ? 'presente' : 'ausente'}`);
  L.push(`Tamizaje desnutrición: ${o.tamizaje.msg}`);
  if (o.nrs2002 && o.nrs2002.completed) {
    L.push(`Cribado NRS-2002 (ESPEN): ${o.nrs2002.label}. ${o.nrs2002.action}`);
  }
  if (o.glim && o.glim.completed) {
    L.push(`Diagnóstico GLIM: ${o.glim.label} (Fenotípicos ${o.glim.phenotypicCount}/3, Etiológicos ${o.glim.etiologicCount}/2). ${o.glim.action}`);
  }
  if (o.mna && o.mna.completed) {
    const mnaSub = o.mna.mode === 'full'
      ? `Cribado ${o.mna.screenScore}/14 + Evaluación ${o.mna.assessmentScore}/16 = ${o.mna.totalScore}/30 pts`
      : `Cribado MNA-SF ${o.mna.screenScore}/14 pts${o.mna.fMode === 'cp' ? ' (CP)' : ''}`;
    L.push(`Evaluación MNA (Adulto Mayor): ${o.mna.label} (${mnaSub}). ${o.mna.action}`);
  }
  if (o.refeeding.isRisk) L.push(`ALERTA: Alto riesgo de Síndrome de Realimentación detectado (${o.refeeding.reasons.join('; ')}).`);
  L.push('');
  L.push('D. DIETÉTICA');
  RECALL.forEach(([k, n]) => {
    const r = p.dieta.rec[k];
    if (r && (r.txt || r.hora)) L.push(`${n}${r.hora ? ' (' + r.hora + ')' : ''}: ${r.txt || ''}`);
  });
  if (o.adecKcal != null) L.push(`Ingesta estimada ${f0(num(p.dieta.kcalEst))} kcal (${f0(o.adecKcal)} % del VCT)`);
  L.push('');
  L.push('DIAGNÓSTICO NUTRICIONAL (PES)');
  if (!p.pes.items.length) L.push('Sin diagnósticos registrados.');
  p.pes.items.forEach((it, i) => L.push(`${i + 1}. ${pesText(it)}`));
  L.push('');
  L.push('REQUERIMIENTOS');
  const F = FORMULAS.find(x => x.k === p.req.formula);
  L.push(`Fórmula: ${F.n}${o.kgMode ? ' (' + p.req.kcalkg + ' kcal/kg)' : ''} | Peso de cálculo: ${f1(o.wCalc)} kg`);
  if (o.geb != null) {
    const isDirect = o.kgMode || p.req.formula === 'riss';
    const addIomStr = o.pregTrimAdd > 0 ? ` + ${o.pregTrimAdd} kcal (IOM)` : '';
    const etaStr = o.etaKcal > 0 ? ` + ETA ${f0(o.etaKcal)} kcal (${o.etaPct ?? 0}%)` : '';
    L.push(`${isDirect ? (p.req.formula === 'riss' ? 'Tabla RIISS / INCAP' : 'Energía directa') : 'GEB'} ${f0(o.geb)} kcal${isDirect ? ` = GET ${f0(o.get)} kcal` : ` × AF ${o.af} × FE ${o.fe}${etaStr}${addIomStr} = GET ${f0(o.get)} kcal`} | Ajuste ${o.ajuste > 0 ? '+' : ''}${f0(o.ajuste)} kcal | VCT ${f0(o.vct)} kcal`);
  }
  if (o.macros) {
    const m = o.macros;
    L.push(`Proteínas ${f0(m.p.g)} g (${f1(m.p.pct)} %, ${f2(m.p.gkg)} g/kg) | Carbohidratos ${f0(m.c.g)} g (${f1(m.c.pct)} %) | Lípidos ${f0(m.l.g)} g (${f1(m.l.pct)} %)`);
  }
  L.push('');
  if (p.plan.riss) {
    const rissData = p.plan.riss;
    const primObj = RISS_DIETS.find(d => d.id === (rissData.primaryDiet || 'normal')) || RISS_DIETS[0];
    const secObjs = (rissData.secondaryDiets || []).map(id => RISS_DIETS.find(d => d.id === id)).filter(Boolean);
    const fullTitle = [primObj.name, ...secObjs.map(s => s.name)].join(' + ');
    L.push('CLASIFICACIÓN DE DIETA SEGÚN RISS (MINSAL)');
    L.push(`Prescripción: ${fullTitle}`);
    if (rissData.justificacion) L.push(`Justificación clínica: ${rissData.justificacion}`);
    L.push('');
  }
  L.push('PLAN NUTRICIONAL');
  if (p.plan.objetivos) L.push('Objetivos: ' + p.plan.objetivos);
  const T = o.plan;
  T.rows.filter(r => r.tot > 0).forEach(r => L.push(`${r.g.n}: ${r.eq.map((e, i) => e ? MEALS[i][1] + ' ' + e : '').filter(Boolean).join(', ')} (total ${r.tot})`));
  if (T.tot.eq > 0) L.push(`Total del plan: ${f0(T.tot.kcal)} kcal | P ${f0(T.tot.P)} g | CHO ${f0(T.tot.C)} g | L ${f0(T.tot.L)} g`);
  MEALS.forEach(([k, n]) => {
    if (p.plan.menu[k]) L.push(`Menú ${n}: ${p.plan.menu[k]}`);
  });
  if (p.plan.recs) {
    L.push('Recomendaciones:');
    p.plan.recs.split('\n').filter(Boolean).forEach(x => L.push('- ' + x));
  }
  if (p.plan.indicadores) L.push('Indicadores de seguimiento: ' + p.plan.indicadores);
  if (p.plan.proxima) L.push('Próxima cita: ' + p.plan.proxima);
  if (hasProfessionalProfileDetails(professionalProfile)) {
    L.push('');
    L.push('---');
    formatProfessionalSignatureLines(professionalProfile).forEach(line => L.push(line));
  }
  return L.join('\n');
}
// ==== LOGIC END ====

const Ctx = createContext(null);
const useCtx = () => useContext(Ctx);
const idOf = path => 'f-' + path.replace(/\./g, '-');

function Pill({ f }) {
  if (!f) return null;
  return (
    <span className={'pill ' + f.level}>
      {f.dir && <span aria-hidden="true">{f.dir}</span>}
      {f.label}
    </span>
  );
}

function Field({ label, hint, className = '', children }) {
  return (
    <label className={'block min-w-0 ' + className}>
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

// Sanitiza entradas numéricas (permite signo negativo solo cuando allowSigned es true, como en req.ajuste)
const sanitizeNumInput = (raw, allowSigned = false) => {
  if (raw === null || raw === undefined || raw === '') return '';
  let str = String(raw).replace(',', '.');
  if (allowSigned) {
    const isNeg = str.trim().startsWith('-');
    const cleaned = str.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const norm = parts.length > 2 ? parts[0] + '.' + parts.slice(1).join('') : cleaned;
    return (isNeg ? '-' : '') + norm;
  }
  const cleaned = str.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  const norm = parts.length > 2 ? parts[0] + '.' + parts.slice(1).join('') : cleaned;
  const n = parseFloat(norm);
  if (Number.isFinite(n) && n < 0) return '0';
  return norm;
};

function In({ path, unit, num: isNum, signed, type, className = '', placeholder, inputMode }) {
  const { p, set } = useCtx();
  const v = getIn(p, path);
  const allowSigned = Boolean(signed || path === 'req.ajuste');

  const handleChange = e => {
    const val = isNum ? sanitizeNumInput(e.target.value, allowSigned) : e.target.value;
    set(path, val);
  };

  const handleKeyDown = e => {
    if (isNum) {
      if (['e', 'E', '+'].includes(e.key) || (!allowSigned && e.key === '-')) {
        e.preventDefault();
      }
    }
  };

  return (
    <div className={'relative ' + className}>
      <input
        id={idOf(path)}
        className={'inp' + (unit ? ' pr' : '')}
        value={v ?? ''}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        inputMode={inputMode || (isNum ? 'decimal' : undefined)}
        type={type === 'date' ? 'date' : isNum && !allowSigned ? 'number' : 'text'}
        min={isNum && !allowSigned ? '0' : undefined}
        step={isNum && !allowSigned ? 'any' : undefined}
        placeholder={placeholder}
        autoComplete="off"
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}

function Sel({ path, options, onChange }) {
  const { p, set } = useCtx();
  const v = getIn(p, path);
  return (
    <select
      id={idOf(path)}
      className="inp"
      value={v ?? ''}
      onChange={e => onChange ? onChange(e.target.value) : set(path, e.target.value)}
    >
      {options.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

function Area({ path, rows = 3, placeholder }) {
  const { p, set } = useCtx();
  const v = getIn(p, path);
  return (
    <textarea
      id={idOf(path)}
      className="inp text-base lg:text-sm"
      rows={rows}
      value={v ?? ''}
      onChange={e => set(path, e.target.value)}
      placeholder={placeholder}
    />
  );
}

function Check({ path, label }) {
  const { p, set } = useCtx();
  const v = !!getIn(p, path);
  return (
    <label className="chk">
      <input id={idOf(path)} type="checkbox" checked={v} onChange={e => set(path, e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Metric({ label, value, unit, flag, note, fxId }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-line last:border-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-ink flex flex-wrap items-center gap-1.5">
          <span>{label}</span>
          {fxId && <FxBtn id={fxId} />}
        </div>
        {note && <div className="hint">{note}</div>}
      </div>
      <div className="flex flex-col items-end gap-1.5 text-right shrink-0">
        <div className="num tabular-nums text-sm font-medium text-ink whitespace-nowrap">
          {value}{unit && <span className="text-muted text-xs ml-1 font-sans font-normal">{unit}</span>}
        </div>
        <Pill f={flag} />
      </div>
    </div>
  );
}

function Stat({ label, value, unit }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow" style={{ fontSize: '0.64rem' }}>{label}</div>
      <div className="num tabular-nums text-lg leading-tight font-semibold text-ink">
        {value}{unit && <span className="text-xs text-muted ml-1 font-sans font-normal">{unit}</span>}
      </div>
    </div>
  );
}

const TABS = [
  ['paciente', 'Paciente'],
  ['valoracion', 'Valoración ABCD'],
  ['req', 'Requerimientos'],
  ['pes', 'Diagnóstico PES'],
  ['plan', 'Plan y seguimiento'],
  ['reporte', 'Reporte']
];

function SaveStatusBadge({ saveStatus, lastSavedAt, isCloudActive }) {
  if (saveStatus === 'saving') {
    return (
      <span
        className="pill warn px-2.5 sm:px-3"
        role="status"
        aria-label="Guardando cambios"
        title="Guardando cambios..."
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Guardando...</span>
      </span>
    );
  }
  if (saveStatus === 'syncing_cloud') {
    return (
      <span
        className="pill low px-2.5 sm:px-3"
        role="status"
        aria-label="Sincronizando con la nube"
        title="Sincronizando con la nube..."
      >
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Sincronizando...</span>
      </span>
    );
  }
  if (saveStatus === 'error') {
    return (
      <span
        className="pill crit px-2.5 sm:px-3"
        role="status"
        aria-label="Sin sincronizar"
        title="No se pudo sincronizar con la nube; tus datos siguen guardados localmente"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Sin sincronizar</span>
      </span>
    );
  }
  if (saveStatus === 'saved_cloud' && isCloudActive) {
    return (
      <span className="pill ok" role="status" title="Sincronizado en este dispositivo y en tu cuenta en la nube">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Nube{lastSavedAt ? <span className="hidden sm:inline"> · {lastSavedAt}</span> : null}
      </span>
    );
  }
  return (
    <span className="pill ok" role="status" title="Datos guardados en el almacenamiento local de este navegador">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Local{lastSavedAt ? <span className="hidden sm:inline"> · {lastSavedAt}</span> : null}
    </span>
  );
}

function Header({
  tab,
  theme,
  toggleTheme,
  isCloudActive,
  saveStatus,
  lastSavedAt,
  onOpenNoteModal,
  canGenerateNote,
  isDrawerOpen,
  onOpenDrawer,
  drawerTriggerRef
}) {
  const activeIdx = TABS.findIndex(([k]) => k === tab);
  const activeLabel = activeIdx >= 0 ? TABS[activeIdx][1] : TABS[0][1];
  const activeNum = activeIdx >= 0 ? activeIdx + 1 : 1;
  const isUrgentSyncState = saveStatus === 'saving' || saveStatus === 'syncing_cloud' || saveStatus === 'error';

  const noteButtonTitle = canGenerateNote
    ? 'Generar nota de atención nutricional editable en Word (.docx)'
    : 'Completa al menos nombre, expediente, diagnóstico o peso/talla para generar la nota';

  return (
    <header className="sticky top-0 z-40 bg-surface border-b border-line no-print transition-colors">
      <div className="w-full mx-auto max-w-screen-2xl px-2.5 sm:px-6">
        <div className="flex items-center justify-between gap-1.5 sm:gap-4 h-[60px]">
          {/* Izquierda: Menú ☰ + emblema V + módulo activo */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <button
              ref={drawerTriggerRef}
              type="button"
              onClick={onOpenDrawer}
              aria-label="Abrir menú clínico"
              aria-expanded={isDrawerOpen}
              aria-controls="clinical-drawer"
              title="Abrir menú clínico (módulos, pacientes, configuración y cuenta)"
              className="btn btn-sm bg-sunken hover:bg-brand-soft min-h-[44px] min-w-[44px] px-0 shrink-0 flex items-center justify-center touch-manipulation"
            >
              <Menu className="w-5 h-5 text-ink shrink-0" aria-hidden="true" />
            </button>

            <div className="flex items-center shrink-0" title="V">
              <VLogo size={32} className="h-7 sm:h-9 w-auto shrink-0" decorative />
            </div>

            <h1 className="font-display text-sm sm:text-base font-semibold text-ink truncate leading-tight">
              <span className="num tabular-nums text-muted font-medium mr-1">{activeNum}</span>
              {activeLabel}
            </h1>
          </div>

          {/* Derecha: acceso rápido discreto a nota + estado Nube/Local + tema */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="inline-flex shrink-0" title={noteButtonTitle}>
              <button
                type="button"
                className="btn btn-sm btn-secondary text-xs min-h-[44px] w-11 px-0 md:w-auto md:px-3 shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-45 touch-manipulation"
                onClick={onOpenNoteModal}
                disabled={!canGenerateNote}
                aria-label="Generar nota nutricional"
              >
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Generar nota</span>
              </button>
            </span>

            <span className={isUrgentSyncState ? 'inline-flex shrink-0' : 'hidden sm:inline-flex shrink-0'}>
              <SaveStatusBadge saveStatus={saveStatus} lastSavedAt={lastSavedAt} isCloudActive={isCloudActive} />
            </span>

            <button
              type="button"
              className="btn btn-sm min-h-[44px] w-11 px-0 lg:w-auto lg:px-3 shrink-0 inline-flex items-center justify-center gap-1.5 touch-manipulation"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo Oscuro Botánico'}
              aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-warn shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline text-xs">Modo claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline text-xs">Oscuro Botánico</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

function TabPaciente({ removeP, userId, isCloudActive }) {
  const { p, c, set, upd } = useCtx();
  const [conf, setConf] = useState(false);
  const isFem = p.gen.sexo === 'F';

  return (
    <div className="grid gap-6 xl:grid-cols-12 items-start">
      <div className="grid gap-6 content-start xl:col-span-8 min-w-0">
        <section className="card p-5 sm:p-6">
          <h2 className="h2">Datos generales</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre completo" className="sm:col-span-2"><In path="gen.nombre" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Edad en años"><In path="gen.edad" num unit="años" /></Field>
              <Field label="Edad en meses" hint="0–59 m (lactantes/niños)"><In path="gen.edadMeses" num unit="meses" /></Field>
            </div>
            <Field label="Sexo"><Sel path="gen.sexo" options={[['', 'Seleccione'], ['F', 'Femenino'], ['M', 'Masculino']]} /></Field>
            <Field label="Fecha de consulta"><In path="gen.fecha" type="date" /></Field>
            <Field label="No. de expediente"><In path="gen.expediente" /></Field>
            <Field label="Servicio / Unidad hospitalaria"><In path="gen.servicio" placeholder="Ej. Medicina Interna, Cirugía..." /></Field>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="No. Cama"><In path="gen.cama" inputMode="numeric" placeholder="12" /></Field>
              <Field label="DEIH"><In path="gen.deih" inputMode="numeric" placeholder="4°" hint="Días Estancia" /></Field>
              <Field label="Día Evol."><In path="gen.diaEvolucion" inputMode="numeric" placeholder="6°" /></Field>
            </div>
            <Field label="Responsable de la nota" className="sm:col-span-2"><In path="gen.responsable" placeholder="Lic. / Nutricionista Clínico" /></Field>
            <div className="sm:col-span-2">
              <ClinicalTextRewriteField
                id="f-gen-dx"
                label="Diagnóstico médico"
                patientId={p.id}
                value={p.gen.dx}
                onChange={v => set('gen.dx', v)}
                mode="diagnostico"
                rows={4}
                textareaClassName="min-h-[104px] sm:min-h-[88px]"
                buttonLabel="Ordenar y limpiar diagnósticos"
                loadingLabel="Ordenando..."
                successBadgeLabel="Diagnósticos ordenados"
                undoTitle="Volver al texto original de diagnósticos"
                placeholder="Ej. - DM2 DESCOMPENSADA - HTA / ERC E4 - NAC (puede pegar texto desordenado o con abreviaturas)"
                helpText="Ordena los diagnósticos, limpia guiones y mayúsculas irregulares, y expande abreviaturas médicas inequívocas."
                statusMessages={{
                  loading: 'Ordenando y limpiando diagnósticos médicos...',
                  success: 'Diagnósticos médicos ordenados y estandarizados. Puedes pulsar Deshacer para volver al texto original.',
                  undone: 'Texto original de diagnósticos restaurado.',
                  cancelled: 'Ordenamiento de diagnósticos cancelado.'
                }}
              />
            </div>
            <Field label="Motivo de consulta" className="sm:col-span-2">
              <Area path="gen.motivo" rows={3} placeholder="Ej. Control glucémico, pérdida de peso, valoración nutricional..." />
            </Field>
            <Field label="Antecedentes personales y familiares" className="sm:col-span-2"><Area path="gen.antecedentes" rows={2} /></Field>
          </div>
        </section>

        {/* Sección Estructurada de Medicamentos y Suplementos */}
        <MedicationsSection p={p} c={c} set={set} upd={upd} />

        {/* Condición Obstétrica / Gestación */}
        {isFem && (
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h3 className="h3 mb-0">Condición Obstétrica / Embarazo</h3>
                  {p.gen.embarazada && (
                    <span className="pill ok">Atalah / IOM activo</span>
                  )}
                </div>
                <p className="text-xs text-muted">Habilita las curvas de evaluación nutricional Atalah (MINSAL El Salvador) y requerimientos IOM</p>
              </div>
              <label className="chk shrink-0">
                <input
                  type="checkbox"
                  checked={Boolean(p.gen.embarazada)}
                  onChange={e => set('gen.embarazada', e.target.checked)}
                />
                <span className="text-sm font-medium">¿Paciente embarazada?</span>
              </label>
            </div>

            {p.gen.embarazada && (
              <div className="grid gap-5 sm:grid-cols-2 pt-4 border-t border-line">
                <Field label="Edad gestacional" hint="Rango de curvas Atalah: 6 a 42 semanas">
                  <In path="gen.semGestacional" num unit="sem" placeholder="Ej. 24" />
                </Field>
                <Field label="Peso pregestacional" hint="Para evaluar IMC pregestacional y meta IOM">
                  <In path="gen.pesoPregestacional" num unit="kg" placeholder="Ej. 60.5" />
                </Field>
              </div>
            )}
          </section>
        )}
      </div>

      <div className="grid gap-5 content-start xl:col-span-4 min-w-0">
        {c.isEmbarazada && (
          <div className="card p-5 grid gap-2.5">
            <div>
              <span className="pill ok">
                <Activity className="w-3.5 h-3.5 shrink-0" /> Modelo Activo: Gestación (Atalah / MINSAL)
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Las curvas de IMC/Edad gestacional determinarán el diagnóstico antropométrico y guiarán el plan sin restricciones energéticas dañinas.
            </p>
          </div>
        )}
        {c.isPediatrico && (
          <div className="card p-5 grid gap-2.5">
            <div>
              <span className="pill warn">
                <Activity className="w-3.5 h-3.5 shrink-0" /> Modelo Activo: Pediatría OMS
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Patrones OMS 2006 (0–5 años) y OMS 2007 (5–19 años) con puntajes Z y ecuaciones pediátricas FAO/OMS/Schofield.
            </p>
          </div>
        )}
        {!c.sexo && (
          <div className="card p-5 grid gap-2">
            <div>
              <span className="pill warn">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Falta indicar el sexo
              </span>
            </div>
            <p className="hint" style={{ marginTop: 0 }}>Se necesita para el peso ideal, las curvas de crecimiento y las ecuaciones de gasto energético.</p>
          </div>
        )}
        {/* Documentos clínicos privados (Supabase Storage + URLs firmadas) */}
        <PatientFilesSection patient={p} userId={userId} isCloudActive={isCloudActive} />

        <div className="card p-5 grid gap-3">
          <div className="eyebrow">Gestión del expediente</div>
          {!conf ? (
            <button className="btn btn-danger w-full min-h-[44px] xl:min-h-[40px]" onClick={() => setConf(true)}>
              <Trash2 className="w-4 h-4 shrink-0" /> Eliminar paciente
            </button>
          ) : (
            <div className="grid gap-3">
              <p className="text-sm text-ink">Se borrarán todos los datos de este paciente. Esta acción no se puede deshacer.</p>
              <div className="flex flex-wrap gap-2.5">
                <button className="btn flex-1 min-h-[44px] xl:min-h-[40px]" onClick={() => setConf(false)}>Cancelar</button>
                <button className="btn btn-danger flex-1 min-h-[44px] xl:min-h-[40px]" onClick={() => { setConf(false); removeP(); }}>Sí, eliminar</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SubA() {
  const { p, c, set, upd } = useCtx();
  return (
    <div className="grid gap-6">
      {/* Gráfica Interactiva de Crecimiento OMS / Evaluación Nutricional Gestacional Atalah MINSAL */}
      <GrowthChartsView p={p} c={c} set={set} upd={upd} />

      <div className="grid gap-6 xl:grid-cols-12 items-start">
        <div className="grid gap-6 content-start xl:col-span-8 min-w-0">
          <section className="card p-5 sm:p-6">
            <h3 className="h3">Peso y talla</h3>
            <div className="grid gap-5 grid-cols-1 sm:grid-cols-3">
              <Field label="Peso actual"><In path="antro.peso" num unit="kg" /></Field>
              <Field label={c.isPediatrico && getPatientEffectiveAge(p.gen.edad, p.gen.edadMeses).isUnder2 ? "Longitud recumbente" : "Talla"}>
                <In path="antro.talla" num unit="cm" />
              </Field>
              <Field label="Peso habitual"><In path="antro.habitual" num unit="kg" /></Field>
            </div>

            {/* Campos complementarios para pediatría */}
            {c.isPediatrico && (
              <div className="grid gap-5 sm:grid-cols-2 mt-5 pt-5 border-t border-line">
                <Field
                  label="Perímetro cefálico"
                  hint={
                    getPatientEffectiveAge(p.gen.edad, p.gen.edadMeses).isUnder2
                      ? "Para lactantes 0 a 24 meses (OMS 2006)"
                      : "Solo aplicable de 0 a 24 meses (desactivado para ≥ 2 años)"
                  }
                >
                  {getPatientEffectiveAge(p.gen.edad, p.gen.edadMeses).isUnder2 ? (
                    <In path="antro.pc" num unit="cm" placeholder="Ej. 42.5" />
                  ) : (
                    <input
                      type="text"
                      disabled
                      className="inp opacity-50 cursor-not-allowed bg-sunken"
                      value={p.antro.pc || ''}
                      placeholder="Solo aplicable de 0 a 24 meses"
                    />
                  )}
                </Field>
                <Field label="Técnica de medición">
                  <Sel path="antro.longitudTipo" options={[['de_pie', 'De pie (Talla)'], ['acostado', 'Acostado / decúbito (Longitud)']]} />
                </Field>
              </div>
            )}

            <div className="mt-5 max-w-md">
              <Field label="Tiempo en que ocurrió el cambio de peso" hint="Define el umbral de pérdida significativa (Blackburn).">
                <Sel path="antro.periodo" options={PERIODOS.map(x => [x.k, x.l])} />
              </Field>
            </div>
          </section>

          <DryWeightCalculator p={p} c={c} upd={upd} />

          <section className="card p-5 sm:p-6">
            <h3 className="h3">Circunferencias</h3>
            <div className="grid gap-5 grid-cols-1 sm:grid-cols-3">
              <Field label="Cintura"><In path="antro.cintura" num unit="cm" /></Field>
              <Field label="Cadera"><In path="antro.cadera" num unit="cm" /></Field>
              <Field label="Circunferencia del brazo"><In path="antro.cb" num unit="cm" /></Field>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h3 className="h3">Pliegues cutáneos</h3>
            <div className="grid gap-5 grid-cols-2 xl:grid-cols-4">
              <Field label="Tricipital"><In path="antro.pct" num unit="mm" /></Field>
              <Field label="Bicipital"><In path="antro.pbi" num unit="mm" /></Field>
              <Field label="Subescapular"><In path="antro.psub" num unit="mm" /></Field>
              <Field label="Suprailíaco"><In path="antro.psup" num unit="mm" /></Field>
            </div>
            <p className="hint mt-3">Con los cuatro pliegues se estima el porcentaje de grasa (Durnin-Womersley). Es una estimación; no sustituye a una medición directa de composición corporal.</p>
          </section>
        </div>

        <div className="grid gap-5 content-start xl:col-span-4 min-w-0">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="eyebrow">Índice de masa corporal</div>
              <FxBtn id="imc" />
            </div>
            <div className="flex items-end gap-2 mt-2">
              <span className="num tabular-nums text-4xl font-semibold text-ink leading-none">{f1(c.imc)}</span>
              <span className="text-sm text-muted pb-1">kg/m²</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Pill f={c.imcCl} />
              {c.imcCl && <span className="hint" style={{ margin: 0 }}>{c.imcEscala}</span>}
            </div>
            {!c.imcCl && <p className="hint">Ingrese peso y talla para calcular.</p>}
            <FxLine id="imc" className="mt-3" />
          </section>
          <section className="card p-5 sm:p-6">
            <div className="eyebrow mb-2">Indicadores antropométricos</div>
            {c.pesoSeco != null && (
              <Metric fxId="peso_seco" label="Peso seco estimado" value={f1(c.pesoSeco)} unit="kg" note={c.imcSeco != null ? `IMC peso seco: ${f1(c.imcSeco)} kg/m²` : 'Para pacientes con edema o ascitis'} />
            )}
            <Metric fxId="cambio_peso" label="Cambio de peso" value={c.cambio == null ? '—' : fs(-c.cambio)} unit="%" flag={c.cambioCl} note={c.cambio == null ? 'Requiere peso actual y habitual' : 'Respecto al peso habitual'} />
            <Metric fxId="peso_ideal" label="Peso ideal (Hamwi)" value={f1(c.pi)} unit="kg" note={c.pctPI != null ? f0(c.pctPI) + ' % del peso ideal' : 'Requiere talla y sexo'} />
            <Metric fxId="rango_saludable" label="Rango de peso saludable" value={c.rango ? f1(c.rango[0]) + ' – ' + f1(c.rango[1]) : '—'} unit="kg" note={c.rangoLabel || 'IMC de 18.5 a 24.9'} />
            <Metric fxId="peso_ajustado" label="Peso ajustado" value={f1(c.pAj)} unit="kg" note="Ideal + 25 % del exceso; igual al real si está bajo el ideal" />
            <Metric fxId="cintura" label="Cintura" value={f1(c.cintura)} unit="cm" flag={c.cinturaCl} />
            <Metric fxId="icc" label="Índice cintura/cadera" value={f2(c.icc)} flag={c.iccCl} />
            <Metric fxId="cmb" label="Circunferencia muscular del brazo (CMB)" value={f1(c.cmb)} unit="cm" note="CB (cm) − π × [PCT (mm) ÷ 10]" />
            <Metric fxId="amb" label="Área muscular del brazo (AMB)" value={f1(c.amb)} unit="cm²" note="Fórmula clásica no corregida" />
            <Metric fxId="ambc" label="AMB corregida (AMBc Heymsfield)" value={f1(c.ambc)} unit="cm²" note={c.sexo ? (c.sexo === 'M' ? 'AMB − 10 cm² (descuenta hueso en hombres)' : 'AMB − 6.5 cm² (mujeres)') : 'Requiere sexo'} />
            <Metric fxId="grasa_corporal" label="Grasa corporal estimada" value={f1(c.gc)} unit="%" note={c.mg != null ? `Masa grasa ${f1(c.mg)} kg · masa libre ${f1(c.mlg)} kg` : 'Requiere los 4 pliegues, edad y sexo'} />
          </section>
        </div>
      </div>
    </div>
  );
}

const formatScannedDecimal = (rawVal) => {
  const n = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return '';
  const fixed = n.toFixed(3).replace(/\.?0+$/, '');
  return sanitizeNumInput(fixed, false);
};

function SubB({ unverifiedBio = {}, setUnverifiedBio }) {
  const { p, c, set, upd } = useCtx();
  const [catFilter, setCatFilter] = useState('all');
  const [bioSearch, setBioSearch] = useState('');
  const [lastQuickSaved, setLastQuickSaved] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const [skippedUnits, setSkippedUnits] = useState([]);
  const [scanUndoSnapshot, setScanUndoSnapshot] = useState(null);
  const searchInputRef = useRef(null);
  const scanInputRef = useRef(null);
  const scanAbortRef = useRef(null);
  const bioRef = useRef(p.bio);
  bioRef.current = p.bio;

  useEffect(() => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
    setLastQuickSaved(null);
    setBioSearch('');
    setScanLoading(false);
    setScanError('');
    setSkippedUnits([]);
    setScanUndoSnapshot(null);
    setCatFilter('all');
  }, [p.id]);

  useEffect(() => {
    return () => {
      if (scanAbortRef.current) {
        scanAbortRef.current.abort();
      }
    };
  }, []);

  const unverifiedKeys = Object.keys(unverifiedBio);

  // Si se confirmaron todos mientras el filtro "Por verificar" estaba activo, volver a "Todos"
  useEffect(() => {
    if (catFilter === 'unverified' && unverifiedKeys.length === 0) {
      setCatFilter('all');
    }
  }, [catFilter, unverifiedKeys.length]);

  const confirmBioField = (k) => {
    setUnverifiedBio(prev => {
      if (!prev[k]) return prev;
      const next = { ...prev };
      delete next[k];
      return next;
    });
  };

  const confirmAllBioFields = () => {
    setUnverifiedBio({});
    setScanUndoSnapshot(null);
    setSkippedUnits([]);
  };

  const handleBioValueChange = (k, rawVal) => {
    set('bio.' + k, sanitizeNumInput(rawVal, false));
    if (unverifiedBio[k]) {
      confirmBioField(k);
    }
  };

  const handleHemogramaChange = (k, rawVal) => {
    const cleaned = sanitizeNumInput(rawVal, false);
    upd(prev => {
      const prevBio = prev.bio || {};
      const prevHemo = normalizeHemogramaData(prevBio.hemograma, prevBio.hemoglobina);
      const nextBio = {
        ...prevBio,
        hemograma: {
          ...prevHemo,
          [k]: cleaned
        }
      };
      if (k === 'hemoglobina') {
        nextBio.hemoglobina = cleaned;
      }
      return { ...prev, bio: nextBio };
    });
    if (k === 'hemoglobina' && unverifiedBio.hemoglobina) {
      confirmBioField('hemoglobina');
    }
  };

  const handleClearHemograma = () => {
    upd(prev => ({
      ...prev,
      bio: {
        ...(prev.bio || {}),
        hemoglobina: '',
        hemograma: { ...HEMOGRAMA_DEFAULT_STATE }
      }
    }));
    if (unverifiedBio.hemoglobina) {
      confirmBioField('hemoglobina');
    }
  };

  const handleCancelLabScan = () => {
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
    setScanLoading(false);
  };

  const handleUndoLabScan = () => {
    if (!scanUndoSnapshot) return;
    const { prevValues, keys } = scanUndoSnapshot;
    upd(prev => {
      const nextBio = { ...(prev.bio || {}) };
      const nextHemo = normalizeHemogramaData(nextBio.hemograma, nextBio.hemoglobina);
      let touchedHemo = false;
      keys.forEach(k => {
        const restored = prevValues[k] ?? '';
        nextBio[k] = restored;
        if (k === 'hemoglobina') {
          nextHemo.hemoglobina = restored;
          touchedHemo = true;
        }
      });
      if (touchedHemo) {
        nextBio.hemograma = nextHemo;
      }
      return { ...prev, bio: nextBio };
    });
    setUnverifiedBio(prev => {
      const next = { ...prev };
      keys.forEach(k => delete next[k]);
      return next;
    });
    setScanUndoSnapshot(null);
    setSkippedUnits([]);
    setScanError('');
  };

  const handleScanLabsFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || scanLoading) return;

    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
    }
    const ctrl = new AbortController();
    scanAbortRef.current = ctrl;

    setScanLoading(true);
    setScanError('');
    setSkippedUnits([]);

    try {
      const result = await scanClinicalDocument({
        file,
        tipo: 'laboratorios',
        signal: ctrl.signal
      });

      if (ctrl.signal.aborted || scanAbortRef.current !== ctrl) return;

      const omitted = Array.isArray(result.omitidosPorUnidad) ? result.omitidosPorUnidad : [];

      if (!result.documentoValido || !result.valores || typeof result.valores !== 'object') {
        setScanError(
          result.motivoInvalido ||
            'La imagen está borrosa o no contiene parámetros bioquímicos válidos. El formulario no fue modificado.'
        );
        return;
      }

      const validBioKeys = new Set([...BIO.map(b => b.k), 'hemoglobina']);
      const extractedEntries = [];
      for (const [k, entry] of Object.entries(result.valores)) {
        if (!validBioKeys.has(k)) continue;
        if (!entry || entry.valor === null || entry.valor === undefined) continue;
        const cleaned = formatScannedDecimal(entry.valor);
        if (!cleaned) continue;
        extractedEntries.push([k, cleaned, entry]);
      }

      if (extractedEntries.length === 0) {
        if (omitted.length > 0) {
          const detail = omitted
            .map(o => `${o.label} (${o.unidadOriginal}; esperado ${o.unidadEsperada})`)
            .join(', ');
          setScanError(
            `Se omitieron parámetros por unidad incompatible para evitar errores clínicos. Ingréselos manualmente tras convertir: ${detail}.`
          );
          return;
        }
        setScanError(
          result.motivoInvalido ||
            'No se encontraron valores numéricos compatibles con los paneles bioquímicos del formulario.'
        );
        return;
      }

      const appliedKeys = extractedEntries.map(([k]) => k);
      const newUnverified = {};
      const latestBio = bioRef.current || {};
      const capturedPrevValues = {};
      extractedEntries.forEach(([k, , entry]) => {
        capturedPrevValues[k] = k === 'hemoglobina'
          ? (latestBio.hemograma?.hemoglobina ?? latestBio.hemoglobina ?? '')
          : (latestBio[k] ?? '');
        newUnverified[k] = {
          unidadOriginal: entry.unidadOriginal || null,
          unidadConvertida: Boolean(entry.unidadConvertida)
        };
      });

      // Rellenar únicamente los campos extraídos, preservando los datos previos en el resto
      upd(prev => {
        const nextBio = { ...(prev.bio || {}) };
        const nextHemo = normalizeHemogramaData(nextBio.hemograma, nextBio.hemoglobina);
        let touchedHemo = false;
        extractedEntries.forEach(([k, cleaned]) => {
          nextBio[k] = cleaned;
          if (k === 'hemoglobina') {
            nextHemo.hemoglobina = cleaned;
            touchedHemo = true;
          }
        });
        if (touchedHemo) {
          nextBio.hemograma = nextHemo;
        }
        return { ...prev, bio: nextBio };
      });

      setUnverifiedBio(prev => ({ ...prev, ...newUnverified }));
      setScanUndoSnapshot({ prevValues: capturedPrevValues, keys: appliedKeys });
      setSkippedUnits(omitted);
      setBioSearch('');
      // Mostrar inmediatamente los campos recién escaneados sin quedar ocultos tras un filtro previo
      setCatFilter('unverified');
    } catch (err) {
      if (err?.name === 'AbortError' || ctrl.signal.aborted || scanAbortRef.current !== ctrl) return;
      setScanError(
        err?.message || 'No se pudo analizar el documento en este momento. Intente nuevamente.'
      );
    } finally {
      if (scanAbortRef.current === ctrl) {
        scanAbortRef.current = null;
        setScanLoading(false);
      }
    }
  };

  const renderVerifyControl = (b) => {
    const meta = unverifiedBio[b.k];
    if (!meta) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => confirmBioField(b.k)}
          className="min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] px-3 py-1.5 rounded-full border border-warn-border bg-warn-soft text-warn text-xs font-semibold hover:brightness-95 transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          title="Valor autocompletado por escáner. Haga clic para confirmar tras verificar contra el informe."
          aria-label={`Confirmar valor escaneado de ${b.n}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Verificar</span>
        </button>
        {meta.unidadConvertida && meta.unidadOriginal && (
          <span className="text-[11px] text-warn font-medium leading-tight">
            Convertido de {meta.unidadOriginal} → {b.u}
          </span>
        )}
      </div>
    );
  };

  const normalizeSearch = (str) =>
    String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const normQuery = normalizeSearch(bioSearch.trim());
  const chemAbnormalItems = c.bio.filter(b => b.v != null && b.flag && b.flag.level !== 'ok');
  const hemoAlteredItems = c.hemograma?.alteredItems || [];
  const abnormalItems = [...chemAbnormalItems, ...hemoAlteredItems];
  const chemFilledCount = c.bio.filter(b => b.v != null).length;
  const formulaCtx = useFormulaInspector();
  const hemoFilledCount = c.hemograma?.filledCount || 0;
  const filledCount = chemFilledCount + hemoFilledCount;
  const totalBioParamCount = c.bio.length + (c.hemograma?.items?.length || 0);

  const btVal = num(p.bio.bilirrubinaTotal);
  const bdVal = num(p.bio.bilirrubinaDirecta);
  const biliMismatch = btVal != null && bdVal != null && bdVal > btVal;

  const effectiveFilter = normQuery ? 'all' : catFilter;

  const matchesBioQuery = (b) => {
    if (!normQuery) return true;
    return normalizeSearch(b.n).includes(normQuery) || normalizeSearch(b.s).includes(normQuery);
  };

  const hemoWholeModuleMatch = Boolean(normQuery && normalizeSearch('hemograma biometria hematica').includes(normQuery));
  const hemoSecLabelMap = {};
  (c.hemograma?.bySection || []).forEach(sec => {
    hemoSecLabelMap[sec.id] = normalizeSearch(sec.label);
  });
  const matchesHemoQuery = (b) => {
    if (!normQuery) return true;
    if (hemoWholeModuleMatch) return true;
    return (
      matchesBioQuery(b) ||
      (hemoSecLabelMap[b.section] && hemoSecLabelMap[b.section].includes(normQuery))
    );
  };

  const hemoQueryMatches = normQuery ? (c.hemograma?.items || []).filter(matchesHemoQuery) : [];
  const quickMatches = normQuery
    ? [...c.bio.filter(matchesBioQuery), ...hemoQueryMatches].slice(0, 4)
    : [];

  const visibleCats = effectiveFilter === 'hemograma'
    ? []
    : BIO_CATS
        .filter(cat => effectiveFilter === 'all' || effectiveFilter === 'altered' || effectiveFilter === 'unverified' || cat.id === effectiveFilter)
        .map(cat => ({
          ...cat,
          items: c.bio.filter(b => {
            if (b.cat !== cat.id) return false;
            if (effectiveFilter === 'altered' && (!b.flag || b.flag.level === 'ok')) return false;
            if (effectiveFilter === 'unverified' && !unverifiedBio[b.k]) return false;
            if (normQuery && !matchesBioQuery(b)) return false;
            return true;
          })
        }))
        .filter(cat => cat.items.length > 0);

  const showHemogramaSection =
    effectiveFilter === 'all' ||
    effectiveFilter === 'hemograma' ||
    (effectiveFilter === 'altered' && hemoAlteredItems.length > 0) ||
    (effectiveFilter === 'unverified' && Boolean(unverifiedBio.hemoglobina));

  const showHemogramaBlock = normQuery
    ? hemoQueryMatches.length > 0
    : showHemogramaSection;

  const handleQuickDone = (b) => {
    const valStr = b.isHemograma
      ? (c.hemograma?.values?.[b.k] ?? '')
      : (p.bio[b.k] ?? '');
    if (String(valStr).trim() !== '') {
      setLastQuickSaved({ label: b.isHemograma ? b.n : b.s, val: valStr, unit: b.u, flag: b.flag });
    }
    setBioSearch('');
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const sexLabel = p.gen.sexo === 'F' ? 'Femenino' : p.gen.sexo === 'M' ? 'Masculino' : null;
  const ageLabel = p.gen.edad ? `${p.gen.edad} años` : (p.gen.edadMeses ? `${p.gen.edadMeses} meses` : null);
  const physContextLabel = c.isEmbarazada && c.isPediatrico
    ? 'Gestación adolescente'
    : c.isEmbarazada
      ? 'Gestación'
      : 'Pediatría';

  const focusBioField = (k, isHemograma = false) => {
    setBioSearch('');
    setCatFilter(isHemograma ? 'hemograma' : 'all');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
        const prefix = isHemograma
          ? (isDesktop ? 'f-hemo-' : 'f-hemo-m-')
          : (isDesktop ? 'f-bio-' : 'f-bio-m-');
        const el = document.getElementById(prefix + k);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      });
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-12 items-start">
      {/* Columna principal: Química sanguínea + Hemograma completo SIS (MINSAL) */}
      <div className="grid gap-6 min-w-0 xl:col-span-8">
      <section className="card p-5 sm:p-6 min-w-0">
        {/* Franja compacta interactiva en vivo para móvil/tablet (< xl) */}
        <div className="xl:hidden flex flex-wrap items-center gap-2 mb-4">
          <button
            type="button"
            onClick={(e) => formulaCtx?.openFormula('egfr', null, e.currentTarget)}
            className="pill na cursor-pointer hover:border-brand transition-colors min-h-[34px] touch-manipulation"
            title="Ver fórmula y pasos CKD-EPI 2021"
          >
            TFG <strong className="num tabular-nums text-ink">{c.egfr != null ? `${f1(c.egfr)} mL/min` : '—'}</strong>
            <span className="font-mono text-[10px] text-brand-dark font-bold ml-0.5" aria-hidden="true">fx</span>
          </button>
          <button
            type="button"
            onClick={(e) => formulaCtx?.openFormula('calcio_corregido', null, e.currentTarget)}
            className="pill na cursor-pointer hover:border-brand transition-colors min-h-[34px] touch-manipulation"
            title="Ver fórmula de Payne"
          >
            Ca corr. <strong className="num tabular-nums text-ink">{c.caCorregido != null ? `${f1(c.caCorregido)} mg/dL` : '—'}</strong>
            <span className="font-mono text-[10px] text-brand-dark font-bold ml-0.5" aria-hidden="true">fx</span>
          </button>
          {c.hemograma?.rtl && (
            <button
              type="button"
              onClick={(e) => formulaCtx?.openFormula('rtl', null, e.currentTarget)}
              className={`pill ${c.hemograma.rtl.level} cursor-pointer min-h-[34px] touch-manipulation`}
              title="Ver fórmula RTL"
            >
              RTL <strong className="num tabular-nums">{f0(c.hemograma.rtl.value)}</strong>
            </button>
          )}
          {c.hemograma?.anemia && (
            <button
              type="button"
              onClick={(e) => formulaCtx?.openFormula('anemia', null, e.currentTarget)}
              className={`pill ${c.hemograma.anemia.level} cursor-pointer min-h-[34px] touch-manipulation`}
              title="Ver clasificación morfológica de anemia"
            >
              Anemia · <strong className="num tabular-nums">Hb {c.hemograma.anemia.hb}</strong>
            </button>
          )}
          <span className={`pill ${abnormalItems.length > 0 ? 'warn' : 'ok'}`}>
            Alterados <strong className="num tabular-nums">{abnormalItems.length}</strong>
          </span>
        </div>

        <div className="flex flex-col 2xl:flex-row 2xl:items-start 2xl:justify-between gap-4 mb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="h3 mb-0">Parámetros bioquímicos</h3>
              <FxBtn id="bio_rangos" variant="chip" label="Origen rangos" />
              {sexLabel ? (
                <span className="pill na">
                  Ref: {sexLabel}{ageLabel ? ` · ${ageLabel}` : ''}
                </span>
              ) : (
                <span className="pill warn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Indique sexo en «Paciente»
                </span>
              )}
            </div>
            <p className="text-xs text-muted tabular-nums">
              {filledCount > 0
                ? `${filledCount} de ${totalBioParamCount} registrados${abnormalItems.length > 0 ? ` · ${abnormalItems.length} fuera de rango` : ''}`
                : `${totalBioParamCount} parámetros disponibles (Química Sanguínea + Hemograma SIS)`}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                ref={scanInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={handleScanLabsFile}
                disabled={scanLoading}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] w-full sm:w-auto justify-center flex items-center gap-2"
                onClick={() => scanInputRef.current?.click()}
                disabled={scanLoading}
                aria-busy={scanLoading}
              >
                {scanLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
                    <span>Analizando documento...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-brand shrink-0" />
                    <span>Escanear laboratorios</span>
                  </>
                )}
              </button>
              <span className="text-xs text-muted">
                Foto con cámara, imagen o PDF (&lt; 3 MB)
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full 2xl:w-auto shrink-0">
            <div className="w-full sm:w-44">
              <label htmlFor="f-bio-fecha" className="lbl text-xs mb-1">Fecha de exámenes</label>
              <input
                id="f-bio-fecha"
                type="date"
                className="inp min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
                value={p.bio.fecha ?? ''}
                onChange={e => set('bio.fecha', e.target.value)}
                aria-label="Fecha de los exámenes de laboratorio"
              />
            </div>

            <div className="w-full sm:flex-1 2xl:flex-none 2xl:w-72">
              <label htmlFor="f-bio-search" className="lbl text-xs mb-1">Buscar e ingresar rápido</label>
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  id="f-bio-search"
                  type="text"
                  className="inp pl-9 pr-11 min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
                  placeholder="Ej. glucosa, Hb, MCV, plaquetas, TGO..."
                  value={bioSearch}
                  onChange={e => setBioSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && quickMatches.length > 0) {
                      e.preventDefault();
                      const firstInput = document.getElementById('f-bio-quick-' + quickMatches[0].k);
                      if (firstInput) firstInput.focus();
                    }
                  }}
                  aria-label="Buscar parámetro bioquímico o de hemograma para ingreso rápido"
                />
                {bioSearch && (
                  <button
                    type="button"
                    onClick={() => setBioSearch('')}
                    className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center text-muted hover:text-ink"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Estado de carga, errores de escáner o revisión clínica de campos autocompletados */}
        {scanLoading && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 p-3 rounded-xl bg-brand-soft/60 border border-brand/30 text-xs text-ink flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
              <span>
                <strong>Analizando documento...</strong> Extrayendo únicamente valores bioquímicos numéricos (se omiten datos personales).
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelLabScan}
              className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-xs shrink-0"
            >
              Cancelar
            </button>
          </div>
        )}

        {scanError && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-warn-soft border border-warn-border text-xs text-ink flex items-start justify-between gap-2.5"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
              <span className="leading-snug">{scanError}</span>
            </div>
            <button
              type="button"
              onClick={() => setScanError('')}
              className="min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center text-muted hover:text-ink shrink-0 -my-2 -mr-2"
              aria-label="Cerrar aviso del escáner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {unverifiedKeys.length > 0 && !scanLoading && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 p-3.5 rounded-xl bg-warn-soft/50 border border-warn-border grid gap-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="pill warn num tabular-nums">
                  {unverifiedKeys.length} {unverifiedKeys.length === 1 ? 'campo escaneado' : 'campos escaneados'} por verificar
                </span>
                <span className="text-muted leading-snug">
                  Revise los campos resaltados contra el informe original y verifique también la «Fecha de exámenes».
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                {catFilter !== 'unverified' && (
                  <button
                    type="button"
                    onClick={() => { setBioSearch(''); setCatFilter('unverified'); }}
                    className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-xs flex-1 sm:flex-none justify-center"
                  >
                    Ver solo por verificar
                  </button>
                )}
                {scanUndoSnapshot && (
                  <button
                    type="button"
                    onClick={handleUndoLabScan}
                    className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-xs flex-1 sm:flex-none justify-center flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Deshacer escaneo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={confirmAllBioFields}
                  className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-xs flex-1 sm:flex-none justify-center flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Confirmar todos</span>
                </button>
              </div>
            </div>
            {skippedUnits.length > 0 && (
              <div className="pt-2 border-t border-warn-border/70 text-ink flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                <span className="leading-snug">
                  <strong>Omitidos por unidad incompatible (ingreso manual requerido):</strong>{' '}
                  {skippedUnits.map(o => `${o.label} (${o.unidadOriginal}; esperado ${o.unidadEsperada})`).join(', ')}.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Confirmación breve en formato píldora tras guardar desde ingreso rápido */}
        {lastQuickSaved && !normQuery && (
          <div role="status" aria-live="polite" className="mb-4 flex flex-wrap items-center gap-2">
            <span className="alert-pill ok">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Registrado: <strong>{lastQuickSaved.label}</strong> = <strong className="num tabular-nums">{lastQuickSaved.val} {lastQuickSaved.unit}</strong>
              </span>
            </span>
            {lastQuickSaved.flag && <Pill f={lastQuickSaved.flag} />}
            <button
              type="button"
              onClick={() => setLastQuickSaved(null)}
              className="btn btn-sm min-h-[44px] sm:min-h-[42px] px-2.5 text-muted"
              aria-label="Cerrar confirmación"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Panel de ingreso rápido arriba sin necesidad de hacer scroll */}
        {normQuery && quickMatches.length > 0 && (
          <div className="mb-5 p-4 rounded-2xl bg-sunken border border-brand/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="pill ok">Ingreso rápido ({quickMatches.length} {quickMatches.length === 1 ? 'coincidencia' : 'coincidencias'})</span>
              <span className="text-xs text-muted">Escriba el valor y presione Enter o «Listo»</span>
            </div>
            <div className="grid gap-3">
              {quickMatches.map(b => {
                const isUnverified = Boolean(unverifiedBio[b.k]);
                const quickVal = b.isHemograma
                  ? (c.hemograma?.values?.[b.k] ?? '')
                  : (p.bio[b.k] ?? '');
                return (
                <div
                  key={'quick-' + (b.isHemograma ? 'h-' : '') + b.k}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0 ${isUnverified ? 'border-warn bg-warn-soft/25' : 'border-line bg-surface'}`}
                >
                  <div className="min-w-0 grid gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={'f-bio-quick-' + b.k} className="text-sm font-semibold text-ink">
                        {b.n}
                      </label>
                      {b.isHemograma && <span className="pill na text-[11px]">Hemograma</span>}
                      {b.flag && <Pill f={b.flag} />}
                    </div>
                    {renderVerifyControl(b)}
                    <div className="text-xs text-muted">
                      Ref: <span className="num tabular-nums font-medium text-ink">{b.ref}</span> ({b.u})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto sm:shrink-0 min-w-0">
                    <div className="flex-1 sm:flex-none sm:w-28">
                      <input
                        id={'f-bio-quick-' + b.k}
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        className={`inp min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] num tabular-nums ${isUnverified ? 'border-warn bg-warn-soft/40' : ''}`}
                        placeholder="Valor"
                        value={quickVal}
                        onKeyDown={e => {
                          if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickDone(b);
                          }
                        }}
                        onChange={e => b.isHemograma ? handleHemogramaChange(b.k, e.target.value) : handleBioValueChange(b.k, e.target.value)}
                      />
                    </div>
                    <span className="text-xs text-muted shrink-0 max-w-20 truncate">{b.u}</span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] px-4 shrink-0"
                      onClick={() => handleQuickDone(b)}
                    >
                      Listo
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Alertas clínicas de contexto y consistencia en formato píldora */}
        {(c.isPediatrico || c.isEmbarazada || biliMismatch) && (
          <div className="mb-4 flex flex-col gap-2">
            {(c.isPediatrico || c.isEmbarazada) && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill warn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Contexto {physContextLabel}
                </span>
                <span className="text-xs text-muted">
                  Rangos de referencia de adultos no gestantes: interpretar fosfatasa alcalina, creatinina y hemoglobina según edad/trimestre.
                </span>
              </div>
            )}

            {biliMismatch && (
              <div className="flex flex-wrap items-center gap-2" role="alert">
                <span className="pill crit">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Revisar digitación de bilirrubinas
                </span>
                <span className="text-xs text-crit num tabular-nums">
                  Directa ({bdVal} mg/dL) &gt; Total ({btVal} mg/dL). Verifique los valores de laboratorio.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Filtros rápidos por panel clínico */}
        <div className={`relative ${visibleCats.length > 0 ? 'mb-5' : ''}`}>
          <div
            className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 pb-1.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
            role="group"
            aria-label="Filtrar por panel bioquímico"
          >
            <button
              type="button"
              aria-pressed={effectiveFilter === 'all'}
              className={`btn btn-sm text-xs shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] ${effectiveFilter === 'all' ? 'btn-primary' : ''}`}
              onClick={() => { setBioSearch(''); setCatFilter('all'); }}
            >
              Todos (<span className="num tabular-nums">{totalBioParamCount}</span>)
            </button>
            <button
              type="button"
              aria-pressed={effectiveFilter === 'hemograma'}
              className={`btn btn-sm text-xs shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] ${effectiveFilter === 'hemograma' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setBioSearch(''); setCatFilter('hemograma'); }}
            >
              Hemograma (SIS)
              {hemoFilledCount > 0 && <span className="ml-0.5 opacity-80 num tabular-nums">({hemoFilledCount})</span>}
            </button>
            {unverifiedKeys.length > 0 && (
              <button
                type="button"
                aria-pressed={effectiveFilter === 'unverified'}
                className={`btn btn-sm text-xs shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] ${effectiveFilter === 'unverified' ? 'btn-primary' : 'border-warn text-warn bg-warn-soft/50 hover:bg-warn-soft hover:border-warn hover:text-warn'}`}
                onClick={() => { setBioSearch(''); setCatFilter('unverified'); }}
              >
                Por verificar (<span className="num tabular-nums">{unverifiedKeys.length}</span>)
              </button>
            )}
            {abnormalItems.length > 0 && (
              <button
                type="button"
                aria-pressed={effectiveFilter === 'altered'}
                className={`btn btn-sm text-xs shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] ${effectiveFilter === 'altered' ? 'btn-primary' : ''}`}
                onClick={() => { setBioSearch(''); setCatFilter('altered'); }}
              >
                Alterados (<span className="num tabular-nums">{abnormalItems.length}</span>)
              </button>
            )}
            {BIO_CATS.map(cat => {
              const catItems = c.bio.filter(b => b.cat === cat.id);
              const catFilled = catItems.filter(b => b.v != null).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={effectiveFilter === cat.id}
                  className={`btn btn-sm text-xs shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] ${effectiveFilter === cat.id ? 'btn-primary' : ''}`}
                  onClick={() => { setBioSearch(''); setCatFilter(cat.id); }}
                >
                  {cat.label}
                  {catFilled > 0 && <span className="ml-0.5 opacity-80 num tabular-nums">({catFilled})</span>}
                </button>
              );
            })}
          </div>
        </div>

        {visibleCats.length === 0 ? (
          !showHemogramaBlock && (
            <div className="p-6 text-center text-sm text-muted border border-dashed border-line rounded-2xl grid gap-3 justify-items-center">
              <div>
                {bioSearch
                  ? `No se encontraron parámetros que coincidan con «${bioSearch}».`
                  : 'No hay parámetros alterados registrados en este momento.'}
              </div>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] sm:min-h-[42px]"
                onClick={() => { setBioSearch(''); setCatFilter('all'); }}
              >
                Ver todos los paneles
              </button>
            </div>
          )
        ) : (
          <>
            {/* Vista Móvil (1 col) y Tablet Vertical (2 cols): Tarjetas táctiles sin desbordamiento */}
            <div className="lg:hidden grid gap-6 mb-3">
              {visibleCats.map(cat => {
                const filledInCat = cat.items.filter(b => b.v != null).length;
                return (
                  <div key={cat.id} className="grid gap-3">
                    <div className="flex items-center justify-between border-b border-line pb-1.5 px-0.5">
                      <span className="eyebrow text-brand">{cat.label}</span>
                      <span className="text-xs text-muted num tabular-nums">{filledInCat}/{cat.items.length}</span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {cat.items.map(b => {
                        const isUnverified = Boolean(unverifiedBio[b.k]);
                        return (
                          <div
                            key={b.k}
                            className={`p-4 border rounded-xl grid gap-2.5 min-w-0 ${isUnverified ? 'border-warn bg-warn-soft/25' : 'border-line bg-surface'}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2.5">
                              <label htmlFor={'f-bio-m-' + b.k} className="text-xs font-semibold text-ink leading-snug">
                                {b.n}
                              </label>
                              <div>
                                {b.flag ? <Pill f={b.flag} /> : <span className="text-muted text-xs">Sin dato</span>}
                              </div>
                            </div>
                            {isUnverified && renderVerifyControl(b)}
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs text-muted min-w-0 leading-snug">
                                Ref: <span className="num tabular-nums font-medium text-ink">{b.ref}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="w-24">
                                  <input
                                    id={'f-bio-m-' + b.k}
                                    type="number"
                                    min="0"
                                    step="any"
                                    className={`inp num tabular-nums min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-center ${isUnverified ? 'border-warn bg-warn-soft/40' : ''}`}
                                    inputMode="decimal"
                                    placeholder="—"
                                    value={p.bio[b.k] ?? ''}
                                    onKeyDown={e => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); }}
                                    onChange={e => handleBioValueChange(b.k, e.target.value)}
                                    aria-label={b.n}
                                  />
                                </div>
                                <span className="text-xs text-muted whitespace-nowrap shrink-0 w-12">{b.u}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vista Tablet Horizontal y Escritorio (>= 1024 px): Tabla responsiva Stitch */}
            <div className="hidden lg:block table-responsive max-h-[68vh] overflow-y-auto">
              <table className="tbl w-full">
                <thead>
                  <tr>
                    <th>Parámetro</th>
                    <th>Valor</th>
                    <th>Referencia</th>
                    <th>Interpretación</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCats.map(cat => {
                    const filledInCat = cat.items.filter(b => b.v != null).length;
                    return (
                      <React.Fragment key={cat.id}>
                        <tr className="bg-sunken">
                          <td colSpan={4} className="py-2.5 px-3 border-y border-line bg-bg">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold uppercase tracking-wider text-brand">{cat.label}</span>
                              <span className="text-xs text-muted num tabular-nums">{filledInCat} / {cat.items.length}</span>
                            </div>
                          </td>
                        </tr>
                        {cat.items.map(b => {
                          const isUnverified = Boolean(unverifiedBio[b.k]);
                          return (
                            <tr key={b.k} className={isUnverified ? '!bg-warn-soft/30 hover:!bg-warn-soft/50' : undefined}>
                              <td className="font-medium leading-snug text-ink">
                                <div className="grid gap-1.5">
                                  <span>{b.n}</span>
                                  {isUnverified && renderVerifyControl(b)}
                                </div>
                              </td>
                              <td>
                                <div className="flex items-center gap-2">
                                  <div className="w-24 shrink-0">
                                    <input
                                      id={'f-bio-' + b.k}
                                      type="number"
                                      min="0"
                                      step="any"
                                      className={`inp num tabular-nums text-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] px-2.5 ${isUnverified ? 'border-warn bg-warn-soft/40' : ''}`}
                                      inputMode="decimal"
                                      value={p.bio[b.k] ?? ''}
                                      onKeyDown={e => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); }}
                                      onChange={e => handleBioValueChange(b.k, e.target.value)}
                                      autoComplete="off"
                                      aria-label={b.n}
                                    />
                                  </div>
                                  <span className="text-xs text-muted whitespace-nowrap">{b.u}</span>
                                </div>
                              </td>
                              <td className="num tabular-nums text-muted text-xs leading-snug whitespace-nowrap">{b.ref}</td>
                              <td className="min-w-0">{b.flag ? <Pill f={b.flag} /> : <span className="text-muted text-xs">Sin dato</span>}</td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        {visibleCats.length > 0 && (
          <p className="hint mt-4">
            Rangos de referencia clínicos estándar para adultos (IFCC / ADA / KDOQI; ajustados automáticamente por sexo en creatinina, ácido úrico, perfil hepático, CPK y HDL). Incluye perfil hepático, enzimas pancreáticas y musculares, electrolitos (sodio, potasio, cloro, calcio, fósforo, magnesio) y PCR.
          </p>
        )}
      </section>

      {/* Perfil completo de Hemograma (Biometría Hemática — formato SIS MINSAL) */}
      {showHemogramaBlock && (
        <HemogramaSection
          hemograma={c.hemograma}
          patientId={p.id}
          onChange={handleHemogramaChange}
          onClear={handleClearHemograma}
          onlyAltered={!normQuery && effectiveFilter === 'altered'}
          onlyUnverified={!normQuery && effectiveFilter === 'unverified'}
          searchQuery={bioSearch}
          unverifiedHb={unverifiedBio.hemoglobina || null}
          onConfirmHb={() => confirmBioField('hemoglobina')}
          Pill={Pill}
        />
      )}
      </div>

      {/* Panel lateral en vivo */}
      <aside className="grid gap-5 sm:grid-cols-2 xl:grid-cols-1 xl:col-span-4 xl:sticky xl:top-[9.5rem] xl:max-h-[calc(100vh-10.5rem)] xl:overflow-y-auto min-w-0">
        <section className="card p-5 grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="eyebrow">Tasa de Filtración Glomerular (CKD-EPI 2021)</div>
            <FxBtn id="egfr" />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="num tabular-nums text-2xl font-semibold text-ink">{c.egfr != null ? f1(c.egfr) : '—'}</span>
            <span className="text-xs text-muted">mL/min/1.73 m²</span>
          </div>
          {c.egfrFlag && <div><Pill f={c.egfrFlag} /></div>}
          <div className="text-xs text-muted">
            {c.egfrStage || 'Requiere creatinina sérica, edad y sexo del paciente.'}
          </div>
          <FxLine id="egfr" />
        </section>

        <section className="card p-5 grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="eyebrow">Calcio Corregido por Albúmina</div>
            <FxBtn id="calcio_corregido" />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="num tabular-nums text-2xl font-semibold text-ink">{c.caCorregido != null ? f1(c.caCorregido) : '—'}</span>
            <span className="text-xs text-muted">mg/dL</span>
          </div>
          {c.caCorregidoFlag && <div><Pill f={c.caCorregidoFlag} /></div>}
          <div className="text-xs text-muted">
            {c.caCorregido != null ? 'Fórmula de Payne: Ca + 0.8 × (4.0 − Albúmina).' : 'Requiere calcio y albúmina sérica.'}
          </div>
          <FxLine id="calcio_corregido" />
        </section>

        <section className="card p-5 grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="eyebrow">Recuento Total de Linfocitos (RTL)</div>
            <FxBtn id="rtl" />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="num tabular-nums text-2xl font-semibold text-ink">
              {c.hemograma?.rtl ? f0(c.hemograma.rtl.value) : '—'}
            </span>
            <span className="text-xs text-muted">células/mm³</span>
          </div>
          {c.hemograma?.rtl && <div><Pill f={c.hemograma.rtl.flag} /></div>}
          <div className="text-xs text-muted">
            {c.hemograma?.rtl
              ? `${c.hemograma.rtl.sourceLabel} (${c.hemograma.rtl.range}).`
              : 'Requiere Linfocitos # o Glóbulos Blancos + Linfocitos % en Hemograma.'}
          </div>
          <FxLine id="rtl" />
          {c.hemograma?.anemia && (
            <div className="pt-2 mt-1 border-t border-line grid gap-1.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="eyebrow flex items-center gap-1.5">
                  <span>Anemia (orientativa)</span>
                  <FxBtn id="anemia" />
                </div>
                <Pill f={{ level: c.hemograma.anemia.level, label: c.hemograma.anemia.shortLabel, dir: '↓' }} />
              </div>
              <div className="text-xs font-semibold text-ink leading-snug break-words">
                {c.hemograma.anemia.title}
              </div>
            </div>
          )}
        </section>

        {/* Resumen en vivo de valores fuera de rango */}
        <section className="card p-5 sm:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="eyebrow">Hallazgos alterados</div>
            <span className={`pill num tabular-nums ${abnormalItems.length > 0 ? 'warn' : 'ok'}`}>
              {abnormalItems.length}
            </span>
          </div>
          {abnormalItems.length === 0 ? (
            <p className="text-xs text-muted">
              {filledCount > 0 ? 'Todos los parámetros registrados están dentro de rango.' : 'Sin hallazgos alterados registrados.'}
            </p>
          ) : (
            <ul className="grid gap-2 max-h-64 overflow-y-auto pr-0.5">
              {abnormalItems.map(b => (
                <li key={(b.isHemograma ? 'h-' : '') + b.k}>
                  <button
                    type="button"
                    onClick={() => focusBioField(b.k, Boolean(b.isHemograma))}
                    className="w-full text-left text-xs p-3 rounded-xl bg-sunken border border-line hover:border-brand transition-colors grid gap-1.5 min-h-[44px]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-ink leading-snug">
                        {b.isHemograma ? b.n : (b.s.charAt(0).toUpperCase() + b.s.slice(1))}
                      </span>
                      <span className="num tabular-nums text-xs font-semibold text-ink shrink-0">{b.v} {b.u}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="num tabular-nums text-xs text-muted">Ref: {b.ref}</span>
                      <Pill f={b.flag} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}

function SubC() {
  const { p, c, set } = useCtx();
  const t = c.tamizaje;
  return (
    <div className="grid gap-6">
      {c.refeeding.isRisk && (
        <section className="card p-5 sm:p-6 grid gap-3" role="alert">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill crit">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Alto riesgo de síndrome de realimentación (NICE / ASPEN)
            </span>
            <span className="pill warn">Vigilar P, K y Mg cada 12–24 h</span>
            <FxBtn id="refeeding" variant="chip" label="Criterios y origen" />
          </div>
          <p className="text-sm text-ink leading-relaxed">
            Factores detectados: <strong>{c.refeeding.reasons.join('; ')}</strong>.
          </p>
          <p className="text-xs text-muted leading-relaxed">
            Recomendación: Iniciar alimentación a <span className="num tabular-nums font-medium text-ink">10–20 kcal/kg/día</span> (ASPEN 2020; iniciar ≤ 10 kcal/kg/día en riesgo muy alto NICE CG32), suplementar tiamina antes de los hidratos de carbono y monitorizar electrolitos.
          </p>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-2 items-start">
        <section className="card p-5 sm:p-6">
          <h3 className="h3">Síntomas digestivos</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {SINT.map(([k, n]) => <Check key={k} path={'clin.sint.' + k} label={n} />)}
          </div>
        </section>
        <section className="card p-5 sm:p-6">
          <h3 className="h3">Patologías coexistentes</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {PATOL.map(([k, n]) => <Check key={k} path={'clin.pat.' + k} label={n} />)}
          </div>
        </section>
      </div>
      <section className="card p-5 sm:p-6">
        <h3 className="h3">Exploración física enfocada en nutrición</h3>
        <div className="grid gap-5 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          <Field label="Pérdida de masa muscular" hint="Temporales, clavículas, hombros, interóseos, cuádriceps">
            <Sel path="clin.musculo" options={SEV} />
          </Field>
          <Field label="Pérdida de grasa subcutánea" hint="Región orbital, tríceps, costillas">
            <Sel path="clin.grasa" options={SEV} />
          </Field>
          <Field label="Edema"><Sel path="clin.edema" options={EDEMA} /></Field>
          <Field label="Ascitis"><Sel path="clin.ascitis" options={[['no', 'Ausente'], ['si', 'Presente']]} /></Field>
          <Field label="Fuerza de prensión"><Sel path="clin.fuerza" options={[['', 'No evaluada'], ['normal', 'Normal'], ['disminuida', 'Disminuida']]} /></Field>
          <Field label="Estado de hidratación"><Sel path="clin.hidratacion" options={[['', 'No evaluado'], ['normal', 'Normal'], ['deshidratacion', 'Deshidratación'], ['sobrecarga', 'Sobrecarga de líquidos']]} /></Field>
          <Field label="Piel, cabello y uñas" className="md:col-span-1"><In path="clin.piel" /></Field>
          <Field label="Cavidad oral y dentición" className="md:col-span-1"><In path="clin.oral" /></Field>
          <Field label="Otros hallazgos" className="md:col-span-2 lg:col-span-3"><Area path="clin.otros" rows={2} /></Field>
        </div>
      </section>
      <Nrs2002Card p={p} c={c} set={set} />

      <MnaCard p={p} c={c} set={set} />

      <GlimCard p={p} c={c} set={set} />

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="h3" style={{ margin: 0 }}>Tamizaje de desnutrición (criterios ASPEN/AND)</h3>
          <div className="flex flex-wrap items-center gap-2">
            <FxBtn id="aspen_and" variant="chip" label="Criterios y origen" />
            <span className={'pill num tabular-nums ' + t.level}>{t.n} de 6 características</span>
          </div>
        </div>
        <p className="text-sm mt-3 text-ink">{t.msg}</p>
        {t.crit.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {t.crit.map(x => <span key={x} className={'pill ' + t.level}>{x}</span>)}
          </div>
        )}
        {t.extra.length > 0 && (
          <div className="mt-4">
            <div className="eyebrow mb-2">Otros hallazgos de riesgo</div>
            <div className="flex flex-wrap gap-2">
              {t.extra.map(x => <span key={x} className="pill warn">{x}</span>)}
            </div>
          </div>
        )}
        <p className="hint mt-3">Se alimenta de la ingesta (módulo D), la pérdida de peso (A) y la exploración física. Es una ayuda de tamizaje, no un diagnóstico.</p>
      </section>
    </div>
  );
}

function SubD() {
  const { p, c } = useCtx();
  return (
    <div className="grid gap-6">
      <div className="grid gap-6 xl:grid-cols-12 items-start">
        <section className="card p-5 sm:p-6 xl:col-span-8 min-w-0">
          <h3 className="h3">Recordatorio de 24 horas</h3>
          <div className="grid gap-5">
            {RECALL.map(([k, n]) => (
              <div key={k} className="grid gap-3 sm:grid-cols-12 items-start">
                <div className="sm:col-span-4">
                  <div className="text-sm font-semibold text-ink mb-1.5">{n}</div>
                  <In path={'dieta.rec.' + k + '.hora'} placeholder="Hora" />
                </div>
                <div className="sm:col-span-8">
                  <Field label="Alimentos, preparación y cantidad">
                    <Area path={'dieta.rec.' + k + '.txt'} rows={2} />
                  </Field>
                </div>
              </div>
            ))}
          </div>
        </section>
        <div className="grid gap-5 content-start xl:col-span-4 min-w-0">
          <section className="card p-5 sm:p-6">
            <h3 className="h3">Adecuación de la ingesta</h3>
            <div className="grid gap-4">
              <Field label="Ingesta habitual respecto a lo requerido">
                <Sel path="dieta.ingesta" options={INGESTA} />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Energía estimada"><In path="dieta.kcalEst" num unit="kcal" /></Field>
                <Field label="Proteína estimada"><In path="dieta.protEst" num unit="g" /></Field>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-line">
              <Metric
                fxId="adec_kcal_ingesta"
                label="Adecuación de energía"
                value={c.adecKcal == null ? '—' : f0(c.adecKcal)}
                unit="% del VCT"
                flag={c.adecKcal == null ? null : c.adecKcal < 75 ? lv('warn', 'Baja', '↓') : c.adecKcal > 110 ? lv('warn', 'Excesiva', '↑') : lv('ok', 'Adecuada', '✓')}
                note={c.vct ? null : 'Calcule el VCT en Requerimientos'}
              />
              <Metric
                fxId="adec_prot_ingesta"
                label="Adecuación de proteína"
                value={c.adecProt == null ? '—' : f0(c.adecProt)}
                unit="% de la meta"
                flag={c.adecProt == null ? null : c.adecProt < 75 ? lv('warn', 'Baja', '↓') : c.adecProt > 125 ? lv('warn', 'Alta', '↑') : lv('ok', 'Adecuada', '✓')}
              />
            </div>
          </section>
          <section className="card p-5 sm:p-6">
            <h3 className="h3">Hábitos</h3>
            <div className="grid gap-4">
              <Field label="Apetito"><In path="dieta.apetito" /></Field>
              <Field label="Consumo de agua"><In path="dieta.agua" /></Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Alcohol"><In path="dieta.alcohol" /></Field>
                <Field label="Tabaco"><In path="dieta.tabaco" /></Field>
              </div>
              <Field label="Suplementos"><In path="dieta.suplementos" /></Field>
              <Field label="Alergias e intolerancias"><In path="dieta.alergias" /></Field>
              <Field label="Actividad física"><Area path="dieta.actividad" rows={2} /></Field>
            </div>
          </section>
        </div>
      </div>
      <section className="card p-5 sm:p-6">
        <h3 className="h3">Frecuencia de consumo habitual</h3>
        {/* Vista móvil en tarjetas verticales sin scroll horizontal */}
        <div className="sm:hidden grid gap-3">
          {GRUPOS_FREC.map(([k, n]) => (
            <div key={k} className="p-3.5 rounded-xl bg-sunken border border-line grid gap-1.5">
              <div className="text-sm font-medium text-ink">{n}</div>
              <Sel path={'dieta.frec.' + k} options={[['', 'Sin dato'], ...FREC]} />
            </div>
          ))}
        </div>
        {/* Vista tablet/escritorio en tabla responsiva */}
        <div className="hidden sm:block table-responsive">
          <table className="tbl w-full">
            <thead>
              <tr>
                <th>Grupo de alimentos</th>
                <th className="w-60">Frecuencia</th>
              </tr>
            </thead>
            <tbody>
              {GRUPOS_FREC.map(([k, n]) => (
                <tr key={k}>
                  <td className="font-medium text-ink">{n}</td>
                  <td>
                    <Sel path={'dieta.frec.' + k} options={[['', 'Sin dato'], ...FREC]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5">
          <Field label="Notas dietéticas"><Area path="dieta.notas" rows={2} /></Field>
        </div>
      </section>
    </div>
  );
}

function TabValoracion({ sub, setSub }) {
  const { p } = useCtx();
  const [unverifiedBioByPatient, setUnverifiedBioByPatient] = useState({});
  const activePatientId = p?.id || 'default';
  const unverifiedBio = unverifiedBioByPatient[activePatientId] || {};

  const setUnverifiedBio = useCallback((updater) => {
    setUnverifiedBioByPatient(prev => {
      const current = prev[activePatientId] || {};
      const nextVal = typeof updater === 'function' ? updater(current) : updater;
      if (!nextVal || Object.keys(nextVal).length === 0) {
        if (!prev[activePatientId]) return prev;
        const copy = { ...prev };
        delete copy[activePatientId];
        return copy;
      }
      return { ...prev, [activePatientId]: nextVal };
    });
  }, [activePatientId]);

  const subs = [['A', 'Antropometría'], ['B', 'Bioquímica'], ['C', 'Clínica'], ['D', 'Dietética']];
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="seg" role="group" aria-label="Componente de la valoración">
          {subs.map(([k, n]) => (
            <button key={k} aria-pressed={sub === k} onClick={() => setSub(k)}>
              <span className="num tabular-nums mr-1.5">{k}</span>{n}
            </button>
          ))}
        </div>
      </div>
      {sub === 'A' && <SubA />}
      {sub === 'B' && <SubB unverifiedBio={unverifiedBio} setUnverifiedBio={setUnverifiedBio} />}
      {sub === 'C' && <SubC />}
      {sub === 'D' && <SubD />}
    </div>
  );
}

function TabReq() {
  const { p, c, set, upd } = useCtx();
  const r = p.req;
  const F = FORMULAS.find(x => x.k === r.formula) || FORMULAS[0];
  const fmt = n => Math.round(n * 100) / 100;
  const switchMode = m => {
    if (m === r.modo) return;
    upd(x => {
      let y = setIn(x, 'req.modo', m);
      const mm = c.macros;
      if (mm) {
        if (m === 'gkg') {
          y = setIn(y, 'req.gkg', { p: String(fmt(mm.p.gkg)), c: String(fmt(mm.c.gkg)), l: String(fmt(mm.l.gkg)) });
        } else {
          y = setIn(y, 'req.pct', { p: String(Math.round(mm.p.pct * 10) / 10), c: String(Math.round(mm.c.pct * 10) / 10), l: String(Math.round(mm.l.pct * 10) / 10) });
        }
      }
      return y;
    });
  };
  const choDiff = () => {
    if (r.modo === 'pct') {
      const v = Math.max(0, 100 - (num(r.pct.p) || 0) - (num(r.pct.l) || 0));
      set('req.pct.c', String(Math.round(v * 10) / 10));
    } else if (c.vct && c.wCalc) {
      const kc = c.vct - (num(r.gkg.p) || 0) * c.wCalc * 4 - (num(r.gkg.l) || 0) * c.wCalc * 9;
      set('req.gkg.c', String(fmt(Math.max(0, kc / 4 / c.wCalc))));
    }
  };
  const applyPreset = pr => upd(x => {
    let y = setIn(x, 'req.modo', 'pct');
    return setIn(y, 'req.pct', { p: String(pr.p), c: String(pr.c), l: String(pr.l) });
  });
  const onFormula = k => {
    const f = FORMULAS.find(x => x.k === k);
    upd(x => {
      let y = setIn(x, 'req.formula', k);
      if (f.kg) y = setIn(y, 'req.kcalkg', f.def);
      if (k === 'riss') {
        const riissRes = calculateRiissEnergyAndMacros(x, c);
        if (riissRes && riissRes.macros) {
          y = setIn(y, 'req.pct', {
            p: String(riissRes.macros.p.pct),
            c: String(riissRes.macros.c.pct),
            l: String(riissRes.macros.l.pct)
          });
          y = setIn(y, 'req.modo', 'pct');
        }
      }
      return y;
    });
  };
  const onAct = k => {
    const o = ACT.find(x => x[0] === k);
    upd(x => {
      let y = setIn(x, 'req.actKey', k);
      if (o[2] != null) y = setIn(y, 'req.actVal', String(o[2]));
      return y;
    });
  };
  const onEst = k => {
    const o = EST.find(x => x[0] === k);
    upd(x => {
      let y = setIn(x, 'req.estKey', k);
      if (o[2] != null) y = setIn(y, 'req.estVal', String(o[2]));
      return y;
    });
  };
  const m = c.macros;
  const unitIn = (k) => r.modo === 'pct' ? { path: 'req.pct.' + k, unit: '%' } : { path: 'req.gkg.' + k, unit: 'g/kg' };
  const rows = [['p', 'Proteínas'], ['c', 'Carbohidratos'], ['l', 'Lípidos']];
  const need = c.geb == null ? (F.kg ? 'Ingrese el peso (y la talla y el sexo si usa peso ideal o ajustado) y las kcal/kg.' : c.sexo ? 'Complete edad, peso y talla en Antropometría.' : 'Indique el sexo y complete edad, peso y talla.') : null;

  return (
    <div className="grid gap-6 xl:grid-cols-12 items-start">
      <div className="grid gap-6 content-start xl:col-span-8 min-w-0">
        {c.isEmbarazada && (
          <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="grid gap-1.5 min-w-0 flex-1">
              <div>
                <span className="pill ok">Prescripción Gestación (IOM / MINSAL)</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {c.semGestacional ? `Semana gestacional: ${c.semGestacional}. ` : ''}Adición automática por trimestre (<span className="num tabular-nums">+0</span> T1, <span className="num tabular-nums">+340</span> T2, <span className="num tabular-nums">+452</span> T3) y soporte hídrico (<span className="num tabular-nums">+300 mL/día</span>). No aplique restricciones calóricas severas.
              </p>
            </div>
            {r.formula !== 'embarazo_iom' && (
              <button className="btn btn-sm btn-primary shrink-0 min-h-[44px] sm:min-h-[42px]" onClick={() => onFormula('embarazo_iom')}>
                Usar IOM Gestación
              </button>
            )}
          </div>
        )}

        {c.isPediatrico && (
          <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="grid gap-1.5 min-w-0 flex-1">
              <div>
                <span className="pill warn">Prescripción Pediátrica (FAO/OMS/Schofield)</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Calcula el GEB por peso, sexo y grupo de edad infantil/adolescente para asegurar el crecimiento ponderal normal.
              </p>
            </div>
            {r.formula !== 'who_ped' && (
              <button className="btn btn-sm btn-primary shrink-0 min-h-[44px] sm:min-h-[42px]" onClick={() => onFormula('who_ped')}>
                Usar OMS Pediátrico
              </button>
            )}
          </div>
        )}

        {c.refeeding.isRisk && (
          <div className="card p-5 grid gap-2" role="alert">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill crit">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Precaución: Síndrome de Realimentación
              </span>
              <span className="pill warn num tabular-nums">10–20 kcal/kg/día{c.wCalc ? ` (~${f0(c.wCalc * 10)}–${f0(c.wCalc * 20)} kcal)` : ''}</span>
              <FxBtn id="refeeding" variant="chip" label="Criterios y origen" />
            </div>
            <p className="text-xs text-muted leading-relaxed">
              ASPEN 2020 (≤ 10 kcal/kg/día en riesgo muy alto NICE CG32). Pautar inicio gradual con bajo aporte de carbohidratos simples, tiamina previa y progresión cada 48–72 h vigilando fósforo, potasio y magnesio.
            </p>
          </div>
        )}

        {/* Panel de Control cuando se utiliza la Norma RIISS 2014 */}
        {r.formula === 'riss' && c.riissCalc && (
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill ok">
                  RIISS · MINSAL 2014 / INCAP 2012
                </span>
                <span className="font-semibold text-sm text-ink">
                  {c.riissCalc.dietaNombre}
                </span>
                <FxBtn id="riss_energy" variant="chip" label="Tabla y proceso" />
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary min-h-[44px] sm:min-h-[42px]"
                onClick={() => {
                  if (c.riissCalc?.macros) {
                    upd(x => {
                      let y = setIn(x, 'req.pct', {
                        p: String(c.riissCalc.macros.p.pct),
                        c: String(c.riissCalc.macros.c.pct),
                        l: String(c.riissCalc.macros.l.pct)
                      });
                      return setIn(y, 'req.modo', 'pct');
                    });
                  }
                }}
              >
                Sincronizar macros (<span className="num tabular-nums">{c.riissCalc.macros.p.pct}% P / {c.riissCalc.macros.c.pct}% CHO / {c.riissCalc.macros.l.pct}% L</span>)
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
              <div>
                Referencia: <strong className="text-ink">{c.riissCalc.tablaOrigen}</strong> · Grupo: <strong className="text-ink">{c.riissCalc.grupoLabel}</strong>
              </div>
              {/* Selector de modo de cálculo RIISS */}
              <div className="seg" role="group" aria-label="Base de cálculo RIISS">
                <button
                  type="button"
                  aria-pressed={r.rissBaseMode !== 'total'}
                  onClick={() => {
                    upd(x => {
                      let y = setIn(x, 'req.rissBaseMode', 'peso');
                      const rRes = calculateRiissEnergyAndMacros(y, c, { baseMode: 'peso' });
                      if (rRes?.macros) {
                        y = setIn(y, 'req.pct', {
                          p: String(rRes.macros.p.pct),
                          c: String(rRes.macros.c.pct),
                          l: String(rRes.macros.l.pct)
                        });
                      }
                      return y;
                    });
                  }}
                  title="Calcula multiplicando kcal/kg y g/kg por el peso real o ajustado del paciente"
                >
                  Por peso (kcal/kg)
                </button>
                <button
                  type="button"
                  aria-pressed={r.rissBaseMode === 'total'}
                  onClick={() => {
                    upd(x => {
                      let y = setIn(x, 'req.rissBaseMode', 'total');
                      const rRes = calculateRiissEnergyAndMacros(y, c, { baseMode: 'total' });
                      if (rRes?.macros) {
                        y = setIn(y, 'req.pct', {
                          p: String(rRes.macros.p.pct),
                          c: String(rRes.macros.c.pct),
                          l: String(rRes.macros.l.pct)
                        });
                      }
                      return y;
                    });
                  }}
                  title="Utiliza los valores totales fijos de calorías y proteína de la tabla de referencia INCAP/RIISS"
                >
                  Totales tabla (kcal fijas)
                </button>
              </div>
            </div>

            {/* Selector opcional de etapa de lactancia para mujeres */}
            {p.gen?.sexo === 'F' && !c.isEmbarazada && (
              <div className="flex flex-wrap items-center gap-3 text-xs bg-sunken p-3 rounded-xl border border-line">
                <span className="font-medium text-muted">Estado de lactancia (adicional INCAP):</span>
                <select
                  className="inp flex-1 min-h-[44px] sm:min-h-[42px]"
                  value={p.gen?.lactanciaEtapa || ''}
                  onChange={e => {
                    const val = e.target.value;
                    upd(x => {
                      let y = setIn(x, 'gen.lactanciaEtapa', val);
                      y = setIn(y, 'gen.lactancia', Boolean(val));
                      return y;
                    });
                  }}
                >
                  <option value="">No lactante / Sin adición</option>
                  <option value="m0_6">Primeros 6 meses (+600 kcal/día, +26 g proteína)</option>
                  <option value="m7_12">De 7 a 12 meses (+0 kcal/día, +18 g proteína)</option>
                </select>
              </div>
            )}

            {/* Tarjetas de Macronutrientes RIISS */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
              <div className="p-3.5 rounded-xl bg-sunken border border-line">
                <div className="text-muted text-[11px] uppercase tracking-wide font-semibold">Energía Total</div>
                <div className="num tabular-nums font-bold text-base text-brand mt-1">{f0(c.riissCalc.vct)} kcal</div>
                <div className="num tabular-nums text-[11px] text-muted mt-0.5">{c.riissCalc.kcalKg} kcal/kg</div>
              </div>
              <div className="p-3.5 rounded-xl bg-sunken border border-line">
                <div className="text-muted text-[11px] uppercase tracking-wide font-semibold">Proteínas</div>
                <div className="num tabular-nums font-bold text-base text-ink mt-1">{f0(c.riissCalc.macros.p.g)} g</div>
                <div className="num tabular-nums text-[11px] text-muted mt-0.5">
                  <span className="font-semibold text-brand">{c.riissCalc.macros.p.pct}%</span> · {c.riissCalc.macros.p.gkg} g/kg
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-sunken border border-line">
                <div className="text-muted text-[11px] uppercase tracking-wide font-semibold">Carbohidratos</div>
                <div className="num tabular-nums font-bold text-base text-ink mt-1">{f0(c.riissCalc.macros.c.g)} g</div>
                <div className="num tabular-nums text-[11px] text-muted mt-0.5">
                  <span className="font-semibold text-brand">{c.riissCalc.macros.c.pct}%</span> ({f0(c.riissCalc.macros.c.kcal)} kcal)
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-sunken border border-line">
                <div className="text-muted text-[11px] uppercase tracking-wide font-semibold">Lípidos</div>
                <div className="num tabular-nums font-bold text-base text-ink mt-1">{f0(c.riissCalc.macros.l.g)} g</div>
                <div className="num tabular-nums text-[11px] text-muted mt-0.5">
                  <span className="font-semibold text-brand">{c.riissCalc.macros.l.pct}%</span> ({f0(c.riissCalc.macros.l.kcal)} kcal)
                </div>
              </div>
            </div>

            <p className="text-xs text-muted leading-relaxed">
              * Nota técnica: Las calorías y proteínas se obtienen de las tablas INCAP 2012 / RIISS MINSAL según edad, sexo y condición fisiológica. Los lípidos se asignan según la meta terapéutica ({c.riissCalc.dietaNombre}) y los carbohidratos se calculan por diferencia (<span className="num tabular-nums">{c.riissCalc.macros.c.pct}%</span> restante).
            </p>
          </div>
        )}

        {r.formula !== 'riss' && (
          <div className="card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="min-w-0 flex-1 space-y-1">
              <span className="pill ok">Norma Hospitalaria RIISS 2014 disponible</span>
              <div className="text-muted num tabular-nums">
                {c.riissCalc ? `${c.riissCalc.dietaNombre} (${f0(c.riissCalc.vct)} kcal · ${f0(c.riissCalc.macros.p.g)}g P · ${f0(c.riissCalc.macros.c.g)}g CHO · ${f0(c.riissCalc.macros.l.g)}g L)` : 'Calcula calorías y macros normativos según edad, sexo y patología.'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-secondary shrink-0 min-h-[44px] sm:min-h-[42px]"
              onClick={() => onFormula('riss')}
            >
              Usar RIISS 2014
            </button>
          </div>
        )}

        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="h3 mb-0">Gasto energético</h3>
            <FxBtn id="geb" variant="chip" label="Fórmula y origen" />
          </div>
          <FxLine id="geb" className="mb-4" />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Fórmula" className="sm:col-span-2" hint={F.d}>
              <Sel path="req.formula" options={FORMULAS.map(x => [x.k, x.n])} onChange={onFormula} />
            </Field>
            <Field label="Peso de cálculo" hint={c.wCalc != null ? `Se usan ${f1(c.wCalc)} kg` : 'Requiere los datos de antropometría'}>
              <Sel
                path="req.pesoBase"
                options={[
                  ['real', 'Peso real'],
                  ['seco', `Peso seco (${c.pesoSeco != null ? f1(c.pesoSeco) + ' kg' : 'sin dato'})`],
                  ['ideal', 'Peso ideal (Hamwi)'],
                  ['ajustado', 'Peso ajustado']
                ]}
              />
            </Field>
            {F.kg && (
              <Field label="Energía por kilo">
                <In path="req.kcalkg" num unit="kcal/kg" />
              </Field>
            )}
            {!F.kg && F.k !== 'riss' && (
              <>
                <div className="grid gap-2.5">
                  <Field label="Factor de actividad física">
                    <Sel path="req.actKey" options={ACT.map(x => [x[0], x[1]])} onChange={onAct} />
                  </Field>
                  <div className="max-w-36"><In path="req.actVal" num unit="×" /></div>
                </div>
                <div className="grid gap-2.5">
                  <Field label="Factor de estrés térmico y metabólico">
                    <Sel path="req.estKey" options={EST.map(x => [x[0], x[1]])} onChange={onEst} />
                  </Field>
                  <div className="max-w-36"><In path="req.estVal" num unit="×" /></div>
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Field label="Factor Térmico de los Alimentos (ETA)" hint={`Aporte calórico estimado: +${f0(c.etaKcal)} kcal/día (${c.etaPct ?? 0}%)`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        className="inp flex-1 min-w-48"
                        value={['0', '6', '8', '10'].includes(String(r.etaPct ?? '0')) ? String(r.etaPct ?? '0') : 'custom'}
                        onChange={e => {
                          if (e.target.value !== 'custom') {
                            set('req.etaPct', e.target.value);
                          }
                        }}
                      >
                        <option value="0">0% — Sin ETA adicional (Recomendado con FA/FE)</option>
                        <option value="6">6% — Dieta hipoproteica</option>
                        <option value="8">8% — Dieta mixta moderada</option>
                        <option value="10">10% — Dieta mixta estándar</option>
                        <option value="custom">Personalizado (%)</option>
                      </select>
                      <div className="w-28 shrink-0">
                        <In path="req.etaPct" num unit="%" placeholder="0" />
                      </div>
                    </div>
                  </Field>
                </div>
              </>
            )}
            <Field label="Ajuste según el objetivo" hint="Negativo para bajar de peso, positivo para ganar o repletar.">
              <In path="req.ajuste" num unit="kcal/día" />
            </Field>
            <Field label="Líquidos" hint={c.liquidos ? `Aproximadamente ${f0(c.liquidos)} mL al día` : null}>
              <In path="req.liq" num unit="mL/kg" />
            </Field>
          </div>
          {F.kg && <p className="hint mt-3">Con fórmulas por kilo no se aplican los factores de actividad ni de estrés. Los factores de estrés son valores orientativos: ajústelos con el juicio clínico.</p>}
        </section>

        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="h3" style={{ margin: 0 }}>Distribución de macronutrientes</h3>
              <FxBtn id="macros" variant="chip" label="Atwater y pasos" />
            </div>
            <div className="seg" role="group" aria-label="Modo de entrada">
              <button aria-pressed={r.modo === 'pct'} onClick={() => switchMode('pct')}>% del VCT</button>
              <button aria-pressed={r.modo === 'gkg'} onClick={() => switchMode('gkg')}>g por kg</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mb-5">
            {PRESETS.map(pr => (
              <button key={pr.n} className="chipbtn" onClick={() => applyPreset(pr)}>{pr.n}</button>
            ))}
          </div>
          {/* Vista móvil en tarjetas apiladas */}
          <div className="sm:hidden grid gap-3">
            {rows.map(([k, n]) => {
              const u = unitIn(k);
              return (
                <div key={k} className="p-3.5 rounded-xl bg-sunken border border-line grid gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{n}</span>
                    <div className="w-32"><In path={u.path} num unit={u.unit} /></div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-line text-center text-xs num tabular-nums">
                    <div><div className="text-[10px] text-muted">Gramos</div><div className="font-semibold text-ink">{m ? f0(m[k].g) : '—'}</div></div>
                    <div><div className="text-[10px] text-muted">kcal</div><div className="font-semibold text-ink">{m ? f0(m[k].kcal) : '—'}</div></div>
                    <div><div className="text-[10px] text-muted">% VCT</div><div className="font-semibold text-ink">{m ? f1(m[k].pct) : '—'}</div></div>
                    <div><div className="text-[10px] text-muted">g/kg</div><div className="font-semibold text-ink">{m ? f2(m[k].gkg) : '—'}</div></div>
                  </div>
                </div>
              );
            })}
            <div className="p-3 rounded-xl bg-surface-high border border-line flex items-center justify-between text-xs font-semibold num tabular-nums">
              <span>Total</span>
              <span>{m ? `${f0(m.totalKcal)} kcal · ${f1(m.totalPct)}%` : '—'}</span>
            </div>
          </div>

          {/* Vista tablet y escritorio en tabla responsiva */}
          <div className="hidden sm:block table-responsive">
            <table className="tbl w-full">
              <thead>
                <tr>
                  <th>Macronutriente</th>
                  <th className="w-36">{r.modo === 'pct' ? 'Porcentaje' : 'g por kg'}</th>
                  <th className="r">Gramos</th>
                  <th className="r">kcal</th>
                  <th className="r">% VCT</th>
                  <th className="r">g/kg</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([k, n]) => {
                  const u = unitIn(k);
                  return (
                    <tr key={k}>
                      <td className="font-medium text-ink">{n}</td>
                      <td><In path={u.path} num unit={u.unit} /></td>
                      <td className="r num tabular-nums">{m ? f0(m[k].g) : '—'}</td>
                      <td className="r num tabular-nums">{m ? f0(m[k].kcal) : '—'}</td>
                      <td className="r num tabular-nums">{m ? f1(m[k].pct) : '—'}</td>
                      <td className="r num tabular-nums">{m ? f2(m[k].gkg) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td />
                  <td />
                  <td className="r num tabular-nums">{m ? f0(m.totalKcal) : '—'}</td>
                  <td className="r num tabular-nums">{m ? f1(m.totalPct) : '—'}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn btn-sm min-h-[44px] sm:min-h-[42px]" onClick={choDiff}>Carbohidratos por diferencia</button>
            {m && (
              <span className={'pill num tabular-nums ' + (m.okTotal ? 'ok' : 'warn')}>
                {m.okTotal ? '✓ La distribución cierra con el VCT' : (m.diff > 0 ? '↑ Excede el VCT en ' : '↓ Falta para el VCT: ') + f0(Math.abs(m.diff)) + ' kcal'}
              </span>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-5 content-start xl:col-span-4 xl:sticky xl:top-[9.5rem] xl:max-h-[calc(100vh-10.5rem)] xl:overflow-y-auto xl:pr-1 min-w-0">
        <section className="card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="eyebrow">Valor calórico total</div>
            <FxBtn id="vct" />
          </div>
          <div className="flex items-end gap-2 mt-2">
            <span className="num tabular-nums text-4xl font-semibold text-ink leading-none">{f0(c.vct)}</span>
            <span className="text-sm text-muted pb-1">kcal/día</span>
          </div>
          {c.kcalkg != null && <div className="text-sm text-muted mt-1.5 num tabular-nums">{f1(c.kcalkg)} kcal/kg de peso de cálculo</div>}
          {need && <p className="hint">{need}</p>}
          <FxLine id="vct" className="mt-3" />
          {r.pesoBase === 'ideal' && c.imc != null && (c.imc < 18.5 || c.imc >= 30) && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="pill warn">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {c.imc < 18.5 ? 'Peso ideal manual con IMC < 18.5' : 'Peso ideal manual con IMC ≥ 30'}
              </span>
              <FxBtn id="peso_calculo_seguridad" />
            </div>
          )}
          <div className="mt-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
              <span className="min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                <span>{F.kg ? 'Energía por kilo × peso' : F.k === 'riss' ? 'Energía RIISS / INCAP' : 'GEB'}</span>
                <FxBtn id="geb" />
              </span>
              <span className="num tabular-nums whitespace-nowrap shrink-0">{f0(c.geb)} kcal</span>
            </div>
            {!F.kg && F.k !== 'riss' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
                  <span className="text-muted min-w-0">× Factor de actividad</span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0">{c.af}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
                  <span className="text-muted min-w-0">× Factor de estrés</span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0">{c.fe}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
                  <span className="text-muted min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                    <span>+ Factor térmico (ETA)</span>
                    <FxBtn id="eta" />
                  </span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0">+{f0(c.etaKcal)} kcal ({c.etaPct ?? 0}%)</span>
                </div>
                {c.pregTrimAdd > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
                    <span className="text-muted min-w-0">+ Adición IOM gestación</span>
                    <span className="num tabular-nums whitespace-nowrap shrink-0">+{f0(c.pregTrimAdd)} kcal</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
                  <span className="min-w-0">= Gasto energético total</span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0">{f0(c.get)} kcal</span>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line">
              <span className="text-muted min-w-0">± Ajuste</span>
              <span className="num tabular-nums whitespace-nowrap shrink-0">{c.ajuste > 0 ? '+' : ''}{f0(c.ajuste)} kcal</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 font-semibold text-brand">
              <span className="min-w-0">= VCT</span>
              <span className="num tabular-nums whitespace-nowrap shrink-0">{f0(c.vct)} kcal</span>
            </div>
          </div>
        </section>

        <section className="card p-5 sm:p-6">
          <h3 className="h3">Macronutrientes diarios</h3>
          {m ? (
            <>
              <div className="flex h-3 rounded-full overflow-hidden bg-sunken" role="img" aria-label="Distribución porcentual de macronutrientes">
                {[['p', 'var(--m1)'], ['c', 'var(--m2)'], ['l', 'var(--m3)']].map(([k, col]) => (
                  <div key={k} style={{ width: Math.max(0, Math.min(100, m[k].pct / Math.max(m.totalPct, 100) * 100)) + '%', background: col }} />
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
                {[['p', 'Proteínas', 'var(--m1)'], ['c', 'Carbohidratos', 'var(--m2)'], ['l', 'Lípidos', 'var(--m3)']].map(([k, n, col]) => (
                  <div key={k} className="p-3 rounded-xl bg-sunken border border-line min-w-0">
                    <div className="text-[11px] font-medium text-muted flex items-center gap-1.5 leading-tight">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: col }} />
                      <span>{n}</span>
                    </div>
                    <div className="num tabular-nums text-lg font-semibold text-ink mt-1">{f0(m[k].g)}<span className="text-xs text-muted ml-0.5 font-sans font-normal">g</span></div>
                    <div className="num tabular-nums text-[11px] text-muted">{f0(m[k].kcal)} kcal · {f1(m[k].pct)}%</div>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-line text-sm grid gap-2">
                {(() => {
                  const npn = c.vct && m.p.g > 0 ? calculateNonProteinNitrogenRatio(c.vct, m.p.g) : null;
                  const pat = p.clin?.pat || {};
                  const hasErc = Boolean(pat.erc || (c.egfr != null && c.egfr < 60));
                  const onDial = Boolean(pat.dialisis || pat.hd || pat.dp || /di[aá]lis|hemodi/i.test(`${p.gen?.dx || ''} ${p.gen?.antecedentes || ''}`));
                  const hasDm = Boolean(pat.dm1 || pat.dm2 || /diabet/i.test(`${p.gen?.dx || ''} ${p.gen?.antecedentes || ''}`));
                  const ercStage = c.egfr != null ? (c.egfr < 15 ? 5 : c.egfr < 30 ? 4 : c.egfr < 60 ? 3 : c.egfr < 90 ? 2 : 1) : (pat.erc ? 3 : null);
                  const kdoqiRec = (hasErc || onDial) && ercStage != null
                    ? getKDOQIProteinRecommendation({ stage: ercStage, onDialysis: onDial, hasDiabetes: hasDm })
                    : null;
                  return (
                    <>
                      {npn && (
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-muted min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                            <span>Relación kcal NP : g N</span>
                            <FxBtn id="kcal_np_n" />
                          </span>
                          <span className={`num tabular-nums whitespace-nowrap shrink-0 font-medium ${npn.isAlert ? 'text-warn' : 'text-ink'}`}>
                            {npn.ratio.toFixed(1)}:1 {npn.isAlert ? '⚠' : ''}
                          </span>
                        </div>
                      )}
                      {kdoqiRec && (
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-muted min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                            <span>Prot. KDOQI 2020</span>
                            <FxBtn id="kdoqi_prot" />
                          </span>
                          <span className="num tabular-nums whitespace-nowrap shrink-0 font-medium text-brand-dark">
                            {kdoqiRec.min.toFixed(2)}–{kdoqiRec.max.toFixed(2)} g/kg/d
                          </span>
                        </div>
                      )}
                    </>
                  );
                })()}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-muted min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                    <span>Fibra sugerida (14 g/1000 kcal)</span>
                    <FxBtn id="fibra" />
                  </span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0 font-medium">{f0(c.fibra)} g</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="text-muted min-w-0 inline-flex items-center gap-1.5 flex-wrap">
                    <span>Líquidos</span>
                    <FxBtn id="liquidos" />
                  </span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0 font-medium">{c.liquidos ? f0(c.liquidos) + ' mL' : '—'}</span>
                </div>
              </div>
            </>
          ) : (
            <p className="hint">Los gramos aparecen cuando el VCT está calculado.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function PesLine({ it }) {
  const pr = it.problema === OTRO ? it.custom : it.problema;
  const part = (v, cls, ph) => v && v.trim() ? <span className={cls}>{v.trim().replace(/[.;,\s]+$/, '')}</span> : <span className="pes-empty">{ph}</span>;
  return (
    <p className="leading-relaxed">
      {part(pr, 'pes-p', '[problema]')} <span className="text-muted">relacionado con</span> {part(it.etio, 'pes-e', '[etiología]')}<span className="text-muted">, evidenciado por</span> {part(it.signos, 'pes-s', '[signos y síntomas]')}<span className="text-muted">.</span>
    </p>
  );
}

function TabPES() {
  const { p, c, upd } = useCtx();
  const empty = { problema: '', custom: '', etio: '', signos: '' };
  const [d, setD] = useState(empty);
  const [editId, setEditId] = useState(null);
  const ev = useMemo(() => evidencias(p, c), [p, c]);
  const sd = (k, v) => setD(x => ({ ...x, [k]: v }));
  const addSign = t => setD(x => ({ ...x, signos: (x.signos.trim() ? x.signos.trim().replace(/[.;,\s]+$/, '') + '; ' : '') + t }));
  const valid = d.problema && (d.problema !== OTRO || d.custom.trim());
  const save = () => {
    if (!valid) return;
    upd(x => {
      const items = editId ? x.pes.items.map(i => i.id === editId ? { ...d, id: editId } : i) : [...x.pes.items, { ...d, id: uid() }];
      return setIn(x, 'pes.items', items);
    });
    setD(empty);
    setEditId(null);
  };
  const remove = id => upd(x => setIn(x, 'pes.items', x.pes.items.filter(i => i.id !== id)));
  const edit = it => {
    setD({ problema: it.problema, custom: it.custom || '', etio: it.etio, signos: it.signos });
    setEditId(it.id);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-12 items-start">
      <section className="card p-5 sm:p-6 xl:col-span-7 min-w-0">
        <h2 className="h2">{editId ? 'Editar diagnóstico' : 'Nuevo diagnóstico nutricional'}</h2>
        <div className="grid gap-5">
          <Field label="Problema (P)">
            <select id="pes-problema" className="inp" value={d.problema} onChange={e => sd('problema', e.target.value)}>
              <option value="">Seleccione un diagnóstico estándar</option>
              {PROBLEMAS.map(([g, list]) => (
                <optgroup key={g} label={g}>
                  {list.map(x => <option key={x} value={x}>{x}</option>)}
                </optgroup>
              ))}
              <optgroup label="Otro"><option value={OTRO}>Otro (escribir)</option></optgroup>
            </select>
          </Field>
          {d.problema === OTRO && (
            <Field label="Problema personalizado">
              <input id="pes-custom" className="inp" value={d.custom} onChange={e => sd('custom', e.target.value)} />
            </Field>
          )}
          <div>
            <Field label="Etiología (E): relacionado con…">
              <textarea id="pes-etio" className="inp" rows={2} value={d.etio} onChange={e => sd('etio', e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-2 mt-2.5">
              {ETIO_SUG.map(t => <button key={t} className="chipbtn" onClick={() => sd('etio', t)}>{t}</button>)}
            </div>
          </div>
          <div>
            <Field label="Signos y síntomas (S): evidenciado por…">
              <textarea id="pes-signos" className="inp" rows={3} value={d.signos} onChange={e => sd('signos', e.target.value)} />
            </Field>
            <div className="eyebrow mt-4 mb-2">Datos de este paciente (clic para insertar)</div>
            <div className="flex flex-wrap gap-2">
              {ev.length ? ev.map(t => <button key={t} className="chipbtn" onClick={() => addSign(t)}>{t}</button>) : <span className="hint" style={{ margin: 0 }}>Ingrese datos de valoración para ver sugerencias.</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button className="btn btn-primary min-h-[44px]" disabled={!valid} onClick={save}>
              {editId ? 'Guardar cambios' : 'Agregar al diagnóstico'}
            </button>
            {(editId || d.problema || d.etio || d.signos) && (
              <button className="btn min-h-[44px]" onClick={() => { setD(empty); setEditId(null); }}>Limpiar</button>
            )}
          </div>
        </div>
      </section>
      <div className="grid gap-5 content-start xl:col-span-5 min-w-0">
        <section className="card p-5 sm:p-6 bg-sunken">
          <div className="eyebrow mb-2">Vista previa del enunciado PES</div>
          <PesLine it={d} />
        </section>
        <section className="card p-5 sm:p-6">
          <h3 className="h3">Diagnósticos del paciente (<span className="num tabular-nums">{p.pes.items.length}</span>)</h3>
          {!p.pes.items.length && <p className="hint">Aún no hay diagnósticos. Arme uno a la izquierda y agréguelo.</p>}
          <ol className="grid gap-3">
            {p.pes.items.map((it, i) => (
              <li key={it.id} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex gap-2.5">
                  <span className="num tabular-nums text-muted text-sm font-semibold">{i + 1}.</span>
                  <div className="min-w-0 text-sm"><PesLine it={it} /></div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-3 border-t border-line/70">
                  <button type="button" className="btn btn-sm min-h-[44px] sm:min-h-[42px]" onClick={() => edit(it)}>Editar diagnóstico</button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger min-h-[44px] sm:min-h-[42px]"
                    onClick={() => {
                      if (window.confirm('¿Desea quitar este diagnóstico PES del paciente?')) {
                        remove(it.id);
                      }
                    }}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function Spark({ pts }) {
  if (pts.length < 2) return <p className="hint">Agregue al menos dos controles de peso para ver la tendencia.</p>;
  const W = 360, H = 150, L = 42, R = 16, T = 22, B = 26;
  const ys = pts.map(x => x.y);
  const mn = Math.min(...ys), mx = Math.max(...ys);
  let lo = mn, hi = mx;
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const pd = (hi - lo) * 0.2;
  lo -= pd;
  hi += pd;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, span = Math.max(1, t1 - t0);
  const X = t => L + (t - t0) / span * (W - L - R), Y = y => T + (hi - y) / (hi - lo) * (H - T - B);
  const path = pts.map((q, i) => (i ? 'L' : 'M') + X(q.t).toFixed(1) + ' ' + Y(q.y).toFixed(1)).join(' ');
  const ticks = mn === mx ? [mn] : [mn, mx];
  const dl = s => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4);
  const all = pts.length <= 6;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Tendencia del peso en los controles">
      {ticks.map(v => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} style={{ stroke: 'var(--line)' }} strokeWidth="1" strokeDasharray="3 3" />
          <text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize="10" style={{ fill: 'var(--muted)' }}>{v.toFixed(1)}</text>
        </g>
      ))}
      <path d={path} fill="none" style={{ stroke: 'var(--brand)' }} strokeWidth="2" strokeLinejoin="round" />
      {pts.map((q, i) => {
        const last = i === pts.length - 1;
        return (
          <g key={i}>
            <circle cx={X(q.t)} cy={Y(q.y)} r={last ? 4.5 : 3} style={{ fill: 'var(--brand)' }} />
            {(all || i === 0 || last) && (
              <text x={X(q.t)} y={Y(q.y) - 8} textAnchor={i === 0 ? 'start' : last ? 'end' : 'middle'} fontSize="10" style={{ fill: 'var(--ink)' }}>{q.y.toFixed(1)}</text>
            )}
          </g>
        );
      })}
      <text x={L} y={H - 6} fontSize="10" textAnchor="start" style={{ fill: 'var(--muted)' }}>{dl(pts[0].f)}</text>
      <text x={W - R} y={H - 6} fontSize="10" textAnchor="end" style={{ fill: 'var(--muted)' }}>{dl(pts[pts.length - 1].f)}</text>
    </svg>
  );
}

function TabPlan() {
  const { p, c, set, upd } = useCtx();
  const [seg, setSeg] = useState({ fecha: today(), peso: '', nota: '' });
  const addRec = t => {
    const cur = (p.plan.recs || '').trim();
    if (cur.split('\n').includes(t)) return;
    set('plan.recs', (cur ? cur + '\n' : '') + t);
  };
  const addSeg = () => {
    if (!num(seg.peso)) return;
    upd(x => setIn(x, 'plan.seg', [...x.plan.seg, { id: uid(), ...seg }].sort((a, b) => a.fecha < b.fecha ? -1 : 1)));
    setSeg({ fecha: today(), peso: '', nota: '' });
  };
  const delSeg = id => upd(x => setIn(x, 'plan.seg', x.plan.seg.filter(s => s.id !== id)));
  const pts = p.plan.seg.map(s => ({ t: new Date(s.fecha + 'T00:00:00').getTime(), y: num(s.peso), f: s.fecha })).filter(q => q.y != null && Number.isFinite(q.t));

  return (
    <div className="grid grid-cols-1 gap-6 min-w-0 max-w-full">
      {/* Modelo de Cálculo de Intercambios, Distribución por Tiempos y Sugerencias de Alimentos */}
      <ExchangePlanSection p={p} c={c} set={set} upd={upd} Pill={Pill} />

      <section className="card p-5 sm:p-6 min-w-0">
        <h3 className="h3">Objetivos del plan</h3>
        <Area path="plan.objetivos" rows={3} placeholder="Metas de peso, control metabólico y plazos" />
      </section>

      {/* Sección Estructurada de Recomendaciones Clínicas y Guías por Patología */}
      <PatientRecommendationsSection p={p} c={c} set={set} upd={upd} />

      <section className="card p-5 sm:p-6 min-w-0">
        <h3 className="h3">Seguimiento</h3>
        <div className="grid gap-5 sm:grid-cols-2 mb-6">
          <Field label="Próxima cita"><In path="plan.proxima" type="date" /></Field>
          <Field label="Indicadores a monitorear"><In path="plan.indicadores" /></Field>
        </div>
        <div className="grid gap-6 xl:grid-cols-12 items-start">
          <div className="xl:col-span-8 min-w-0">
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 items-end mb-4">
              <Field label="Fecha">
                <input id="seg-fecha" type="date" className="inp" value={seg.fecha} onChange={e => setSeg({ ...seg, fecha: e.target.value })} />
              </Field>
              <Field label="Peso">
                <div className="relative">
                  <input
                    id="seg-peso"
                    type="number"
                    min="0"
                    step="any"
                    className="inp pr num tabular-nums"
                    inputMode="decimal"
                    value={seg.peso}
                    onKeyDown={e => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); }}
                    onChange={e => setSeg({ ...seg, peso: sanitizeNumInput(e.target.value, false) })}
                  />
                  <span className="unit">kg</span>
                </div>
              </Field>
              <Field label="Observaciones">
                <input id="seg-nota" className="inp" value={seg.nota} onChange={e => setSeg({ ...seg, nota: e.target.value })} />
              </Field>
              <button className="btn btn-primary w-full min-h-[44px] sm:min-h-[42px]" onClick={addSeg}>Registrar</button>
            </div>
            {/* Vista móvil de controles de peso en tarjetas */}
            <div className="sm:hidden grid gap-2.5">
              {p.plan.seg.length ? p.plan.seg.map(s => {
                const pw = num(s.peso);
                return (
                  <div key={s.id} className="p-3.5 rounded-xl bg-sunken border border-line grid gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs num tabular-nums">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <span>{s.fecha}</span>
                        <FxBtn id="seg_imc" item={buildFollowUpRowDerivation(s, c.talla)} />
                      </span>
                      <span className="font-semibold text-brand">
                        {f1(pw)} kg · IMC {pw && c.talla ? f1(pw / Math.pow(c.talla / 100, 2)) : '—'}
                      </span>
                    </div>
                    {s.nota && <p className="text-xs text-muted">{s.nota}</p>}
                    <div className="flex justify-end pt-1">
                      <button className="btn btn-sm btn-danger" onClick={() => delSeg(s.id)} aria-label={'Quitar control del ' + s.fecha}>
                        Quitar
                      </button>
                    </div>
                  </div>
                );
              }) : <p className="text-xs text-muted">Sin controles registrados.</p>}
            </div>
            {/* Vista tablet/escritorio en tabla responsiva */}
            <div className="hidden sm:block table-responsive">
              <table className="tbl w-full">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th className="r">Peso</th>
                    <th className="r">IMC</th>
                    <th>Observaciones</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {p.plan.seg.length ? p.plan.seg.map(s => {
                    const pw = num(s.peso);
                    return (
                      <tr key={s.id}>
                        <td className="num tabular-nums whitespace-nowrap">{s.fecha}</td>
                        <td className="r num tabular-nums">{f1(pw)} kg</td>
                        <td className="r num tabular-nums">
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <span>{pw && c.talla ? f1(pw / Math.pow(c.talla / 100, 2)) : '—'}</span>
                            <FxBtn id="seg_imc" item={buildFollowUpRowDerivation(s, c.talla)} />
                          </span>
                        </td>
                        <td>{s.nota}</td>
                        <td className="r">
                          <button className="btn btn-sm btn-danger" onClick={() => delSeg(s.id)} aria-label={'Quitar control del ' + s.fecha}>
                            Quitar
                          </button>
                        </td>
                      </tr>
                    );
                  }) : <tr><td colSpan="5" className="text-muted">Sin controles registrados.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="xl:col-span-4 min-w-0 p-4 rounded-xl bg-sunken border border-line">
            <div className="eyebrow mb-2">Peso (kg) por control</div>
            <Spark pts={pts} />
          </div>
        </div>
      </section>
    </div>
  );
}

function KV({ k, v, mono = false }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow" style={{ fontSize: '.64rem' }}>{k}</div>
      <div className={`text-sm break-words ${mono ? 'num tabular-nums' : 'tabular-nums'}`}>{v || '—'}</div>
    </div>
  );
}

function TabReporte({ onOpenNoteModal, professionalProfile = null }) {
  const { p, c } = useCtx();
  const formulaCtx = useFormulaInspector();
  const [state, setState] = useState('');
  const [txt, setTxt] = useState(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const lab = (map, list) => list.filter(x => map[x[0]]).map(x => x[1]);

  const handleExportPdf = () => {
    try {
      setExportingPdf(true);
      setState('Generando documento PDF estructurado...');
      exportClinicalReportPDF({ p, c, SINT, PATOL, RECALL, FORMULAS, pesText, professionalProfile });
      setState('✓ PDF clínico descargado correctamente.');
      setTxt(null);
    } catch (err) {
      console.error('Error generando PDF:', err);
      setState('Error al generar el PDF: ' + (err.message || 'Intente imprimir como PDF.'));
    } finally {
      setExportingPdf(false);
    }
  };

  const copy = async () => {
    const t = reportText(p, c, professionalProfile);
    let ok = false;
    try {
      await navigator.clipboard.writeText(t);
      ok = true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = t;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e2) {
        ok = false;
      }
    }
    if (ok) {
      setState('Informe copiado al portapapeles.');
      setTxt(null);
    } else {
      setState('No se pudo copiar automáticamente. Seleccione y copie el texto de abajo.');
      setTxt(t);
    }
  };

  const g = p.gen;
  const T = c.plan;
  const m = c.macros;
  const F = FORMULAS.find(x => x.k === p.req.formula);
  const bs = c.bio.filter(b => b.v != null);
  const hemoFilled = c.hemograma?.filledItems || [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 no-print">
        {onOpenNoteModal && (
          <button className="btn btn-primary shadow-sm" onClick={onOpenNoteModal} title="Generar nota clínica editable en formato Word (.docx)">
            <FileText className="w-4 h-4 mr-1.5" /> Generar nota nutricional (.docx)
          </button>
        )}
        <button className="btn" onClick={handleExportPdf} disabled={exportingPdf}>
          <FileDown className="w-4 h-4 mr-1" /> {exportingPdf ? 'Generando PDF...' : 'Descargar PDF Clínico'}
        </button>
        <button className="btn" onClick={() => window.print()}>
          <Printer className="w-4 h-4 mr-1" /> Imprimir reporte
        </button>
        <button className="btn" onClick={copy}>
          <Copy className="w-4 h-4 mr-1" /> Copiar como texto
        </button>
        {formulaCtx && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={(e) => formulaCtx.openCatalog('all', e.currentTarget)}
            title="Ver todas las fórmulas, origen bibliográfico y pasos de cálculo de este paciente"
          >
            <span className="font-mono font-bold text-xs text-brand" aria-hidden="true">fx</span>
            <span>Trazabilidad ({formulaCtx.totalCount})</span>
          </button>
        )}
        {state && <span className="text-sm text-brand font-medium" role="status">{state}</span>}
      </div>
      {txt && (
        <textarea
          className="inp num no-print"
          rows={12}
          readOnly
          value={txt}
          onFocus={e => e.target.select()}
          aria-label="Texto del informe"
        />
      )}
      <article className="paper rep p-6 sm:p-8 grid gap-7">
        <header className="flex flex-wrap items-start sm:items-end justify-between gap-3 border-b border-line pb-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <VLogo size={38} className="shrink-0 mt-0.5 sm:mt-0" decorative />
            <div className="min-w-0">
              <div className="eyebrow break-words [overflow-wrap:anywhere]">
                V · Ficha clínica nutricional{professionalProfile?.clinic_name ? ` · ${professionalProfile.clinic_name}` : ''}
              </div>
              <h2 className="serif text-2xl sm:text-3xl break-words" style={{ fontWeight: 600, lineHeight: 1.15 }}>Valoración y plan nutricional</h2>
            </div>
          </div>
          <div className="text-sm text-muted text-left sm:text-right shrink-0">
            Fecha de consulta
            <div className="num text-ink">{g.fecha || '—'}</div>
          </div>
        </header>
        <section>
          <h4>Identificación</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KV k="Paciente" v={g.nombre} />
            <KV
              k="Edad"
              v={
                g.edad !== '' && g.edad != null && g.edadMeses !== '' && g.edadMeses != null
                  ? `${g.edad} años ${g.edadMeses} meses`
                  : g.edad !== '' && g.edad != null
                    ? `${g.edad} años`
                    : g.edadMeses !== '' && g.edadMeses != null
                      ? `${g.edadMeses} meses`
                      : ''
              }
            />
            <KV k="Sexo" v={g.sexo === 'M' ? 'Masculino' : g.sexo === 'F' ? 'Femenino' : ''} />
            <KV k="Expediente" v={g.expediente} />
            <div className="sm:col-span-2"><KV k="Diagnóstico médico" v={g.dx} /></div>
            <div className="sm:col-span-2"><KV k="Motivo de consulta" v={g.motivo} /></div>
            <div className="sm:col-span-2"><KV k="Medicamentos y suplementos" v={g.meds} /></div>
            <div className="sm:col-span-2"><KV k="Antecedentes" v={g.antecedentes} /></div>
          </div>
        </section>
        <section>
          <h4>A. Antropometría</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KV k="Peso / talla" v={`${p.antro.peso || '—'} kg / ${p.antro.talla || '—'} cm`} />
            {c.pesoSeco != null && (
              <KV k="Peso seco / IMC seco" v={`${f1(c.pesoSeco)} kg${c.imcSeco != null ? ` · ${f1(c.imcSeco)} kg/m²` : ''}`} />
            )}
            <div>
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>IMC</div>
              <div className="text-sm"><span className="num">{f1(c.imc)}</span> kg/m² <Pill f={c.imcCl} /></div>
              {c.imcEscala && <div className="text-[11px] text-muted mt-0.5">{c.imcEscala}</div>}
            </div>
            <div>
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>Cambio de peso</div>
              <div className="text-sm"><span className="num">{c.cambio == null ? '—' : fs(-c.cambio) + ' %'}</span> {c.cambio != null && <span className="text-muted">en {c.per.l.toLowerCase()}</span>} <Pill f={c.cambioCl} /></div>
            </div>
            <KV k="Peso ideal (Hamwi)" v={c.pi ? `${f1(c.pi)} kg (${f0(c.pctPI)} %)` : ''} />
            <div>
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>Cintura / ICC</div>
              <div className="text-sm"><span className="num">{c.cintura != null ? f1(c.cintura) + ' cm' : '—'}{c.icc != null ? ' · ' + f2(c.icc) : ''}</span> <Pill f={c.cinturaCl} /></div>
            </div>
            <KV k="Brazo (CMB / AMB)" v={c.cmb != null ? `${f1(c.cmb)} cm / ${f1(c.amb)} cm²` : ''} />
            <KV k="AMB corregida (Heymsfield)" v={c.ambc != null ? `${f1(c.ambc)} cm²` : '—'} />
            <KV k="Grasa corporal estimada" v={c.gc != null ? `${f1(c.gc)} % (${f1(c.mg)} kg)` : ''} />
          </div>
        </section>
        <section>
          <h4>B. Bioquímica</h4>
          <div className="grid gap-3 sm:grid-cols-2 mb-3">
            <div className="border border-line rounded-xl p-3 bg-sunken">
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>TFG Estimada (CKD-EPI 2021)</div>
              <div className="text-sm font-medium num tabular-nums">{c.egfr != null ? `${f1(c.egfr)} mL/min/1.73m² · ${c.egfrStage}` : 'Sin datos de creatinina/edad'}</div>
            </div>
            <div className="border border-line rounded-xl p-3 bg-sunken">
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>Calcio Corregido (Payne)</div>
              <div className="text-sm font-medium num tabular-nums">{c.caCorregido != null ? `${f1(c.caCorregido)} mg/dL · ${c.caCorregidoFlag.label}` : 'Sin datos de calcio/albúmina'}</div>
            </div>
          </div>
          {bs.length ? (
            <>
              <div className="sm:hidden print:hidden grid gap-2">
                {bs.map(b => (
                  <div key={b.k} className="p-3 rounded-xl border border-line bg-sunken flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink">{b.n}</div>
                      <div className="num tabular-nums text-muted">Ref: {b.ref}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="num tabular-nums font-semibold text-ink">{b.v} {b.u}</span>
                      <Pill f={b.flag} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block print:block table-responsive">
                <table className="tbl w-full">
                  <thead>
                    <tr>
                      <th>Parámetro</th>
                      <th className="r">Valor</th>
                      <th>Referencia</th>
                      <th>Interpretación</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bs.map(b => (
                      <tr key={b.k}>
                        <td>{b.n}</td>
                        <td className="r num tabular-nums">{b.v} {b.u}</td>
                        <td className="num tabular-nums text-muted">{b.ref}</td>
                        <td><Pill f={b.flag} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : !hemoFilled.length ? (
            <p className="text-sm text-muted">Sin datos de laboratorio.</p>
          ) : null}

          {hemoFilled.length > 0 && (
            <div className="mt-4 grid gap-3">
              <div className="eyebrow text-brand">Hemograma (Biometría Hemática — SIS MINSAL)</div>
              {(c.hemograma?.rtl || c.hemograma?.anemia) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {c.hemograma.rtl && (
                    <div className="border border-line rounded-xl p-3 bg-sunken">
                      <div className="eyebrow" style={{ fontSize: '.64rem' }}>Recuento Total de Linfocitos (RTL)</div>
                      <div className="text-sm font-medium num tabular-nums flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{f0(c.hemograma.rtl.value)} células/mm³</span>
                        <Pill f={c.hemograma.rtl.flag} />
                      </div>
                    </div>
                  )}
                  {c.hemograma.anemia && (
                    <div className={`border rounded-xl p-3 ${c.hemograma.anemia.level === 'crit' ? 'border-crit-border bg-crit-soft/60' : 'border-warn-border bg-warn-soft/50'}`}>
                      <div className="eyebrow" style={{ fontSize: '.64rem' }}>Anemia (Clasificación morfológica orientativa)</div>
                      <div className="text-sm font-semibold text-ink mt-0.5">{c.hemograma.anemia.title}</div>
                      <div className="text-xs text-muted num tabular-nums mt-0.5">
                        Hb {c.hemograma.anemia.hb} g/dL
                        {c.hemograma.anemia.mcv != null ? ` · MCV ${c.hemograma.anemia.mcv} fL` : ''}
                        {c.hemograma.anemia.mchc != null ? ` · MCHC ${c.hemograma.anemia.mchc} g/dL` : ''}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="sm:hidden print:hidden grid gap-2">
                {hemoFilled.map(it => (
                  <div key={it.k} className="p-3 rounded-xl border border-line bg-sunken flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-ink">{it.n}</div>
                      <div className="num tabular-nums text-muted">Ref: {it.ref}</div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="num tabular-nums font-semibold text-ink">{it.v} {it.u}</span>
                      {it.flag && <Pill f={it.flag} />}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block print:block table-responsive">
                <table className="tbl w-full">
                  <thead>
                    <tr>
                      <th>Parámetro</th>
                      <th className="r">Resultado</th>
                      <th>Unidad</th>
                      <th>Referencia</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hemoFilled.map(it => (
                      <tr key={it.k}>
                        <td className={it.flag && it.flag.level !== 'ok' ? 'font-semibold text-ink' : undefined}>{it.n}</td>
                        <td className="r num tabular-nums">{it.v}</td>
                        <td className="num tabular-nums text-muted">{it.u}</td>
                        <td className="num tabular-nums text-muted">{it.ref}</td>
                        <td>{it.flag ? <Pill f={it.flag} /> : <span className="text-xs text-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
        <section>
          <h4>C. Clínica y Seguridad</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <KV k="Síntomas digestivos" v={lab(p.clin.sint, SINT).join(', ') || 'Ninguno referido'} />
            <KV k="Patologías coexistentes" v={lab(p.clin.pat, PATOL).join(', ') || 'Ninguna registrada'} />
            <KV k="Exploración física" v={`Masa muscular: ${p.clin.musculo}. Grasa subcutánea: ${p.clin.grasa}. Edema: ${p.clin.edema === 'no' ? 'ausente' : p.clin.edema}. Ascitis: ${p.clin.ascitis === 'si' ? 'presente' : 'ausente'}.`} />
            <div>
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>Tamizaje de desnutrición</div>
              <div className="text-sm">
                <span className={'pill ' + c.tamizaje.level}>{c.tamizaje.n} de 6 características</span>
                <div className="mt-1">{c.tamizaje.msg}</div>
              </div>
            </div>
            {c.nrs2002 && c.nrs2002.completed && (
              <div className="sm:col-span-2">
                <div className="eyebrow" style={{ fontSize: '.64rem' }}>Cribado Nutricional NRS-2002 (ESPEN)</div>
                <div className="text-sm mt-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={'pill ' + c.nrs2002.level}>{c.nrs2002.label}</span>
                    {c.nrs2002.requiresFinalScreening && (
                      <span className="text-xs text-muted num">
                        (Nutricional {c.nrs2002.nutritionalScore} + Enfermedad {c.nrs2002.diseaseScore} + Edad {c.nrs2002.ageAdjustment})
                      </span>
                    )}
                  </div>
                  <div className="mt-1">{c.nrs2002.action}</div>
                </div>
              </div>
            )}
            {c.glim && c.glim.completed && (
              <div className="sm:col-span-2 min-w-0">
                <div className="eyebrow" style={{ fontSize: '.64rem' }}>Diagnóstico de Desnutrición GLIM (2019)</div>
                <div className="text-sm mt-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={'pill ' + c.glim.level}>{c.glim.label}</span>
                    <span className="text-xs text-muted num">
                      (Fenotípicos {c.glim.phenotypicCount}/3 · Etiológicos {c.glim.etiologicCount}/2)
                    </span>
                  </div>
                  {c.glim.isMalnourished && (
                    <div className="text-xs text-muted mt-1 leading-relaxed">
                      {c.glim.positivePhenoLabels.length > 0 && <span><strong>Fenotípicos:</strong> {c.glim.positivePhenoLabels.join('; ')}. </span>}
                      {c.glim.positiveEtioLabels.length > 0 && <span><strong>Etiológicos:</strong> {c.glim.positiveEtioLabels.join('; ')}.</span>}
                    </div>
                  )}
                  <div className="mt-1 leading-relaxed">{c.glim.action}</div>
                </div>
              </div>
            )}
            {c.mna && c.mna.completed && (
              <div className="sm:col-span-2 min-w-0">
                <div className="eyebrow" style={{ fontSize: '.64rem' }}>Mini Nutritional Assessment — MNA (Adulto Mayor)</div>
                <div className="text-sm mt-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={'pill ' + c.mna.level}>{c.mna.label}</span>
                    <span className="text-xs text-muted num">
                      {c.mna.mode === 'full'
                        ? `(Cribado ${c.mna.screenScore}/14 + Evaluación ${c.mna.assessmentScore}/16 = ${c.mna.totalScore}/30 pts)`
                        : `(Cribado MNA-SF ${c.mna.screenScore}/14 pts${c.mna.fMode === 'cp' ? ' · CP' : ''})`}
                    </span>
                  </div>
                  <div className="mt-1 leading-relaxed">{c.mna.action}</div>
                </div>
              </div>
            )}
          </div>
          {c.refeeding.isRisk && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="pill crit">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Riesgo de Síndrome de Realimentación
              </span>
              <span className="text-xs text-muted">{c.refeeding.reasons.join('; ')}.</span>
            </div>
          )}
        </section>
        <section>
          <h4>D. Dietética</h4>
          <div className="grid gap-3">
            {RECALL.filter(([k]) => p.dieta.rec[k] && (p.dieta.rec[k].txt || p.dieta.rec[k].hora)).map(([k, n]) => (
              <div key={k} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] text-sm">
                <div className="font-medium">{n}{p.dieta.rec[k].hora && <span className="num text-muted"> · {p.dieta.rec[k].hora}</span>}</div>
                <div>{p.dieta.rec[k].txt}</div>
              </div>
            ))}
            {!RECALL.some(([k]) => p.dieta.rec[k] && (p.dieta.rec[k].txt || p.dieta.rec[k].hora)) && (
              <p className="text-sm text-muted">Sin recordatorio registrado.</p>
            )}
            <div className="grid gap-4 sm:grid-cols-3 mt-1">
              <KV k="Energía estimada" v={c.adecKcal != null ? `${f0(num(p.dieta.kcalEst))} kcal (${f0(c.adecKcal)} % del VCT)` : p.dieta.kcalEst && p.dieta.kcalEst + ' kcal'} />
              <KV k="Proteína estimada" v={p.dieta.protEst && p.dieta.protEst + ' g'} />
              <KV k="Apetito y actividad" v={[p.dieta.apetito, p.dieta.actividad].filter(Boolean).join('. ')} />
            </div>
          </div>
        </section>
        <section>
          <h4>Diagnóstico nutricional (PES)</h4>
          {p.pes.items.length ? (
            <ol className="grid gap-3 text-sm">
              {p.pes.items.map((it, i) => (
                <li key={it.id} className="flex gap-2">
                  <span className="num text-muted">{i + 1}.</span>
                  <div><PesLine it={it} /></div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">Sin diagnósticos registrados.</p>
          )}
        </section>
        <section>
          <h4>Diagnóstico y Clasificación de Dieta según RISS (MINSAL)</h4>
          {(() => {
            const rissData = p.plan?.riss;
            const primObj = RISS_DIETS.find(d => d.id === (rissData?.primaryDiet || 'normal')) || RISS_DIETS[0];
            const secObjs = (rissData?.secondaryDiets || []).map(id => RISS_DIETS.find(d => d.id === id)).filter(Boolean);
            const fullTitle = [primObj.name, ...secObjs.map(s => s.name)].join(' + ');
            return (
              <div className="grid gap-3 text-sm">
                <div>
                  <div className="eyebrow" style={{ fontSize: '.64rem' }}>Prescripción hospitalaria / clínica</div>
                  <div className="font-bold text-brand text-base">{fullTitle}</div>
                </div>
                {rissData?.justificacion && (
                  <div>
                    <div className="eyebrow" style={{ fontSize: '.64rem' }}>Justificación clínica según lineamientos RISS</div>
                    <p className="text-sm leading-relaxed">{rissData.justificacion}</p>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 mt-1">
                  <div className="p-3.5 bg-sunken rounded-xl border border-line text-xs">
                    <span className="pill ok mb-2">Alimentos prioritarios permitidos</span>
                    <div className="text-ink leading-relaxed">{[primObj, ...secObjs].flatMap(d => d.allowed).slice(0, 3).join('; ')}</div>
                  </div>
                  <div className="p-3.5 bg-sunken rounded-xl border border-line text-xs">
                    <span className="pill crit mb-2">Restricciones y no permitidos</span>
                    <div className="text-ink leading-relaxed">{[primObj, ...secObjs].flatMap(d => d.forbidden).slice(0, 3).join('; ')}</div>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
        <section>
          <h4>Requerimientos</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KV k="Fórmula" v={F.n} />
            <KV k="Peso de cálculo" v={c.wCalc != null ? f1(c.wCalc) + ' kg' : ''} />
            <KV
              k={p.req.formula === 'riss' ? 'Tabla RIISS / INCAP' : c.kgMode ? 'Energía por kilo' : c.pregTrimAdd > 0 ? 'GEB × AF × FE + IOM' : 'GEB × AF × FE'}
              v={
                c.geb != null
                  ? p.req.formula === 'riss'
                    ? `RIISS / INCAP → ${f0(c.get)} kcal`
                    : c.kgMode
                      ? `${p.req.kcalkg} kcal/kg → ${f0(c.geb)} kcal`
                      : `${f0(c.geb)} × ${c.af} × ${c.fe}${c.etaKcal > 0 ? ` + ${f0(c.etaKcal)} (ETA)` : ''}${c.pregTrimAdd > 0 ? ` + ${f0(c.pregTrimAdd)} (IOM)` : ''} = ${f0(c.get)} kcal`
                  : ''
              }
            />
            <div>
              <div className="eyebrow" style={{ fontSize: '.64rem' }}>VCT</div>
              <div className="num tabular-nums text-xl">{f0(c.vct)}<span className="text-xs text-muted ml-1">kcal</span></div>
            </div>
          </div>
          {m && (
            <>
              <div className="sm:hidden print:hidden grid gap-2.5 mt-4">
                {[['p', 'Proteínas'], ['c', 'Carbohidratos'], ['l', 'Lípidos']].map(([k, n]) => (
                  <div key={k} className="p-3 rounded-xl border border-line bg-sunken text-xs grid gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{n}</span>
                      <span className="num tabular-nums font-semibold text-brand">{f1(m[k].pct)} % VCT</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-muted num tabular-nums">
                      <span><strong className="text-ink">{f0(m[k].g)} g</strong> ({f2(m[k].gkg)} g/kg)</span>
                      <span>{f0(m[k].kcal)} kcal</span>
                    </div>
                  </div>
                ))}
                <p className="hint px-1 num tabular-nums">Fibra sugerida {f0(c.fibra)} g/día{c.liquidos ? ` · Líquidos ${f0(c.liquidos)} mL/día` : ''}</p>
              </div>
              <div className="hidden sm:block print:block table-responsive mt-4">
                <table className="tbl w-full">
                  <thead>
                    <tr>
                      <th>Macronutriente</th>
                      <th className="r">Gramos</th>
                      <th className="r">kcal</th>
                      <th className="r">% VCT</th>
                      <th className="r">g/kg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[['p', 'Proteínas'], ['c', 'Carbohidratos'], ['l', 'Lípidos']].map(([k, n]) => (
                      <tr key={k}>
                        <td>{n}</td>
                        <td className="r num tabular-nums">{f0(m[k].g)}</td>
                        <td className="r num tabular-nums">{f0(m[k].kcal)}</td>
                        <td className="r num tabular-nums">{f1(m[k].pct)}</td>
                        <td className="r num tabular-nums">{f2(m[k].gkg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="hint px-3 py-2 num tabular-nums">Fibra sugerida {f0(c.fibra)} g/día{c.liquidos ? ` · Líquidos ${f0(c.liquidos)} mL/día` : ''}</p>
              </div>
            </>
          )}
        </section>
        <section>
          <h4>Plan nutricional</h4>
          {p.plan.objetivos && <div className="mb-4"><KV k="Objetivos" v={p.plan.objetivos} /></div>}
          {T.tot.eq > 0 ? (
            <>
              <div className="sm:hidden print:hidden grid gap-2">
                {T.rows.filter(r => r.tot > 0).map(r => (
                  <div key={r.g.k} className="p-3 rounded-xl border border-line bg-sunken text-xs grid gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{r.g.n}</span>
                      <span className="num tabular-nums font-semibold text-brand">{r.tot} int.</span>
                    </div>
                    <div className="text-muted num tabular-nums">
                      {MEALS.map(([k, n], i) => r.eq[i] ? `${n}: ${r.eq[i]}` : null).filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}
                <p className="hint px-1 num tabular-nums">Total del plan: {f0(T.tot.kcal)} kcal · P {f0(T.tot.P)} g · CHO {f0(T.tot.C)} g · L {f0(T.tot.L)} g</p>
              </div>
              <div className="hidden sm:block print:block table-responsive">
                <table className="tbl w-full">
                  <thead>
                    <tr>
                      <th>Grupo</th>
                      {MEALS.map(([k, n]) => <th key={k} style={{ textAlign: 'center' }}>{n}</th>)}
                      <th className="r">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {T.rows.filter(r => r.tot > 0).map(r => (
                      <tr key={r.g.k}>
                        <td>{r.g.n}</td>
                        {r.eq.map((e, i) => <td key={i} style={{ textAlign: 'center' }} className="num tabular-nums">{e || '·'}</td>)}
                        <td className="r num tabular-nums">{r.tot}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Aporte (kcal)</td>
                      {T.meal.map((x, i) => <td key={i} style={{ textAlign: 'center' }} className="num tabular-nums">{f0(x.kcal)}</td>)}
                      <td className="r num tabular-nums">{f0(T.tot.kcal)}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="hint px-3 py-2 num tabular-nums">Total del plan: {f0(T.tot.kcal)} kcal · P {f0(T.tot.P)} g · CHO {f0(T.tot.C)} g · L {f0(T.tot.L)} g</p>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Sin distribución de equivalentes.</p>
          )}
          {MEALS.some(([k]) => p.plan.menu[k]) && (
            <div className="grid gap-3 sm:grid-cols-2 mt-4">
              {MEALS.filter(([k]) => p.plan.menu[k]).map(([k, n]) => <KV key={k} k={'Menú · ' + n} v={p.plan.menu[k]} />)}
            </div>
          )}
          {p.plan.recs && (
            <div className="mt-4">
              <div className="eyebrow mb-1" style={{ fontSize: '.64rem' }}>Recomendaciones</div>
              <ul className="list-disc pl-5 text-sm grid gap-1">
                {p.plan.recs.split('\n').filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 mt-4">
            <KV k="Indicadores de seguimiento" v={p.plan.indicadores} />
            <KV k="Próxima cita" v={p.plan.proxima} />
          </div>
          {p.plan.seg.length > 0 && (
            <div className="mt-4">
              <div className="eyebrow mb-1" style={{ fontSize: '.64rem' }}>Evolución del peso</div>
              <div className="text-sm num">{p.plan.seg.map(s => `${s.fecha}: ${f1(num(s.peso))} kg`).join('  ·  ')}</div>
            </div>
          )}
        </section>
        <footer className="grid gap-8 sm:grid-cols-2 print:grid-cols-2 pt-6 mt-8 print:mt-14 break-inside-avoid">
          <div className="border-t border-line pt-2 text-sm text-muted grid gap-0.5 min-w-0 break-words [overflow-wrap:anywhere]">
            {professionalProfile?.full_name && (
              <div className="font-semibold text-ink break-words [overflow-wrap:anywhere]">{professionalProfile.full_name}</div>
            )}
            <div className="break-words [overflow-wrap:anywhere]">{professionalProfile?.professional_title || 'Nutricionista Clínico'}</div>
            {professionalProfile?.license_number && (
              <div className="text-xs break-words [overflow-wrap:anywhere]">
                {formatLicenseLabel(professionalProfile.license_number)}
              </div>
            )}
            {professionalProfile?.contact_info && (
              <div className="text-xs break-words [overflow-wrap:anywhere]">{professionalProfile.contact_info}</div>
            )}
          </div>
          <div className="border-t border-line pt-2 text-sm text-muted grid gap-0.5 content-start min-w-0 break-words [overflow-wrap:anywhere]">
            <div>Firma y sello</div>
            {professionalProfile?.clinic_name && (
              <div className="text-xs break-words [overflow-wrap:anywhere]">{professionalProfile.clinic_name}</div>
            )}
          </div>
        </footer>
        <div className="hidden print:block text-[9pt] text-muted text-center pt-4 border-t border-line">
          V · Reporte Clínico Confidencial
        </div>
      </article>
    </div>
  );
}

// Utilidades de almacenamiento aislado por cuenta de usuario (SaaS multiusuario)
const getUserStorageKey = (userId) => userId ? `nutriclinica.v2.${userId}` : KEY;

function loadStateForUser(userId) {
  try {
    const raw = localStorage.getItem(getUserStorageKey(userId));
    if (raw) {
      const s = JSON.parse(raw);
      if (s && Array.isArray(s.patients) && s.patients.length) {
        const patients = s.patients.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
        return { patients, activeId: patients.some(x => x.id === s.activeId) ? s.activeId : patients[0].id };
      }
    }
  } catch (e) {
    console.warn('Error leyendo caché de usuario:', e);
  }
  const b = blankPatient();
  return { patients: [b], activeId: b.id };
}

function getLegacyLocalPatientsForMigration(userId) {
  if (!userId) return [];
  try {
    if (localStorage.getItem(`nutriclinica_migrated_${userId}`) === 'done') return [];
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.patients)) return [];
    return parsed.patients
      .filter(x => x && !x.ejemplo && (
        (typeof x.gen?.nombre === 'string' && x.gen.nombre.trim()) ||
        (typeof x.gen?.expediente === 'string' && x.gen.expediente.trim()) ||
        (typeof x.gen?.dx === 'string' && x.gen.dx.trim()) ||
        x.antro?.peso
      ))
      .map(x => {
        const merged = migrateLegacyPlan(merge(blankPatient(), x));
        const cleanId = merged?.id != null ? String(merged.id).trim() : '';
        return cleanId ? { ...merged, id: cleanId } : { ...merged, id: uid() };
      });
  } catch {
    return [];
  }
}

const formatTimeHHMM = () => {
  const d = new Date();
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
};

const AUTH_ROUTES = new Set(['/login', '/register', '/forgot-password', '/reset-password']);

function normalizeRoutePath(pathname) {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  return clean;
}

function readUrlAuthNotice() {
  if (typeof window === 'undefined') return { isRecoveryUrl: false, urlError: '' };
  const hashStr = (window.location.hash || '').replace(/^#/, '');
  const searchStr = (window.location.search || '').replace(/^\?/, '');
  const hashParams = new URLSearchParams(hashStr);
  const searchParams = new URLSearchParams(searchStr);
  const type = hashParams.get('type') || searchParams.get('type') || '';
  const errCode = hashParams.get('error_code') || searchParams.get('error_code') || '';
  const errDesc = hashParams.get('error_description') || searchParams.get('error_description') || '';
  let urlError = '';
  if (errCode || errDesc) {
    if (/otp_expired|expired/i.test(`${errCode} ${errDesc}`)) {
      urlError = 'El enlace de verificación o recuperación ha expirado. Solicita uno nuevo.';
    } else {
      urlError = 'El enlace de autenticación no es válido o ya fue utilizado.';
    }
  }
  return {
    isRecoveryUrl: type === 'recovery' || normalizeRoutePath(window.location.pathname) === '/reset-password',
    urlError,
  };
}

export default function App() {
  const envConfigured = isSupabaseEnvConfigured();
  const [routePath, setRoutePath] = useState(() =>
    typeof window !== 'undefined' ? normalizeRoutePath(window.location.pathname) : '/'
  );
  const [authLoading, setAuthLoading] = useState(envConfigured);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [localProfProfile, setLocalProfProfile] = useState(() => (
    envConfigured ? { ...EMPTY_PROFESSIONAL_PROFILE } : loadLocalProfessionalProfile(null)
  ));
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [authNoticeError, setAuthNoticeError] = useState(() => readUrlAuthNotice().urlError);
  const [authNoticeInfo, setAuthNoticeInfo] = useState('');
  const [localFallbackMode, setLocalFallbackMode] = useState(!envConfigured);
  const [cloudHydrated, setCloudHydrated] = useState(false);

  const navigateRoute = useCallback((nextPath, { replace = false } = {}) => {
    const normalized = normalizeRoutePath(nextPath);
    if (typeof window !== 'undefined') {
      const current = normalizeRoutePath(window.location.pathname);
      const hasExtraUrlState = Boolean(window.location.hash || window.location.search);
      if (current !== normalized || hasExtraUrlState) {
        if (replace || current === normalized) {
          window.history.replaceState({}, '', normalized);
        } else {
          window.history.pushState({}, '', normalized);
        }
      }
    }
    setRoutePath(normalized);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setRoutePath(normalizeRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const [state, setState] = useState(() => (envConfigured ? (() => { const b = blankPatient(); return { patients: [b], activeId: b.id }; })() : loadState()));
  const [tab, setTab] = useState('paciente');
  const [sub, setSub] = useState('A');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isFormulaOpen, setIsFormulaOpen] = useState(false);
  const drawerTriggerRef = useRef(null);
  const appShellRef = useRef(null);
  const mainRef = useRef(null);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const focusMainAfterNav = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    window.requestAnimationFrame(() => {
      mainRef.current?.focus({ preventScroll: true });
    });
  }, []);
  const selectModule = useCallback((nextTab) => {
    setTab(nextTab);
    setIsDrawerOpen(false);
    focusMainAfterNav();
  }, [focusMainAfterNav]);

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashFinish = useCallback(() => setShowSplash(false), []);
  const contentWrapRef = useRef(null);

  useEffect(() => {
    const el = contentWrapRef.current;
    if (!el) return;
    el.inert = showSplash;
  }, [showSplash]);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [migrationPatients, setMigrationPatients] = useState([]);
  const [isMigrationOpen, setIsMigrationOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved_local');
  const [lastSavedAt, setLastSavedAt] = useState(formatTimeHHMM);

  useEffect(() => {
    const el = appShellRef.current;
    if (!el) return;
    el.inert = isDrawerOpen || isFormulaOpen || isAccountOpen || isNoteModalOpen || isSignOutConfirmOpen || isMigrationOpen;
  }, [isDrawerOpen, isFormulaOpen, isAccountOpen, isNoteModalOpen, isSignOutConfirmOpen, isMigrationOpen]);

  const userId = session?.user?.id || null;
  const isCloudActive = Boolean(envConfigured && userId && !localFallbackMode);
  const resolvedProfProfile = useMemo(
    () => resolveProfessionalProfile({ profile, localProfile: localProfProfile, user: session?.user }),
    [profile, localProfProfile, session?.user]
  );

  useEffect(() => {
    if (envConfigured && !localFallbackMode && !userId) {
      setLocalProfProfile({ ...EMPTY_PROFESSIONAL_PROFILE });
      return;
    }
    setLocalProfProfile(loadLocalProfessionalProfile(isCloudActive ? userId : null));
  }, [envConfigured, localFallbackMode, isCloudActive, userId]);
  const pendingSyncRef = useRef(null);
  const activeUserIdRef = useRef(null);
  const hydrationSeqRef = useRef(0);

  useEffect(() => {
    activeUserIdRef.current = userId;
  }, [userId]);

  const flushPendingSync = useCallback(async () => {
    const pending = pendingSyncRef.current;
    const expectedUid = activeUserIdRef.current;
    if (!pending || !expectedUid || !envConfigured || localFallbackMode) return;
    pendingSyncRef.current = null;
    try {
      const res = await savePatientToCloud(pending, expectedUid);
      if (res.success && activeUserIdRef.current === expectedUid) {
        setLastSavedAt(formatTimeHHMM());
        setSaveStatus('saved_cloud');
      } else if (!res.success && activeUserIdRef.current === expectedUid) {
        setSaveStatus('saved_local');
      }
    } catch {
      if (activeUserIdRef.current === expectedUid) setSaveStatus('saved_local');
    }
  }, [envConfigured, localFallbackMode]);

  // Hidratación de cuenta a prueba de condiciones de carrera (secuencia + verificación de userId)
  const hydrateUserAccount = useCallback(async (activeSession) => {
    const uidVal = activeSession?.user?.id;
    if (!uidVal) return;

    const seq = ++hydrationSeqRef.current;
    activeUserIdRef.current = uidVal;
    setCloudHydrated(false);
    setProfile(null);

    // 1. Cargar caché aislada del usuario mientras responde Supabase
    const cached = loadStateForUser(uidVal);
    setState(cached);

    // 2. Cargar perfil y pacientes desde Supabase en paralelo
    const [profRes, cloudRes] = await Promise.all([
      fetchUserProfile(uidVal),
      fetchAllPatientsFromCloud(uidVal),
    ]);

    // Descartar respuesta si hubo un cambio de sesión o una hidratación más reciente
    if (hydrationSeqRef.current !== seq || activeUserIdRef.current !== uidVal) return;

    if (profRes.success) setProfile(profRes.profile || null);

    const userProf = profRes.success ? profRes.profile : null;
    if (cloudRes.success) {
      if (cloudRes.patients.length > 0) {
        const valid = cloudRes.patients.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
        setState({
          patients: valid,
          activeId: valid.some(x => x.id === cached.activeId) ? cached.activeId : valid[0].id
        });
      } else {
        const b = blankPatient();
        const profName = userProf?.full_name || activeSession.user?.user_metadata?.full_name || activeSession.user?.user_metadata?.name || '';
        if (profName) b.gen.responsable = profName;
        setState({ patients: [b], activeId: b.id });
      }
      setLastSavedAt(formatTimeHHMM());
      setSaveStatus('saved_cloud');
    } else {
      setSaveStatus('saved_local');
    }

    // 3. Verificar si existen expedientes locales heredados (nutriclinica.v1) para ofrecer migración segura
    const legacy = getLegacyLocalPatientsForMigration(uidVal);
    if (legacy.length > 0) {
      setMigrationPatients(legacy);
      setIsMigrationOpen(true);
    }

    setCloudHydrated(true);
  }, []);

  // Ciclo de vida de autenticación Supabase (sesión verificada en servidor, OAuth, Password Recovery y Auth Guard)
  useEffect(() => {
    if (!envConfigured) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    let authEventReceived = false;
    let hydrateTimerId = null;
    const { isRecoveryUrl, urlError } = readUrlAuthNotice();
    if (urlError) {
      setAuthNoticeError(urlError);
    }

    getVerifiedSession().then(({ session: verifiedSession, expired, error: sessError }) => {
      if (!mounted) return;
      // Si onAuthStateChange ya entregó un evento más reciente (ej. callback OAuth/PKCE), no sobrescribir session
      if (authEventReceived) {
        setAuthLoading(false);
        return;
      }
      if (expired) {
        setAuthNoticeError(sessError || 'Tu sesión ha expirado. Por favor inicia sesión nuevamente.');
      }
      setSession(verifiedSession);
      setAuthLoading(false);
      if (verifiedSession?.user?.id) {
        if (isRecoveryUrl) {
          setRecoveryMode(true);
          navigateRoute('/reset-password', { replace: true });
        } else if (activeUserIdRef.current !== verifiedSession.user.id) {
          hydrateUserAccount(verifiedSession);
        }
      }
    });

    const subAuth = onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        authEventReceived = true;
        setSession(nextSession);
        setRecoveryMode(true);
        setAuthNoticeError('');
        setAuthLoading(false);
        navigateRoute('/reset-password', { replace: true });
        return;
      }
      if (event === 'SIGNED_OUT') {
        authEventReceived = true;
        if (hydrateTimerId) {
          clearTimeout(hydrateTimerId);
          hydrateTimerId = null;
        }
        const prevUid = activeUserIdRef.current;
        hydrationSeqRef.current += 1;
        activeUserIdRef.current = null;
        pendingSyncRef.current = null;
        // Limpiar caché local de PHI y preferencias de nota de la cuenta cerrada en equipos compartidos
        if (prevUid) {
          try { localStorage.removeItem(getUserStorageKey(prevUid)); } catch {}
          try { localStorage.removeItem(getClinicalNotePrefsKey(prevUid)); } catch {}
          clearLocalProfessionalProfile(prevUid);
        }
        try { localStorage.removeItem(LEGACY_NOTE_PREFS_KEY); } catch {}
        setSession(null);
        setProfile(null);
        setLocalProfProfile({ ...EMPTY_PROFESSIONAL_PROFILE });
        setRecoveryMode(false);
        setCloudHydrated(false);
        setIsAccountOpen(false);
        setIsNoteModalOpen(false);
        setIsMigrationOpen(false);
        setMigrationPatients([]);
        setAuthLoading(false);
        const empty = blankPatient();
        setState({ patients: [empty], activeId: empty.id });
        navigateRoute('/login', { replace: true });
        return;
      }
      if (event === 'SIGNED_IN' && nextSession?.user?.id) {
        authEventReceived = true;
        const changedUser = activeUserIdRef.current !== nextSession.user.id;
        setSession(nextSession);
        setAuthNoticeError('');
        setAuthLoading(false);
        if (normalizeRoutePath(window.location.pathname) === '/reset-password') {
          setRecoveryMode(true);
          return;
        }
        if (changedUser) {
          // Diferir la hidratación fuera del callback onAuthStateChange para evitar bloqueos de sesión en supabase-js v2
          const sessionToHydrate = nextSession;
          activeUserIdRef.current = sessionToHydrate.user.id;
          if (hydrateTimerId) clearTimeout(hydrateTimerId);
          hydrateTimerId = setTimeout(() => {
            hydrateTimerId = null;
            if (mounted && activeUserIdRef.current === sessionToHydrate.user.id) {
              hydrateUserAccount(sessionToHydrate);
            }
          }, 0);
        }
      } else if (event === 'TOKEN_REFRESHED' && nextSession) {
        authEventReceived = true;
        setSession(nextSession);
      }
    });

    return () => {
      mounted = false;
      if (hydrateTimerId) {
        clearTimeout(hydrateTimerId);
        hydrateTimerId = null;
      }
      subAuth?.unsubscribe?.();
    };
  }, [envConfigured, hydrateUserAccount, navigateRoute]);

  // Auth Guard: protege todas las rutas de la app y redirige a /login si no hay sesión activa
  useEffect(() => {
    if (!envConfigured || authLoading || localFallbackMode) return;
    if (recoveryMode) {
      if (routePath !== '/reset-password') {
        navigateRoute('/reset-password', { replace: true });
      }
      return;
    }
    if (!session) {
      if (!AUTH_ROUTES.has(routePath)) {
        navigateRoute('/login', { replace: true });
      }
      return;
    }
    if (AUTH_ROUTES.has(routePath)) {
      navigateRoute('/', { replace: true });
    }
  }, [envConfigured, authLoading, localFallbackMode, recoveryMode, session, routePath, navigateRoute]);

  // Gestión del tema (Modo claro / oscuro)
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignorar si localStorage no está disponible
    }
    const meta = document.getElementById('theme-color-meta');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0F1A14' : '#F0FDF4');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };

  const p = state.patients.find(x => x.id === state.activeId) || state.patients[0];

  // Guardado automático aislado por usuario + sincronización automática en segundo plano con Supabase
  useEffect(() => {
    // En modo nube, no sobrescribir antes de terminar la hidratación inicial
    if (envConfigured && !localFallbackMode && (!userId || !cloudHydrated)) return;

    const storageKey = getUserStorageKey(userId);
    setSaveStatus('saving');
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      const nowStr = formatTimeHHMM();
      setLastSavedAt(nowStr);
      if (!isCloudActive) {
        setSaveStatus('saved_local');
        return;
      }
    } catch (e) {
      setSaveStatus('error');
      return;
    }

    // No subir automáticamente un paciente recién creado completamente vacío ni de ejemplo
    const hasBioData = Boolean(
      p?.bio && typeof p.bio === 'object' && (
        Object.entries(p.bio).some(([k, v]) => k !== 'hemograma' && k !== 'fecha' && v !== '' && v != null) ||
        (p.bio.hemograma && typeof p.bio.hemograma === 'object' && Object.values(p.bio.hemograma).some(v => v !== '' && v != null))
      )
    );
    const hasMeaningfulData = Boolean(
      p && !p.ejemplo && (
        (typeof p.gen?.nombre === 'string' && p.gen.nombre.trim()) ||
        (typeof p.gen?.expediente === 'string' && p.gen.expediente.trim()) ||
        (typeof p.gen?.dx === 'string' && p.gen.dx.trim()) ||
        p.antro?.peso ||
        p.antro?.talla ||
        hasBioData
      )
    );
    if (!hasMeaningfulData) {
      setSaveStatus('saved_cloud');
      return;
    }

    pendingSyncRef.current = p;
    const expectedUid = userId;
    setSaveStatus('syncing_cloud');

    const timer = setTimeout(async () => {
      const patientToSync = pendingSyncRef.current;
      if (!patientToSync || activeUserIdRef.current !== expectedUid) return;
      try {
        const res = await savePatientToCloud(patientToSync, expectedUid);
        if (activeUserIdRef.current !== expectedUid) return;
        if (res.success) {
          if (pendingSyncRef.current === patientToSync) {
            pendingSyncRef.current = null;
          }
          setLastSavedAt(formatTimeHHMM());
          setSaveStatus('saved_cloud');
        } else {
          setSaveStatus('saved_local');
        }
      } catch {
        if (activeUserIdRef.current === expectedUid) setSaveStatus('saved_local');
      }
    }, 1200);

    // Cleanup limpio: solo cancela el temporizador (el flush explícito se hace en setActive y handleSignOut)
    return () => clearTimeout(timer);
  }, [state, p, envConfigured, localFallbackMode, userId, cloudHydrated, isCloudActive]);

  // Prevenir cierre accidental de la pestaña si hay un guardado o sincronización en curso
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (saveStatus === 'saving' || saveStatus === 'syncing_cloud') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveStatus]);

  const upd = useCallback(fn => setState(s => ({
    ...s,
    patients: s.patients.map(x => x.id === s.activeId ? fn(x) : x)
  })), []);

  const set = useCallback((path, val) => upd(x => {
    let next = setIn(x, path, val);
    if (path === 'gen.edad' || path === 'gen.edadMeses') {
      const eAnos = num(path === 'gen.edad' ? val : next.gen?.edad);
      const eMeses = num(path === 'gen.edadMeses' ? val : next.gen?.edadMeses);
      if (!next.gen?.embarazada) {
        if ((eAnos != null && eAnos < 19) || (eMeses != null && eMeses > 0 && (eAnos == null || eAnos < 19))) {
          next = setIn(next, 'gen.modeloEvaluacion', 'pediatrico');
        } else if (eAnos != null && eAnos >= 19) {
          next = setIn(next, 'gen.modeloEvaluacion', 'adulto');
        }
      }
    }
    return next;
  }), [upd]);
  const c = useMemo(() => calc(p), [p]);
  const canGenerateNote = Boolean(
    (typeof p?.gen?.nombre === 'string' && p.gen.nombre.trim()) ||
    (typeof p?.gen?.expediente === 'string' && p.gen.expediente.trim()) ||
    (typeof p?.gen?.dx === 'string' && p.gen.dx.trim()) ||
    c?.peso != null ||
    c?.talla != null
  );
  const setActive = id => {
    if (id !== state.activeId) {
      flushPendingSync();
    }
    setState(s => ({ ...s, activeId: id }));
  };

  const handleSelectPatient = id => {
    setActive(id);
    setIsDrawerOpen(false);
    focusMainAfterNav();
  };

  const addP = () => {
    flushPendingSync();
    const b = blankPatient();
    const profName = profile?.full_name || session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name || '';
    if (profName) b.gen.responsable = profName;
    setState(s => ({ patients: [...s.patients, b], activeId: b.id }));
    setTab('paciente');
    setIsDrawerOpen(false);
    focusMainAfterNav();
  };

  const removeP = async () => {
    const idToRemove = state.activeId;
    // Evitar resurrección: descartar cualquier guardado pendiente del paciente a eliminar
    if (pendingSyncRef.current?.id === idToRemove) {
      pendingSyncRef.current = null;
    }
    setState(s => {
      const rest = s.patients.filter(x => x.id !== idToRemove);
      if (!rest.length) {
        const b = blankPatient();
        const profName = profile?.full_name || session?.user?.user_metadata?.full_name || '';
        if (profName) b.gen.responsable = profName;
        return { patients: [b], activeId: b.id };
      }
      return { patients: rest, activeId: rest[0].id };
    });
    if (isCloudActive && idToRemove && userId) {
      const delRes = await softDeletePatientInCloud(idToRemove, userId);
      if (!delRes.success) {
        console.error('Error eliminando paciente en Supabase:', delRes.error);
        setSaveStatus('error');
      }
    }
  };

  // Exportar respaldo JSON
  const handleExportJson = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `v_respaldo_${today()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Exportar respaldo preventivo de pacientes locales previos a migración
  const handleExportLegacyBackup = () => {
    const payload = { patients: migrationPatients, exportedAt: new Date().toISOString(), source: 'legacy_local_backup' };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(payload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `v_respaldo_pre_migracion_${today()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Migrar expedientes locales a la cuenta del nutricionista (sin duplicados y limpiando legado solo tras éxito confirmado)
  const handleConfirmMigration = async () => {
    const targetUserId = userId || activeUserIdRef.current;
    if (!targetUserId) {
      return {
        success: false,
        error: 'Tu sesión no está activa. Inicia sesión nuevamente para migrar tus expedientes; tus datos locales siguen intactos.',
      };
    }
    const res = await syncAllPatientsToCloud(migrationPatients, targetUserId);
    if (!res.success) return res;

    // Verificar que la cuenta siga siendo la misma y que se hayan migrado expedientes antes de limpiar la clave legada
    if (activeUserIdRef.current !== targetUserId) {
      return {
        success: false,
        error: 'Se detectó un cambio de cuenta durante la migración. Tus datos locales siguen intactos.',
      };
    }
    if (migrationPatients.length > 0 && (res.count ?? 0) === 0) {
      return {
        success: false,
        error: 'No se pudo confirmar el guardado de tus expedientes en la nube. Tus datos locales siguen intactos.',
      };
    }

    try {
      localStorage.setItem(`nutriclinica_migrated_${targetUserId}`, 'done');
      // Eliminar clave compartida heredada SOLO tras confirmar migración en Supabase para evitar fugas a otra cuenta
      localStorage.removeItem(KEY);
    } catch {}

    const cloudRes = await fetchAllPatientsFromCloud(targetUserId);
    if (activeUserIdRef.current !== targetUserId) return res;

    if (cloudRes.success && cloudRes.patients.length > 0) {
      const valid = cloudRes.patients.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
      setState({ patients: valid, activeId: valid[0].id });
    } else {
      // Fallback seguro si falla la lectura inmediata posterior: hidratar con los expedientes ya migrados
      const migratedList = (Array.isArray(res.migratedPatients) && res.migratedPatients.length > 0
        ? res.migratedPatients
        : migrationPatients
      ).map(x => migrateLegacyPlan(merge(blankPatient(), x)));
      if (migratedList.length > 0) {
        setState({ patients: migratedList, activeId: migratedList[0].id });
      }
    }
    setLastSavedAt(formatTimeHHMM());
    setSaveStatus('saved_cloud');
    return res;
  };

  // Sincronización manual desde Mi Cuenta
  const handleForceSync = async () => {
    if (!isCloudActive || !userId) return;
    setSaveStatus('syncing_cloud');
    const meaningful = state.patients.filter(x => !x.ejemplo && (
      (typeof x.gen?.nombre === 'string' && x.gen.nombre.trim()) ||
      (typeof x.gen?.expediente === 'string' && x.gen.expediente.trim()) ||
      (typeof x.gen?.dx === 'string' && x.gen.dx.trim()) ||
      x.antro?.peso
    ));
    if (meaningful.length > 0) {
      const pushRes = await syncAllPatientsToCloud(meaningful, userId);
      if (!pushRes.success) {
        setSaveStatus('error');
        return;
      }
    }
    const cloudRes = await fetchAllPatientsFromCloud(userId);
    const userProf = profRes.success ? profRes.profile : null;
    if (cloudRes.success) {
      if (cloudRes.patients.length > 0) {
        const valid = cloudRes.patients.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
        setState(s => ({
          patients: valid,
          activeId: valid.some(x => x.id === s.activeId) ? s.activeId : valid[0].id
        }));
      }
      setLastSavedAt(formatTimeHHMM());
      setSaveStatus('saved_cloud');
    } else {
      setSaveStatus('error');
    }
  };

  const requestSignOut = () => {
    if (signingOut) return;
    setIsSignOutConfirmOpen(true);
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await flushPendingSync();
      await signOutUser();
    } finally {
      setSigningOut(false);
      setIsSignOutConfirmOpen(false);
    }
  };

  // Importar respaldo JSON (y sincronizar a la cuenta si hay sesión activa)
  const handleImportJson = e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        const rawList = (parsed && Array.isArray(parsed.patients)) ? parsed.patients : (Array.isArray(parsed) ? parsed : null);
        if (rawList && rawList.length) {
          const validPatients = rawList.map(x => migrateLegacyPlan(merge(blankPatient(), x)));
          setState(s => {
            const existingIds = new Set(validPatients.map(x => x.id));
            const kept = s.patients.filter(x => !existingIds.has(x.id) && (x.gen?.nombre || x.gen?.expediente || x.antro?.peso));
            const merged = [...validPatients, ...kept];
            return {
              patients: merged,
              activeId: validPatients[0].id
            };
          });
          if (isCloudActive && userId) {
            const syncRes = await syncAllPatientsToCloud(validPatients, userId);
            if (!syncRes.success) {
              setSaveStatus('error');
              alert(`Se cargaron ${validPatients.length} paciente(s) localmente, pero falló la sincronización en la nube: ${syncRes.error || 'intenta sincronizar desde Mi cuenta.'}`);
              return;
            }
          }
          alert(`¡Respaldo importado exitosamente con ${validPatients.length} pacientes!`);
        } else {
          alert('El archivo JSON no contiene una estructura válida de pacientes.');
        }
      } catch (err) {
        alert('Error al leer el archivo JSON: ' + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const ctx = useMemo(() => ({ p, c, set, upd }), [p, c, set, upd]);
  const handleCloseNoteModal = useCallback(() => setIsNoteModalOpen(false), []);
  const handleCloseAccountModal = useCallback(() => setIsAccountOpen(false), []);
  const handleProfileUpdated = useCallback((updatedProfile, targetUid) => {
    if (!targetUid || activeUserIdRef.current !== targetUid) return;
    setProfile(updatedProfile || null);
  }, []);
  const handleLocalProfileUpdated = useCallback((updatedLocal, targetUid) => {
    if (targetUid && activeUserIdRef.current !== targetUid) return;
    if (!targetUid && activeUserIdRef.current) return;
    setLocalProfProfile(updatedLocal || { ...EMPTY_PROFESSIONAL_PROFILE });
  }, []);
  const accountLabel = resolvedProfProfile.full_name
    ? resolvedProfProfile.full_name.split(' ').slice(0, 2).join(' ')
    : session?.user?.user_metadata?.full_name
      ? session.user.user_metadata.full_name.split(' ').slice(0, 2).join(' ')
      : session?.user?.email?.split('@')[0] || '';

  const accountEmail = session?.user?.email || profile?.email || '';

  let content;

  // Pantalla de carga inicial de sesión
  if (authLoading) {
    content = (
      <div className="min-h-screen bg-bg flex items-center justify-center p-4">
        <div className="card p-6 text-center grid gap-3">
          <VLogo size={54} className="mx-auto" decorative />
          <div className="text-xs text-muted flex items-center justify-center gap-2" role="status">
            <RefreshCw className="w-4 h-4 animate-spin text-brand" aria-hidden="true" />
            <span>Verificando sesión segura...</span>
          </div>
        </div>
      </div>
    );
  } else if (envConfigured && (recoveryMode || routePath === '/reset-password')) {
    // Modo recuperación de contraseña (/reset-password)
    content = (
      <AuthScreen
        initialMode="recovery"
        routePath="/reset-password"
        onNavigate={path => {
          setRecoveryMode(false);
          setAuthNoticeError('');
          setAuthNoticeInfo('');
          navigateRoute(path);
        }}
        initialError={authNoticeError}
        initialInfo={authNoticeInfo}
        hasRecoverySession={Boolean(session?.user?.id)}
        isEnvConfigured={true}
        theme={theme}
        toggleTheme={toggleTheme}
        onPasswordUpdated={() => {
          setRecoveryMode(false);
          setAuthNoticeError('');
          setAuthNoticeInfo('');
          navigateRoute('/', { replace: true });
          if (session?.user?.id) {
            hydrateUserAccount(session);
          }
        }}
      />
    );
  } else if (envConfigured && !session && !localFallbackMode) {
    // Auth Guard: cualquier usuario no autenticado ve /login, /register o /forgot-password
    const safeAuthPath = AUTH_ROUTES.has(routePath) ? routePath : '/login';
    content = (
      <AuthScreen
        initialMode="login"
        routePath={safeAuthPath}
        onNavigate={path => {
          setAuthNoticeError('');
          setAuthNoticeInfo('');
          navigateRoute(path);
        }}
        initialError={authNoticeError}
        initialInfo={authNoticeInfo}
        isEnvConfigured={true}
        theme={theme}
        toggleTheme={toggleTheme}
      />
    );
  } else if (!envConfigured && !localFallbackMode) {
    // Pantalla informativa si las variables de entorno de Supabase aún no están cargadas (con opción temporal de modo local)
    content = (
      <AuthScreen
        isEnvConfigured={false}
        theme={theme}
        toggleTheme={toggleTheme}
        onContinueLocalMode={() => {
          setLocalFallbackMode(true);
          setState(loadState());
        }}
      />
    );
  } else {
    content = (
    <Ctx.Provider value={ctx}>
      <FormulaInspectorProvider p={p} c={c} onOpenChange={setIsFormulaOpen}>
      <div ref={appShellRef}>
        <Header
          tab={tab}
          theme={theme}
          toggleTheme={toggleTheme}
          isCloudActive={isCloudActive}
          saveStatus={saveStatus}
          lastSavedAt={lastSavedAt}
          onOpenNoteModal={() => setIsNoteModalOpen(true)}
          canGenerateNote={canGenerateNote}
          isDrawerOpen={isDrawerOpen}
          onOpenDrawer={() => setIsDrawerOpen(true)}
          drawerTriggerRef={drawerTriggerRef}
        />

        {/* Barra fija superior con los 4 indicadores clínicos clave del paciente activo */}
        <StickyPatientSummary p={p} c={c} />

        <div className="print-layout w-full mx-auto max-w-screen-2xl px-4 sm:px-6 py-5 sm:py-6">
          <main ref={mainRef} tabIndex={-1} className="min-w-0 outline-none" key={p.id}>
            {tab === 'paciente' && <TabPaciente removeP={removeP} userId={userId} isCloudActive={isCloudActive} />}
            {tab === 'valoracion' && <TabValoracion sub={sub} setSub={setSub} />}
            {tab === 'req' && <TabReq />}
            {tab === 'pes' && <TabPES />}
            {tab === 'plan' && <TabPlan />}
            {tab === 'reporte' && (
              <TabReporte
                onOpenNoteModal={() => setIsNoteModalOpen(true)}
                professionalProfile={resolvedProfProfile}
              />
            )}
            <p className="hint mt-8 no-print">Herramienta de apoyo para profesionales de la nutrición clínica. Los cálculos son orientativos y no reemplazan el juicio clínico.</p>
          </main>
        </div>
      </div>

      <AppDrawer
        isOpen={isDrawerOpen}
        onClose={closeDrawer}
        triggerRef={drawerTriggerRef}
        tabs={TABS}
        activeTab={tab}
        onSelectTab={selectModule}
        patients={state.patients}
        activePatientId={state.activeId}
        onSelectPatient={handleSelectPatient}
        onAddPatient={addP}
        onOpenSettings={() => setIsAccountOpen(true)}
        onSignOut={isCloudActive ? requestSignOut : null}
        isCloudActive={isCloudActive}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        accountLabel={accountLabel}
        accountEmail={accountEmail}
      />

      <AccountModal
        isOpen={isAccountOpen}
        onClose={handleCloseAccountModal}
        returnFocusRef={drawerTriggerRef}
        user={session?.user}
        isCloudActive={isCloudActive}
        profile={profile}
        localProfile={localProfProfile}
        onProfileUpdated={handleProfileUpdated}
        onLocalProfileUpdated={handleLocalProfileUpdated}
        patientsCount={state.patients.length}
        saveStatus={saveStatus}
        lastSavedAt={lastSavedAt}
        onForceSync={handleForceSync}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onSignOut={isCloudActive ? requestSignOut : null}
        onConnectCloud={!isCloudActive && envConfigured ? () => { setIsAccountOpen(false); setLocalFallbackMode(false); } : null}
      />

      <MigrationModal
        isOpen={isMigrationOpen}
        localPatients={migrationPatients}
        onDownloadBackup={handleExportLegacyBackup}
        onConfirmMigrate={handleConfirmMigration}
        onSkip={() => setIsMigrationOpen(false)}
      />

      <ClinicalNoteModal
        isOpen={isNoteModalOpen}
        onClose={handleCloseNoteModal}
        p={p}
        c={c}
        set={set}
        upd={upd}
        userId={session?.user?.id || null}
        defaultAuthorName={
          resolvedProfProfile.full_name
          || session?.user?.user_metadata?.full_name
          || session?.user?.user_metadata?.name
          || ''
        }
        professionalProfile={resolvedProfProfile}
      />

      {isSignOutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-dialog-title"
          onClick={e => { if (e.target === e.currentTarget && !signingOut) setIsSignOutConfirmOpen(false); }}
        >
          <div className="card max-w-sm w-full p-5 sm:p-6 shadow-2xl grid gap-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 id="signout-dialog-title" className="h3 mb-1">¿Cerrar sesión?</h3>
                <p className="text-xs text-muted leading-relaxed">
                  Se sincronizarán tus cambios pendientes y se limpiará la caché local de este navegador por privacidad.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] shrink-0"
                disabled={signingOut}
                onClick={() => setIsSignOutConfirmOpen(false)}
                aria-label="Cancelar cierre de sesión"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                className="btn flex-1 min-h-[44px] xl:min-h-[40px]"
                disabled={signingOut}
                onClick={() => setIsSignOutConfirmOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-danger flex-1 min-h-[44px] xl:min-h-[40px]"
                disabled={signingOut}
                onClick={handleSignOut}
              >
                {signingOut ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <LogOut className="w-4 h-4 shrink-0" />}
                <span>{signingOut ? 'Cerrando...' : 'Sí, cerrar sesión'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </FormulaInspectorProvider>
    </Ctx.Provider>
    );
  }

  return (
    <>
      <div ref={contentWrapRef} aria-hidden={showSplash || undefined}>
        {content}
      </div>
      {showSplash && <VSplashScreen theme={theme} onFinish={handleSplashFinish} />}
    </>
  );
}
