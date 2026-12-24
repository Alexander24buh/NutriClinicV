import React, { useState } from 'react';
import { AlertTriangle, RotateCcw, Sparkles, Stethoscope } from 'lucide-react';
import { suggestGlimFromPatientData } from '../utils/clinicalCalculations.js';
import { FxBtn, FxLine } from './FormulaTrace.jsx';

export default function GlimCard({ p, c, set }) {
  const [confirmReset, setConfirmReset] = useState(false);
  const glimState = p.clin?.glim || {};
  const res = c.glim || {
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
    action: ''
  };

  const ageNum = p.gen?.edad !== '' && p.gen?.edad != null ? parseFloat(String(p.gen.edad).replace(',', '.')) : null;
  const hasAge = ageNum != null && Number.isFinite(ageNum);
  const isOlderAdult = hasAge && ageNum >= 70;
  const pcrVal = p.bio?.pcr !== '' && p.bio?.pcr != null ? parseFloat(String(p.bio.pcr).replace(',', '.')) : null;

  const suggestions = suggestGlimFromPatientData({
    imc: c.imc,
    imcSeco: c.imcSeco,
    ageYears: hasAge ? ageNum : null,
    weightLossPct: c.cambio,
    periodKey: p.antro?.periodo || '3m',
    muscleLoss: p.clin?.musculo || '',
    intake: p.dieta?.ingesta || '',
    pcr: pcrVal != null && Number.isFinite(pcrVal) ? pcrVal : null,
    pat: p.clin?.pat || {},
    sint: p.clin?.sint || {}
  });

  const canAutoFill =
    suggestions.weightLoss !== null ||
    suggestions.lowBmi !== null ||
    suggestions.reducedMuscle !== null ||
    suggestions.reducedIntake !== null ||
    suggestions.inflammation !== null;

  // Regla de seguridad clínica: solo autocompletar criterios con dato objetivo; preservar null cuando falta información
  const handleAutoFill = () => {
    set('clin.glim', {
      weightLoss: suggestions.weightLoss !== null ? suggestions.weightLoss : (glimState.weightLoss ?? null),
      lowBmi: suggestions.lowBmi !== null ? suggestions.lowBmi : (glimState.lowBmi ?? null),
      reducedMuscle: suggestions.reducedMuscle !== null ? suggestions.reducedMuscle : (glimState.reducedMuscle ?? null),
      reducedIntake: suggestions.reducedIntake !== null ? suggestions.reducedIntake : (glimState.reducedIntake ?? null),
      inflammation: suggestions.inflammation !== null ? suggestions.inflammation : (glimState.inflammation ?? null)
    });
  };

  const handleReset = () => {
    set('clin.glim', {
      weightLoss: null,
      lowBmi: null,
      reducedMuscle: null,
      reducedIntake: null,
      inflammation: null
    });
  };

  const setField = (k, val) => set('clin.glim.' + k, val);

  const PHENOTYPIC_ITEMS = [
    {
      k: 'weightLoss',
      title: '1. Pérdida de peso no intencionada',
      desc: 'Moderada (Est. 1): 5–10 % en ≤ 6 meses o 10–20 % en > 6 meses. Severa (Est. 2): > 10 % en ≤ 6 meses o > 20 % en > 6 meses.',
      hint: c.cambio != null
        ? (c.cambio > 0 ? `Registrado: ${c.cambio.toFixed(1)} % en ${c.per?.l?.toLowerCase() || 'periodo'}` : 'Sin pérdida ponderal registrada')
        : null
    },
    {
      k: 'lowBmi',
      title: '2. Índice de Masa Corporal (IMC) bajo',
      desc: isOlderAdult
        ? 'Corte adulto ≥ 70 años — Moderado (Est. 1): 20.0–21.9 kg/m² (< 22.0). Severo (Est. 2): < 20.0 kg/m².'
        : 'Corte adulto < 70 años — Moderado (Est. 1): 18.5–19.9 kg/m² (< 20.0). Severo (Est. 2): < 18.5 kg/m².',
      hint: c.imcSeco != null
        ? `IMC peso seco: ${c.imcSeco.toFixed(1)} kg/m²${c.imc != null ? ` (IMC real: ${c.imc.toFixed(1)})` : ''}${hasAge ? ` · ${ageNum} años` : ''}`
        : c.imc != null
          ? `IMC actual: ${c.imc.toFixed(1)} kg/m²${hasAge ? ` (${ageNum} años)` : ' (indique edad para corte exacto)'}`
          : null
    },
    {
      k: 'reducedMuscle',
      title: '3. Reducción de la masa muscular',
      desc: 'Evaluada por método validado (BIA, DXA, TC, RM) o antropometría/exploración física (CMB, AMBc Heymsfield, pantorrilla).',
      hint: p.clin?.musculo
        ? `Exploración física: masa muscular ${p.clin.musculo}${c.ambc != null ? ` · AMBc ${c.ambc.toFixed(1)} cm²` : ''}`
        : (c.ambc != null ? `AMBc (Heymsfield): ${c.ambc.toFixed(1)} cm²` : null)
    }
  ];

  const ETIOLOGIC_ITEMS = [
    {
      k: 'reducedIntake',
      title: '1. Reducción de la ingesta o asimilación',
      desc: 'Ingesta ≤ 50 % de requerimientos por > 1 semana, cualquier reducción > 2 semanas, o condición GI crónica que afecte absorción/asimilación.',
      hint: p.dieta?.ingesta
        ? `Ingesta registrada: ${p.dieta.ingesta === '<50' ? '< 50 %' : p.dieta.ingesta === '50-75' ? '50–75 %' : '> 75 %'} de lo requerido`
        : null
    },
    {
      k: 'inflammation',
      title: '2. Carga de enfermedad / Inflamación',
      desc: 'Enfermedad o lesión aguda grave (trauma, sepsis, quemaduras, cirugía mayor) o enfermedad crónica inflamatoria (cáncer, EPOC, ICC, ERC, cirrosis, PCR elevada).',
      hint: pcrVal != null && Number.isFinite(pcrVal)
        ? `PCR registrada: ${pcrVal} mg/L${pcrVal > 5 ? ' (elevada)' : ' (normal)'}`
        : null
    }
  ];

  const PHENO_CHOICES = [
    { v: 'none', label: 'Ausente', activeCls: 'btn-primary' },
    { v: 'moderate', label: 'Moderado (Est. 1)', activeCls: 'bg-warn-soft border-warn text-warn font-semibold' },
    { v: 'severe', label: 'Severo (Est. 2)', activeCls: 'bg-crit-soft border-crit text-crit font-semibold' }
  ];

  return (
    <section className="card p-5 sm:p-6">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Stethoscope className="w-4 h-4 text-brand shrink-0" />
            <h3 className="h3 mb-0">Diagnóstico de Desnutrición GLIM (2019)</h3>
            <span className={'pill ' + res.level} role="status">{res.label}</span>
            <FxBtn id="glim" variant="chip" label="Reglas y origen" />
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Global Leadership Initiative on Malnutrition (Cederholm et al.) — requiere ≥ 1 criterio fenotípico y ≥ 1 criterio etiológico; la gravedad se determina por los criterios fenotípicos (cortes IMC no asiáticos).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canAutoFill && (
            <button
              type="button"
              className="btn btn-sm btn-secondary text-xs min-h-[44px] sm:min-h-[42px]"
              onClick={handleAutoFill}
              title="Sugerir criterios GLIM desde IMC, pérdida de peso, masa muscular, ingesta y PCR sin asumir respuestas faltantes"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
              <span>Autocompletar</span>
            </button>
          )}
          {res.totalAnswered > 0 && !confirmReset && (
            <button
              type="button"
              className="btn btn-sm btn-danger text-xs min-h-[44px] sm:min-h-[42px]"
              onClick={() => setConfirmReset(true)}
              aria-label="Reiniciar criterios GLIM"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Limpiar</span>
            </button>
          )}
          {res.totalAnswered > 0 && confirmReset && (
            <div className="flex items-center gap-2" role="group" aria-label="Confirmar reinicio GLIM">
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

      {/* Vínculo con Paso 1 (Cribado NRS-2002 / MNA) */}
      {(c.nrs2002?.completed || c.mna?.completed) && (
        <div className="mb-5 space-y-2.5">
          {c.nrs2002?.completed && (
            <div className="p-3 rounded-xl border border-line bg-sunken flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed">
              <span className="text-muted">
                <strong className="text-ink">Paso 1 (Cribado NRS-2002):</strong>{' '}
                {c.nrs2002.isAtRisk
                  ? 'Riesgo nutricional detectado — procede evaluación diagnóstica GLIM.'
                  : 'Sin riesgo en cribado inicial — evaluación GLIM opcional según criterio clínico.'}
              </span>
              <span className={'pill shrink-0 ' + c.nrs2002.level}>{c.nrs2002.label}</span>
            </div>
          )}
          {c.mna?.completed && (
            <div className="p-3 rounded-xl border border-line bg-sunken flex flex-wrap items-center justify-between gap-2 text-xs leading-relaxed">
              <span className="text-muted">
                <strong className="text-ink">Paso 1 (Cribado MNA Adulto Mayor):</strong>{' '}
                {c.mna.isAtRisk || c.mna.isMalnourished
                  ? 'Riesgo o malnutrición detectada en MNA — procede confirmación diagnóstica GLIM.'
                  : 'Estado nutricional normal en MNA — evaluación GLIM opcional según criterio clínico.'}
              </span>
              <span className={'pill shrink-0 ' + c.mna.level}>{c.mna.label}</span>
            </div>
          )}
        </div>
      )}

      {/* Aviso poblacional en píldora */}
      {(c.isPediatrico || c.isEmbarazada) && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="pill warn">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Validado para adultos (≥ 18 años)
          </span>
          <span className="text-xs text-muted">
            En {c.isEmbarazada && c.isPediatrico ? 'gestación adolescente' : c.isEmbarazada ? 'gestación' : 'pediatría'}, el diagnóstico nutricional debe basarse en las curvas {c.isEmbarazada ? 'Atalah (MINSAL)' : 'OMS 2006/2007'}.
          </span>
        </div>
      )}

      {/* Dos columnas en escritorio amplio (>= xl): Fenotípicos | Etiológicos */}
      <div className="grid gap-5 xl:grid-cols-2 items-start mb-5">
        {/* COLUMNA 1: CRITERIOS FENOTÍPICOS */}
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
            <span className="eyebrow text-brand">Criterios Fenotípicos (≥ 1)</span>
            <span className={`pill num tabular-nums ${res.phenotypicCount > 0 ? 'warn' : 'na'}`}>
              {res.phenotypicCount} / 3 positivos
            </span>
          </div>

          {PHENOTYPIC_ITEMS.map(item => {
            const val = glimState[item.k] ?? null;
            return (
              <div
                key={item.k}
                className="p-4 rounded-xl border border-line bg-sunken grid gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-ink leading-snug">{item.title}</div>
                  <p className="text-xs text-muted leading-relaxed mt-0.5">{item.desc}</p>
                  {item.hint && <div className="text-xs font-medium text-brand mt-1 num tabular-nums">{item.hint}</div>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="group" aria-label={item.title}>
                  {PHENO_CHOICES.map(ch => {
                    const active = val === ch.v;
                    return (
                      <button
                        key={ch.v}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setField(item.k, active ? null : ch.v)}
                        className={`btn btn-sm text-xs min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                          active ? ch.activeCls : ''
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* COLUMNA 2: CRITERIOS ETIOLÓGICOS */}
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
            <span className="eyebrow text-brand">Criterios Etiológicos (≥ 1)</span>
            <span className={`pill num tabular-nums ${res.etiologicCount > 0 ? 'warn' : 'na'}`}>
              {res.etiologicCount} / 2 positivos
            </span>
          </div>

          {ETIOLOGIC_ITEMS.map(item => {
            const val = glimState[item.k] ?? null;
            return (
              <div
                key={item.k}
                className="p-4 rounded-xl border border-line bg-sunken grid gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-ink leading-snug">{item.title}</div>
                  <p className="text-xs text-muted leading-relaxed mt-0.5">{item.desc}</p>
                  {item.hint && <div className="text-xs font-medium text-brand mt-1 num tabular-nums">{item.hint}</div>}
                </div>

                <div className="grid grid-cols-2 gap-2" role="group" aria-label={item.title}>
                  <button
                    type="button"
                    aria-pressed={val === true}
                    onClick={() => setField(item.k, val === true ? null : true)}
                    className={`btn btn-sm text-xs min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      val === true ? 'bg-warn-soft border-warn-border text-warn font-semibold' : ''
                    }`}
                  >
                    Presente (Sí)
                  </button>
                  <button
                    type="button"
                    aria-pressed={val === false}
                    onClick={() => setField(item.k, val === false ? null : false)}
                    className={`btn btn-sm text-xs min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      val === false ? 'btn-primary' : ''
                    }`}
                  >
                    Ausente (No)
                  </button>
                </div>
              </div>
            );
          })}

          {/* Regla de estadificación GLIM */}
          <div className="p-4 rounded-xl border border-line bg-surface text-xs text-muted leading-relaxed">
            <strong className="text-ink">Regla de estadificación GLIM:</strong> Basta cumplir <strong>≥ 1 criterio fenotípico</strong> y <strong>≥ 1 criterio etiológico</strong> para diagnosticar desnutrición. Un solo criterio fenotípico en rango severo clasifica el caso como <strong>Estadio 2 (Desnutrición severa)</strong>.
          </div>
        </div>
      </div>

      {/* RESULTADO FINAL GLIM */}
      <div className="p-4 rounded-xl border border-line bg-sunken grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">Resultado GLIM</span>
            <span className={'pill ' + res.level}>{res.label}</span>
          </div>
          <span className="text-xs text-muted num tabular-nums">
            Fenotípicos: {res.phenotypicCount}/3 · Etiológicos: {res.etiologicCount}/2
          </span>
        </div>

        {(res.positivePhenoLabels.length > 0 || res.positiveEtioLabels.length > 0) && (
          <div className="text-xs text-muted leading-relaxed">
            {res.positivePhenoLabels.length > 0 && (
              <div><strong className="text-ink">Fenotípicos:</strong> {res.positivePhenoLabels.join('; ')}.</div>
            )}
            {res.positiveEtioLabels.length > 0 && (
              <div><strong className="text-ink">Etiológicos:</strong> {res.positiveEtioLabels.join('; ')}.</div>
            )}
          </div>
        )}

        <p className="text-xs sm:text-sm text-ink leading-relaxed">{res.action}</p>
        <FxLine id="glim" />
      </div>
    </section>
  );
}
