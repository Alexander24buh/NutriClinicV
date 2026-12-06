import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  BookOpen,
  CheckCircle2,
  Plus,
  Copy,
  Trash2,
  ChevronDown,
  ChevronUp,
  Search,
  Filter,
  AlertCircle
} from 'lucide-react';
import {
  RECOMMENDATION_SETS,
  detectPatientRecommendations,
  buildRecommendationsText
} from '../data/patientRecommendations.js';

export default function PatientRecommendationsSection({ p, c, set, upd }) {
  const [selectedCatId, setSelectedCatId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedSetId, setExpandedSetId] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState(false);

  // Detección automática según patologías, laboratorio y ciclo vital
  const detectedSets = useMemo(() => {
    return detectPatientRecommendations(p, c);
  }, [p.gen, p.clin, p.bio, c.imc, c.egfr, c.isEmbarazada, c.isPediatrico, c.isAdulto]);

  const currentRecsText = p.plan?.recs || '';

  // Filtrado de conjuntos de recomendaciones para exploración
  const filteredSets = useMemo(() => {
    return RECOMMENDATION_SETS.filter(set => {
      const matchesSearch = !searchTerm ||
        set.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        set.items.some(it => it.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCat = !selectedCatId || set.id === selectedCatId;
      return matchesSearch && matchesCat;
    });
  }, [searchTerm, selectedCatId]);

  // Aplicar todas las recomendaciones sugeridas al plan
  const handleApplyDetected = (mode = 'append') => {
    if (!detectedSets.length) return;
    const newText = buildRecommendationsText(detectedSets);
    if (mode === 'replace') {
      set('plan.recs', newText);
    } else {
      const existing = (currentRecsText || '').trim();
      const combined = existing ? `${existing}\n\n${newText}` : newText;
      set('plan.recs', combined);
    }
  };

  // Agregar una recomendación individual
  const handleAddSingleItem = (itemText) => {
    const existing = (currentRecsText || '').trim();
    if (existing.includes(itemText)) return;
    const formatted = itemText.startsWith('•') ? itemText : `• ${itemText}`;
    set('plan.recs', existing ? `${existing}\n${formatted}` : formatted);
  };

  // Agregar un conjunto completo
  const handleAddEntireSet = (setObj) => {
    const existing = (currentRecsText || '').trim();
    const setHeader = `--- ${setObj.title.toUpperCase()} ---`;
    const linesToAdd = [setHeader, ...setObj.items.map(it => `• ${it}`)];
    const textToAdd = linesToAdd.join('\n');
    set('plan.recs', existing ? `${existing}\n\n${textToAdd}` : textToAdd);
  };

  // Copiar al portapapeles
  const handleCopy = () => {
    if (!currentRecsText) return;
    navigator.clipboard.writeText(currentRecsText);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5 pb-4 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="eyebrow text-brand">Guías clínicas y educación nutricional</span>
            <h3 className="h3 mb-0">Recomendaciones Específicas por Paciente</h3>
          </div>
        </div>

        {/* Acciones de texto */}
        <div className="flex items-center gap-2">
          {currentRecsText && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="btn btn-sm min-h-[42px]"
                title="Copiar recomendaciones"
              >
                <Copy className="w-4 h-4" />
                <span>{copyFeedback ? '¡Copiado!' : 'Copiar'}</span>
              </button>
              <button
                type="button"
                onClick={() => set('plan.recs', '')}
                className="btn btn-sm btn-danger min-h-[42px] min-w-[42px] px-2.5"
                title="Limpiar recomendaciones"
                aria-label="Limpiar recomendaciones"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Detección automática según perfil del paciente */}
      <div className="mb-5 p-4 sm:p-5 rounded-xl border border-line bg-sunken space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand shrink-0" />
            <h4 className="font-semibold text-sm text-ink">
              Guías sugeridas según perfil clínico y diagnóstico
            </h4>
          </div>
          {detectedSets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleApplyDetected('append')}
                className="btn btn-sm btn-primary min-h-[42px]"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar sugeridas</span>
              </button>
              <button
                type="button"
                onClick={() => handleApplyDetected('replace')}
                className="btn btn-sm min-h-[42px]"
                title="Reemplaza el texto actual por las guías sugeridas"
              >
                Reemplazar todo
              </button>
            </div>
          )}
        </div>

        {detectedSets.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {detectedSets.map(s => (
              <span key={s.id} className="pill ok">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <strong>{s.shortTitle}</strong>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted">
            No se detectaron condiciones patológicas específicas que requieran restricción estricta. Puedes seleccionar guías del catálogo inferior o redactar recomendaciones abiertas.
          </p>
        )}
      </div>

      {/* Área de texto editable */}
      <div className="mb-6">
        <label className="lbl mb-2">
          Recomendaciones prescritas en el plan del paciente (editables)
        </label>
        <textarea
          value={currentRecsText}
          onChange={e => set('plan.recs', e.target.value)}
          rows={6}
          className="inp w-full text-sm leading-relaxed"
          placeholder="Escribe o agrega recomendaciones desde las guías sugeridas o el catálogo..."
        />
        <div className="flex flex-wrap justify-between items-center gap-2 text-xs text-muted mt-1.5 px-1">
          <span className="num tabular-nums">{currentRecsText.split('\n').filter(Boolean).length} ítems registrados</span>
          <span>Se sincroniza automáticamente con la nota Word (.docx) y el reporte PDF</span>
        </div>
      </div>

      {/* Explorador de guías clínicas */}
      <div className="border border-line rounded-2xl overflow-hidden bg-sunken p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-muted shrink-0" />
            <span className="eyebrow text-ink">
              Catálogo de Recomendaciones Clínicas (17 Patologías)
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Buscar (ej. potasio, sal...)"
                className="inp text-xs pl-9 min-h-[42px]"
              />
            </div>
            <select
              value={selectedCatId}
              onChange={e => setSelectedCatId(e.target.value)}
              className="inp text-xs min-h-[42px] sm:w-52"
            >
              <option value="">Todas las patologías</option>
              {RECOMMENDATION_SETS.map(s => (
                <option key={s.id} value={s.id}>{s.shortTitle}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Listado de conjuntos de guías con acordeón */}
        <div className="grid gap-3 max-h-96 overflow-y-auto pr-1">
          {filteredSets.map(setObj => {
            const isExpanded = expandedSetId === setObj.id;
            const isDetected = detectedSets.some(d => d.id === setObj.id);

            return (
              <div
                key={setObj.id}
                className={`border rounded-xl transition-colors overflow-hidden bg-surface ${
                  isDetected ? 'border-brand/50 shadow-sm' : 'border-line'
                }`}
              >
                <div
                  className="p-3.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-sunken transition-colors"
                  onClick={() => setExpandedSetId(isExpanded ? null : setObj.id)}
                >
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <span className="pill na">{setObj.badge}</span>
                    <span className="font-semibold text-sm text-ink truncate">
                      {setObj.title}
                    </span>
                    {isDetected && (
                      <span className="pill ok">Sugerida</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddEntireSet(setObj);
                      }}
                      className="btn btn-sm btn-secondary text-xs min-h-[42px]"
                      title="Agregar todas las recomendaciones de este grupo"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Agregar grupo</span>
                    </button>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-muted" /> : <ChevronDown className="w-4 h-4 text-muted" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-4 pt-3 border-t border-line bg-sunken/50">
                    <p className="text-xs text-muted mb-3">
                      {setObj.description}
                    </p>
                    <div className="space-y-2">
                      {setObj.items.map((item, idx) => {
                        const isAlreadyAdded = currentRecsText.includes(item);
                        return (
                          <div
                            key={idx}
                            className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-surface border border-line text-xs"
                          >
                            <span className="text-ink leading-relaxed flex-1">
                              • {item}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddSingleItem(item)}
                              disabled={isAlreadyAdded}
                              className={`btn btn-sm shrink-0 min-h-[42px] text-xs ${
                                isAlreadyAdded ? 'btn-secondary' : ''
                              }`}
                            >
                              {isAlreadyAdded ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-ok" />
                                  <span>Agregada</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Agregar</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
