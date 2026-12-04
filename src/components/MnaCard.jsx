import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Info,
  RotateCcw,
  Sparkles
} from 'lucide-react';
import {
  MNA_DEFAULT_STATE,
  suggestMnaFromPatientData
} from '../utils/clinicalCalculations.js';

const SCREEN_QUESTIONS = [
  {
    k: 'a',
    code: 'A',
    title: 'Disminución de la ingesta alimentaria (últimos 3 meses)',
    desc: 'Por pérdida de apetito, problemas digestivos, dificultades de masticación o deglución.',
    options: [
      { v: 0, label: 'Ha comido mucho menos', pts: '0' },
      { v: 1, label: 'Ha comido menos', pts: '1' },
      { v: 2, label: 'Ha comido igual', pts: '2' }
    ]
  },
  {
    k: 'b',
    code: 'B',
    title: 'Pérdida reciente de peso (últimos 3 meses)',
    desc: 'Estimación ponderal respecto al peso habitual de los últimos 3 meses.',
    options: [
      { v: 0, label: 'Pérdida > 3 kg', pts: '0' },
      { v: 1, label: 'No lo sabe', pts: '1' },
      { v: 2, label: 'Pérdida de 1 a 3 kg', pts: '2' },
      { v: 3, label: 'Sin pérdida de peso', pts: '3' }
    ]
  },
  {
    k: 'c',
    code: 'C',
    title: 'Movilidad',
    desc: 'Capacidad actual de desplazamiento funcional.',
    options: [
      { v: 0, label: 'De la cama al sillón', pts: '0' },
      { v: 1, label: 'Autonomía en el interior', pts: '1' },
      { v: 2, label: 'Sale del domicilio', pts: '2' }
    ]
  },
  {
    k: 'd',
    code: 'D',
    title: 'Enfermedad aguda o estrés psicológico (últimos 3 meses)',
    desc: 'Hospitalización, infección aguda, cirugía, duelo o evento estresante reciente.',
    options: [
      { v: 0, label: 'Sí', pts: '0' },
      { v: 2, label: 'No', pts: '2' }
    ]
  },
  {
    k: 'e',
    code: 'E',
    title: 'Problemas neuropsicológicos',
    desc: 'Deterioro cognitivo, demencia o cuadro depresivo.',
    options: [
      { v: 0, label: 'Demencia o depresión grave', pts: '0' },
      { v: 1, label: 'Demencia leve', pts: '1' },
      { v: 2, label: 'Sin problemas psicológicos', pts: '2' }
    ]
  }
];

const F_IMC_OPTIONS = [
  { v: 0, label: 'IMC < 19', pts: '0' },
  { v: 1, label: '19 ≤ IMC < 21', pts: '1' },
  { v: 2, label: '21 ≤ IMC < 23', pts: '2' },
  { v: 3, label: 'IMC ≥ 23', pts: '3' }
];

const F_CP_OPTIONS = [
  { v: 0, label: 'CP < 31 cm', pts: '0' },
  { v: 3, label: 'CP ≥ 31 cm', pts: '3' }
];

const ASSESSMENT_QUESTIONS_BEFORE_K = [
  {
    k: 'g',
    code: 'G',
    title: '¿El paciente vive independiente en su domicilio?',
    options: [
      { v: 0, label: 'No (residencia / hospital)', pts: '0' },
      { v: 1, label: 'Sí', pts: '1' }
    ]
  },
  {
    k: 'h',
    code: 'H',
    title: '¿Toma más de 3 medicamentos al día?',
    options: [
      { v: 0, label: 'Sí (> 3 medicamentos)', pts: '0' },
      { v: 1, label: 'No (≤ 3 medicamentos)', pts: '1' }
    ]
  },
  {
    k: 'i',
    code: 'I',
    title: '¿Úlceras o lesiones cutáneas (escaras / UPP)?',
    options: [
      { v: 0, label: 'Sí', pts: '0' },
      { v: 1, label: 'No', pts: '1' }
    ]
  },
  {
    k: 'j',
    code: 'J',
    title: '¿Cuántas comidas completas toma al día?',
    options: [
      { v: 0, label: '1 comida', pts: '0' },
      { v: 1, label: '2 comidas', pts: '1' },
      { v: 2, label: '3 comidas', pts: '2' }
    ]
  }
];

const ASSESSMENT_QUESTIONS_AFTER_K = [
  {
    k: 'l',
    code: 'L',
    title: '¿Consume frutas o verduras al menos 2 veces al día?',
    options: [
      { v: 0, label: 'No', pts: '0' },
      { v: 1, label: 'Sí', pts: '1' }
    ]
  },
  {
    k: 'm',
    code: 'M',
    title: '¿Cuántos vasos de agua u otros líquidos toma al día?',
    desc: 'Agua, zumo, café, té, leche, sopas claras.',
    options: [
      { v: 0, label: '< 3 vasos', pts: '0' },
      { v: 0.5, label: '3 a 5 vasos', pts: '0.5' },
      { v: 1, label: '> 5 vasos', pts: '1' }
    ]
  },
  {
    k: 'n',
    code: 'N',
    title: 'Forma de alimentarse',
    options: [
      { v: 0, label: 'Necesita ayuda', pts: '0' },
      { v: 1, label: 'Solo con dificultad', pts: '1' },
      { v: 2, label: 'Solo sin dificultad', pts: '2' }
    ]
  },
  {
    k: 'o',
    code: 'O',
    title: 'Autopercepción del estado nutricional',
    desc: '¿Considera el paciente que está bien nutrido?',
    options: [
      { v: 0, label: 'Malnutrición grave', pts: '0' },
      { v: 1, label: 'No lo sabe / moderada', pts: '1' },
      { v: 2, label: 'Sin problemas', pts: '2' }
    ]
  },
  {
    k: 'p',
    code: 'P',
    title: 'Estado de salud comparado con personas de su edad',
    options: [
      { v: 0, label: 'Peor', pts: '0' },
      { v: 0.5, label: 'No lo sabe', pts: '0.5' },
      { v: 1, label: 'Igual', pts: '1' },
      { v: 2, label: 'Mejor', pts: '2' }
    ]
  },
  {
    k: 'q',
    code: 'Q',
    title: 'Circunferencia braquial (CB en cm)',
    options: [
      { v: 0, label: 'CB < 21 cm', pts: '0' },
      { v: 0.5, label: '21 ≤ CB ≤ 22 cm', pts: '0.5' },
      { v: 1, label: 'CB > 22 cm', pts: '1' }
    ]
  },
  {
    k: 'r',
    code: 'R',
    title: 'Circunferencia de la pantorrilla (CP en cm)',
    options: [
      { v: 0, label: 'CP < 31 cm', pts: '0' },
      { v: 1, label: 'CP ≥ 31 cm', pts: '1' }
    ]
  }
];

const K_MARKERS = [
  { k: 'kDairy', label: 'Productos lácteos al menos una vez al día' },
  { k: 'kLegumesEggs', label: 'Huevos o legumbres 2 o más veces por semana' },
  { k: 'kMeatFish', label: 'Carne, pescado o aves diariamente' }
];

export default function MnaCard({ p, c, set }) {
  const rawMna = p.clin?.mna && typeof p.clin.mna === 'object' && !Array.isArray(p.clin.mna) ? p.clin.mna : {};
  const mnaState = { ...MNA_DEFAULT_STATE, ...rawMna };
  const fMode = mnaState.fMode === 'cp' ? 'cp' : 'imc';

  const res = c.mna || {
    completed: false,
    mode: 'pending',
    fMode,
    isOlderAdult: false,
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
    action: ''
  };

  // Edad efectiva considerando años, meses (lactantes) y bandera pediátrica
  const yearsNum = p.gen?.edad !== '' && p.gen?.edad != null
    ? parseFloat(String(p.gen.edad).replace(',', '.'))
    : null;
  const monthsNum = p.gen?.edadMeses !== '' && p.gen?.edadMeses != null
    ? parseFloat(String(p.gen.edadMeses).replace(',', '.'))
    : null;
  const hasYears = yearsNum != null && Number.isFinite(yearsNum) && yearsNum >= 0;
  const hasMonths = monthsNum != null && Number.isFinite(monthsNum) && monthsNum >= 0;
  const hasAge = hasYears || hasMonths || Boolean(c.isPediatrico);
  const effectiveAgeYears = hasYears
    ? yearsNum + (hasMonths ? monthsNum / 12 : 0)
    : hasMonths
      ? monthsNum / 12
      : null;

  const isOlderAdult = effectiveAgeYears != null && effectiveAgeYears >= 65;
  const isUnder65 = (effectiveAgeYears != null && effectiveAgeYears < 65) || Boolean(c.isPediatrico);
  const ageDisplayLabel = hasYears && yearsNum > 0
    ? `${yearsNum} años`
    : hasMonths
      ? `${monthsNum} meses`
      : hasYears
        ? '0 años'
        : 'edad pediátrica';

  const hasPartialK =
    typeof mnaState.kDairy === 'boolean' ||
    typeof mnaState.kLegumesEggs === 'boolean' ||
    typeof mnaState.kMeatFish === 'boolean';

  const hasAnyAnswer = res.screenAnswered > 0 || res.assessmentAnswered > 0 || hasPartialK;
  const hasAssessmentProgress = res.assessmentAnswered > 0 || hasPartialK;

  // Para pacientes < 65 años (incluyendo lactantes/pediátricos) sin respuestas, colapsar por defecto
  const [expandedCard, setExpandedCard] = useState(() => !isUnder65 || hasAnyAnswer);
  const [showFullAssessment, setShowFullAssessment] = useState(
    () => (res.requiresFullAssessment && fMode !== 'cp') || hasAssessmentProgress
  );
  const [confirmReset, setConfirmReset] = useState(false);

  // Reiniciar estado visual aislado al cambiar de paciente
  useEffect(() => {
    setExpandedCard(!isUnder65 || hasAnyAnswer);
    setShowFullAssessment((res.requiresFullAssessment && fMode !== 'cp') || hasAssessmentProgress);
    setConfirmReset(false);
  }, [p.id, isUnder65]);

  // Auto-desplegar Paso 2 cuando el cribado MNA-SF <= 11 en modo IMC (F1)
  useEffect(() => {
    if (res.requiresFullAssessment && fMode !== 'cp') {
      setShowFullAssessment(true);
    }
  }, [res.requiresFullAssessment, fMode]);

  // Excluir suplementos nutricionales al contar fármacos diarios para ítem H
  const medCount = Array.isArray(p.gen?.medList)
    ? p.gen.medList.filter(m => {
        const tipo = String(m?.tipo || m?.categoria || '').toLowerCase();
        return !tipo.includes('suplemento');
      }).length
    : 0;

  const hasFluidRetention = Boolean(
    (p.clin?.edema && p.clin.edema !== 'no') ||
    p.clin?.ascitis === 'si' ||
    p.antro?.pesoSecoCalc?.activo
  );

  const suggestions = suggestMnaFromPatientData({
    imc: c.imc,
    imcSeco: c.imcSeco,
    pesoActual: p.antro?.peso,
    pesoSeco: c.pesoSeco,
    pesoHabitual: p.antro?.habitual,
    periodKey: p.antro?.periodo || '3m',
    intake: p.dieta?.ingesta || '',
    medCount,
    cb: p.antro?.cb,
    hasFluidRetention
  });

  const canAutoFill =
    suggestions.a !== null ||
    suggestions.b !== null ||
    suggestions.f !== null ||
    suggestions.h !== null ||
    suggestions.q !== null;

  const handleAutoFill = () => {
    const next = {
      ...mnaState,
      a: suggestions.a !== null ? suggestions.a : mnaState.a,
      b: suggestions.b !== null ? suggestions.b : mnaState.b,
      fMode: suggestions.f !== null ? 'imc' : fMode,
      f: suggestions.f !== null ? suggestions.f : mnaState.f,
      h: suggestions.h !== null ? suggestions.h : mnaState.h,
      q: suggestions.q !== null ? suggestions.q : mnaState.q
    };
    set('clin.mna', next);
    setExpandedCard(true);
    setConfirmReset(false);
  };

  const handleResetConfirmed = () => {
    set('clin.mna', { ...MNA_DEFAULT_STATE });
    setShowFullAssessment(false);
    setConfirmReset(false);
  };

  const setField = (k, val) => {
    setConfirmReset(false);
    set('clin.mna.' + k, val);
  };

  const handleChangeFMode = (nextMode) => {
    if (nextMode === fMode) return;
    setConfirmReset(false);
    set('clin.mna', {
      ...mnaState,
      fMode: nextMode,
      f: null
    });
  };

  const hintForQuestion = (k) => {
    if (k === 'a' && p.dieta?.ingesta) {
      const map = { '>75': '> 75 %', '50-75': '50–75 %', '<50': '< 50 %' };
      return `Ingesta registrada: ${map[p.dieta.ingesta] || p.dieta.ingesta}`;
    }
    if (k === 'b' && p.antro?.habitual) {
      const wAct = parseFloat(String(p.antro?.peso ?? '').replace(',', '.'));
      const wEff = c.pesoSeco != null && Number.isFinite(c.pesoSeco) && c.pesoSeco > 0 ? c.pesoSeco : wAct;
      const wHab = parseFloat(String(p.antro.habitual).replace(',', '.'));
      if (Number.isFinite(wEff) && wEff > 0 && Number.isFinite(wHab) && wHab > 0) {
        const diff = wHab - wEff;
        const srcTag = c.pesoSeco != null && c.pesoSeco > 0 ? ' · peso seco' : '';
        return diff > 0
          ? `Pérdida registrada: ${diff.toFixed(1)} kg (${c.per?.l || 'periodo'}${srcTag})`
          : `Sin pérdida de peso registrada (${c.per?.l || 'periodo'}${srcTag})`;
      }
    }
    if (k === 'h' && medCount > 0) {
      return `Fármacos registrados: ${medCount}`;
    }
    if (k === 'q' && p.antro?.cb) {
      return `CB registrada: ${p.antro.cb} cm`;
    }
    return null;
  };

  const fImcHint = c.imcSeco != null
    ? `IMC peso seco: ${c.imcSeco.toFixed(1)} kg/m²${c.imc != null ? ` (IMC real: ${c.imc.toFixed(1)})` : ''}`
    : c.imc != null
      ? `IMC actual: ${c.imc.toFixed(1)} kg/m²`
      : null;

  const resultBorderColor =
    res.level === 'crit'
      ? 'var(--crit)'
      : res.level === 'warn'
        ? 'var(--warn)'
        : res.level === 'ok'
          ? 'var(--ok)'
          : 'var(--line)';

  const renderChoiceCard = (item, hint) => {
    const val = mnaState[item.k];
    const validSelected = item.options.some(opt => opt.v === val);
    return (
      <div
        key={item.k}
        className="p-2.5 sm:p-3 rounded-lg border border-line bg-surface grid gap-2 min-w-0"
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-semibold text-ink leading-snug">
              <span className="text-brand mr-1">{item.code}.</span>
              {item.title}
            </span>
            {validSelected && (
              <span className="text-[11px] font-semibold num text-brand shrink-0">
                {val} pt{val === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {item.desc && (
            <p className="text-[11px] text-muted mt-0.5 leading-snug">{item.desc}</p>
          )}
          {hint && (
            <div className="text-[11px] text-brand font-medium mt-1">{hint}</div>
          )}
        </div>

        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={`${item.code}. ${item.title}`}
        >
          {item.options.map(opt => {
            const active = val === opt.v;
            return (
              <button
                key={String(opt.v)}
                type="button"
                aria-pressed={active}
                onClick={() => setField(item.k, active ? null : opt.v)}
                className={`btn btn-sm text-xs min-h-[44px] xl:min-h-[34px] px-2.5 flex-1 min-w-[7.25rem] justify-between gap-1.5 text-left ${
                  active ? 'btn-primary shadow-sm' : ''
                }`}
              >
                <span className="leading-tight">{opt.label}</span>
                <span className={`num text-[11px] shrink-0 ${active ? 'opacity-90' : 'text-muted'}`}>
                  {opt.pts}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const fOptions = fMode === 'cp' ? F_CP_OPTIONS : F_IMC_OPTIONS;
  const fValidSelected = fOptions.some(opt => opt.v === mnaState.f);

  const primaryScoreDisplay =
    res.mode === 'full' && res.totalScore != null
      ? `${res.totalScore} / 30 pts`
      : res.screenScore != null
        ? `${res.screenScore} / 14 pts`
        : '— / 14 pts';

  return (
    <section
      className="card p-3 sm:p-5 min-w-0 [&_.pill]:whitespace-normal [&_.pill]:max-w-full [&_.pill]:leading-tight [&_.pill]:py-0.5"
      aria-labelledby="mna-card-title"
    >
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-0.5">
            <ClipboardList className="w-4 h-4 text-brand shrink-0" />
            <h3 id="mna-card-title" className="h3 mb-0">
              Mini Nutritional Assessment — MNA (Adulto Mayor)
            </h3>
            <span
              className={res.level === 'na' ? 'pill bg-surface border border-line text-ink' : 'pill ' + res.level}
              role="status"
            >
              {res.label}
            </span>
            {isOlderAdult && (
              <span className="pill ok text-[11px]">Indicado (≥ 65 años · {Math.floor(effectiveAgeYears)} a)</span>
            )}
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Tamizaje MNA-SF (0–14 pts) y Evaluación Completa MNA (0–30 pts) — estándar Nestlé Nutrition Institute / ESPEN para adultos mayores (≥ 65 años).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          {expandedCard && canAutoFill && (
            <button
              type="button"
              className="btn btn-sm text-xs min-h-[44px] xl:min-h-[34px]"
              onClick={handleAutoFill}
              title="Sugerir ítems objetivos desde IMC/peso seco, pérdida de peso, ingesta, fármacos y CB"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
              <span>Autocompletar</span>
            </button>
          )}

          {isUnder65 && (
            <button
              type="button"
              className="btn btn-sm text-xs min-h-[44px] xl:min-h-[34px]"
              onClick={() => setExpandedCard(v => !v)}
              aria-expanded={expandedCard}
            >
              {expandedCard ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span>{expandedCard ? 'Ocultar MNA' : 'Mostrar MNA'}</span>
            </button>
          )}

          {hasAnyAnswer && !confirmReset && (
            <button
              type="button"
              className="btn btn-sm btn-danger text-xs min-h-[44px] xl:min-h-[34px]"
              onClick={() => setConfirmReset(true)}
              aria-label="Reiniciar cuestionario MNA"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Limpiar</span>
            </button>
          )}

          {hasAnyAnswer && confirmReset && (
            <div className="flex items-center gap-2" role="group" aria-label="Confirmar reinicio MNA">
              <button
                type="button"
                className="btn btn-sm btn-danger text-xs min-h-[44px] xl:min-h-[34px] font-semibold"
                onClick={handleResetConfirmed}
              >
                ¿Confirmar limpieza?
              </button>
              <button
                type="button"
                className="btn btn-sm text-xs min-h-[44px] xl:min-h-[34px]"
                onClick={() => setConfirmReset(false)}
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Aviso de población objetivo (< 65 años / pediatría o edad no especificada) */}
      {isUnder65 && (
        <div className="mt-3 p-2.5 rounded-lg border border-line bg-sunken text-xs text-muted leading-relaxed flex items-start gap-2">
          <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
          <span>
            <strong className="text-ink">Validado para adultos mayores (≥ 65 años):</strong>{' '}
            El paciente tiene <strong className="num text-ink">{ageDisplayLabel}</strong>.{' '}
            {c.isPediatrico
              ? 'En pediatría utilice las curvas de crecimiento OMS 2006/2007.'
              : 'En adultos menores de 65 años priorice NRS-2002 y GLIM; puede desplegar el MNA manualmente si lo requiere.'}
          </span>
        </div>
      )}

      {!hasAge && (
        <div className="mt-3 p-2.5 rounded-lg border border-line bg-sunken text-xs text-muted leading-relaxed flex items-start gap-2">
          <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
          <span>
            Ingrese la edad en «Paciente» para confirmar aplicabilidad geriátrica (MNA validado para adultos mayores de <strong>65 años o más</strong>).
          </span>
        </div>
      )}

      {expandedCard && (
        <div className="mt-4 space-y-4">
          {/* PASO 1: CRIBADO MNA-SF (A–F) */}
          <div className="p-2.5 sm:p-3.5 rounded-lg border border-line bg-sunken space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink uppercase tracking-wide">
                  Paso 1 · Cribado MNA-SF (Ítems A–F)
                </div>
                <p className="text-[11px] text-muted">
                  12–14 pts: Normal · 8–11 pts: Riesgo de malnutrición · 0–7 pts: Malnutrición
                </p>
              </div>
              <span className="pill bg-surface border border-line text-ink num text-xs shrink-0">
                Cribado: {res.screenScore != null ? res.screenScore : '—'} / 14 pts ({res.screenAnswered}/6)
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {SCREEN_QUESTIONS.map(q => renderChoiceCard(q, hintForQuestion(q.k)))}

              {/* Ítem F: IMC (F1) o Circunferencia de pantorrilla (F2) */}
              <div className="p-2.5 sm:p-3 rounded-lg border border-line bg-surface grid gap-2 min-w-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-ink leading-snug">
                      <span className="text-brand mr-1">F.</span>
                      {fMode === 'cp'
                        ? 'Circunferencia de la pantorrilla (CP — sustituto sin IMC)'
                        : 'Índice de Masa Corporal (IMC en kg/m²)'}
                    </span>
                    {fValidSelected && (
                      <span className="text-[11px] font-semibold num text-brand shrink-0">
                        {mnaState.f} pt{mnaState.f === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  {/* Conmutador F1 (IMC) vs F2 (Pantorrilla) */}
                  <div className="mt-2 grid grid-cols-2 gap-1.5 p-1 rounded-md bg-sunken border border-line">
                    <button
                      type="button"
                      aria-pressed={fMode !== 'cp'}
                      onClick={() => handleChangeFMode('imc')}
                      className={`btn btn-sm text-[11px] min-h-[44px] xl:min-h-[30px] justify-center ${
                        fMode !== 'cp' ? 'btn-primary shadow-sm' : 'border-transparent bg-surface text-muted'
                      }`}
                    >
                      F1 · Por IMC
                    </button>
                    <button
                      type="button"
                      aria-pressed={fMode === 'cp'}
                      onClick={() => handleChangeFMode('cp')}
                      className={`btn btn-sm text-[11px] min-h-[44px] xl:min-h-[30px] justify-center ${
                        fMode === 'cp' ? 'btn-primary shadow-sm' : 'border-transparent bg-surface text-muted'
                      }`}
                    >
                      F2 · Pantorrilla
                    </button>
                  </div>

                  {fMode !== 'cp' && fImcHint && (
                    <div className="text-[11px] text-brand font-medium mt-1.5">{fImcHint}</div>
                  )}
                  {fMode === 'cp' && (
                    <p className="text-[11px] text-muted mt-1 leading-snug">
                      Use F2 solo si no es posible medir peso/talla. En modo F2 el cribado MNA-SF (0–14 pts) es el resultado definitivo validado.
                    </p>
                  )}
                </div>

                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="F. IMC o Circunferencia de pantorrilla"
                >
                  {fOptions.map(opt => {
                    const active = mnaState.f === opt.v;
                    return (
                      <button
                        key={String(opt.v)}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setField('f', active ? null : opt.v)}
                        className={`btn btn-sm text-xs min-h-[44px] xl:min-h-[34px] px-2.5 flex-1 min-w-[6.75rem] justify-between gap-1.5 text-left ${
                          active ? 'btn-primary shadow-sm' : ''
                        }`}
                      >
                        <span className="leading-tight">{opt.label}</span>
                        <span className={`num text-[11px] shrink-0 ${active ? 'opacity-90' : 'text-muted'}`}>
                          {opt.pts}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* PASO 2: EVALUACIÓN COMPLETA MNA (G–R, máx 16 pts -> Total 30 pts) */}
          <div className="p-2.5 sm:p-3.5 rounded-lg border border-line bg-sunken space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-ink uppercase tracking-wide">
                    Paso 2 · Evaluación Completa MNA (Ítems G–R)
                  </span>
                  {res.requiresFullAssessment && fMode === 'imc' && (
                    <span className="pill warn text-[11px]">Requerida por cribado ≤ 11</span>
                  )}
                  {fMode === 'cp' && (
                    <span className="pill bg-surface border border-line text-muted text-[11px]">
                      Requiere IMC en F1 para sumar 30 pts
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted mt-0.5">
                  Indicada cuando el cribado MNA-SF es ≤ 11 pts (Total 30 pts: 24–30 Normal · 17–23.5 Riesgo · &lt; 17 Malnutrición)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasAssessmentProgress && (
                  <span className="pill bg-surface border border-line text-ink num text-xs">
                    Evaluación: {res.assessmentScore != null ? res.assessmentScore : '—'} / 16 pts ({res.assessmentAnswered}/12)
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-sm text-xs min-h-[44px] xl:min-h-[34px]"
                  onClick={() => setShowFullAssessment(v => !v)}
                  aria-expanded={showFullAssessment}
                >
                  {showFullAssessment ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  <span>{showFullAssessment ? 'Contraer G–R' : 'Completar evaluación (G–R)'}</span>
                </button>
              </div>
            </div>

            {showFullAssessment && fMode === 'cp' && (
              <div className="p-2.5 rounded-lg bg-warn-soft border border-warn text-xs text-ink flex items-start gap-2" role="alert">
                <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                <span>
                  El ítem <strong>F</strong> está usando <strong>Pantorrilla (F2)</strong>. Según la guía oficial de Nestlé, para sumar la <strong>Evaluación Completa de 30 puntos</strong> (evitando duplicar la pantorrilla en F2 y R) debe registrarse <strong>IMC en F1</strong>; mientras tanto, el resultado válido es el cribado MNA-SF (0–14 pts).
                </span>
              </div>
            )}

            {showFullAssessment && (
              <div className="grid gap-3 md:grid-cols-2">
                {ASSESSMENT_QUESTIONS_BEFORE_K.map(q => renderChoiceCard(q, hintForQuestion(q.k)))}

                {/* Ítem K: Marcadores de ingesta proteica (3 Sí/No -> 0 / 0.5 / 1 pt) */}
                <div className="p-2.5 sm:p-3 rounded-lg border border-line bg-surface grid gap-2 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-ink leading-snug">
                        <span className="text-brand mr-1">K.</span>
                        Marcadores de consumo proteico
                      </span>
                      <p className="text-[11px] text-muted mt-0.5">
                        0–1 «Sí» = 0 pts · 2 «Sí» = 0.5 pts · 3 «Sí» = 1 pt
                      </p>
                    </div>
                    {res.kScore !== null && (
                      <span className="text-[11px] font-semibold num text-brand shrink-0">
                        {res.kScore} pt{res.kScore === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  <div className="grid gap-2">
                    {K_MARKERS.map(mk => {
                      const val = mnaState[mk.k];
                      return (
                        <div
                          key={mk.k}
                          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-line first:border-t-0 first:pt-0"
                        >
                          <span className="text-xs text-ink leading-snug min-w-0">{mk.label}</span>
                          <div
                            className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center sm:gap-2 shrink-0"
                            role="group"
                            aria-label={mk.label}
                          >
                            <button
                              type="button"
                              aria-pressed={val === true}
                              onClick={() => setField(mk.k, val === true ? null : true)}
                              className={`btn btn-sm text-xs min-h-[44px] xl:min-h-[32px] min-w-[48px] justify-center px-3 ${
                                val === true ? 'btn-primary shadow-sm' : ''
                              }`}
                            >
                              Sí
                            </button>
                            <button
                              type="button"
                              aria-pressed={val === false}
                              onClick={() => setField(mk.k, val === false ? null : false)}
                              className={`btn btn-sm text-xs min-h-[44px] xl:min-h-[32px] min-w-[48px] justify-center px-3 ${
                                val === false ? 'btn-primary shadow-sm' : ''
                              }`}
                            >
                              No
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {ASSESSMENT_QUESTIONS_AFTER_K.map(q => renderChoiceCard(q, hintForQuestion(q.k)))}
              </div>
            )}
          </div>

          {/* RESULTADO CONSOLIDADO MNA */}
          <div
            className="p-3.5 rounded-lg border border-line bg-sunken border-l-4 space-y-2"
            style={{ borderLeftColor: resultBorderColor }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="eyebrow" style={{ fontSize: '.64rem' }}>Resultado MNA</div>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <span className="num text-lg sm:text-xl font-bold text-ink">{primaryScoreDisplay}</span>
                  <span
                    className={res.level === 'na' ? 'pill bg-surface border border-line text-ink' : 'pill ' + res.level}
                    role="status"
                  >
                    {res.label}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted num">
                <span className="px-2 py-1 rounded bg-surface border border-line">
                  Cribado: <strong className="text-ink">{res.screenScore ?? '—'}/14</strong>
                </span>
                {res.fullComplete && fMode === 'imc' && (
                  <span className="px-2 py-1 rounded bg-surface border border-line">
                    Evaluación: <strong className="text-ink">{res.assessmentScore}/16</strong>
                  </span>
                )}
              </div>
            </div>
            {res.action && (
              <p className="text-xs sm:text-sm text-ink leading-relaxed">{res.action}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
