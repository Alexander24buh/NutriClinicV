import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Activity,
  RotateCcw,
  CheckCircle2,
  Droplets,
  Info
} from 'lucide-react';
import { FxBtn } from './FormulaTrace.jsx';

const normalizeSearch = (str) =>
  String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export default function HemogramaSection({
  hemograma,
  patientId,
  onChange,
  onClear,
  onlyAltered = false,
  onlyUnverified = false,
  searchQuery = '',
  unverifiedHb = null,
  onConfirmHb = null,
  Pill
}) {
  const [manualOpen, setManualOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Cerrar acordeón de Fórmula Manual y cancelar confirmación pendiente al cambiar de paciente
  useEffect(() => {
    setManualOpen(false);
    setConfirmClear(false);
  }, [patientId]);

  useEffect(() => {
    if (!hemograma?.hasAnyData && confirmClear) {
      setConfirmClear(false);
    }
  }, [hemograma?.hasAnyData, confirmClear]);

  const normQuery = normalizeSearch(searchQuery.trim());
  const matchesWholeModule = Boolean(normQuery && normalizeSearch('hemograma biometria hematica').includes(normQuery));

  const visibleSections = useMemo(() => {
    if (!hemograma || !Array.isArray(hemograma.bySection)) return [];
    return hemograma.bySection
      .map(sec => {
        const filteredItems = sec.items.filter(item => {
          if (onlyUnverified) {
            return item.k === 'hemoglobina' && Boolean(unverifiedHb);
          }
          if (onlyAltered) {
            return item.v !== null && item.flag && item.flag.level !== 'ok';
          }
          if (normQuery && !matchesWholeModule) {
            return (
              normalizeSearch(item.n).includes(normQuery) ||
              normalizeSearch(item.s).includes(normQuery) ||
              normalizeSearch(sec.label).includes(normQuery)
            );
          }
          return true;
        });
        return {
          ...sec,
          visibleItems: filteredItems
        };
      })
      .filter(sec => sec.visibleItems.length > 0);
  }, [hemograma, onlyAltered, onlyUnverified, unverifiedHb, normQuery, matchesWholeModule]);

  // Lista ordenada de claves visibles para saltar ágilmente con la tecla Enter (vaciado rápido hospitalario)
  const orderedVisibleKeys = useMemo(() => {
    const keys = [];
    visibleSections.forEach(sec => {
      const isExpanded = !sec.collapsible || manualOpen || (Boolean(normQuery) && !matchesWholeModule);
      if (!isExpanded) return;
      sec.visibleItems.forEach(it => keys.push(it.k));
    });
    return keys;
  }, [visibleSections, manualOpen, normQuery, matchesWholeModule]);

  const focusNextInput = (currentKey, prefix) => {
    const idx = orderedVisibleKeys.indexOf(currentKey);
    if (idx === -1 || idx + 1 >= orderedVisibleKeys.length) return;
    const nextKey = orderedVisibleKeys[idx + 1];
    const nextEl = document.getElementById(prefix + nextKey);
    if (nextEl) {
      nextEl.focus();
      if (typeof nextEl.select === 'function') nextEl.select();
    }
  };

  const handleConfirmClear = () => {
    setConfirmClear(false);
    onClear();
  };

  const handleInputKeyDown = (e, key, prefix) => {
    if (['-', '+', 'e', 'E'].includes(e.key)) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      focusNextInput(key, prefix);
    }
  };

  const renderVerifyHbBadge = (item) => {
    if (item.k !== 'hemoglobina' || !unverifiedHb || !onConfirmHb) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 mt-1.5">
        <button
          type="button"
          onClick={onConfirmHb}
          className="min-h-[44px] sm:min-h-[42px] px-3 py-1.5 rounded-full border border-warn-border bg-warn-soft text-warn text-xs font-semibold hover:brightness-95 transition inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          title="Valor autocompletado por escáner. Haga clic para confirmar tras verificar contra el informe."
          aria-label="Confirmar valor escaneado de Hemoglobina"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Verificar</span>
        </button>
        {unverifiedHb.unidadConvertida && unverifiedHb.unidadOriginal && (
          <span className="text-[11px] text-warn font-medium leading-tight">
            Convertido de {unverifiedHb.unidadOriginal} → g/dL
          </span>
        )}
      </div>
    );
  };

  if (!hemograma) return null;

  const { rtl, anemia, filledCount, alteredCount, items, maleBorderlineHbNote } = hemograma;
  const lastVisibleKey = orderedVisibleKeys[orderedVisibleKeys.length - 1] || null;

  return (
    <section
      id="hemograma-section"
      className="card p-5 sm:p-6 min-w-0"
      aria-labelledby="hemograma-heading"
    >
      {/* Encabezado del módulo */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h3 id="hemograma-heading" className="h3 mb-0 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
              <span>Hemograma (Biometría Hemática)</span>
            </h3>
            <span className="pill na text-[11px]">SIS · MINSAL</span>
            <FxBtn id="hemo_rangos" variant="chip" label="Origen SIS" />
          </div>
          <p className="text-xs text-muted tabular-nums">
            {filledCount > 0
              ? `${filledCount} de ${items.length} parámetros registrados${alteredCount > 0 ? ` · ${alteredCount} fuera de rango` : ' · Todos en rango'}`
              : `${items.length} parámetros en 4 subsecciones · Presione Enter para avanzar rápidamente`}
          </p>
        </div>

        {/* Botón discreto para limpiar hemograma con confirmación inline en 2 pasos */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {confirmClear ? (
            <div
              role="group"
              aria-label="Confirmar limpieza del hemograma"
              className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl border border-crit-border bg-crit-soft/60"
            >
              <span className="text-xs font-medium text-crit px-2 num tabular-nums">
                ¿Limpiar {filledCount} {filledCount === 1 ? 'dato' : 'datos'}?
              </span>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="btn btn-sm btn-danger min-h-[44px] sm:min-h-[42px] text-xs"
              >
                Sí, limpiar
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="btn btn-sm min-h-[44px] sm:min-h-[42px] text-xs"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={!hemograma.hasAnyData}
              className="btn btn-sm min-h-[44px] sm:min-h-[42px] text-xs text-muted hover:text-crit hover:border-crit-border"
              title="Limpiar únicamente los campos del hemograma"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Limpiar hemograma</span>
            </button>
          )}
        </div>
      </div>

      {/* Interpretación clínica nutricional automática (RTL / TLC y Anemia morfológica) */}
      <div className="grid gap-3 md:grid-cols-2 mb-5">
        {/* Recuento Total de Linfocitos (RTL / TLC) */}
        <div className="p-4 rounded-xl bg-sunken border border-line grid gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="eyebrow flex flex-wrap items-center gap-1.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
              <span>Recuento Total de Linfocitos (RTL)</span>
              <FxBtn id="rtl" />
            </span>
            {rtl && Pill && <Pill f={rtl.flag} />}
          </div>
          {rtl ? (
            <>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="num tabular-nums text-xl font-semibold text-ink">
                  {rtl.value.toLocaleString('en-US')}
                </span>
                <span className="text-xs text-muted">{rtl.unit}</span>
                <span className="text-[11px] text-muted num tabular-nums">({rtl.range})</span>
              </div>
              <div className="text-[11px] text-muted leading-snug">
                Fórmula: <span className="font-medium text-ink">{rtl.sourceLabel}</span>
              </div>
              <p className="text-[11px] text-muted leading-snug">
                {rtl.clinicalNote}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted leading-snug">
              Ingrese <strong>Linfocitos #</strong> (o <strong>Glóbulos Blancos</strong> + <strong>Linfocitos %</strong>) para calcular automáticamente el estado inmunológico nutricional.
            </p>
          )}
        </div>

        {/* Clasificación Morfológica Orientativa de Anemia */}
        <div
          className={`p-4 rounded-xl border grid gap-1.5 min-w-0 ${
            anemia
              ? anemia.level === 'crit'
                ? 'bg-crit-soft/60 border-crit-border'
                : 'bg-warn-soft/60 border-warn-border'
              : 'bg-sunken border-line'
          }`}
          role={anemia ? 'status' : undefined}
          aria-live={anemia ? 'polite' : undefined}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="eyebrow flex flex-wrap items-center gap-1.5 min-w-0">
              {anemia ? (
                <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${anemia.level === 'crit' ? 'text-crit' : 'text-warn'}`} aria-hidden="true" />
              ) : (
                <Info className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
              )}
              <span>Clasificación Morfológica de Anemia</span>
              <FxBtn id="anemia" />
            </span>
            {anemia && Pill && (
              <Pill f={{ level: anemia.level, label: anemia.shortLabel, dir: '↓' }} />
            )}
          </div>

          {anemia ? (
            <>
              <div className="text-sm font-semibold text-ink leading-snug">
                {anemia.title}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted num tabular-nums">
                <span>Hb: <strong className="text-ink">{anemia.hb} g/dL</strong></span>
                <span>MCV: <strong className="text-ink">{anemia.mcv != null ? `${anemia.mcv} fL` : '—'}</strong></span>
                <span>MCHC: <strong className="text-ink">{anemia.mchc != null ? `${anemia.mchc} g/dL` : '—'}</strong></span>
              </div>
              {anemia.missingIndices.length > 0 && (
                <div className={`text-xs font-medium ${anemia.level === 'crit' ? 'text-crit' : 'text-warn'}`}>
                  Ingrese {anemia.missingIndices.join(' y ')} para completar la clasificación morfológica.
                </div>
              )}
              <p className="text-[11px] text-muted leading-snug">
                {anemia.nutritionalHint}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted leading-snug">
              Se activa automáticamente cuando <strong>Hemoglobina &lt; 12 g/dL</strong> combinando <strong>MCV</strong> y <strong>MCHC</strong>.
              {maleBorderlineHbNote && (
                <span className="block mt-1.5 text-warn font-medium">{maleBorderlineHbNote}</span>
              )}
            </p>
          )}
        </div>
      </div>

      {/* Subsecciones del Hemograma */}
      {visibleSections.length === 0 ? (
        <div className="p-5 text-center text-xs text-muted border border-dashed border-line rounded-xl">
          {onlyUnverified
            ? 'No hay campos del hemograma pendientes de verificación.'
            : onlyAltered
              ? 'No hay parámetros del hemograma fuera de rango.'
              : 'No hay parámetros del hemograma que coincidan con la búsqueda.'}
        </div>
      ) : (
        <div className="grid gap-5">
          {visibleSections.map(sec => {
            const isCollapsible = Boolean(sec.collapsible);
            const isExpanded = !isCollapsible || manualOpen || (Boolean(normQuery) && !matchesWholeModule);

            return (
              <div
                key={sec.id}
                className="rounded-xl border border-line bg-surface overflow-hidden min-w-0"
              >
                {/* Cabecera de subsección (o botón de acordeón para C. Fórmula Manual) */}
                {isCollapsible ? (
                  <button
                    type="button"
                    onClick={() => setManualOpen(prev => !prev)}
                    aria-expanded={isExpanded}
                    aria-controls={`hemo-panel-${sec.id}`}
                    className="w-full min-h-[48px] px-4 py-3 bg-sunken hover:bg-brand-soft/60 transition-colors flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <span className="text-xs font-bold uppercase tracking-wider text-brand block">
                          {sec.label}
                        </span>
                        <span className="text-[11px] text-muted block leading-tight">
                          {isExpanded ? 'Clic para contraer' : 'Acordeón opcional · Clic para expandir recuento manual (%)'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {sec.filledCount > 0 && (
                        <span className="pill ok num tabular-nums text-[11px]">
                          {sec.filledCount} con dato
                        </span>
                      )}
                      <span className="text-xs text-muted num tabular-nums">
                        {sec.filledCount}/{sec.items.length}
                      </span>
                    </div>
                  </button>
                ) : (
                  <div className="px-4 py-2.5 bg-bg border-b border-line flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-brand">
                      {sec.label}
                    </span>
                    <div className="flex items-center gap-2">
                      {sec.alteredCount > 0 && (
                        <span className="pill warn num tabular-nums text-[11px]">
                          {sec.alteredCount} {sec.alteredCount === 1 ? 'alterado' : 'alterados'}
                        </span>
                      )}
                      <span className="text-xs text-muted num tabular-nums">
                        {sec.filledCount}/{sec.items.length}
                      </span>
                    </div>
                  </div>
                )}

                {isExpanded && (
                  <div id={`hemo-panel-${sec.id}`} className="min-w-0">
                    {/* Vista Móvil (1 col) y Tablet Vertical (2 cols desde md): Tarjetas limpias sin aplastar Ref */}
                    <div className="lg:hidden p-3 grid gap-2.5 md:grid-cols-2">
                      {sec.visibleItems.map(item => {
                        const isUnverified = item.k === 'hemoglobina' && Boolean(unverifiedHb);
                        const isLast = item.k === lastVisibleKey;
                        return (
                          <div
                            key={item.k}
                            className={`p-3.5 border rounded-xl grid gap-2.5 min-w-0 ${
                              isUnverified
                                ? 'border-warn bg-warn-soft/25'
                                : 'border-line bg-surface'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <label
                                  htmlFor={'f-hemo-m-' + item.k}
                                  className="text-xs font-semibold text-ink leading-snug block"
                                >
                                  {item.n}
                                </label>
                                <div className="text-[11px] text-muted mt-0.5 leading-snug">
                                  Ref: <span className="num tabular-nums font-medium text-ink">{item.ref}</span>
                                </div>
                              </div>
                              <div className="shrink-0">
                                {item.flag ? (
                                  Pill && <Pill f={item.flag} />
                                ) : item.v !== null ? (
                                  <span className="text-[11px] text-muted">Registrado</span>
                                ) : null}
                              </div>
                            </div>
                            {renderVerifyHbBadge(item)}
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                id={'f-hemo-m-' + item.k}
                                type="number"
                                min="0"
                                step="any"
                                inputMode="decimal"
                                enterKeyHint={isLast ? 'done' : 'next'}
                                placeholder="—"
                                autoComplete="off"
                                className={`inp num tabular-nums min-h-[44px] sm:min-h-[42px] text-center px-2.5 flex-1 min-w-0 ${
                                  isUnverified ? 'border-warn bg-warn-soft/40' : ''
                                }`}
                                value={item.raw}
                                onWheel={e => e.currentTarget.blur()}
                                onKeyDown={e => handleInputKeyDown(e, item.k, 'f-hemo-m-')}
                                onChange={e => onChange(item.k, e.target.value)}
                                aria-label={`${item.n} (${item.u})`}
                              />
                              <span className="text-xs text-muted num tabular-nums whitespace-nowrap shrink-0 min-w-[3.75rem]">
                                {item.u}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Vista Tablet Horizontal y PC (>= lg): Tabla compacta de 5 columnas sin scroll horizontal */}
                    <div className="hidden lg:block overflow-x-auto [scrollbar-width:thin]">
                      <table className="tbl w-full [&_th]:px-2.5 [&_td]:px-2.5">
                        <thead>
                          <tr>
                            <th className="w-[36%]">Parámetro</th>
                            <th className="w-[19%]">Resultado</th>
                            <th className="w-[13%]">Unidad</th>
                            <th className="w-[16%]">Referencia</th>
                            <th className="w-[16%]">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sec.visibleItems.map(item => {
                            const isUnverified = item.k === 'hemoglobina' && Boolean(unverifiedHb);
                            const isLast = item.k === lastVisibleKey;
                            return (
                              <tr
                                key={item.k}
                                className={isUnverified ? '!bg-warn-soft/30 hover:!bg-warn-soft/50' : undefined}
                              >
                                <td className="font-medium text-ink leading-snug">
                                  <label htmlFor={'f-hemo-' + item.k} className="cursor-pointer block">
                                    {item.n}
                                  </label>
                                  {renderVerifyHbBadge(item)}
                                </td>
                                <td>
                                  <div className="w-24 max-w-full">
                                    <input
                                      id={'f-hemo-' + item.k}
                                      type="number"
                                      min="0"
                                      step="any"
                                      inputMode="decimal"
                                      enterKeyHint={isLast ? 'done' : 'next'}
                                      placeholder="—"
                                      autoComplete="off"
                                      className={`inp num tabular-nums text-sm min-h-[42px] px-2 ${
                                        isUnverified ? 'border-warn bg-warn-soft/40' : ''
                                      }`}
                                      value={item.raw}
                                      onWheel={e => e.currentTarget.blur()}
                                      onKeyDown={e => handleInputKeyDown(e, item.k, 'f-hemo-')}
                                      onChange={e => onChange(item.k, e.target.value)}
                                      aria-label={`${item.n} (${item.u})`}
                                    />
                                  </div>
                                </td>
                                <td className="num tabular-nums text-xs text-muted whitespace-nowrap">
                                  {item.u}
                                </td>
                                <td className="num tabular-nums text-xs text-muted whitespace-nowrap">
                                  {item.ref}
                                </td>
                                <td>
                                  {item.flag ? (
                                    Pill && <Pill f={item.flag} />
                                  ) : (
                                    <span className="text-xs text-muted">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="hint mt-4">
        Rangos de referencia exactos del reporte institucional de Hemograma del SIS (MINSAL). Los campos con rango «-» (Eritroblastos % y Fórmula Manual) son opcionales y no generan alertas de error. En pediatría, gestación o varones ≥ 15 años (OMS Hb &lt; 13 g/dL), correlacionar con el contexto clínico individual.
      </p>
    </section>
  );
}
