import React, { useState, useMemo } from 'react';
import {
  ShieldAlert, BookOpen, CheckCircle2, XCircle, Info, Sparkles, ChevronDown, ChevronUp, Stethoscope
} from 'lucide-react';
import { RISS_DIETS, evaluateRissDietRecommendation } from '../data/rissDatabase.js';
import { FxBtn } from './FormulaTrace.jsx';

export default function RissDietCard({ p, c, set, upd }) {
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [selectedDietForDetail, setSelectedDietForDetail] = useState(null);

  // Evaluación automática con base en los datos clínicos del paciente
  const autoRec = useMemo(() => {
    return evaluateRissDietRecommendation(p, c);
  }, [p.gen, p.antro, p.bio, p.clin, c.imc, c.egfr, c.tamizaje, c.isAdulto, c.isPediatrico, c.isEmbarazada]);

  const currentRiss = p.plan?.riss || {
    primaryDiet: autoRec.primaryDiet.id,
    secondaryDiets: autoRec.secondaryDiets.map(d => d.id),
    justificacion: [autoRec.primaryDiet.reason, ...autoRec.secondaryDiets.map(d => d.reason)].join(' ')
  };

  const primaryDietObj = RISS_DIETS.find(d => d.id === (currentRiss.primaryDiet || 'normal')) || RISS_DIETS[0];
  const secondaryDietObjs = (currentRiss.secondaryDiets || []).map(id => RISS_DIETS.find(d => d.id === id)).filter(Boolean);

  const allActiveDiets = [primaryDietObj, ...secondaryDietObjs];

  // Acción para aplicar la recomendación sugerida por el motor RISS
  const handleApplyAutoRecommendation = () => {
    const newRiss = {
      primaryDiet: autoRec.primaryDiet.id,
      secondaryDiets: autoRec.secondaryDiets.map(d => d.id),
      justificacion: [autoRec.primaryDiet.reason, ...autoRec.secondaryDiets.map(d => d.reason)].join(' ')
    };
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        riss: newRiss
      }
    }));
  };

  const handleSetPrimary = (dietId) => {
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        riss: {
          ...(x.plan.riss || {}),
          primaryDiet: dietId
        }
      }
    }));
  };

  const handleToggleSecondary = (dietId) => {
    const cur = currentRiss.secondaryDiets || [];
    const updated = cur.includes(dietId)
      ? cur.filter(id => id !== dietId)
      : [...cur, dietId];
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        riss: {
          ...(x.plan.riss || {}),
          secondaryDiets: updated
        }
      }
    }));
  };

  const handleJustificationChange = (e) => {
    const val = e.target.value;
    upd(x => ({
      ...x,
      plan: {
        ...x.plan,
        riss: {
          ...(x.plan.riss || {}),
          justificacion: val
        }
      }
    }));
  };

  // Dietas clasificadas por categorías para el selector
  const consistencyDiets = RISS_DIETS.filter(d => d.category === 'General' || d.category === 'Consistencia');
  const modDiets = RISS_DIETS.filter(d => d.category !== 'General' && d.category !== 'Consistencia');

  return (
    <section className="card p-5 sm:p-6 relative overflow-hidden bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5 pb-4 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand-dark flex items-center justify-center shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="eyebrow text-brand">MINSAL · RIISS 2014</span>
              <span className="pill ok">Protocolo Clínico</span>
              <FxBtn id="riss_energy" variant="chip" label="Tabla y proceso" />
            </div>
            <h3 className="h3 mb-0 text-ink">Diagnóstico y Prescripción de Dieta según RISS</h3>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-sm btn-secondary text-xs min-h-[44px] sm:min-h-[42px]"
            onClick={() => {
              setSelectedDietForDetail(primaryDietObj);
              setShowRulesModal(true);
            }}
          >
            <BookOpen className="w-4 h-4" /> Reglas RISS
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary text-xs min-h-[44px] sm:min-h-[42px]"
            onClick={handleApplyAutoRecommendation}
            title="Aplica la clasificación recomendada según laboratorios y patologías"
          >
            <Sparkles className="w-3.5 h-3.5" /> Aplicar sugerencia RISS
          </button>
        </div>
      </div>

      {/* Resumen de Prescripción Activa */}
      <div className="p-4 bg-sunken border border-line rounded-xl mb-5">
        <div className="eyebrow mb-2 text-brand">
          Prescripción Hospitalaria / Clínica Activa
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="pill ok font-semibold">
            {primaryDietObj.name}
          </span>
          {secondaryDietObjs.map(d => (
            <span key={d.id} className="pill na">
              + {d.name}
            </span>
          ))}
        </div>
      </div>

      {/* Selectores de Dieta RISS */}
      <div className="grid gap-5 lg:grid-cols-2 mb-5">
        <div>
          <label className="lbl font-semibold text-ink mb-2">
            1. Consistencia Base (RISS)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {consistencyDiets.map(d => {
              const active = currentRiss.primaryDiet === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`text-left p-2.5 min-h-[44px] sm:min-h-[42px] rounded-xl border text-xs transition-colors ${
                    active
                      ? 'bg-brand text-brand-ink border-brand font-semibold shadow-sm'
                      : 'bg-surface hover:bg-sunken border-line text-ink'
                  }`}
                  onClick={() => handleSetPrimary(d.id)}
                >
                  <div className="truncate font-medium">{d.name.replace('Dieta ', '')}</div>
                  <div className={`text-[10px] truncate ${active ? 'text-brand-ink/80' : 'text-muted'}`}>{d.category}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="lbl font-semibold text-ink mb-2">
            2. Modificaciones de Nutrientes, Calorías y Minerales (RISS)
          </label>
          <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto pr-1">
            {modDiets.map(d => {
              const active = (currentRiss.secondaryDiets || []).includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`min-h-[44px] sm:min-h-[42px] px-3.5 py-1.5 rounded-full border text-xs transition-colors inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-brand text-brand-ink border-brand font-semibold shadow-sm'
                      : 'bg-surface hover:bg-sunken border-line text-ink'
                  }`}
                  onClick={() => handleToggleSecondary(d.id)}
                >
                  <span>{d.name.replace('Dieta ', '')}</span>
                  {active && <CheckCircle2 className="w-3.5 h-3.5 text-brand-ink shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Justificación Clínica según RISS */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <label htmlFor="riss-justificacion" className="lbl font-semibold text-ink mb-0">
            3. Justificación Clínica y Criterios RISS
          </label>
          <span className="text-xs text-muted">Basada en parámetros de laboratorio y comorbilidades</span>
        </div>
        <textarea
          id="riss-justificacion"
          rows={3}
          className="inp w-full text-xs leading-relaxed"
          placeholder="Justificación basada en patología, comorbilidades, laboratorios (eGFR, glucosa, perfil lipídico) y requerimientos..."
          value={currentRiss.justificacion || ''}
          onChange={handleJustificationChange}
        />
      </div>

      {/* Ficha Resumen de Alimentos Permitidos y Restringidos de la Dieta Actual */}
      <div className="mt-5 pt-5 border-t border-line">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <Info className="w-4 h-4 text-brand" /> Resumen de Reglas Alimentarias de la Dieta Prescrita
          </div>
          <span className="text-xs text-muted">Aplica a los 5 tiempos de comida</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div className="p-4 bg-sunken border border-line rounded-xl space-y-2.5">
            <div>
              <span className="pill ok">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Alimentos Permitidos y Prioritarios
              </span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-ink">
              {allActiveDiets.flatMap(d => d.allowed).slice(0, 4).map((item, idx) => (
                <li key={idx} className="leading-snug">{item}</li>
              ))}
            </ul>
          </div>

          <div className="p-4 bg-sunken border border-line rounded-xl space-y-2.5">
            <div>
              <span className="pill crit">
                <XCircle className="w-3.5 h-3.5 shrink-0" /> Restricciones y No Permitidos
              </span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-ink">
              {allActiveDiets.flatMap(d => d.forbidden).slice(0, 4).map((item, idx) => (
                <li key={idx} className="leading-snug">{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Modal / Visor Completo de Lineamientos RISS */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-line">
            <div className="p-5 border-b border-line flex items-center justify-between bg-sunken rounded-t-2xl">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-brand" />
                <h3 className="h3 mb-0 text-ink">Manual de Prescripción de Dietas Hospitalarias RIISS</h3>
              </div>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] sm:min-h-[42px] min-w-[42px] px-2"
                onClick={() => setShowRulesModal(false)}
                aria-label="Cerrar manual"
              >
                ✕
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              <div className="flex flex-wrap gap-2 pb-4 border-b border-line">
                {allActiveDiets.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    className={`min-h-[44px] sm:min-h-[42px] px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      selectedDietForDetail?.id === d.id ? 'bg-brand text-brand-ink border-brand shadow-sm font-semibold' : 'bg-sunken border-line text-ink hover:border-brand'
                    }`}
                    onClick={() => setSelectedDietForDetail(d)}
                  >
                    {d.name}
                  </button>
                ))}
              </div>

              {selectedDietForDetail && (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-display text-lg font-bold text-brand mb-1">{selectedDietForDetail.name}</h4>
                    <p className="text-sm text-ink">{selectedDietForDetail.description}</p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 text-xs">
                    <div className="p-3.5 bg-sunken rounded-xl border border-line">
                      <strong className="text-ink block mb-1">Aporte Energético</strong>
                      <span className="text-muted num tabular-nums">{selectedDietForDetail.energy}</span>
                    </div>
                    <div className="p-3.5 bg-sunken rounded-xl border border-line">
                      <strong className="text-ink block mb-1">Distribución de Macronutrientes</strong>
                      <span className="text-muted num tabular-nums">
                        CHO: {selectedDietForDetail.macros.cho} | Prot: {selectedDietForDetail.macros.p} | Grasa: {selectedDietForDetail.macros.l}
                      </span>
                    </div>
                  </div>

                  <div>
                    <strong className="eyebrow block mb-1.5">
                      Indicaciones Clínicas
                    </strong>
                    <ul className="list-disc pl-5 text-xs text-ink space-y-1">
                      {selectedDietForDetail.indications.map((ind, i) => (
                        <li key={i}>{ind}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 text-xs">
                    <div className="p-4 bg-sunken border border-line rounded-xl space-y-2">
                      <span className="pill ok">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Alimentos Permitidos
                      </span>
                      <ul className="list-disc pl-4 space-y-1.5 text-ink">
                        {selectedDietForDetail.allowed.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-4 bg-sunken border border-line rounded-xl space-y-2">
                      <span className="pill crit">
                        <XCircle className="w-3.5 h-3.5 shrink-0" /> Alimentos No Permitidos
                      </span>
                      <ul className="list-disc pl-4 space-y-1.5 text-ink">
                        {selectedDietForDetail.forbidden.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-line bg-sunken flex justify-end rounded-b-2xl">
              <button
                type="button"
                className="btn btn-primary btn-sm min-h-[44px] sm:min-h-[42px]"
                onClick={() => setShowRulesModal(false)}
              >
                Cerrar Guía
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
