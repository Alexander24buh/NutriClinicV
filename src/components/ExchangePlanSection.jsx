import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calculator, Utensils, BookOpen, Sparkles, RefreshCw, Check, Search, ChevronDown, ChevronUp, ArrowRight, ShieldCheck, DollarSign, AlertCircle, Clock, Pill as PillIcon, Calendar, Download, ShoppingCart, Shuffle, FileText, CheckCircle2, ListOrdered, X, Bot, Lock, LogIn, LogOut, AlertTriangle, Table, LayoutGrid
} from 'lucide-react';
import {
  EXCHANGE_GROUPS, MEAL_TIMES, FOOD_EXCHANGE_CATALOG, generateMealMenuFromExchanges
} from '../data/exchangeDatabase.js';
import {
  COST_LEVELS, generateSalvadoranMenu, getRiissAdaptationNotes, generate7DaySalvadoranMenu, calculateWeeklyGroceryList, getQuickSubstitutionGuide, cleanDecimalsToIntegers
} from '../data/salvadoranMenuEngine.js';
import { autoSolveExchangesToAdequacy, diagnoseExchangeConflict } from '../data/exchangeAdequacySolver.js';
import { SALVADORAN_DISHES, DAYS_OF_WEEK } from '../data/salvadoranDishes.js';
import { RISS_DIETS } from '../data/rissDatabase.js';
import { downloadSalvadoranMenuDocx } from '../lib/salvadoranDocxExport.js';
import {
  getAuthSession,
  getValidAuthSession,
  getMonthlyAiUsage,
  onAuthStateChange,
  signInWithEmail,
  signUpWithEmail,
  signOutUser
} from '../lib/supabase.js';
import RissDietCard from './RissDietCard.jsx';
import { buildExchangePlanDerivations } from '../utils/formulaDerivations.js';
import { FxBtn, FxLine } from './FormulaTrace.jsx';

const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const f0 = n => n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US');
const f1 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const f2 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(2);

// Sanitiza entradas numéricas positivas (evita letras, signos negativos y caracteres inválidos)
const sanitizePositiveDecimal = (raw) => {
  if (raw === null || raw === undefined || raw === '') return '';
  const str = String(raw).replace(',', '.');
  const cleaned = str.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  const normalized = parts.length > 2 ? parts[0] + '.' + parts.slice(1).join('') : cleaned;
  const n = parseFloat(normalized);
  if (Number.isFinite(n) && n < 0) return '0';
  return normalized;
};

const preventInvalidNumKeys = (e) => {
  if (['-', '+', 'e', 'E'].includes(e.key)) {
    e.preventDefault();
  }
};

// Reparte un total de intercambios en los 5 tiempos según pesos (permite medios intercambios 0.5 o enteros)
function splitExchanges(total, weights, allowHalf = false) {
  const factor = allowHalf ? 2 : 1;
  const units = Math.round(total * factor);
  const sw = weights.reduce((a, b) => a + b, 0);
  if (!units || !sw) return weights.map(() => 0);
  const raw = weights.map(x => (x / sw) * units);
  const fl = raw.map(Math.floor);
  const rest = units - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; j < rest; j++) {
    fl[order[j % order.length][1]]++;
  }
  return fl.map(u => u / factor);
}

export default function ExchangePlanSection({ p, c, set, upd, Pill }) {
  const [variantIdx, setVariantIdx] = useState(0);
  const [mobileMealIdx, setMobileMealIdx] = useState(0);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [distViewMode, setDistViewMode] = useState(() => {
    try {
      const saved = localStorage.getItem('nutriclinica_dist_view_mode');
      if (saved) return saved;
      return typeof window !== 'undefined' && window.innerWidth < 1024 ? 'cards' : 'matrix';
    } catch {
      return 'matrix';
    }
  }); // 'matrix' | 'cards'
  const handleSetDistViewMode = (mode) => {
    setDistViewMode(mode);
    try {
      localStorage.setItem('nutriclinica_dist_view_mode', mode);
    } catch {}
  };
  const [costLevel, setCostLevel] = useState(p.plan?.costLevel || 'regular');
  const [showCatalog, setShowCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [activeCatalogGroup, setActiveCatalogGroup] = useState('all');

  // Estado del Planificador Semanal de 7 Días y Exportación
  const [menuViewMode, setMenuViewMode] = useState('weekly'); // 'weekly' | 'single'
  const [selectedDayKey, setSelectedDayKey] = useState('lunes');
  const [swapModal, setSwapModal] = useState(null); // { dayKey, mealKey, currentDishId }
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [showGroceryList, setShowGroceryList] = useState(false);
  const [showSubGuide, setShowSubGuide] = useState(false);
  const [customOverrides, setCustomOverrides] = useState(p.plan?.weeklyOverrides || {});

  // Diagnóstico y resolución de adecuación clínica (95% - 105%)
  const [adequacyDiagnostic, setAdequacyDiagnostic] = useState(null);
  const [showConflictExplainer, setShowConflictExplainer] = useState(false);

  // Estados para Personalización de Menú con IA (Google Gemini) y límite de usos en Supabase
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authSession, setAuthSession] = useState(null);
  const [aiUsage, setAiUsage] = useState({ loaded: false, usos_actuales: 0, limite_mensual: 20, usos_restantes: null, periodo: '' });
  const [aiUsageLoading, setAiUsageLoading] = useState(true);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiSuccessMessage, setAiSuccessMessage] = useState(null);
  const [aiResultMenu, setAiResultMenu] = useState('');
  const [copiedAiMenu, setCopiedAiMenu] = useState(false);
  const [aiMealTimeTarget, setAiMealTimeTarget] = useState('all');
  const [aiCustomNotes, setAiCustomNotes] = useState('');
  const aiInFlightRef = useRef(false);

  // Formulario de autenticación en Supabase
  const [authFullName, setAuthFullName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');

  useEffect(() => {
    let isMounted = true;
    const initAuth = async () => {
      try {
        const session = await getAuthSession();
        if (!isMounted) return;
        setAuthSession(session);
        if (session) {
          const usage = await getMonthlyAiUsage();
          if (isMounted && usage.success) {
            setAiUsage({ ...usage, loaded: true });
          }
        }
      } catch (err) {
        console.warn('Error inicializando auth/usage:', err);
      } finally {
        if (isMounted) setAiUsageLoading(false);
      }
    };
    initAuth();

    const sub = onAuthStateChange(async (_event, session) => {
      if (!isMounted) return;
      setAuthSession(session);
      if (session) {
        setAiUsageLoading(true);
        const usage = await getMonthlyAiUsage();
        if (isMounted && usage.success) {
          setAiUsage({ ...usage, loaded: true });
        }
        setAiUsageLoading(false);
      } else {
        setAiUsage({ loaded: false, usos_actuales: 0, limite_mensual: 20, usos_restantes: null, periodo: '' });
      }
    });

    return () => {
      isMounted = false;
      if (sub && typeof sub.unsubscribe === 'function') {
        sub.unsubscribe();
      }
    };
  }, []);

  const handleAuthSubmit = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    if (!authEmail || !authPassword) {
      setAuthError('Por favor ingresa correo y contraseña.');
      return;
    }
    setAuthLoading(true);
    try {
      if (authMode === 'signup') {
        if (authFullName.trim().length < 2) {
          throw new Error('Por favor ingresa tu nombre profesional completo.');
        }
        const res = await signUpWithEmail(authEmail, authPassword, authFullName);
        if (!res.success) throw new Error(res.error);
        setAuthSuccess('¡Cuenta creada exitosamente! Revisa tu correo o inicia sesión.');
        setAuthMode('signin');
      } else {
        const res = await signInWithEmail(authEmail, authPassword);
        if (!res.success) throw new Error(res.error);
        setAuthSession(res.session);
        setAuthSuccess('¡Sesión iniciada correctamente!');
        const usage = await getMonthlyAiUsage();
        if (usage.success) setAiUsage({ ...usage, loaded: true });
        setTimeout(() => {
          setIsAuthModalOpen(false);
          setAuthSuccess('');
        }, 800);
      }
    } catch (err) {
      setAuthError(err.message || 'No se pudo completar el inicio de sesión.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setAuthSession(null);
    setAiUsage({ loaded: false, usos_actuales: 0, limite_mensual: 20, usos_restantes: null, periodo: '' });
  };

  const openReauthModal = (message) => {
    setAuthSession(null);
    setIsAiModalOpen(false);
    setAuthError(message || 'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.');
    setAuthSuccess('');
    setIsAuthModalOpen(true);
  };

  const handlePersonalizeWithAi = async () => {
    if (isAiLoading || aiInFlightRef.current) return;
    aiInFlightRef.current = true;
    setIsAiLoading(true);
    setAiError(null);
    setAiSuccessMessage(null);

    try {
      const auth = await getValidAuthSession();
      if (!auth.configured) {
        setAiError('La personalización de menú con IA requiere configurar una cuenta en la nube.');
        return;
      }
      if (!auth.accessToken) {
        if (auth.networkError) {
          setAiError(auth.error || 'No se pudo verificar tu sesión por un problema de conexión. Intenta nuevamente.');
          return;
        }
        openReauthModal(auth.error || 'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.');
        return;
      }

      if (aiUsage.loaded && aiUsage.usos_restantes !== null && aiUsage.usos_restantes <= 0 && aiUsage.limite_mensual > 0) {
        setAiError('Has alcanzado tu límite mensual de personalizaciones con IA (20/20). Tu cuota se renovará el primer día del próximo mes.');
        return;
      }

      const mealName = aiMealTimeTarget === 'all'
        ? ''
        : MEAL_TIMES.find(m => m.k === aiMealTimeTarget)?.n || aiMealTimeTarget;

      const mealIdx = aiMealTimeTarget === 'all'
        ? -1
        : MEAL_TIMES.findIndex(m => m.k === aiMealTimeTarget);
      const sumGroup = (key) => {
        const arr = p?.plan?.eq?.[key];
        if (!Array.isArray(arr)) return Number(arr) || 0;
        if (mealIdx >= 0) return Number(arr[mealIdx]) || 0;
        return arr.reduce((acc, v) => acc + (Number(v) || 0), 0);
      };

      // Privacidad: enviar únicamente perfil clínico anonimizado (sin nombre ni expediente del paciente)
      const anonymizedPatient = {
        age: p?.gen?.edad || 'Adulto',
        sex: p?.gen?.sexo || '',
        diagnoses: p?.gen?.dx || '',
        allergies: p?.dieta?.alergias || '',
        medications: Array.isArray(p?.gen?.medList)
          ? p.gen.medList.map(m => ({ nombre: m?.nombre || '' })).filter(m => m.nombre)
          : [],
      };
      const normalizedComputed = {
        vct: c?.vct || c?.get || 2000,
        choG: c?.macros?.c?.g ?? c?.cG ?? c?.choG ?? 250,
        chonG: c?.macros?.p?.g ?? c?.pG ?? c?.chonG ?? 75,
        coohG: c?.macros?.l?.g ?? c?.lG ?? c?.coohG ?? 55,
      };
      const normalizedExchanges = {
        almidones: sumGroup('almidones'),
        incaparina: sumGroup('incaparina'),
        carnes: sumGroup('prot_magra') + sumGroup('prot_sm') + sumGroup('prot_grasa'),
        vegetales: sumGroup('veg_sa'),
        frutas: sumGroup('frutas'),
        lacteos: sumGroup('leche_dc') + sumGroup('leche_sd') + sumGroup('leche_entera'),
        grasas: sumGroup('grasas'),
        azucares: sumGroup('otros_cho'),
      };

      const requestBody = JSON.stringify({
        patient: anonymizedPatient,
        computed: normalizedComputed,
        exchanges: normalizedExchanges,
        mealTime: mealName,
        rissData: rissData ? { nombre: rissData.nombre || rissData.name || '' } : null,
        customInstructions: aiCustomNotes
      });

      const sendPersonalize = async (accessToken) => {
        try {
          return await fetch('/api/personalizar-menu', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${accessToken}`
            },
            body: requestBody
          });
        } catch {
          throw new Error('No se pudo conectar con el servidor de Inteligencia Artificial. Verifica tu conexión a internet.');
        }
      };

      let response = await sendPersonalize(auth.accessToken);
      if (response.status === 401) {
        const refreshed = await getValidAuthSession({ forceRefresh: true });
        if (refreshed.accessToken) {
          response = await sendPersonalize(refreshed.accessToken);
        } else if (refreshed.networkError) {
          setAiError(refreshed.error || 'No se pudo renovar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.');
          return;
        }
      }

      const data = await response.json().catch(() => null);

      if (response.status === 429) {
        setAiError(data?.error || 'Has alcanzado tu límite mensual de personalizaciones con IA.');
        setAiUsage(prev => ({
          ...prev,
          loaded: true,
          usos_actuales: data?.usos_actuales ?? prev.limite_mensual,
          usos_restantes: 0
        }));
        return;
      }

      if (!response.ok) {
        if (response.status === 401) {
          openReauthModal(data?.error || 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.');
          return;
        }
        throw new Error(data?.error || `No se pudo generar el menú en este momento (error ${response.status}).`);
      }

      if (!data || typeof data.menuPersonalizado !== 'string' || !data.menuPersonalizado.trim()) {
        throw new Error('No se recibió una propuesta válida del servidor. Intenta nuevamente.');
      }

      setAiResultMenu(data.menuPersonalizado);
      setCopiedAiMenu(false);
      setAiUsage({
        loaded: true,
        usos_actuales: data.usos_actuales,
        limite_mensual: data.limite_mensual,
        usos_restantes: data.usos_restantes,
        periodo: data.periodo
      });
      setAiSuccessMessage(`¡Menú generado con éxito! Te quedan ${data.usos_restantes} de ${data.limite_mensual} usos este mes.`);
    } catch (err) {
      console.error('Error llamando a /api/personalizar-menu:', err);
      const rawMsg = String(err?.message || '');
      const isRawTechErr = /^(failed to fetch|load failed|networkerror|unexpected token|syntaxerror)/i.test(rawMsg);
      setAiError(
        !rawMsg || isRawTechErr
          ? 'No se pudo conectar con el servicio de Inteligencia Artificial. Verifica tu conexión a internet e intenta nuevamente.'
          : rawMsg
      );
    } finally {
      aiInFlightRef.current = false;
      setIsAiLoading(false);
    }
  };

  const handleApplyAiMenu = () => {
    if (!aiResultMenu) return;
    if (aiMealTimeTarget !== 'all') {
      set('plan.menu.' + aiMealTimeTarget, aiResultMenu);
    } else {
      const currentObs = p.plan?.menu?.observaciones || '';
      const separator = currentObs ? '\n\n--- MENÚ PERSONALIZADO CON IA ---\n' : '';
      set('plan.menu.observaciones', currentObs + separator + aiResultMenu);
    }
    setIsAiModalOpen(false);
  };

  const snackConfig = p.plan?.snackConfig || 'both';

  const isMealActive = (mk) => {
    if (mk === 'c1') return snackConfig === 'both' || snackConfig === 'am_only';
    if (mk === 'c2') return snackConfig === 'both' || snackConfig === 'pm_only';
    return true;
  };

  const getMealTimeMeta = (mt) => {
    const active = isMealActive(mt.k);
    if (!active) {
      return { ...mt, active: false, rangeLabel: 'Inactiva (0%)', minPct: 0, maxPct: 0 };
    }
    if (snackConfig === 'both') {
      return { ...mt, active: true, rangeLabel: mt.rangeLabel, minPct: mt.minPct, maxPct: mt.maxPct };
    }
    if (snackConfig === 'pm_only') {
      if (mt.k === 'des') return { ...mt, active: true, rangeLabel: '30 - 35%', minPct: 30, maxPct: 35 };
      if (mt.k === 'alm') return { ...mt, active: true, rangeLabel: '30 - 35%', minPct: 30, maxPct: 35 };
      if (mt.k === 'c2') return { ...mt, active: true, rangeLabel: '10 - 15%', minPct: 10, maxPct: 15 };
      if (mt.k === 'cen') return { ...mt, active: true, rangeLabel: '20 - 25%', minPct: 20, maxPct: 25 };
    }
    if (snackConfig === 'am_only') {
      if (mt.k === 'des') return { ...mt, active: true, rangeLabel: '30 - 35%', minPct: 30, maxPct: 35 };
      if (mt.k === 'c1') return { ...mt, active: true, rangeLabel: '10 - 15%', minPct: 10, maxPct: 15 };
      if (mt.k === 'alm') return { ...mt, active: true, rangeLabel: '30 - 35%', minPct: 30, maxPct: 35 };
      if (mt.k === 'cen') return { ...mt, active: true, rangeLabel: '20 - 25%', minPct: 20, maxPct: 25 };
    }
    if (snackConfig === 'none') {
      if (mt.k === 'des') return { ...mt, active: true, rangeLabel: '30 - 35%', minPct: 30, maxPct: 35 };
      if (mt.k === 'alm') return { ...mt, active: true, rangeLabel: '35 - 40%', minPct: 35, maxPct: 40 };
      if (mt.k === 'cen') return { ...mt, active: true, rangeLabel: '25 - 30%', minPct: 25, maxPct: 30 };
    }
    return { ...mt, active: true, rangeLabel: mt.rangeLabel, minPct: mt.minPct, maxPct: mt.maxPct };
  };

  const handleSetSnackConfig = (newConfig) => {
    upd(x => {
      const oldEq = x.plan?.eq || {};
      const newEq = { ...oldEq };
      const c1Inactive = newConfig === 'pm_only' || newConfig === 'none';
      const c2Inactive = newConfig === 'am_only' || newConfig === 'none';

      EXCHANGE_GROUPS.forEach(g => {
        const row = [...(newEq[g.k] || ['', '', '', '', ''])];
        if (c1Inactive) row[1] = '';
        if (c2Inactive) row[3] = '';
        newEq[g.k] = row;
      });

      return {
        ...x,
        plan: {
          ...x.plan,
          snackConfig: newConfig,
          eq: newEq
        }
      };
    });
  };

  const handleToggleMeal = (mk) => {
    if (mk === 'c1') {
      if (snackConfig === 'both') handleSetSnackConfig('pm_only');
      else if (snackConfig === 'am_only') handleSetSnackConfig('none');
      else if (snackConfig === 'pm_only') handleSetSnackConfig('both');
      else if (snackConfig === 'none') handleSetSnackConfig('am_only');
    } else if (mk === 'c2') {
      if (snackConfig === 'both') handleSetSnackConfig('am_only');
      else if (snackConfig === 'pm_only') handleSetSnackConfig('none');
      else if (snackConfig === 'am_only') handleSetSnackConfig('both');
      else if (snackConfig === 'none') handleSetSnackConfig('pm_only');
    }
  };

  const handleSetCostLevel = (lvl) => {
    setCostLevel(lvl);
    set('plan.costLevel', lvl);
  };

  const m = c.macros;
  const vctMeta = c.vct || 0;
  const choMetaG = m ? m.c.g : 0;
  const chonMetaG = m ? m.p.g : 0;
  const coohMetaG = m ? m.l.g : 0;

  const choMetaKcal = m ? m.c.kcal : 0;
  const chonMetaKcal = m ? m.p.kcal : 0;
  const coohMetaKcal = m ? m.l.kcal : 0;

  const choMetaPct = m ? m.c.pct : 0;
  const chonMetaPct = m ? m.p.pct : 0;
  const coohMetaPct = m ? m.l.pct : 0;

  // Obtiene el N° de intercambios de la Tabla 1 (o la suma de los tiempos si no se ha fijado aparte)
  const getGroupTotal = (gk) => {
    const tMap = p.plan.totals || {};
    if (tMap[gk] !== undefined && tMap[gk] !== '') {
      return num(tMap[gk]) || 0;
    }
    const eqRow = (p.plan.eq && p.plan.eq[gk]) || [];
    return eqRow.reduce((acc, v) => acc + (num(v) || 0), 0);
  };

  const getGroupTotalRaw = (gk) => {
    const tMap = p.plan.totals || {};
    if (tMap[gk] !== undefined) return tMap[gk];
    const eqRow = (p.plan.eq && p.plan.eq[gk]) || [];
    const sum = eqRow.reduce((acc, v) => acc + (num(v) || 0), 0);
    return sum > 0 ? String(sum) : '';
  };

  const setGroupTotal = (gk, val) => {
    set('plan.totals.' + gk, sanitizePositiveDecimal(val));
  };

  // Cálculos paso a paso idénticos a la tabla de Excel
  const excelCalc = useMemo(() => {
    const byGroup = {};
    EXCHANGE_GROUPS.forEach(g => {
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
      EXCHANGE_GROUPS.filter(g => stepNums.includes(g.step)).forEach(g => {
        const item = byGroup[g.k];
        res.nInt += item.nInt;
        res.cho += item.cho;
        res.p += item.p;
        res.l += item.l;
        res.kcal += item.kcal;
      });
      return res;
    };

    // Bloque 1: Incaparina, Leches, Vegetales S/A, Frutas
    const step1 = sumStep([1]);
    const choRestante = choMetaG - step1.cho;
    const almidonesSugeridos = choRestante / 15;

    // Bloque 2: Almidones y Otros CHO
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

    // Bloque 3: Proteínas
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

    // Bloque 4: Grasas y Alcohol
    const step4Only = sumStep([4]);
    const totalGeneral = {
      nInt: step1.nInt + step2Only.nInt + step3Only.nInt + step4Only.nInt,
      cho: cumStep3.cho + step4Only.cho,
      p: cumStep3.p + step4Only.p,
      l: cumStep3.l + step4Only.l,
      kcal: cumStep3.kcal + step4Only.kcal
    };

    // % de Adecuación y margen de error (95 - 105%)
    const adecCho = choMetaG > 0 ? (totalGeneral.cho / choMetaG) * 100 : null;
    const adecChon = chonMetaG > 0 ? (totalGeneral.p / chonMetaG) * 100 : null;
    const adecCooh = coohMetaG > 0 ? (totalGeneral.l / coohMetaG) * 100 : null;
    const adecKcal = vctMeta > 0 ? (totalGeneral.kcal / vctMeta) * 100 : null;
    const diffKcal = vctMeta > 0 ? vctMeta - totalGeneral.kcal : null;

    return {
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
    };
  }, [p.plan.totals, p.plan.eq, choMetaG, chonMetaG, coohMetaG, vctMeta]);

  // Cálculos de la Tabla 2: Distribución por Tiempos de Comida
  const distCalc = useMemo(() => {
    const eqs = p.plan.eq || {};
    const rows = EXCHANGE_GROUPS.map(g => {
      const targetInt = excelCalc.byGroup[g.k].nInt;
      const mealInts = MEAL_TIMES.map((_, i) => num((eqs[g.k] || [])[i]) || 0);
      const mealKcals = mealInts.map(val => val * g.kcal);
      const sumMealInt = mealInts.reduce((a, b) => a + b, 0);
      const remainingInt = targetInt - sumMealInt;
      return {
        g,
        targetInt,
        mealInts,
        mealKcals,
        sumMealInt,
        remainingInt,
        totalKcal: sumMealInt * g.kcal
      };
    });

    const mealTotals = MEAL_TIMES.map((mt, i) => {
      const meta = getMealTimeMeta(mt);
      let inter = 0;
      let kcal = 0;
      let cho = 0;
      let p = 0;
      let l = 0;
      rows.forEach(r => {
        const count = r.mealInts[i];
        inter += count;
        kcal += r.mealKcals[i];
        cho += count * r.g.cho;
        p += count * r.g.p;
        l += count * r.g.l;
      });
      // % de distribución respecto al VCT meta (como en el Excel) o respecto al total del plan
      const baseKcal = vctMeta > 0 ? vctMeta : (excelCalc.totalGeneral.kcal || 1);
      const pctVct = baseKcal > 0 ? (kcal / baseKcal) * 100 : 0;
      const pctPlan = excelCalc.totalGeneral.kcal > 0 ? (kcal / excelCalc.totalGeneral.kcal) * 100 : 0;
      const inRange = meta.active ? (pctVct >= meta.minPct - 0.5 && pctVct <= meta.maxPct + 0.5) : (kcal === 0);
      return {
        ...meta,
        inter,
        kcal,
        cho,
        p,
        l,
        pctVct,
        pctPlan,
        inRange
      };
    });

    const totalRemainingInt = rows.reduce((a, r) => a + r.remainingInt, 0);
    const totalDistributedInt = rows.reduce((a, r) => a + r.sumMealInt, 0);
    const totalDistributedKcal = mealTotals.reduce((a, m) => a + m.kcal, 0);

    return {
      rows,
      mealTotals,
      totalRemainingInt,
      totalDistributedInt,
      totalDistributedKcal
    };
  }, [p.plan.eq, excelCalc, vctMeta, snackConfig]);

  const rissData = p.plan?.riss || {};
  const riissAdaptationNotes = useMemo(() => {
    return getRiissAdaptationNotes(rissData);
  }, [rissData]);

  // Sugerencias automáticas de menú típico salvadoreño según intercambios, nivel de costo y reglas RIISS
  const suggestedMenus = useMemo(() => {
    return generateSalvadoranMenu({
      eqMap: p.plan.eq || {},
      costLevel,
      rissData,
      variantIndex: variantIdx,
      snackConfig
    });
  }, [p.plan.eq, costLevel, rissData, variantIdx, snackConfig]);

  // Plan Semanal Completo de 7 Días (Lunes a Domingo)
  const weeklyPlan = useMemo(() => {
    return generate7DaySalvadoranMenu({
      eqMap: p.plan.eq || {},
      costLevel,
      rissData,
      snackConfig,
      customOverrides
    });
  }, [p.plan.eq, costLevel, rissData, snackConfig, customOverrides]);

  // Lista de compras consolidada semanal
  const groceryList = useMemo(() => {
    return calculateWeeklyGroceryList(weeklyPlan);
  }, [weeklyPlan]);

  // Guía práctica de sustitución en casa
  const subGuide = useMemo(() => {
    return getQuickSubstitutionGuide();
  }, []);

  // Detección automática de adecuación clínica en tiempo real (95% - 105%)
  const isAnyMacroOutOfRange = useMemo(() => {
    if (!excelCalc) return false;
    const { adecCho, adecChon, adecCooh, adecKcal } = excelCalc;
    const isOut = (v) => v != null && (v < 95.0 || v > 105.0);
    return isOut(adecCho) || isOut(adecChon) || isOut(adecCooh) || isOut(adecKcal);
  }, [excelCalc]);

  const dynamicConflictDiagnosis = useMemo(() => {
    if (adequacyDiagnostic) return adequacyDiagnostic;
    if (isAnyMacroOutOfRange && vctMeta) {
      const diag = diagnoseExchangeConflict({ kcal: vctMeta, cho: choMetaG, p: chonMetaG, l: coohMetaG }, rissData);
      return {
        success: false,
        diagnostic: diag
      };
    }
    return null;
  }, [adequacyDiagnostic, isAnyMacroOutOfRange, vctMeta, choMetaG, chonMetaG, coohMetaG, rissData]);

  const exchangeFxMap = useMemo(
    () => buildExchangePlanDerivations({ p, c, excelCalc, distCalc, snackConfig, m }),
    [p, c, excelCalc, distCalc, snackConfig, m]
  );

  // Acción: Recalcular y cuadrar estrictamente al rango de adecuación (95% - 105%)
  const handleRecalculateAndBalanceAdequacy = () => {
    if (!vctMeta) return;

    const targets = {
      kcal: vctMeta,
      cho: choMetaG,
      p: chonMetaG,
      l: coohMetaG
    };

    const solverResult = autoSolveExchangesToAdequacy(targets, {
      rissData,
      allowHalf: true,
      preferredMilk: 'leche_sd'
    });

    setAdequacyDiagnostic(solverResult);

    if (solverResult.totals && Object.keys(solverResult.totals).length > 0) {
      const newEq = buildMealDistributionFromTotals(solverResult.totals);
      upd(x => ({
        ...x,
        plan: {
          ...x.plan,
          totals: solverResult.totals,
          eq: newEq
        }
      }));
    }
  };

  // Acción 1: Calcular intercambios automáticamente para cuadrar metas (95-105%)
  const handleAutoCalculateExchanges = () => {
    if (!m || !vctMeta) return;
    const kc = vctMeta;

    // Paso 1: Lácteos, Vegetales S/A y Frutas
    const leche_sd = kc >= 1800 ? 2 : 1;
    const veg_sa = kc >= 2000 ? 4 : 3;
    const frutas = kc >= 1800 ? 3 : 2;

    const choStep1 = leche_sd * 12 + veg_sa * 5 + frutas * 15;
    const pStep1 = leche_sd * 8 + veg_sa * 2;
    const lStep1 = leche_sd * 5;

    // Paso 2: Almidones por diferencia de CHO
    const choRest = Math.max(0, choMetaG - choStep1);
    const almidones = Math.max(1, Math.round(choRest / 15));

    // Paso 3: Proteínas por diferencia de CHON
    const pCum2 = pStep1 + almidones * 3;
    const lCum2 = lStep1 + almidones * 1;
    const pRest = Math.max(0, chonMetaG - pCum2);
    const totalProtInt = Math.max(1, Math.round(pRest / 7));

    // Dividir proteína entre magra y semimagra cuidando las grasas
    const prot_sm = Math.min(totalProtInt, Math.max(1, Math.floor(totalProtInt * 0.5)));
    const prot_magra = Math.max(0, totalProtInt - prot_sm);

    // Paso 4: Grasas por diferencia de COOH
    const lCum3 = lCum2 + prot_magra * 2 + prot_sm * 5;
    const lRest = Math.max(0, coohMetaG - lCum3);
    const grasas = Math.max(0, Math.round(lRest / 5));

    const newTotals = {
      incaparina: '',
      leche_dc: '',
      leche_sd: String(leche_sd),
      leche_entera: '',
      veg_sa: String(veg_sa),
      frutas: String(frutas),
      almidones: String(almidones),
      otros_cho: '',
      prot_magra: prot_magra ? String(prot_magra) : '',
      prot_sm: prot_sm ? String(prot_sm) : '',
      prot_grasa: '',
      grasas: grasas ? String(grasas) : '',
      alcohol: ''
    };

    // También distribuir automáticamente en los 5 tiempos respetando los rangos (30-35%, 5-10%, 25-30%, 5-10%, 20-25%)
    const newEq = buildMealDistributionFromTotals(newTotals);

    upd(x => {
      let y = { ...x, plan: { ...x.plan, totals: newTotals, eq: newEq } };
      return y;
    });
  };

  // Construye distribución en los tiempos de comida activos respetando rangos %
  const buildMealDistributionFromTotals = (totalsMap, config = snackConfig) => {
    // Pesos base por tiempo: [Desayuno (32%), Merienda AM (8%), Almuerzo (28%), Merienda PM (8%), Cena (24%)]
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

    const newEq = {};
    EXCHANGE_GROUPS.forEach(g => {
      const tot = num(totalsMap[g.k]) || 0;
      if (tot > 0) {
        const hasHalf = (tot % 1) !== 0;
        let baseW = [...(W[g.k] || [0.3, 0.1, 0.3, 0.1, 0.2])];
        if (config === 'pm_only') {
          const c1W = baseW[1];
          baseW[1] = 0;
          baseW[0] += c1W * 0.4;
          baseW[2] += c1W * 0.4;
          baseW[3] += c1W * 0.2;
        } else if (config === 'am_only') {
          const c2W = baseW[3];
          baseW[3] = 0;
          baseW[2] += c2W * 0.4;
          baseW[4] += c2W * 0.4;
          baseW[1] += c2W * 0.2;
        } else if (config === 'none') {
          const snW = baseW[1] + baseW[3];
          baseW[1] = 0;
          baseW[3] = 0;
          baseW[0] += snW * 0.35;
          baseW[2] += snW * 0.35;
          baseW[4] += snW * 0.30;
        }
        const dist = splitExchanges(tot, baseW, hasHalf);
        newEq[g.k] = dist.map(v => v > 0 ? String(v) : '');
      } else {
        newEq[g.k] = ['', '', '', '', ''];
      }
    });
    return newEq;
  };

  // Botón para distribuir los intercambios actuales de la Tabla 1 hacia la Tabla 2
  const handleDistributeCurrentTotals = () => {
    const currentTotals = {};
    EXCHANGE_GROUPS.forEach(g => {
      const val = excelCalc.byGroup[g.k].nInt;
      currentTotals[g.k] = val > 0 ? String(val) : '';
    });
    const newEq = buildMealDistributionFromTotals(currentTotals);
    upd(x => ({
      ...x,
      plan: { ...x.plan, totals: currentTotals, eq: newEq }
    }));
  };

  // Copiar sugerencias generadas al menú editable del paciente
  const handleApplySuggestedMenuToPatient = () => {
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        menu: {
          ...x.plan.menu,
          ...suggestedMenus
        }
      }
    }));
  };

  // Copiar el día seleccionado del plan semanal al menú del paciente
  const handleApplyDayToPatient = (dayKey = selectedDayKey) => {
    const day = weeklyPlan[dayKey];
    if (!day) return;
    const dayMenuMap = {};
    MEAL_TIMES.forEach(mt => {
      const m = day.meals[mt.k];
      if (m) {
        const lines = [
          `🍲 ${m.dishName}`,
          m.description ? `  ${m.description}` : '',
          `  • Ingredientes medidos:`,
          ...m.ingredients.map(ing => `    - ${ing.name}: ${ing.measure}`),
          m.prepNotes ? `  • Preparación: ${m.prepNotes}` : '',
          m.clinicalNotes ? `  • Aviso clínico: ${m.clinicalNotes}` : ''
        ].filter(Boolean);
        dayMenuMap[mt.k] = lines.join('\n');
      }
    });

    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        menu: {
          ...x.plan.menu,
          ...dayMenuMap
        }
      }
    }));
  };

  const handleExportGoogleDocs = async () => {
    try {
      setIsExportingDocx(true);
      await downloadSalvadoranMenuDocx(p, c, weeklyPlan);
    } catch (err) {
      console.error('Error al exportar a Google Docs:', err);
      alert('Hubo un error al generar el archivo Word/Google Docs. Verifique los datos ingresados.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleSwapDish = (dayKey, mealKey, newDishId) => {
    const updated = { ...customOverrides, [`${dayKey}_${mealKey}`]: newDishId };
    setCustomOverrides(updated);
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        weeklyOverrides: updated
      }
    }));
    setSwapModal(null);
  };

  const handleRegenerateWeeklyPlan = () => {
    setCustomOverrides({});
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        weeklyOverrides: {}
      }
    }));
    setVariantIdx(v => v + 1);
  };

  const handleClearAll = () => {
    upd(x => ({
      ...x,
      plan: { ...x.plan, totals: {}, eq: {} }
    }));
  };

  // Filtrado del catálogo de alimentos del PDF
  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return FOOD_EXCHANGE_CATALOG
      .filter(cat => activeCatalogGroup === 'all' || cat.groupKey === activeCatalogGroup)
      .map(cat => {
        if (!q) return cat;
        const matchingSubs = cat.subcategories
          .map(sub => ({
            ...sub,
            items: sub.items.filter(it =>
              it.food.toLowerCase().includes(q) || it.portion.toLowerCase().includes(q)
            )
          }))
          .filter(sub => sub.items.length > 0);
        return matchingSubs.length > 0 ? { ...cat, subcategories: matchingSubs } : null;
      })
      .filter(Boolean);
  }, [catalogSearch, activeCatalogGroup]);

  const adequacyBadge = (pct) => {
    if (pct == null || !Number.isFinite(pct)) return <span className="pill na">Sin meta</span>;
    if (pct >= 95 && pct <= 105) return <span className="pill ok num tabular-nums">✓ {f1(pct)}% (95–105%)</span>;
    if (pct >= 90 && pct <= 110) return <span className="pill warn num tabular-nums">{pct > 100 ? '↑' : '↓'} {f1(pct)}% (Cercano)</span>;
    return <span className="pill crit num tabular-nums">{pct > 100 ? '↑' : '↓'} {f1(pct)}% (Fuera)</span>;
  };

  return (
    <div className="grid grid-cols-1 gap-6 min-w-0 max-w-full">
      {/* 0. PROTOCOLO OBLIGATORIO RISS: DIAGNÓSTICO, CLASIFICACIÓN Y REGLAS DE DIETAS HOSPITALARIAS */}
      <RissDietCard p={p} c={c} set={set} upd={upd} />

      {/* 1. ENCABEZADO Y METAS DE MACRONUTRIENTES (MODELO EXCEL) */}
      <section className="card p-5 sm:p-6 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Calculator className="w-5 h-5 text-brand shrink-0" />
              <h2 className="h2 mb-0">1. Cálculo de Intercambios de Alimentos (Modelo Clínico)</h2>
              <FxBtn id="ex_overview" item={exchangeFxMap.ex_overview} variant="chip" label="Proceso completo" />
              <FxBtn id="ex_autosolver" item={exchangeFxMap.ex_autosolver} variant="chip" label="Algoritmo" />
            </div>
            <p className="hint mt-1">
              Basado en las <strong>Listas de Intercambio para la Diabetes</strong> (CHO, CHON, Grasas y Kcal) y cuadre progresivo por pasos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] shadow-sm flex items-center gap-1.5"
              disabled={!m}
              onClick={handleRecalculateAndBalanceAdequacy}
              title="Ajusta automáticamente las porciones para que CHO, Proteína, Lípidos y Kcal se ubiquen estrictamente dentro del rango del 95% al 105%"
            >
              <Sparkles className="w-4 h-4 shrink-0" /> Recalcular y cuadrar (95–105%)
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
              disabled={!m}
              onClick={handleAutoCalculateExchanges}
              title="Cuadre secuencial paso a paso"
            >
              Cuadre secuencial
            </button>
            {!confirmClearAll ? (
              <button
                type="button"
                className="btn btn-sm btn-danger min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
                onClick={() => setConfirmClearAll(true)}
              >
                Limpiar
              </button>
            ) : (
              <div className="flex items-center gap-1.5" role="group" aria-label="Confirmar limpieza de intercambios">
                <button
                  type="button"
                  className="btn btn-sm btn-danger min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] font-semibold"
                  onClick={() => { setConfirmClearAll(false); handleClearAll(); }}
                >
                  ¿Confirmar?
                </button>
                <button
                  type="button"
                  className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
                  onClick={() => setConfirmClearAll(false)}
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Panel Clínico de Diagnóstico de Adecuación (Píldoras semánticas limpias) */}
        {dynamicConflictDiagnosis && (
          <div className="mb-5 p-4 rounded-xl border border-line bg-sunken text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {dynamicConflictDiagnosis.success ? (
                  <span className="pill ok">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    {dynamicConflictDiagnosis.diagnostic?.title || 'Adecuación en rango (95–105%)'}
                  </span>
                ) : (
                  <span className="pill warn">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {dynamicConflictDiagnosis.diagnostic?.title || 'Ajuste de adecuación sugerido'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!dynamicConflictDiagnosis.success && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary min-h-[44px] sm:min-h-[42px] text-xs"
                    onClick={handleRecalculateAndBalanceAdequacy}
                  >
                    Forzar recálculo
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm min-h-[44px] sm:min-h-[42px] text-xs"
                  onClick={() => setShowConflictExplainer(!showConflictExplainer)}
                >
                  {showConflictExplainer ? 'Ocultar explicación clínica' : 'Ver explicación clínica'}
                </button>
              </div>
            </div>

            <p className="text-xs text-ink leading-relaxed">
              {dynamicConflictDiagnosis.diagnostic?.description || dynamicConflictDiagnosis.diagnostic?.message}
            </p>

            {dynamicConflictDiagnosis.diagnostic?.impact && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill warn">Impacto</span>
                <span className="text-xs text-ink font-medium">{dynamicConflictDiagnosis.diagnostic.impact}</span>
              </div>
            )}

            {showConflictExplainer && dynamicConflictDiagnosis.diagnostic?.recommendations?.length > 0 && (
              <div className="mt-2 pt-3 border-t border-line text-xs space-y-1.5">
                <div className="font-semibold text-ink">Recomendaciones clínicas del PAN / RIISS para cuadrar:</div>
                <ul className="list-disc pl-4 space-y-1 text-muted">
                  {dynamicConflictDiagnosis.diagnostic.recommendations.map((rec, rIdx) => (
                    <li key={rIdx} className="leading-relaxed text-ink">{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Resumen de Metas de Macronutrientes (Tabla derecha superior del Excel) */}
        <div className="grid gap-5 grid-cols-1 xl:grid-cols-12 mb-6 items-start">
          <div className="p-4 rounded-xl border border-line bg-sunken xl:col-span-8 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="eyebrow mb-0">Fórmula de Cuadre Progresivo (Pasos 1 → 4)</div>
              <FxBtn id="ex_step1" item={exchangeFxMap.ex_step1} variant="chip" label="Ver Paso 1" />
            </div>
            <FxLine id="ex_overview" item={exchangeFxMap.ex_overview} className="mb-3" />
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-3 text-xs">
              <div className="p-3.5 rounded-xl bg-surface border border-line">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="text-muted font-medium">1. Cuadre de Almidones (CHO)</div>
                  <FxBtn id="ex_step2" item={exchangeFxMap.ex_step2} />
                </div>
                <div className="num tabular-nums text-sm font-semibold text-ink mt-1">
                  CHO rest: {f1(excelCalc.choRestante)} g
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mt-2">
                  <span className="text-muted num tabular-nums">÷ 15 g = <strong className="text-ink">{f1(excelCalc.almidonesSugeridos)} int.</strong></span>
                  {excelCalc.almidonesSugeridos > 0 && (
                    <button
                      className="chipbtn text-xs"
                      onClick={() => setGroupTotal('almidones', String(Math.round(excelCalc.almidonesSugeridos)))}
                    >
                      Usar <span className="num tabular-nums ml-1">{Math.round(excelCalc.almidonesSugeridos)}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-line">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="text-muted font-medium">2. Cuadre de Proteínas (CHON)</div>
                  <FxBtn id="ex_step3" item={exchangeFxMap.ex_step3} />
                </div>
                <div className="num tabular-nums text-sm font-semibold text-ink mt-1">
                  CHON rest: {f1(excelCalc.chonRestante)} g
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mt-2">
                  <span className="text-muted num tabular-nums">÷ 7 g = <strong className="text-ink">{f1(excelCalc.protSugeridas)} int.</strong></span>
                  {excelCalc.protSugeridas > 0 && (
                    <button
                      className="chipbtn text-xs"
                      onClick={() => setGroupTotal('prot_sm', String(Math.round(excelCalc.protSugeridas)))}
                    >
                      Usar <span className="num tabular-nums ml-1">{Math.round(excelCalc.protSugeridas)} SM</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-line">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="text-muted font-medium">3. Cuadre de Grasas (COOH)</div>
                  <FxBtn id="ex_step4" item={exchangeFxMap.ex_step4} />
                </div>
                <div className="num tabular-nums text-sm font-semibold text-ink mt-1">
                  COOH rest: {f1(excelCalc.coohRestante)} g
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mt-2">
                  <span className="text-muted num tabular-nums">÷ 5 g = <strong className="text-ink">{f1(excelCalc.grasasSugeridas)} int.</strong></span>
                  {excelCalc.grasasSugeridas > 0 && (
                    <button
                      className="chipbtn text-xs"
                      onClick={() => setGroupTotal('grasas', String(Math.round(excelCalc.grasasSugeridas)))}
                    >
                      Usar <span className="num tabular-nums ml-1">{Math.round(excelCalc.grasasSugeridas)}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Cuadro de Macronutrientes Meta (Tarjetas móvil + Tabla tablet/PC) */}
          <div className="xl:col-span-4 min-w-0">
            <div className="sm:hidden grid gap-2 text-xs">
              <div className="eyebrow">Macronutrientes (Meta)</div>
              {[
                { label: 'CHO (Carbohidratos)', pct: choMetaPct, kcal: choMetaKcal, g: choMetaG },
                { label: 'CHON (Proteínas)', pct: chonMetaPct, kcal: chonMetaKcal, g: chonMetaG },
                { label: 'COOH (Grasas)', pct: coohMetaPct, kcal: coohMetaKcal, g: coohMetaG }
              ].map((row) => (
                <div key={row.label} className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between gap-2">
                  <span className="font-medium text-ink min-w-0">{row.label}</span>
                  <span className="num tabular-nums whitespace-nowrap shrink-0 text-right text-muted">
                    {m ? `${f0(row.pct)}% · ${f0(row.kcal)} kcal · ` : ''}<strong className="text-ink">{m ? `${f1(row.g)} g` : '—'}</strong>
                  </span>
                </div>
              ))}
              <div className="p-3 rounded-xl bg-sunken border border-line flex items-center justify-between gap-2 font-semibold">
                <span className="text-ink">Total Meta</span>
                <span className="num tabular-nums whitespace-nowrap shrink-0 text-ink">
                  {m ? `${f0(m.totalPct)}% · ${vctMeta ? f0(vctMeta) : '—'} kcal` : '—'}
                </span>
              </div>
            </div>
            <div className="hidden sm:block table-responsive">
              <table className="tbl text-xs w-full">
                <thead>
                  <tr>
                    <th>Macronutrientes (Meta)</th>
                    <th className="r">%</th>
                    <th className="r">Kcal</th>
                    <th className="r">gr</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="font-medium text-ink">CHO (Carbohidratos)</td>
                    <td className="r num tabular-nums">{m ? f0(choMetaPct) + '%' : '—'}</td>
                    <td className="r num tabular-nums">{m ? f0(choMetaKcal) : '—'}</td>
                    <td className="r num tabular-nums font-semibold">{m ? f2(choMetaG) : '—'}</td>
                  </tr>
                  <tr>
                    <td className="font-medium text-ink">CHON (Proteínas)</td>
                    <td className="r num tabular-nums">{m ? f0(chonMetaPct) + '%' : '—'}</td>
                    <td className="r num tabular-nums">{m ? f0(chonMetaKcal) : '—'}</td>
                    <td className="r num tabular-nums font-semibold">{m ? f2(chonMetaG) : '—'}</td>
                  </tr>
                  <tr>
                    <td className="font-medium text-ink">COOH (Grasas)</td>
                    <td className="r num tabular-nums">{m ? f0(coohMetaPct) + '%' : '—'}</td>
                    <td className="r num tabular-nums">{m ? f0(coohMetaKcal) : '—'}</td>
                    <td className="r num tabular-nums font-semibold">{m ? f2(coohMetaG) : '—'}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total Meta</td>
                    <td className="r num tabular-nums">{m ? f0(m.totalPct) + '%' : '—'}</td>
                    <td className="r num tabular-nums">{vctMeta ? f0(vctMeta) : '—'}</td>
                    <td className="r num tabular-nums">{m ? f1(choMetaG + chonMetaG + coohMetaG) : '—'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* TABLA 1: CÁLCULO DE INTERCAMBIOS PASO A PASO (IDÉNTICA AL EXCEL) */}
        {/* Vista Escritorio y Tablet */}
        <div className="hidden sm:block table-responsive">
          <table className="tbl" style={{ minWidth: '50rem' }}>
            <thead>
              <tr className="bg-sunken">
                <th className="stick">Lista de alimentos</th>
                <th style={{ width: '9rem', textAlign: 'center' }}>N° de intercambios</th>
                <th className="r">CHO gr</th>
                <th className="r">CHON gr</th>
                <th className="r">Grasas gr</th>
                <th className="r">kcal</th>
                <th className="r text-muted">Aporte unitario (1 op.)</th>
              </tr>
            </thead>
            <tbody>
              {/* PASO 1 */}
              {EXCHANGE_GROUPS.filter(g => g.step === 1).map(g => {
                const row = excelCalc.byGroup[g.k];
                return (
                  <tr key={g.k}>
                    <td className="stick font-medium" style={{ minWidth: '12rem' }}>{g.n}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="inp inp-sm"
                        inputMode="decimal"
                        placeholder="0"
                        value={getGroupTotalRaw(g.k)}
                        onKeyDown={preventInvalidNumKeys}
                        onChange={e => setGroupTotal(g.k, e.target.value)}
                        aria-label={`Intercambios de ${g.n}`}
                      />
                    </td>
                    <td className="r num">{row.nInt ? f1(row.cho) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.p) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.l) : '0'}</td>
                    <td className="r num font-medium">{row.nInt ? f0(row.kcal) : '0'}</td>
                    <td className="r num text-xs text-muted">{g.cho}C · {g.p}P · {g.l}G · {g.kcal} kcal</td>
                  </tr>
                );
              })}
              <tr style={{ background: 'var(--sunken)', fontWeight: 600 }}>
                <td className="stick" style={{ background: 'var(--sunken)' }}>TOTAL (Lácteos, Vegetales y Frutas)</td>
                <td style={{ textAlign: 'center' }} className="num">{f1(excelCalc.step1.nInt)}</td>
                <td className="r num">{f1(excelCalc.step1.cho)}</td>
                <td className="r num">{f1(excelCalc.step1.p)}</td>
                <td className="r num">{f1(excelCalc.step1.l)}</td>
                <td className="r num">{f0(excelCalc.step1.kcal)}</td>
                <td className="r text-xs text-brand">
                  CHO rest: {f1(excelCalc.choRestante)} g → {f1(excelCalc.almidonesSugeridos)} int.
                </td>
              </tr>

              {/* PASO 2 */}
              {EXCHANGE_GROUPS.filter(g => g.step === 2).map(g => {
                const row = excelCalc.byGroup[g.k];
                return (
                  <tr key={g.k}>
                    <td className="stick font-medium" style={{ minWidth: '12rem' }}>{g.n}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="inp inp-sm"
                        inputMode="decimal"
                        placeholder="0"
                        value={getGroupTotalRaw(g.k)}
                        onKeyDown={preventInvalidNumKeys}
                        onChange={e => setGroupTotal(g.k, e.target.value)}
                        aria-label={`Intercambios de ${g.n}`}
                      />
                    </td>
                    <td className="r num">{row.nInt ? f1(row.cho) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.p) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.l) : '0'}</td>
                    <td className="r num font-medium">{row.nInt ? f0(row.kcal) : '0'}</td>
                    <td className="r num text-xs text-muted">{g.cho}C · {g.p}P · {g.l}G · {g.kcal} kcal</td>
                  </tr>
                );
              })}
              <tr style={{ background: 'var(--sunken)', fontWeight: 600 }}>
                <td className="stick" style={{ background: 'var(--sunken)' }}>TOTAL Acumulado (con Almidones)</td>
                <td style={{ textAlign: 'center' }} className="num">{f1(excelCalc.step2Only.nInt)}</td>
                <td className="r num">{f1(excelCalc.cumStep2.cho)}</td>
                <td className="r num">{f1(excelCalc.cumStep2.p)}</td>
                <td className="r num">{f1(excelCalc.cumStep2.l)}</td>
                <td className="r num">{f0(excelCalc.cumStep2.kcal)}</td>
                <td className="r text-xs text-brand">
                  CHON rest: {f1(excelCalc.chonRestante)} g → {f1(excelCalc.protSugeridas)} int.
                </td>
              </tr>

              {/* PASO 3 */}
              {EXCHANGE_GROUPS.filter(g => g.step === 3).map(g => {
                const row = excelCalc.byGroup[g.k];
                return (
                  <tr key={g.k}>
                    <td className="stick font-medium" style={{ minWidth: '12rem' }}>{g.n}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="inp inp-sm"
                        inputMode="decimal"
                        placeholder="0"
                        value={getGroupTotalRaw(g.k)}
                        onKeyDown={preventInvalidNumKeys}
                        onChange={e => setGroupTotal(g.k, e.target.value)}
                        aria-label={`Intercambios de ${g.n}`}
                      />
                    </td>
                    <td className="r num">{row.nInt ? f1(row.cho) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.p) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.l) : '0'}</td>
                    <td className="r num font-medium">{row.nInt ? f0(row.kcal) : '0'}</td>
                    <td className="r num text-xs text-muted">{g.cho}C · {g.p}P · {g.l}G · {g.kcal} kcal</td>
                  </tr>
                );
              })}
              <tr style={{ background: 'var(--sunken)', fontWeight: 600 }}>
                <td className="stick" style={{ background: 'var(--sunken)' }}>TOTAL Acumulado (con Proteínas)</td>
                <td style={{ textAlign: 'center' }} className="num">{f1(excelCalc.step3Only.nInt)}</td>
                <td className="r num">{f1(excelCalc.cumStep3.cho)}</td>
                <td className="r num">{f1(excelCalc.cumStep3.p)}</td>
                <td className="r num">{f1(excelCalc.cumStep3.l)}</td>
                <td className="r num">{f0(excelCalc.cumStep3.kcal)}</td>
                <td className="r text-xs text-brand">
                  COOH rest: {f1(excelCalc.coohRestante)} g → {f1(excelCalc.grasasSugeridas)} int.
                </td>
              </tr>

              {/* PASO 4 */}
              {EXCHANGE_GROUPS.filter(g => g.step === 4).map(g => {
                const row = excelCalc.byGroup[g.k];
                return (
                  <tr key={g.k}>
                    <td className="stick font-medium" style={{ minWidth: '12rem' }}>{g.n}</td>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="inp inp-sm"
                        inputMode="decimal"
                        placeholder="0"
                        value={getGroupTotalRaw(g.k)}
                        onKeyDown={preventInvalidNumKeys}
                        onChange={e => setGroupTotal(g.k, e.target.value)}
                        aria-label={`Intercambios de ${g.n}`}
                      />
                    </td>
                    <td className="r num">{row.nInt ? f1(row.cho) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.p) : '0'}</td>
                    <td className="r num">{row.nInt ? f1(row.l) : '0'}</td>
                    <td className="r num font-medium">{row.nInt ? f0(row.kcal) : '0'}</td>
                    <td className="r num text-xs text-muted">{g.cho}C · {g.p}P · {g.l}G · {g.kcal} kcal</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--brand-soft)' }}>
                <td className="stick font-bold" style={{ background: 'var(--brand-soft)' }}>TOTAL GENERAL DEL PLAN</td>
                <td style={{ textAlign: 'center' }} className="num font-bold">{f1(excelCalc.totalGeneral.nInt)}</td>
                <td className="r num font-bold">{f1(excelCalc.totalGeneral.cho)} g</td>
                <td className="r num font-bold">{f1(excelCalc.totalGeneral.p)} g</td>
                <td className="r num font-bold">{f1(excelCalc.totalGeneral.l)} g</td>
                <td className="r num font-bold">{f0(excelCalc.totalGeneral.kcal)} kcal</td>
                <td className="r text-xs">
                  {excelCalc.diffKcal != null ? `Dif: ${excelCalc.diffKcal > 0 ? '-' : '+'}${f0(Math.abs(excelCalc.diffKcal))} kcal` : ''}
                </td>
              </tr>
              <tr>
                <td className="stick">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Porcentaje de adecuación</span>
                    <FxBtn id="ex_adequacy" item={exchangeFxMap.ex_adequacy} />
                  </span>
                </td>
                <td style={{ textAlign: 'center' }} className="text-xs text-muted">Meta: 100%</td>
                <td className="r">{adequacyBadge(excelCalc.adecCho)}</td>
                <td className="r">{adequacyBadge(excelCalc.adecChon)}</td>
                <td className="r">{adequacyBadge(excelCalc.adecCooh)}</td>
                <td className="r">{adequacyBadge(excelCalc.adecKcal)}</td>
                <td className="r text-xs text-muted">Rango clínico</td>
              </tr>
              <tr>
                <td className="stick text-xs text-muted">Rango de margen de error</td>
                <td />
                <td className="r text-xs text-muted num">95 – 105%</td>
                <td className="r text-xs text-muted num">95 – 105%</td>
                <td className="r text-xs text-muted num">95 – 105%</td>
                <td className="r text-xs text-muted num">95 – 105% <span className="text-[10px]">(±100 en ~2,000)</span></td>
                <td />
              </tr>
              {isAnyMacroOutOfRange && (
                <tr className="bg-surface border-t border-line">
                  <td colSpan={7} className="p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <span className="pill warn">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Uno o más macronutrientes están fuera del rango 95–105%
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary min-h-[44px] sm:min-h-[42px]"
                        onClick={handleRecalculateAndBalanceAdequacy}
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Cuadrar al 95–105%
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>

        {/* VISTA MÓVIL (sm:hidden): Tarjetas de Intercambio por Paso + Total y Adecuación */}
        <div className="sm:hidden space-y-4 mt-4">
          {[
            { step: 1, title: 'Paso 1: Lácteos, Vegetales y Frutas' },
            { step: 2, title: 'Paso 2: Almidones / Harinas' },
            { step: 3, title: 'Paso 3: Carnes y Sustitutos Proteicos' },
            { step: 4, title: 'Paso 4: Grasas y Azúcares' }
          ].map(st => {
            const groups = EXCHANGE_GROUPS.filter(g => g.step === st.step);
            return (
              <div key={st.step} className="p-4 bg-sunken border border-line rounded-2xl">
                <div className="eyebrow text-brand mb-3">{st.title}</div>
                <div className="space-y-2.5">
                  {groups.map(g => {
                    const row = excelCalc.byGroup[g.k];
                    return (
                      <div key={g.k} className="p-3.5 bg-surface border border-line rounded-xl">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <span className="font-semibold text-xs text-ink">{g.n}</span>
                          <span className="text-[11px] text-muted num tabular-nums">{g.cho}C · {g.p}P · {g.l}G · {g.kcal} kcal/op</span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-muted">Intercambios:</label>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              className="inp inp-sm min-h-[44px] w-20 text-center font-semibold num tabular-nums"
                              inputMode="decimal"
                              placeholder="0"
                              value={getGroupTotalRaw(g.k)}
                              onKeyDown={preventInvalidNumKeys}
                              onChange={e => setGroupTotal(g.k, e.target.value)}
                              aria-label={`Intercambios de ${g.n}`}
                            />
                          </div>
                          <div className="text-right">
                            <div className="num tabular-nums text-xs font-bold text-brand">{row.nInt ? f0(row.kcal) : '0'} kcal</div>
                            <div className="num tabular-nums text-[11px] text-muted">
                              {row.nInt ? `${f1(row.cho)}g C · ${f1(row.p)}g P · ${f1(row.l)}g G` : '0 g'}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Resumen TOTAL GENERAL y Adecuación (95–105%) en móvil */}
          <div className="p-4 bg-brand-soft/60 border border-line rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow text-brand-dark inline-flex items-center gap-1.5">
                <span>Total General del Plan</span>
                <FxBtn id="ex_adequacy" item={exchangeFxMap.ex_adequacy} />
              </span>
              <span className="num tabular-nums text-sm font-bold text-ink">
                {f0(excelCalc.totalGeneral.kcal)} kcal ({f1(excelCalc.totalGeneral.nInt)} int.)
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs num tabular-nums">
              <div className="p-2 rounded-xl bg-surface border border-line">
                <div className="text-[10px] text-muted">CHO</div>
                <div className="font-bold text-ink">{f1(excelCalc.totalGeneral.cho)} g</div>
              </div>
              <div className="p-2 rounded-xl bg-surface border border-line">
                <div className="text-[10px] text-muted">CHON</div>
                <div className="font-bold text-ink">{f1(excelCalc.totalGeneral.p)} g</div>
              </div>
              <div className="p-2 rounded-xl bg-surface border border-line">
                <div className="text-[10px] text-muted">Grasas</div>
                <div className="font-bold text-ink">{f1(excelCalc.totalGeneral.l)} g</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <div className="flex items-center gap-1 text-[11px]"><span className="text-muted">CHO:</span>{adequacyBadge(excelCalc.adecCho)}</div>
              <div className="flex items-center gap-1 text-[11px]"><span className="text-muted">CHON:</span>{adequacyBadge(excelCalc.adecChon)}</div>
              <div className="flex items-center gap-1 text-[11px]"><span className="text-muted">Grasas:</span>{adequacyBadge(excelCalc.adecCooh)}</div>
              <div className="flex items-center gap-1 text-[11px]"><span className="text-muted">Kcal:</span>{adequacyBadge(excelCalc.adecKcal)}</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. DISTRIBUCIÓN DE INTERCAMBIOS POR TIEMPOS DE COMIDA (TABLA DERECHA DEL EXCEL) */}
      <section className="card p-5 sm:p-6 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Utensils className="w-5 h-5 text-brand shrink-0" />
              <h2 className="h2 mb-0">2. Distribución por Tiempos de Comida y Calorías</h2>
              <FxBtn id="ex_distribution" item={exchangeFxMap.ex_distribution} variant="chip" label="Pesos y reparto" />
            </div>
            <p className="hint mt-1">
              Distribuya los intercambios en los tiempos de comida activos verificando que la columna <strong>Por distribuir</strong> quede en 0 y el <strong>% de distribución</strong> cumpla la meta.
            </p>
          </div>
          <button
            className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[42px]"
            onClick={handleDistributeCurrentTotals}
            disabled={excelCalc.totalGeneral.nInt === 0}
          >
            <ArrowRight className="w-4 h-4" /> Auto-distribuir en tiempos activos
          </button>
        </div>

        {/* Selector de esquema de tiempos y meriendas */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-sunken rounded-xl border border-line mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 text-brand shrink-0" />
            <div>
              <span className="text-xs font-semibold text-ink">Esquema de Tiempos de Comida</span>
              <div className="text-xs text-muted">
                {snackConfig === 'both' ? '5 tiempos (Desayuno, Merienda AM, Almuerzo, Merienda PM y Cena)' :
                 snackConfig === 'pm_only' ? '4 tiempos (Desayuno, Almuerzo, Merienda PM y Cena — Sin Merienda AM)' :
                 snackConfig === 'am_only' ? '4 tiempos (Desayuno, Merienda AM, Almuerzo y Cena — Sin Merienda PM)' :
                 '3 tiempos (Solo comidas principales: Desayuno, Almuerzo y Cena)'}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ['both', '5 tiempos (2 meriendas)'],
              ['pm_only', '4 tiempos (Solo PM)'],
              ['am_only', '4 tiempos (Solo AM)'],
              ['none', '3 tiempos (Sin meriendas)']
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm min-h-[44px] sm:min-h-[42px] text-xs ${snackConfig === k ? 'btn-primary font-semibold shadow-sm' : ''}`}
                onClick={() => handleSetSnackConfig(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Selector de Modo de Visualización para Tablet y Escritorio */}
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 mb-4 p-3 bg-surface border border-line rounded-xl shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-muted">Vista:</span>
            <div className="inline-flex rounded-xl border border-line bg-sunken p-1 gap-1">
              <button
                type="button"
                className={`min-h-[44px] sm:min-h-[42px] px-3 py-1.5 text-xs rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                  distViewMode === 'matrix' ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
                onClick={() => handleSetDistViewMode('matrix')}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Matriz Completa</span>
              </button>
              <button
                type="button"
                className={`min-h-[44px] sm:min-h-[42px] px-3 py-1.5 text-xs rounded-lg font-semibold transition-colors flex items-center gap-1.5 ${
                  distViewMode === 'cards' ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
                onClick={() => handleSetDistViewMode('cards')}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Por Tiempo de Comida</span>
              </button>
            </div>
          </div>
          <div className="text-xs text-muted">
            {distViewMode === 'matrix' ? (
              <span>Deslice la tabla horizontalmente si es necesario o cambie a <strong>Por Tiempo de Comida</strong>.</span>
            ) : (
              <span>Vista enfocada por tiempo de comida sin desplazamiento horizontal.</span>
            )}
          </div>
        </div>

        {/* VISTA POR TIEMPOS DE COMIDA EN ESCRITORIO Y TABLET (Sin scroll horizontal) */}
        {distViewMode === 'cards' && (
          <div className="hidden sm:block space-y-4 mb-4">
            {/* Selector interactivo de tiempos */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {MEAL_TIMES.map((mt, idx) => {
                const isSelected = (mobileMealIdx || 0) === idx;
                const curMeta = getMealTimeMeta(mt);
                const mealItem = distCalc.mealTotals[idx];
                const kcalVal = mealItem?.kcal || 0;
                const isSnack = mt.k === 'c1' || mt.k === 'c2';
                const isInRange = Boolean(mealItem?.inRange);
                return (
                  <div
                    key={mt.k}
                    role="button"
                    tabIndex={0}
                    onClick={() => setMobileMealIdx(idx)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMobileMealIdx(idx); } }}
                    className={`p-3 rounded-xl border text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      isSelected
                        ? 'bg-brand text-brand-ink border-brand shadow-sm ring-2 ring-brand/30'
                        : curMeta.active
                        ? 'bg-surface hover:bg-sunken border-line text-ink'
                        : 'bg-sunken border-line/60 text-muted opacity-70'
                    }`}
                  >
                    <div className="font-bold text-xs truncate">{mt.n}</div>
                    <div className={`text-[11px] num tabular-nums mt-0.5 ${isSelected ? 'text-brand-ink/90' : 'text-muted'}`}>
                      {f0(kcalVal)} kcal
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-1">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full num tabular-nums font-bold ${
                        isSelected ? 'bg-brand-ink/15 text-brand-ink' : isInRange ? 'bg-ok-soft text-brand-dark' : 'bg-warn-soft text-warn'
                      }`}>
                        {isInRange ? '✓ ' : ''}{f1(mealItem?.pctVct || 0)}%
                      </span>
                    </div>
                    {isSnack && (
                      <button
                        type="button"
                        className={`mt-1.5 text-[11px] underline block mx-auto min-h-[36px] sm:min-h-[32px] px-2 transition-colors ${
                          isSelected ? 'text-brand-ink/85 hover:text-brand-ink' : 'text-brand hover:text-brand-dark'
                        }`}
                        onClick={(e) => { e.stopPropagation(); handleToggleMeal(mt.k); }}
                      >
                        {curMeta.active ? '✕ Omitir' : '+ Activar'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Contenido amplio y ergonómico del tiempo de comida activo */}
            {(() => {
              const curIdx = mobileMealIdx || 0;
              const curMt = MEAL_TIMES[curIdx] || MEAL_TIMES[0];
              const curMeta = getMealTimeMeta(curMt);
              const curMeal = distCalc.mealTotals[curIdx];
              const targetMinKcal = vctMeta > 0 ? Math.round((vctMeta * curMeta.minPct) / 100) : 0;
              const targetMaxKcal = vctMeta > 0 ? Math.round((vctMeta * curMeta.maxPct) / 100) : 0;
              const isMealInRange = Boolean(curMeal?.inRange);
              return (
                <div className="p-4 sm:p-5 bg-surface border border-line rounded-2xl space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-bold text-base text-ink">{curMt.n}</span>
                      <span className="text-xs text-muted num tabular-nums">
                        Rango meta: <strong>{curMeta.rangeLabel}</strong> {targetMaxKcal > 0 ? `(${f0(targetMinKcal)} – ${f0(targetMaxKcal)} kcal)` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-xs text-muted num tabular-nums">
                        Aporte actual: <strong className="text-ink">{f0(curMeal?.kcal || 0)} kcal</strong> ({f1(curMeal?.pctVct || 0)}% del VCT)
                      </div>
                      <span className={`pill ${isMealInRange ? 'ok' : 'warn'}`}>
                        {isMealInRange ? '✓ En rango meta' : 'Ajustar intercambios'}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {distCalc.rows.map(r => {
                      const valStr = ((p.plan.eq && p.plan.eq[r.g.k]) || [])[curIdx] ?? '';
                      const kcalVal = r.mealKcals[curIdx];
                      const isPending = Math.abs(r.remainingInt) > 0.01;
                      return (
                        <div key={r.g.k} className="p-3 bg-sunken border border-line rounded-xl flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink truncate">{r.g.n}</div>
                            <div className="text-[11px] text-muted num tabular-nums">
                              {r.targetInt > 0 ? (
                                <span className={isPending ? 'text-warn font-semibold' : 'text-ok font-semibold'}>
                                  {r.remainingInt === 0 ? '✓ Asignado' : `Resta: ${f1(r.remainingInt)} de ${r.targetInt}`}
                                </span>
                              ) : (
                                '0 int. pautados'
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              className="inp inp-sm w-16 text-center font-semibold text-xs num tabular-nums"
                              inputMode="decimal"
                              placeholder={curMeta.active ? "0" : "—"}
                              disabled={!curMeta.active}
                              value={curMeta.active ? valStr : ''}
                              onKeyDown={preventInvalidNumKeys}
                              onChange={e => set(`plan.eq.${r.g.k}.${curIdx}`, sanitizePositiveDecimal(e.target.value))}
                              aria-label={`${r.g.n} en ${curMt.n}`}
                            />
                            <span className="num tabular-nums text-[11px] text-muted w-14 text-right">
                              {curMeta.active && kcalVal > 0 ? `${f0(kcalVal)} kcal` : '0 kcal'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Micro-resumen clínico de macronutrientes al pie del tiempo de comida */}
                  <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <div className="num tabular-nums flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink font-sans">Macronutrientes:</span>
                      <span>CHO: <strong className="text-ink">{f1(curMeal?.cho || 0)} g</strong></span>
                      <span>·</span>
                      <span>Prot: <strong className="text-ink">{f1(curMeal?.p || 0)} g</strong></span>
                      <span>·</span>
                      <span>Grasas: <strong className="text-ink">{f1(curMeal?.l || 0)} g</strong></span>
                    </div>
                    <div className="text-xs">
                      {isMealInRange ? (
                        <span className="pill ok">✓ Distribución calórica adecuada</span>
                      ) : (
                        <span className="pill warn">Ajuste porciones ({curMeta.rangeLabel})</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Vista Escritorio y Tablet: MATRIZ COMPLETA (Optimizada a 54rem con stick column firme) */}
        {distViewMode === 'matrix' && (
          <div className="hidden sm:block table-responsive">
            <table className="tbl" style={{ minWidth: '54rem' }}>
            <thead>
              <tr className="bg-sunken">
                <th className="stick" rowSpan={2}>Alimentos</th>
                <th className="r" rowSpan={2} title="Intercambios de la Tabla 1 pendientes de asignar a un tiempo de comida">
                  Por distribuir
                </th>
                {MEAL_TIMES.map(mt => {
                  const meta = getMealTimeMeta(mt);
                  const isSnack = mt.k === 'c1' || mt.k === 'c2';
                  return (
                    <th
                      key={mt.k}
                      colSpan={2}
                      style={{
                        textAlign: 'center',
                        borderLeft: '1px solid var(--line)',
                        opacity: meta.active ? 1 : 0.6,
                        background: meta.active ? 'transparent' : 'var(--sunken)'
                      }}
                    >
                      <div className="font-bold">{mt.n}</div>
                      <div className="text-[10px] font-normal text-muted">Meta: {meta.rangeLabel}</div>
                      {isSnack && (
                        <button
                          type="button"
                          className={`text-[11px] inline-block mt-1 px-2 py-0.5 rounded-full border transition-colors ${
                            meta.active
                              ? 'text-crit border-crit-border hover:bg-crit-soft'
                              : 'text-brand border-brand/40 hover:bg-brand-soft bg-brand-soft/60 font-semibold'
                          }`}
                          onClick={() => handleToggleMeal(mt.k)}
                          title={meta.active ? 'Eliminar esta merienda para este paciente' : 'Activar esta merienda'}
                        >
                          {meta.active ? '✕ Eliminar' : '+ Activar'}
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
              <tr className="bg-sunken">
                {MEAL_TIMES.map(mt => {
                  const active = isMealActive(mt.k);
                  return (
                    <React.Fragment key={mt.k}>
                      <th style={{ textAlign: 'center', borderLeft: '1px solid var(--line)', opacity: active ? 1 : 0.6 }}>Inter</th>
                      <th className="r" style={{ opacity: active ? 1 : 0.6 }}>Kcal</th>
                    </React.Fragment>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {distCalc.rows.map(r => {
                const isPending = Math.abs(r.remainingInt) > 0.01;
                return (
                  <tr key={r.g.k}>
                    <td className="stick font-medium" style={{ minWidth: '12rem' }}>
                      {r.g.n}
                      {r.targetInt > 0 && (
                        <span className="ml-1.5 text-xs text-muted num">({r.targetInt})</span>
                      )}
                    </td>
                    <td className="r num">
                      {r.targetInt > 0 || r.sumMealInt > 0 ? (
                        <span className={`pill ${!isPending ? 'ok' : r.remainingInt > 0 ? 'warn' : 'crit'}`}>
                          {r.remainingInt === 0 ? '0 ✓' : r.remainingInt > 0 ? `Faltan ${f1(r.remainingInt)}` : `Excede ${f1(Math.abs(r.remainingInt))}`}
                        </span>
                      ) : (
                        <span className="text-muted text-xs">0</span>
                      )}
                    </td>
                    {MEAL_TIMES.map((mt, mIdx) => {
                      const active = isMealActive(mt.k);
                      const valStr = ((p.plan.eq && p.plan.eq[r.g.k]) || [])[mIdx] ?? '';
                      const kcalVal = r.mealKcals[mIdx];
                      return (
                        <React.Fragment key={mt.k}>
                          <td
                            style={{
                              textAlign: 'center',
                              borderLeft: '1px solid var(--line)',
                              opacity: active ? 1 : 0.45,
                              background: active ? 'transparent' : 'var(--sunken)'
                            }}
                          >
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              className="inp inp-sm"
                              inputMode="decimal"
                              placeholder={active ? "0" : "—"}
                              disabled={!active}
                              value={active ? valStr : ''}
                              onKeyDown={preventInvalidNumKeys}
                              onChange={e => set(`plan.eq.${r.g.k}.${mIdx}`, sanitizePositiveDecimal(e.target.value))}
                              aria-label={`${r.g.n} en ${mt.n}`}
                            />
                          </td>
                          <td
                            className="r num text-muted"
                            style={{
                              opacity: active ? 1 : 0.45,
                              background: active ? 'transparent' : 'var(--sunken)'
                            }}
                          >
                            {active && kcalVal > 0 ? f0(kcalVal) : '0'}
                          </td>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td className="stick font-bold" style={{ background: 'var(--sunken)' }}>TOTAL</td>
                <td className="r num font-bold">
                  {distCalc.totalRemainingInt === 0 ? '0 ✓' : f1(distCalc.totalRemainingInt)}
                </td>
                {distCalc.mealTotals.map(mt => (
                  <React.Fragment key={mt.k}>
                    <td style={{ textAlign: 'center', borderLeft: '1px solid var(--line)', opacity: mt.active ? 1 : 0.5 }} className="num font-bold">
                      {f1(mt.inter)}
                    </td>
                    <td className="r num font-bold text-brand" style={{ opacity: mt.active ? 1 : 0.5 }}>
                      {f0(mt.kcal)} kcal
                    </td>
                  </React.Fragment>
                ))}
              </tr>
              <tr>
                <td className="stick text-xs text-muted" style={{ background: 'var(--sunken)' }}>Rango recomendado</td>
                <td className="r text-xs text-muted">100%</td>
                {MEAL_TIMES.map(mt => {
                  const meta = getMealTimeMeta(mt);
                  return (
                    <td key={mt.k} colSpan={2} style={{ textAlign: 'center', borderLeft: '1px solid var(--line)', opacity: meta.active ? 1 : 0.5 }} className="text-xs text-muted num">
                      {meta.rangeLabel}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="stick text-xs font-semibold" style={{ background: 'var(--sunken)' }}>% de distribución real</td>
                <td className="r num text-xs">
                  {f0(distCalc.totalDistributedKcal)} kcal
                </td>
                {distCalc.mealTotals.map(mt => (
                  <td key={mt.k} colSpan={2} style={{ textAlign: 'center', borderLeft: '1px solid var(--line)', opacity: mt.active ? 1 : 0.5 }}>
                    {mt.active ? (
                      mt.kcal > 0 ? (
                        <span className={`pill ${mt.inRange ? 'ok' : 'warn'}`}>
                          {mt.inRange ? '✓ ' : ''}{f1(mt.pctVct)}%
                        </span>
                      ) : (
                        <span className="text-xs text-muted">0.0%</span>
                      )
                    ) : (
                      <span className="text-xs text-muted italic">Inactiva</span>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

        {/* VISTA MÓVIL (sm:hidden): Selector de Tiempos de Comida en Tarjetas */}
        <div className="sm:hidden space-y-3 mt-3">
          {/* Selector de Tiempos de Comida en Móvil */}
          <div className="flex overflow-x-auto gap-1.5 p-1 bg-sunken rounded-xl border border-line no-scrollbar">
            {MEAL_TIMES.map((mt, idx) => {
              const isSelected = (mobileMealIdx || 0) === idx;
              const mealKcal = distCalc.mealTotals[idx]?.kcal || 0;
              return (
                <button
                  key={mt.k}
                  type="button"
                  className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap min-h-[44px] transition-colors flex flex-col items-center justify-center ${
                    isSelected
                      ? 'bg-brand text-brand-ink shadow-sm'
                      : 'text-ink bg-surface border border-line'
                  }`}
                  onClick={() => setMobileMealIdx(idx)}
                >
                  <span>{mt.n}</span>
                  <span className="text-[10px] font-normal num tabular-nums opacity-85">{f0(mealKcal)} kcal</span>
                </button>
              );
            })}
          </div>

          {/* Información y distribución para el tiempo de comida activo */}
          {(() => {
            const curIdx = mobileMealIdx || 0;
            const curMt = MEAL_TIMES[curIdx] || MEAL_TIMES[0];
            const curMeta = getMealTimeMeta(curMt);
            const isSnack = curMt.k === 'c1' || curMt.k === 'c2';
            const curMeal = distCalc.mealTotals[curIdx];
            const curMealKcal = curMeal?.kcal || 0;
            const isMealInRange = Boolean(curMeal?.inRange);
            const targetMinKcal = vctMeta > 0 ? Math.round((vctMeta * curMeta.minPct) / 100) : 0;
            const targetMaxKcal = vctMeta > 0 ? Math.round((vctMeta * curMeta.maxPct) / 100) : 0;
            return (
              <div className="p-3.5 bg-sunken border border-line rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-ink">{curMt.n}</span>
                    <span className="text-[11px] text-muted ml-1.5 num tabular-nums">
                      Meta: {curMeta.rangeLabel} {targetMaxKcal > 0 ? `(${f0(targetMinKcal)}–${f0(targetMaxKcal)} kcal)` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`pill num tabular-nums ${isMealInRange ? 'ok' : 'warn'}`}>
                      {isMealInRange ? '✓ ' : ''}{f0(curMealKcal)} kcal
                    </span>
                    {isSnack && (
                      <button
                        type="button"
                        className="btn btn-sm min-h-[44px] px-3 text-xs font-semibold"
                        onClick={() => handleToggleMeal(curMt.k)}
                      >
                        {curMeta.active ? '✕ Omitir' : '+ Activar'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Lista de alimentos para distribuir en este tiempo */}
                <div className="space-y-2">
                  {distCalc.rows.map(r => {
                    const valStr = ((p.plan.eq && p.plan.eq[r.g.k]) || [])[curIdx] ?? '';
                    const kcalVal = r.mealKcals[curIdx];
                    const isPending = Math.abs(r.remainingInt) > 0.01;
                    return (
                      <div key={r.g.k} className="p-3 bg-surface border border-line rounded-xl flex items-center justify-between gap-3 shadow-sm">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">{r.g.n}</div>
                          <div className="text-[11px] text-muted num tabular-nums">
                            {r.targetInt > 0 ? (
                              <span className={isPending ? 'text-warn font-semibold' : 'text-ok'}>
                                {r.remainingInt === 0 ? 'Completado ✓' : `Pendiente: ${f1(r.remainingInt)} de ${r.targetInt}`}
                              </span>
                            ) : (
                              'Sin intercambios asignados'
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            className="inp inp-sm min-h-[44px] w-20 text-center font-bold num tabular-nums"
                            inputMode="decimal"
                            placeholder={curMeta.active ? "0" : "—"}
                            disabled={!curMeta.active}
                            value={curMeta.active ? valStr : ''}
                            onKeyDown={preventInvalidNumKeys}
                            onChange={e => set(`plan.eq.${r.g.k}.${curIdx}`, sanitizePositiveDecimal(e.target.value))}
                            aria-label={`${r.g.n} en ${curMt.n}`}
                          />
                          <span className="num tabular-nums text-xs text-muted w-14 text-right">
                            {curMeta.active && kcalVal > 0 ? `${f0(kcalVal)} kcal` : '0 kcal'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Micro-resumen de macronutrientes en móvil */}
                <div className="pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted num tabular-nums">
                  <span>CHO {f1(curMeal?.cho || 0)}g</span>
                  <span>Prot {f1(curMeal?.p || 0)}g</span>
                  <span>Grasa {f1(curMeal?.l || 0)}g</span>
                  <span className={`font-semibold ${isMealInRange ? 'text-ok' : 'text-warn'}`}>
                    {f1(curMeal?.pctVct || 0)}% VCT
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* 3. PLANIFICADOR DE MENÚ: PLATOS TÍPICOS SALVADOREÑOS Y GENERADOR DE 7 DÍAS */}
      <section className="card p-5 sm:p-6 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5 pb-4 border-b border-line">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Utensils className="w-5 h-5 text-brand shrink-0" />
              <h2 className="h2 mb-0">3. Menú Salvadoreño: {menuViewMode === 'weekly' ? 'Plan Semanal de 7 Días (Lunes a Domingo)' : `Menú Diario (${snackConfig === 'both' ? '5 Tiempos' : snackConfig === 'none' ? '3 Tiempos' : '4 Tiempos'})`}</h2>
              <FxBtn id="ex_menu_scaling" item={exchangeFxMap.ex_menu_scaling} variant="chip" label="Escalado casero" />
            </div>
            <p className="hint mt-1">
              Platos típicos salvadoreños adaptados estrictamente a la prescripción RIISS 2014, cuadro de intercambios con medidas caseras exactas y rotación balanceada de fuentes de proteína.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Toggle de Modalidad: Plan Semanal vs Menú Diario */}
            <div className="seg" role="group" aria-label="Modalidad del menú">
              <button
                type="button"
                aria-pressed={menuViewMode === 'weekly'}
                onClick={() => setMenuViewMode('weekly')}
              >
                <Calendar className="w-3.5 h-3.5 inline mr-1.5" /> Plan 7 Días
              </button>
              <button
                type="button"
                aria-pressed={menuViewMode === 'single'}
                onClick={() => setMenuViewMode('single')}
              >
                <FileText className="w-3.5 h-3.5 inline mr-1.5" /> Menú Base
              </button>
            </div>

            {/* Botón de Exportación a Google Docs (.docx) */}
            <button
              type="button"
              className="btn btn-sm min-h-[44px] sm:min-h-[42px]"
              onClick={handleExportGoogleDocs}
              disabled={isExportingDocx}
              title="Descargar documento .docx completamente editable y compatible con Google Docs"
            >
              <Download className={`w-4 h-4 ${isExportingDocx ? 'animate-spin' : ''}`} />
              {isExportingDocx ? 'Generando...' : 'Exportar Docx'}
            </button>

            {/* Botón Personalizar menú con IA */}
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]"
              onClick={() => {
                if (!authSession) {
                  setIsAuthModalOpen(true);
                } else {
                  setIsAiModalOpen(true);
                }
              }}
              disabled={isAiLoading || (authSession && aiUsage.loaded && aiUsage.usos_restantes !== null && aiUsage.usos_restantes <= 0)}
              title={
                !authSession
                  ? 'Inicia sesión en tu cuenta para acceder a la IA'
                  : aiUsage.loaded && aiUsage.usos_restantes !== null && aiUsage.usos_restantes <= 0
                  ? 'Has alcanzado tu límite mensual de personalizaciones con IA (0 restantes)'
                  : 'Personalizar menú con Inteligencia Artificial (Google Gemini)'
              }
            >
              <Sparkles className={`w-4 h-4 ${isAiLoading ? 'animate-spin' : ''}`} />
              <span>{isAiLoading ? 'Procesando...' : 'Personalizar con IA'}</span>
            </button>

            {/* Indicador discreto en píldora de usos disponibles este mes */}
            <button
              type="button"
              className={`pill cursor-pointer min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] px-3.5 ${
                !authSession || !aiUsage.loaded || aiUsage.usos_restantes === null
                  ? 'na'
                  : aiUsage.usos_restantes <= 0
                  ? 'crit'
                  : aiUsage.usos_restantes <= 3
                  ? 'warn'
                  : 'ok'
              }`}
              onClick={() => {
                if (!authSession) setIsAuthModalOpen(true);
              }}
              title={!authSession ? 'Haz clic para iniciar sesión en tu cuenta' : `Período: ${aiUsage.periodo || 'este mes'}`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span className="num tabular-nums">
                {aiUsageLoading
                  ? 'Consultando usos...'
                  : !authSession
                  ? 'Iniciar sesión (20 usos/mes)'
                  : !aiUsage.loaded || aiUsage.usos_restantes === null
                  ? 'Usos IA disponibles'
                  : `${aiUsage.usos_restantes} / ${aiUsage.limite_mensual} usos IA`}
              </span>
            </button>
          </div>
        </div>

        {/* Aviso amigable en píldora si se alcanzó el límite mensual */}
        {authSession && aiUsage.loaded && aiUsage.usos_restantes !== null && aiUsage.usos_restantes <= 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="pill warn">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Límite mensual alcanzado (<span className="num tabular-nums">{aiUsage.limite_mensual}</span> usos)
            </span>
            <span className="text-xs text-muted">
              Tu cuota ({aiUsage.periodo}) se reiniciará automáticamente al inicio del próximo mes.
            </span>
          </div>
        )}

        {/* 1. Selector de Nivel de Costo y Regenerar */}
        <div className="mb-5 p-4 bg-sunken rounded-xl border border-line">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-brand shrink-0" />
              <span className="eyebrow text-ink">Nivel de Costo del Menú</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="seg" role="group" aria-label="Nivel de costo">
                {COST_LEVELS.map(lvl => {
                  const isActive = costLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleSetCostLevel(lvl.id)}
                    >
                      {lvl.badge}
                    </button>
                  );
                })}
              </div>
              {menuViewMode === 'weekly' && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary min-h-[44px] sm:min-h-[42px] text-xs"
                  onClick={handleRegenerateWeeklyPlan}
                  title="Genera una nueva combinación semanal rotando las fuentes de proteína"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Regenerar Semana
                </button>
              )}
            </div>
          </div>
          <p className="text-xs text-muted mb-0">
            {COST_LEVELS.find(l => l.id === costLevel)?.desc}
          </p>
        </div>

        {/* 2. Adaptaciones Seguras RIISS 2014 en formato píldora + lista limpia */}
        <div className="mb-5 p-4 bg-sunken border border-line rounded-xl text-xs space-y-2">
          <div>
            <span className="pill ok">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> Adaptación Clínica Segura RIISS 2014
            </span>
          </div>
          <ul className="list-disc pl-4 space-y-1 text-ink">
            {riissAdaptationNotes.map((note, idx) => (
              <li key={idx} className="leading-relaxed">{note}</li>
            ))}
          </ul>
        </div>

        {/* ============================================================== */}
        {/* VISTA A: PLANIFICADOR SEMANAL DE 7 DÍAS (LUNES A DOMINGO)       */}
        {/* ============================================================== */}
        {menuViewMode === 'weekly' ? (
          <div>
            {/* Barra de Navegación por Días de la Semana */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 p-2.5 bg-sunken rounded-2xl border border-line">
              <div className="flex items-center gap-2 overflow-x-auto py-1 snap-x no-scrollbar max-w-full">
                {DAYS_OF_WEEK.map((d) => {
                  const isSelected = selectedDayKey === d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      className={`px-3.5 py-2 min-h-[44px] sm:min-h-[42px] rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap snap-start border ${
                        isSelected
                          ? 'bg-brand text-brand-ink border-brand shadow-sm'
                          : 'bg-surface hover:bg-brand-soft border-line text-ink'
                      }`}
                      onClick={() => setSelectedDayKey(d.key)}
                    >
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{d.name}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn btn-sm btn-primary min-h-[44px] sm:min-h-[42px] whitespace-nowrap"
                onClick={() => handleApplyDayToPatient(selectedDayKey)}
                title="Copia las preparaciones del día seleccionado al menú del reporte"
              >
                <Check className="w-4 h-4" /> Aplicar {DAYS_OF_WEEK.find(d => d.key === selectedDayKey)?.name} al reporte
              </button>
            </div>

            {/* Tarjetas de los Tiempos de Comida del Día Seleccionado */}
            {(() => {
              const currentDayData = weeklyPlan[selectedDayKey] || { meals: {} };
              return (
                <div className="grid gap-5 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 mb-6">
                  {distCalc.mealTotals.filter(mt => isMealActive(mt.k)).map((mt) => {
                    const meal = currentDayData.meals[mt.k];
                    const mealMeds = (Array.isArray(p.gen?.medList) ? p.gen.medList : []).filter(
                      m => Array.isArray(m.tiemposComida) && m.tiemposComida.includes(mt.k)
                    );

                    if (!meal) {
                      return (
                        <div key={mt.k} className="rounded-2xl border border-line p-5 bg-surface text-center text-xs text-muted">
                          Sin intercambios asignados en {mt.n}.
                        </div>
                      );
                    }

                    return (
                      <div key={mt.k} className="rounded-2xl border border-line p-5 flex flex-col justify-between bg-surface shadow-sm gap-3">
                        <div className="space-y-3">
                          {/* Cabecera del Tiempo */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-sm text-brand">{mt.n}</span>
                              {meal.proteinType && (
                                <span className="pill na text-[10px] py-0.5 px-2 uppercase">
                                  {meal.proteinType.replace('_', ' ')}
                                </span>
                              )}
                            </div>
                            <span className="num tabular-nums text-xs font-semibold text-ink">
                              {f0(meal.totals?.kcal || mt.kcal)} kcal ({f1(mt.pctVct)}%)
                            </span>
                          </div>

                          {/* Fármacos en este tiempo en píldora ámbar */}
                          {mealMeds.length > 0 && (
                            <div className="p-3 rounded-xl bg-sunken border border-line text-xs space-y-1.5">
                              <div>
                                <span className="pill warn">
                                  <Clock className="w-3 h-3 shrink-0" /> Fármacos en {mt.n}
                                </span>
                              </div>
                              <div className="space-y-1">
                                {mealMeds.map(med => (
                                  <div key={med.id || med.nombre} className="text-xs text-ink flex items-center justify-between gap-2">
                                    <span>• <strong>{med.nombre}</strong> {med.dosisFrecuencia ? `(${med.dosisFrecuencia})` : ''}</span>
                                    <span className="text-[11px] text-muted">
                                      {med.relacionComidas === 'con_comidas' ? 'Con comida' : med.relacionComidas === 'en_ayunas' ? 'En ayunas' : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Platillo Típico Asignado y Botón Intercambiar */}
                          <div className="p-3.5 rounded-xl bg-brand-soft/60 border border-line">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-brand-dark">
                                  {meal.dishName}
                                </div>
                                {meal.description && (
                                  <p className="text-xs text-muted mt-1 leading-snug">
                                    {meal.description}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm min-h-[44px] sm:min-h-[42px] shrink-0 text-xs px-3"
                                onClick={() => setSwapModal({
                                  dayKey: selectedDayKey,
                                  mealKey: mt.k,
                                  currentDishId: meal.dishId
                                })}
                                title="Cambiar por otro platillo salvadoreño equivalente"
                              >
                                <Shuffle className="w-3.5 h-3.5" /> Cambiar
                              </button>
                            </div>
                          </div>

                          {/* Lista de Ingredientes con Medidas Caseras Exactas */}
                          <div className="space-y-1.5">
                            <div className="eyebrow">
                              Ingredientes y medidas caseras
                            </div>
                            <div className="p-3 rounded-xl bg-sunken text-xs space-y-1.5 border border-line">
                              {meal.ingredients.map((ing, iIdx) => {
                                const cleanNm = cleanDecimalsToIntegers(ing.name || '');
                                const cleanMs = cleanDecimalsToIntegers(ing.measure || '');
                                return (
                                  <div key={iIdx} className="flex items-start justify-between gap-2 leading-snug text-ink text-xs">
                                    <span>• {cleanNm}</span>
                                    <span className="num tabular-nums font-semibold text-brand shrink-0">{cleanMs}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Notas de Preparación y Clínicas */}
                          {meal.prepNotes && (
                            <div className="text-xs text-muted leading-relaxed">
                              <span className="font-semibold text-ink">Cocción: </span>
                              {meal.prepNotes}
                            </div>
                          )}
                          {meal.clinicalNotes && (
                            <div>
                              <span className="alert-pill warn">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {meal.clinicalNotes}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Totales de Macros del Tiempo de Comida */}
                        <div className="pt-3 border-t border-line flex items-center justify-between text-xs text-muted num tabular-nums">
                          <span>CHO <strong className="text-ink">{f0(meal.totals?.cho)}g</strong></span>
                          <span>PROT <strong className="text-ink">{f0(meal.totals?.p)}g</strong></span>
                          <span>LIP <strong className="text-ink">{f0(meal.totals?.l)}g</strong></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* Paneles de Apoyo: Lista de Compras y Guía de Sustitución */}
            <div className="grid gap-5 md:grid-cols-2 pt-4 border-t border-line">
              {/* Acordeón: Lista de Compras Semanal */}
              <div className="border border-line rounded-2xl overflow-hidden bg-surface">
                <button
                  type="button"
                  className="w-full p-4 min-h-[48px] bg-sunken flex items-center justify-between gap-2 text-left hover:bg-brand-soft/60 transition-colors"
                  onClick={() => setShowGroceryList(!showGroceryList)}
                >
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-brand shrink-0" />
                    <span className="text-xs font-semibold text-ink">Lista de Compras Semanal (7 Días)</span>
                  </div>
                  {showGroceryList ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
                </button>

                {showGroceryList && (
                  <div className="p-4 space-y-3 max-h-80 overflow-y-auto text-xs">
                    {Object.values(groceryList).map((cat, cIdx) => (
                      <div key={cIdx} className="space-y-1.5">
                        <div className="eyebrow text-brand">
                          {cat.title}
                        </div>
                        <div className="space-y-1 pl-2.5 border-l-2 border-line">
                          {cat.items.map((it, itIdx) => (
                            <div key={itIdx} className="flex items-center justify-between gap-2 text-ink text-xs">
                              <span>• {it.name}</span>
                              <span className="text-muted text-[11px] num tabular-nums">{it.summary}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Acordeón: Guía de Sustitución Rápida */}
              <div className="border border-line rounded-2xl overflow-hidden bg-surface">
                <button
                  type="button"
                  className="w-full p-4 min-h-[48px] bg-sunken flex items-center justify-between gap-2 text-left hover:bg-brand-soft/60 transition-colors"
                  onClick={() => setShowSubGuide(!showSubGuide)}
                >
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-brand shrink-0" />
                    <span className="text-xs font-semibold text-ink">Guía de Sustitución Rápida para el Paciente</span>
                  </div>
                  {showSubGuide ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
                </button>

                {showSubGuide && (
                  <div className="p-4 space-y-2.5 max-h-80 overflow-y-auto text-xs">
                    {subGuide.map((g, gIdx) => (
                      <div key={gIdx} className="p-3 rounded-xl bg-sunken border border-line">
                        <div className="font-semibold text-xs text-brand">{g.group}</div>
                        <div className="text-xs text-ink mt-1 leading-relaxed">{g.examples}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* ============================================================== */
          /* VISTA B: MENÚ BASE ÚNICO (VISTA TRADICIONAL CON EDICIÓN LIBRE) */
          /* ============================================================== */
          <div>
            <div className="mb-5 p-3.5 bg-sunken rounded-xl border border-line flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-ink">Rotación de Preparaciones:</span>
                <div className="seg" role="group" aria-label="Rotación de preparaciones">
                  {[
                    { idx: 0, label: 'Opción A (Tradicional)' },
                    { idx: 1, label: 'Opción B (Proteínas)' },
                    { idx: 2, label: 'Opción C (Criollos & Horno)' }
                  ].map(v => (
                    <button
                      key={v.idx}
                      type="button"
                      aria-pressed={(variantIdx % 3) === v.idx}
                      onClick={() => setVariantIdx(v.idx)}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-secondary text-xs min-h-[44px] sm:min-h-[42px]"
                onClick={() => setVariantIdx(v => v + 1)}
                title="Alternar a la siguiente combinación típica"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Rotar plato
              </button>
            </div>

            <div className="grid gap-5 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
              {distCalc.mealTotals.filter(mt => isMealActive(mt.k)).map((mt) => {
                const sugText = suggestedMenus[mt.k];
                const currentMenu = (p.plan.menu && p.plan.menu[mt.k]) || '';
                const mealMeds = (Array.isArray(p.gen?.medList) ? p.gen.medList : []).filter(
                  m => Array.isArray(m.tiemposComida) && m.tiemposComida.includes(mt.k)
                );

                return (
                  <div key={mt.k} className="rounded-2xl border border-line p-5 flex flex-col justify-between bg-surface gap-3">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-line">
                        <span className="font-semibold text-sm text-brand">{mt.n}</span>
                        <span className="num tabular-nums text-xs text-muted">
                          {f0(mt.kcal)} kcal ({f1(mt.pctVct)}%)
                        </span>
                      </div>

                      {mealMeds.length > 0 && (
                        <div className="p-3 rounded-xl bg-sunken border border-line text-xs space-y-1.5">
                          <div>
                            <span className="pill warn">
                              <Clock className="w-3 h-3 shrink-0" /> Fármacos en {mt.n}
                            </span>
                          </div>
                          <div className="space-y-1">
                            {mealMeds.map(med => (
                              <div key={med.id || med.nombre} className="text-xs text-ink flex items-center justify-between gap-2">
                                <span>• <strong>{med.nombre}</strong> {med.dosisFrecuencia ? `(${med.dosisFrecuencia})` : ''}</span>
                                <span className="text-[11px] text-muted">
                                  {med.relacionComidas === 'con_comidas' ? 'Con comida' : med.relacionComidas === 'en_ayunas' ? 'En ayunas' : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="eyebrow mb-1.5">Sugerencia según intercambios</div>
                        {sugText ? (
                          <div className="p-3 rounded-xl bg-sunken text-xs whitespace-pre-line leading-relaxed border border-line">
                            {sugText}
                          </div>
                        ) : (
                          <p className="text-xs text-muted">
                            Asigne intercambios en {mt.n} arriba para ver las opciones sugeridas.
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="lbl mb-0">Menú final ({mt.n})</span>
                        {sugText && currentMenu !== sugText && (
                          <button
                            className="text-xs font-medium text-brand hover:underline"
                            onClick={() => set('plan.menu.' + mt.k, sugText)}
                          >
                            Usar sugerencia
                          </button>
                        )}
                      </div>
                      <textarea
                        className="inp text-xs"
                        rows={4}
                        placeholder={`Escriba o aplique la sugerencia para ${mt.n}...`}
                        value={currentMenu}
                        onChange={e => set('plan.menu.' + mt.k, e.target.value)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* MODAL / DIÁLOGO DE INTERCAMBIO RÁPIDO DE PLATILLO SALVADOREÑO   */}
        {/* ============================================================== */}
        {swapModal && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Intercambiar platillo salvadoreño">
            <div className="bg-surface border border-line rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
              <div className="p-5 bg-sunken border-b border-line flex items-center justify-between gap-3">
                <div>
                  <h3 className="h3 mb-0 text-brand">Intercambiar Platillo Salvadoreño</h3>
                  <p className="text-xs text-muted mt-1">
                    Seleccione una opción típica compatible para <strong>{MEAL_TIMES.find(m => m.k === swapModal.mealKey)?.n}</strong> del día <strong>{DAYS_OF_WEEK.find(d => d.key === swapModal.dayKey)?.name}</strong>:
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm min-h-[44px] sm:min-h-[42px] min-w-[42px] p-1"
                  onClick={() => setSwapModal(null)}
                  aria-label="Cerrar selector"
                >
                  <X className="w-5 h-5 text-muted hover:text-ink" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-3">
                {(() => {
                  const targetMealType = swapModal.mealKey === 'c1' || swapModal.mealKey === 'c2' ? 'snack' : swapModal.mealKey;
                  const availableDishes = SALVADORAN_DISHES.filter(d => d.mealType === targetMealType);

                  if (availableDishes.length === 0) {
                    return (
                      <p className="text-xs text-muted text-center py-6">
                        No hay platillos específicos registrados para este tiempo.
                      </p>
                    );
                  }

                  return availableDishes.map((dish) => {
                    const isCurrent = dish.id === swapModal.currentDishId;
                    return (
                      <div
                        key={dish.id}
                        className={`p-4 rounded-xl border transition-colors ${
                          isCurrent
                            ? 'border-brand bg-brand-soft/50'
                            : 'border-line bg-surface hover:bg-sunken'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2.5 mb-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-sm text-ink flex flex-wrap items-center gap-2">
                              <span>{dish.name}</span>
                              {dish.costLevel && (
                                <span className="pill na text-[10px] py-0.5 px-2">
                                  {dish.costLevel}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted mt-1 leading-snug">
                              {dish.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            className={`btn btn-sm min-h-[44px] sm:min-h-[42px] shrink-0 ${isCurrent ? 'btn-secondary' : 'btn-primary'}`}
                            onClick={() => handleSwapDish(swapModal.dayKey, swapModal.mealKey, dish.id)}
                            disabled={isCurrent}
                          >
                            {isCurrent ? 'Platillo actual' : 'Seleccionar'}
                          </button>
                        </div>

                        {dish.prepNotes && (
                          <div className="text-xs text-muted mt-1.5">
                            <span className="font-semibold text-ink">Preparación: </span>
                            {dish.prepNotes}
                          </div>
                        )}
                        {dish.renalNote && (
                          <div className="mt-2">
                            <span className="alert-pill warn">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {dish.renalNote}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>

              <div className="p-4 bg-sunken border-t border-line flex justify-end">
                <button
                  type="button"
                  className="btn btn-sm min-h-[44px] sm:min-h-[42px]"
                  onClick={() => setSwapModal(null)}
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. BUSCADOR Y CATÁLOGO OFICIAL DE LISTAS DE INTERCAMBIO DEL DOCUMENTO PDF */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-5 h-5 text-brand shrink-0" />
            <div>
              <h3 className="h3 mb-0">Guía de Intercambios y Tamaños de Porción</h3>
              <p className="hint mt-0.5">
                Consulte las porciones exactas de panes, cereales, granos, frutas, lácteos, vegetales sin almidón, proteínas y grasas.
              </p>
            </div>
          </div>
          <button
            className="btn btn-sm btn-secondary min-h-[44px] sm:min-h-[42px]"
            onClick={() => setShowCatalog(!showCatalog)}
          >
            {showCatalog ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {showCatalog ? 'Ocultar catálogo' : 'Ver catálogo completo'}
          </button>
        </div>

        {showCatalog && (
          <div className="mt-5 pt-5 border-t border-line">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-4">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
                <input
                  className="inp pl-9 text-sm min-h-[44px] sm:min-h-[42px]"
                  placeholder="Buscar alimento o porción (ej. tortilla, avena, manzana, aguacate, pollo)..."
                  value={catalogSearch}
                  onChange={e => setCatalogSearch(e.target.value)}
                />
              </div>
              <select
                className="inp sm:w-56 text-sm min-h-[44px] sm:min-h-[42px]"
                value={activeCatalogGroup}
                onChange={e => setActiveCatalogGroup(e.target.value)}
              >
                <option value="all">Todas las categorías</option>
                {FOOD_EXCHANGE_CATALOG.map(cat => (
                  <option key={cat.groupKey} value={cat.groupKey}>{cat.title}</option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 max-h-96 overflow-y-auto pr-1">
              {filteredCatalog.map(cat => (
                <div key={cat.groupKey} className="border border-line rounded-xl overflow-hidden">
                  <div className="p-3.5 bg-sunken border-b border-line flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-brand">{cat.title}</span>
                    <span className="text-xs text-muted">{cat.nutrientNote}</span>
                  </div>
                  <div className="p-4 grid gap-4">
                    {cat.subcategories.map(sub => (
                      <div key={sub.name}>
                        <div className="eyebrow mb-2 text-ink">{sub.name}</div>
                        <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                          {sub.items.map((item, idx) => (
                            <div key={idx} className="p-3 rounded-xl border border-line bg-surface flex flex-col justify-between text-xs">
                              <span className="font-medium text-ink">{item.food}</span>
                              <span className="num tabular-nums text-brand font-medium mt-1">{item.portion}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {filteredCatalog.length === 0 && (
                <p className="text-sm text-muted text-center py-4">
                  No se encontraron alimentos que coincidan con "{catalogSearch}".
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* MODAL 1: PERSONALIZACIÓN DE MENÚ CON INTELIGENCIA ARTIFICIAL (GEMINI) */}
      {isAiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Personalización de menú con IA">
          <div className="card max-w-2xl w-full p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-line">
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-line gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-brand-soft text-brand-dark shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="h3 mb-0">Personalización de Menú con IA</h3>
                  <p className="text-xs text-muted mb-0">Google Gemini adaptado a gastronomía salvadoreña y lineamientos RIISS</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-h-[42px] sm:min-w-[42px] p-1.5 shrink-0"
                onClick={() => {
                  setIsAiModalOpen(false);
                  setAiError(null);
                  setAiSuccessMessage(null);
                }}
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Fila de Usos y Estado de Usuario */}
            <div className="p-3.5 mb-4 rounded-xl bg-sunken border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="w-4 h-4 text-brand shrink-0" />
                <span className="truncate">
                  Usuario: <strong className="text-ink">{authSession?.user?.email || 'Autenticado'}</strong>
                </span>
              </div>
              <span className={`pill num tabular-nums ${
                !aiUsage.loaded || aiUsage.usos_restantes === null
                  ? 'na'
                  : aiUsage.usos_restantes <= 0
                  ? 'crit'
                  : aiUsage.usos_restantes <= 3
                  ? 'warn'
                  : 'ok'
              }`}>
                {!aiUsage.loaded || aiUsage.usos_restantes === null
                  ? 'Cuota mensual activa'
                  : `${aiUsage.usos_restantes} / ${aiUsage.limite_mensual} usos este mes`}
              </span>
            </div>

            {/* Alerta de Límite Alcanzado (429) o Error */}
            {aiError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-crit-soft border border-crit-border text-xs text-crit flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug min-w-0 break-words">
                  <strong>Aviso:</strong> {aiError}
                </span>
              </div>
            )}

            {/* Mensaje de Éxito */}
            {aiSuccessMessage && (
              <div
                role="status"
                className="mb-4 p-3 rounded-xl bg-ok-soft border border-ok-border text-xs text-brand-dark flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug min-w-0 break-words">{aiSuccessMessage}</span>
              </div>
            )}

            {/* Contexto del Paciente Detectado (datos reales del expediente) */}
            {(() => {
              const primDiet = RISS_DIETS.find(d => d.id === (rissData?.primaryDiet || 'normal'));
              const secDiets = (rissData?.secondaryDiets || []).map(id => RISS_DIETS.find(d => d.id === id)?.name).filter(Boolean);
              const rissFullName = [primDiet?.name || 'Dieta Normal', ...secDiets].join(' + ');
              const sexText = p.gen?.sexo === 'F' ? 'Femenino' : p.gen?.sexo === 'M' ? 'Masculino' : null;
              const ageText = p.gen?.edad ? `${p.gen.edad} años` : (p.gen?.edadMeses ? `${p.gen.edadMeses} meses` : null);
              const demoMeta = [ageText, sexText].filter(Boolean).join(' · ');
              return (
                <div className="p-4 mb-5 rounded-xl bg-sunken border border-line text-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="min-w-0">
                    <span className="eyebrow block">Paciente</span>
                    <span className="font-semibold text-ink block truncate">{p.gen?.nombre || 'Paciente sin nombre'}</span>
                    {demoMeta && <span className="text-[11px] text-muted block mt-0.5">{demoMeta}</span>}
                  </div>
                  <div className="min-w-0">
                    <span className="eyebrow block">Dieta RIISS</span>
                    <span className="font-semibold text-brand">{rissFullName}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="eyebrow block">Requerimiento</span>
                    <span className="font-semibold text-ink num tabular-nums">{c.vct ? `${f0(c.vct)} kcal` : 'Sin calcular'}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="eyebrow block">Alergias</span>
                    <span className={`font-semibold ${p.dieta?.alergias ? 'text-crit' : 'text-ink'}`}>
                      {p.dieta?.alergias || 'Ninguna'}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Configuración de la Generación */}
            <div className="space-y-4 mb-5">
              <div>
                <label className="lbl">
                  Tiempo de comida a personalizar
                </label>
                <select
                  className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px] w-full"
                  value={aiMealTimeTarget}
                  onChange={e => setAiMealTimeTarget(e.target.value)}
                  disabled={isAiLoading}
                >
                  <option value="all">Todo el menú diario (5 tiempos)</option>
                  {MEAL_TIMES.filter(mt => isMealActive(mt.k)).map(mt => (
                    <option key={mt.k} value={mt.k}>{mt.n}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="lbl">
                  Instrucciones o preferencias específicas (Opcional)
                </label>
                <textarea
                  className="inp text-base lg:text-sm w-full h-24 resize-none"
                  placeholder="Ej: Prefiere plátano en vez de pan francés, preparación para llevar al trabajo, económico, etc..."
                  value={aiCustomNotes}
                  onChange={e => setAiCustomNotes(e.target.value)}
                  disabled={isAiLoading}
                />
              </div>
            </div>

            {/* Resultado Generado por la IA */}
            {aiResultMenu && (
              <div className="mb-5 p-4 rounded-xl bg-surface border border-brand/40">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-line">
                  <span className="pill ok">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" /> Propuesta Personalizada por IA
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] text-xs flex items-center gap-1.5"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(aiResultMenu);
                        setCopiedAiMenu(true);
                        setTimeout(() => setCopiedAiMenu(false), 2000);
                      } catch {
                        setAiError('No se pudo copiar automáticamente al portapapeles. Selecciona el texto manualmente.');
                      }
                    }}
                  >
                    {copiedAiMenu ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-brand" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <span>Copiar</span>
                    )}
                  </button>
                </div>
                <div className="text-xs text-ink whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto p-3 bg-sunken rounded-xl border border-line">
                  {aiResultMenu}
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] w-full sm:w-auto justify-center text-xs"
                    onClick={handleApplyAiMenu}
                  >
                    <Check className="w-4 h-4" /> Aplicar al Plan del Paciente
                  </button>
                </div>
              </div>
            )}

            {/* Botones de Acción */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-4 border-t border-line">
              <button
                type="button"
                className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] w-full sm:w-auto justify-center"
                onClick={() => setIsAiModalOpen(false)}
                disabled={isAiLoading}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] w-full sm:w-auto justify-center flex items-center gap-1.5 shadow-sm"
                onClick={handlePersonalizeWithAi}
                disabled={isAiLoading || (aiUsage.loaded && aiUsage.usos_restantes !== null && aiUsage.usos_restantes <= 0)}
              >
                <Sparkles className={`w-4 h-4 ${isAiLoading ? 'animate-spin' : ''}`} />
                <span>{isAiLoading ? 'Generando menú con IA...' : 'Generar Personalización'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: ACCESO A MI CUENTA (INICIAR SESIÓN / CREAR CUENTA) */}
      {isAuthModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="plan-auth-modal-title"
          onClick={e => { if (e.target === e.currentTarget) setIsAuthModalOpen(false); }}
        >
          <div className="card max-w-md w-full p-5 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-line gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-brand-soft text-brand shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <h3 id="plan-auth-modal-title" className="h3 mb-0">Acceso a mi cuenta</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:min-h-[42px] sm:min-w-[42px] shrink-0"
                onClick={() => setIsAuthModalOpen(false)}
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-muted mb-4 leading-relaxed">
              Inicia sesión o crea tu cuenta profesional para acceder a tus <strong>20 personalizaciones mensuales con IA</strong> y sincronizar tus expedientes.
            </p>

            {authSession ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-sunken border border-line text-xs">
                  <p className="text-muted mb-1 text-[11px]">Sesión activa como:</p>
                  <p className="font-bold text-ink text-sm break-all">{authSession.user?.email}</p>
                  <div className="mt-2 pt-2 border-t border-line flex items-center justify-between">
                    <span>Usos este mes:</span>
                    <span className="font-bold text-brand num tabular-nums">
                      {!aiUsage.loaded || aiUsage.usos_restantes === null
                        ? 'Activos'
                        : `${aiUsage.usos_restantes} / ${aiUsage.limite_mensual} restantes`}
                    </span>
                  </div>
                </div>
                <div className="flex justify-between items-center gap-2 pt-2">
                  <button type="button" className="btn btn-sm min-h-[44px] sm:min-h-[44px] sm:min-h-[42px]" onClick={() => setIsAuthModalOpen(false)}>Cerrar</button>
                  <button type="button" className="btn btn-sm btn-danger min-h-[44px] sm:min-h-[44px] sm:min-h-[42px] flex items-center gap-1" onClick={handleSignOut}>
                    <LogOut className="w-3.5 h-3.5" /> Cerrar sesión
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {authError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-crit-soft border border-crit-border text-xs text-crit flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-snug min-w-0 break-words">{authError}</span>
                  </div>
                )}
                {authSuccess && (
                  <div
                    role="status"
                    className="p-3 rounded-xl bg-ok-soft border border-ok-border text-xs text-brand-dark flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-snug min-w-0 break-words">{authSuccess}</span>
                  </div>
                )}

                {authMode === 'signup' && (
                  <div>
                    <label htmlFor="plan-auth-name" className="block text-xs font-semibold text-ink mb-1">Nombre profesional completo</label>
                    <input
                      id="plan-auth-name"
                      type="text"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px] w-full"
                      placeholder="Ej. Lic. María González"
                      value={authFullName}
                      onChange={e => setAuthFullName(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="plan-auth-email" className="block text-xs font-semibold text-ink mb-1">Correo electrónico</label>
                  <input
                    id="plan-auth-email"
                    type="email"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px] w-full"
                    placeholder="nutricionista@clinica.com"
                    value={authEmail}
                    onChange={e => setAuthEmail(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="plan-auth-pass" className="block text-xs font-semibold text-ink mb-1">Contraseña</label>
                  <input
                    id="plan-auth-pass"
                    type="password"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px] w-full"
                    placeholder="••••••••"
                    value={authPassword}
                    onChange={e => setAuthPassword(e.target.value)}
                    required
                  />
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="submit"
                    className="btn btn-primary min-h-[44px] w-full font-semibold justify-center"
                    disabled={authLoading}
                  >
                    {authLoading ? 'Procesando...' : authMode === 'signin' ? 'Iniciar sesión' : 'Crear cuenta'}
                  </button>

                  <button
                    type="button"
                    className="text-xs text-brand hover:underline text-center min-h-[44px]"
                    onClick={() => {
                      setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                      setAuthError('');
                      setAuthSuccess('');
                    }}
                  >
                    {authMode === 'signin'
                      ? '¿No tienes cuenta? Regístrate aquí'
                      : '¿Ya tienes cuenta? Inicia sesión'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
