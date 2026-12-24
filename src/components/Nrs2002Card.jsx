import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, RotateCcw, Sparkles } from 'lucide-react';
import { suggestNrs2002FromPatientData } from '../utils/clinicalCalculations.js';
import { FxBtn, FxLine } from './FormulaTrace.jsx';

const INITIAL_QUESTIONS = [
  { k: 'bmiLow', label: '¿IMC < 20.5 kg/m²?' },
  { k: 'weightLoss', label: '¿El paciente ha perdido peso en los últimos 3 meses?' },
  { k: 'reducedIntake', label: '¿El paciente ha reducido su ingesta alimentaria en la última semana?' },
  { k: 'severelyIll', label: '¿Está el paciente gravemente enfermo (ej. en UCI / terapia intensiva)?' },
];

const NUTRITIONAL_OPTIONS = [
  {
    score: 0,
    title: 'Ausente (0 pts)',
    desc: 'Estado nutricional normal.'
  },
  {
    score: 1,
    title: 'Leve (1 pt)',
    desc: 'Pérdida de peso > 5 % en 3 meses O ingesta alimentaria del 50–75 % de lo requerido en la última semana.'
  },
  {
    score: 2,
    title: 'Moderado (2 pts)',
    desc: 'Pérdida de peso > 5 % en 2 meses O IMC 18.5–20.5 kg/m² con deterioro del estado general O ingesta del 25–50 % en la última semana.'
  },
  {
    score: 3,
    title: 'Severo (3 pts)',
    desc: 'Pérdida de peso > 5 % en 1 mes (> 15 % en 3 meses) O IMC < 18.5 kg/m² con deterioro del estado general O ingesta del 0–25 % en la última semana.'
  }
];

const DISEASE_OPTIONS = [
  {
    score: 0,
    title: 'Ausente (0 pts)',
    desc: 'Requerimientos nutricionales normales.'
  },
  {
    score: 1,
    title: 'Leve (1 pt)',
    desc: 'Fractura de cadera, pacientes crónicos especialmente con complicaciones agudas (cirrosis, EPOC, hemodiálisis crónica, diabetes, oncología).'
  },
  {
    score: 2,
    title: 'Moderada (2 pts)',
    desc: 'Cirugía abdominal mayor, ACV (ictus), neumonía grave, neoplasias hematológicas.'
  },
  {
    score: 3,
    title: 'Severa (3 pts)',
    desc: 'Traumatismo craneoencefálico (TCE), trasplante de médula ósea, pacientes en cuidados intensivos (APACHE > 10).'
  }
];

export default function Nrs2002Card({ p, c, set }) {
  const [confirmReset, setConfirmReset] = useState(false);
  const nrsState = p.clin?.nrs2002 || {};
  const res = c.nrs2002 || {
    completed: false,
    phase: 1,
    answeredCount: 0,
    requiresFinalScreening: false,
    nutritionalScore: 0,
    diseaseScore: 0,
    ageAdjustment: 0,
    totalScore: null,
    isAtRisk: false,
    level: 'na',
    label: 'Pendiente de evaluación',
    action: ''
  };

  const ageNum = p.gen?.edad !== '' && p.gen?.edad != null ? parseFloat(String(p.gen.edad).replace(',', '.')) : null;
  const hasAge = ageNum != null && Number.isFinite(ageNum);

  const suggestions = suggestNrs2002FromPatientData({
    imc: c.imc,
    weightLossPct: c.cambio,
    periodKey: p.antro?.periodo || '3m',
    intake: p.dieta?.ingesta || ''
  });

  const canAutoFill = suggestions.bmiLow !== null || suggestions.weightLoss !== null || suggestions.reducedIntake !== null;

  // Regla de seguridad clínica: nunca asumir "No" (false) cuando un dato no existe (null) ni en severelyIll
  const handleAutoFill = () => {
    const next = {
      ...nrsState,
      bmiLow: suggestions.bmiLow !== null ? suggestions.bmiLow : (nrsState.bmiLow ?? null),
      weightLoss: suggestions.weightLoss !== null ? suggestions.weightLoss : (nrsState.weightLoss ?? null),
      reducedIntake: suggestions.reducedIntake !== null ? suggestions.reducedIntake : (nrsState.reducedIntake ?? null),
      severelyIll: nrsState.severelyIll ?? null,
      nutritionalScore: suggestions.suggestedNutritionalScore
    };
    set('clin.nrs2002', next);
  };

  const handleReset = () => {
    set('clin.nrs2002', {
      bmiLow: null,
      weightLoss: null,
      reducedIntake: null,
      severelyIll: null,
      nutritionalScore: 0,
      diseaseScore: 0
    });
  };

  const setQuestion = (k, val) => {
    set('clin.nrs2002.' + k, val);
  };

  const handleRadioKeyDown = (e, fieldPath, currentScore) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      set(fieldPath, (currentScore + 1) % 4);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      set(fieldPath, (currentScore + 3) % 4);
    }
  };

  const hintForQuestion = (k) => {
    if (k === 'bmiLow' && c.imc != null) {
      return `IMC actual: ${c.imc.toFixed(1)} kg/m²`;
    }
    if (k === 'weightLoss' && c.cambio != null) {
      return c.cambio > 0
        ? `Pérdida registrada: ${c.cambio.toFixed(1)} % en ${c.per?.l?.toLowerCase() || 'periodo'}`
        : 'Sin pérdida de peso registrada';
    }
    if (k === 'reducedIntake' && p.dieta?.ingesta) {
      const map = { '>75': '> 75 % de lo requerido', '50-75': '50–75 % de lo requerido', '<50': '< 50 % de lo requerido' };
      return `Ingesta registrada: ${map[p.dieta.ingesta] || p.dieta.ingesta}`;
    }
    return null;
  };

  return (
    <section className="card p-5 sm:p-6">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <ClipboardCheck className="w-4 h-4 text-brand shrink-0" />
            <h3 className="h3 mb-0">Cribado Nutricional NRS-2002 (ESPEN)</h3>
            <span className={'pill ' + res.level} role="status">{res.label}</span>
            <FxBtn id="nrs2002" variant="chip" label="Reglas y origen" />
          </div>
          <p className="text-xs text-muted">
            Nutritional Risk Screening 2002 (Kondrup et al.) — detección estandarizada de riesgo nutricional en adultos hospitalizados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canAutoFill && (
            <button
              type="button"
              className="btn btn-sm btn-secondary text-xs min-h-[44px] sm:min-h-[42px]"
              onClick={handleAutoFill}
              title="Rellenar datos objetivos disponibles (IMC, pérdida de peso e ingesta) sin asumir respuestas faltantes"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
              <span>Autocompletar</span>
            </button>
          )}
          {res.answeredCount > 0 && !confirmReset && (
            <button
              type="button"
              className="btn btn-sm btn-danger text-xs min-h-[44px] sm:min-h-[42px]"
              onClick={() => setConfirmReset(true)}
              aria-label="Reiniciar cribado NRS-2002"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Limpiar</span>
            </button>
          )}
          {res.answeredCount > 0 && confirmReset && (
            <div className="flex items-center gap-2" role="group" aria-label="Confirmar reinicio NRS-2002">
              <button
                type="button"
                className="btn btn-sm btn-danger text-xs min-h-[44px] sm:min-h-[42px] font-semibold"
                onClick={() => { setConfirmReset(false); handleReset(); }}
              >
                ¿Confirmar?
              </button>
              <button
                type="button"
                className="btn btn-sm text-xs min-h-[44px] sm:min-h-[42px]"
                onClick={() => setConfirmReset(false)}
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Aviso de población objetivo en formato píldora */}
      {(c.isPediatrico || c.isEmbarazada) && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="pill warn">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Validado para adultos (≥ 18 años)
          </span>
          <span className="text-xs text-muted">
            En {c.isEmbarazada && c.isPediatrico ? 'gestación adolescente' : c.isEmbarazada ? 'gestación' : 'pediatría'}, utilice prioritariamente las gráficas {c.isEmbarazada ? 'Atalah (MINSAL)' : 'OMS 2006/2007'}.
          </span>
        </div>
      )}

      {/* FASE 1: TAMIZAJE INICIAL */}
      <div className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-line">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow text-brand">Fase 1 · Tamizaje inicial</span>
            <span className="pill na num tabular-nums">{res.answeredCount}/4 respondidas</span>
          </div>
          <span className="text-xs text-muted">
            Si responde «Sí» a cualquier pregunta, complete la Fase 2
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {INITIAL_QUESTIONS.map((q, idx) => {
            const val = nrsState[q.k];
            const hint = hintForQuestion(q.k);
            return (
              <div
                key={q.k}
                className="p-4 rounded-xl border border-line bg-sunken flex flex-col justify-between gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-medium text-ink leading-snug">
                    <span className="num tabular-nums text-muted mr-1.5">{idx + 1}.</span>
                    {q.label}
                  </div>
                  {hint && <div className="text-xs text-muted mt-1 num tabular-nums">{hint}</div>}
                </div>

                <div className="grid grid-cols-2 gap-2" role="group" aria-label={q.label}>
                  <button
                    type="button"
                    aria-pressed={val === true}
                    className={`btn btn-sm text-xs min-h-[42px] ${
                      val === true
                        ? 'bg-warn-soft border-warn-border text-warn font-semibold'
                        : ''
                    }`}
                    onClick={() => setQuestion(q.k, true)}
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    aria-pressed={val === false}
                    className={`btn btn-sm text-xs min-h-[42px] ${
                      val === false ? 'btn-primary' : ''
                    }`}
                    onClick={() => setQuestion(q.k, false)}
                  >
                    No
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* FASE 2: EVALUACIÓN FINAL */}
      {res.requiresFinalScreening && (
        <div className="mb-5 grid gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
            <span className="eyebrow text-brand">Fase 2 · Evaluación final (puntuación 0 a 7)</span>
            {suggestions.suggestedNutritionalScore > 0 && (
              <span className="pill na num tabular-nums">
                Sugerido (estado nutricional): {suggestions.suggestedNutritionalScore} pts
              </span>
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-2 items-start">
            {/* A. Deterioro del estado nutricional */}
            <div className="grid gap-2.5">
              <div id="nrs-nutritional-lbl" className="text-xs sm:text-sm font-semibold text-ink">
                A. Deterioro del estado nutricional
              </div>
              <div
                className="grid gap-2.5"
                role="radiogroup"
                aria-labelledby="nrs-nutritional-lbl"
              >
                {NUTRITIONAL_OPTIONS.map(opt => {
                  const selected = res.nutritionalScore === opt.score;
                  return (
                    <button
                      key={opt.score}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => set('clin.nrs2002.nutritionalScore', opt.score)}
                      onKeyDown={e => handleRadioKeyDown(e, 'clin.nrs2002.nutritionalScore', res.nutritionalScore)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors min-h-[44px] grid gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 ${
                        selected
                          ? 'border-brand bg-brand-soft'
                          : 'border-line bg-surface hover:border-brand/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs sm:text-sm font-semibold ${selected ? 'text-brand-dark' : 'text-ink'}`}>
                          {opt.title}
                        </span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />}
                      </div>
                      <p className={`text-xs leading-relaxed ${selected ? 'text-ink' : 'text-muted'}`}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* B. Gravedad de la enfermedad */}
            <div className="grid gap-2.5">
              <div id="nrs-disease-lbl" className="text-xs sm:text-sm font-semibold text-ink">
                B. Gravedad de la enfermedad (estrés metabólico)
              </div>
              <div
                className="grid gap-2.5"
                role="radiogroup"
                aria-labelledby="nrs-disease-lbl"
              >
                {DISEASE_OPTIONS.map(opt => {
                  const selected = res.diseaseScore === opt.score;
                  return (
                    <button
                      key={opt.score}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => set('clin.nrs2002.diseaseScore', opt.score)}
                      onKeyDown={e => handleRadioKeyDown(e, 'clin.nrs2002.diseaseScore', res.diseaseScore)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors min-h-[44px] grid gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 ${
                        selected
                          ? 'border-brand bg-brand-soft'
                          : 'border-line bg-surface hover:border-brand/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs sm:text-sm font-semibold ${selected ? 'text-brand-dark' : 'text-ink'}`}>
                          {opt.title}
                        </span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />}
                      </div>
                      <p className={`text-xs leading-relaxed ${selected ? 'text-ink' : 'text-muted'}`}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* C. Ajuste automático por edad ≥ 70 años */}
          <div className="p-4 rounded-xl border border-line bg-sunken flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="min-w-0 flex-1 leading-relaxed">
              <span className="font-semibold text-ink">C. Ajuste por edad (≥ 70 años):</span>{' '}
              <span className="text-muted">
                {hasAge
                  ? `Edad del paciente: ${ageNum} años (${res.ageAdjustment === 1 ? 'suma +1 punto automático' : 'no suma punto adicional'}).`
                  : 'Ingrese la edad en «Paciente» para aplicar automáticamente +1 punto si es ≥ 70 años.'}
              </span>
            </div>
            <span className={`pill num tabular-nums shrink-0 ${res.ageAdjustment === 1 ? 'warn' : 'na'}`}>
              +{res.ageAdjustment} pt
            </span>
          </div>
        </div>
      )}

      {/* RESULTADO FINAL Y CONDUCTA CLÍNICA */}
      <div className="p-4 rounded-xl border border-line bg-sunken grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="eyebrow">Resultado NRS-2002</span>
            {res.totalScore != null && (
              <span className="num tabular-nums text-xl font-bold text-ink">
                {res.totalScore} <span className="text-xs font-normal text-muted">/ 7 pts</span>
              </span>
            )}
            <span className={'pill ' + res.level}>{res.label}</span>
          </div>
          {res.requiresFinalScreening && (
            <div className="text-xs text-muted num tabular-nums">
              Nutricional ({res.nutritionalScore}) + Enfermedad ({res.diseaseScore}) + Edad ({res.ageAdjustment})
            </div>
          )}
        </div>
        <p className="text-xs sm:text-sm text-ink leading-relaxed">{res.action}</p>
        <FxLine id="nrs2002" />
      </div>
    </section>
  );
}
