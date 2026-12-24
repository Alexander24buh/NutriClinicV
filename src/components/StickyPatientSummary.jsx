import React, { useState } from 'react';
import { Scale, Activity, Flame, Beef, ChevronDown } from 'lucide-react';

const fmt0 = (n) => (n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'));
const fmt1 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(1));
const fmt2 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(2));

/**
 * Barra fija superior (Sticky Summary) con los 4 indicadores clínicos clave e identidad del paciente activo.
 * - Alineada al rediseño de menú cerrado en Stitch (nombre + badge de expediente + edad/sexo a la izquierda,
 *   4 cápsulas KPI compactas a la derecha en una sola fila en escritorio y grilla 2x2 en móvil).
 * - sticky top-0 z-30 con translucidez real (bg-surface/90 + backdrop-blur-md) y borde inferior sutil.
 */
export default function StickyPatientSummary({ p, c }) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const pesoActual = c?.peso;
  const pesoSeco = c?.pesoSeco;
  const imc = c?.imc;
  const imcSeco = c?.imcSeco;
  const imcLevel = c?.imcCl?.level || 'na';
  const imcLabel = c?.imcCl?.label || null;
  const vct = c?.vct;
  const kcalkg = c?.kcalkg;
  const protG = c?.macros?.p?.g ?? null;
  const protGkg = c?.macros?.p?.gkg ?? null;

  const badgeTone =
    imcLevel === 'ok'
      ? 'bg-ok-soft text-brand-dark border-ok-border'
      : imcLevel === 'warn'
        ? 'bg-warn-soft text-warn border-warn-border'
        : imcLevel === 'crit'
          ? 'bg-crit-soft text-crit border-crit-border'
          : imcLevel === 'low'
            ? 'bg-low-soft text-low border-low-border'
            : 'bg-sunken text-muted border-line';

  // Edad efectiva respetando lactantes/pediatría (meses cuando edad en años está vacía o es 0)
  const edadAnos = p?.gen?.edad !== '' && p?.gen?.edad != null ? parseFloat(String(p.gen.edad).replace(',', '.')) : null;
  const edadMeses = p?.gen?.edadMeses !== '' && p?.gen?.edadMeses != null ? parseFloat(String(p.gen.edadMeses).replace(',', '.')) : null;
  const ageTag =
    Number.isFinite(edadAnos) && edadAnos > 0
      ? (Number.isFinite(edadMeses) && edadMeses > 0 ? `${edadAnos} años ${edadMeses} meses` : `${edadAnos} años`)
      : Number.isFinite(edadMeses) && edadMeses >= 0
        ? `${edadMeses} meses`
        : Number.isFinite(edadAnos) && edadAnos === 0
          ? '0 años'
          : null;

  const sexTag = p?.gen?.sexo === 'M' ? 'Masculino' : p?.gen?.sexo === 'F' ? 'Femenino' : 'Sin sexo';
  const sexShort = p?.gen?.sexo === 'M' ? 'M' : p?.gen?.sexo === 'F' ? 'F' : 'Sin sexo';
  const ageShort =
    Number.isFinite(edadAnos) && edadAnos > 0
      ? (Number.isFinite(edadMeses) && edadMeses > 0 ? `${edadAnos}a ${edadMeses}m` : `${edadAnos}a`)
      : Number.isFinite(edadMeses) && edadMeses >= 0
        ? `${edadMeses}m`
        : Number.isFinite(edadAnos) && edadAnos === 0
          ? '0a'
          : null;
  const expTag = p?.gen?.expediente ? String(p.gen.expediente).trim() : null;
  const patientSub = [ageTag, sexTag].filter(Boolean).join(' · ');
  const mobileSummaryLine = [
    ageShort,
    sexShort,
    imc != null ? `IMC ${fmt1(imc)}` : null,
    vct != null ? `${fmt0(vct)} kcal` : null
  ].filter(Boolean).join(' · ');

  return (
    <div
      className="sticky top-[61px] z-30 bg-surface/90 backdrop-blur-md border-b border-line shadow-sm no-print transition-colors"
      role="region"
      aria-label="Resumen clínico fijo del paciente activo"
    >
      <div className="w-full mx-auto max-w-screen-2xl px-3 sm:px-6 py-1 sm:py-1.5 transition-all duration-200">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-2 lg:gap-4">
          {/* Identidad clínica del paciente activo: visible en TODOS los dispositivos; plegable en móvil (<640px) */}
          <div className="flex items-center justify-between gap-2 min-w-0 lg:max-w-[260px] xl:max-w-xs shrink-0 sm:pb-1.5 lg:pb-0 sm:border-b sm:border-line/60 lg:border-b-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-ink truncate">
                  {p?.gen?.nombre || 'Paciente sin nombre'}
                </span>
                {expTag && (
                  <span className="inline-flex items-center rounded-full bg-ok-soft text-brand-dark border border-ok-border px-1.5 sm:px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums shrink-0">
                    {expTag}
                  </span>
                )}
              </div>
              <div className={`text-[11px] text-muted truncate tabular-nums leading-tight mt-0.5 ${mobileExpanded ? 'block' : 'hidden'} sm:block`}>
                {patientSub}
              </div>
              {!mobileExpanded && (
                <div className="text-[10px] text-muted truncate tabular-nums leading-tight mt-0.5 sm:hidden">
                  {mobileSummaryLine}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileExpanded(v => !v)}
              aria-expanded={mobileExpanded}
              aria-controls="sticky-kpi-grid"
              aria-label={mobileExpanded ? 'Ocultar indicadores clínicos' : 'Ver los 4 indicadores clínicos'}
              className="sm:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-muted hover:text-ink hover:bg-sunken shrink-0 touch-manipulation transition-colors"
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${mobileExpanded ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* 4 Indicadores Clínicos Clave en tiempo real */}
          <div
            id="sticky-kpi-grid"
            className={`${mobileExpanded ? 'grid pb-1.5 pt-1 border-t border-line/60' : 'hidden'} sm:grid sm:pb-0 sm:pt-0 sm:border-t-0 grid-cols-2 md:grid-cols-4 gap-1.5 sm:gap-2.5 w-full lg:flex-1 lg:max-w-5xl min-w-0`}
          >
            {/* 1. Peso (Actual / Seco) */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Scale className="w-3.5 h-3.5 text-brand shrink-0 hidden lg:block" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted leading-none truncate">
                  Peso (Act / Seco)
                </div>
                <div className="flex items-baseline gap-1 mt-0.5 flex-wrap">
                  <span className="num tabular-nums text-xs sm:text-sm font-semibold text-ink leading-tight">
                    {fmt1(pesoActual)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-muted">kg</span>
                  <span className="text-[10px] text-muted/70">/</span>
                  <span className="num tabular-nums text-xs font-medium text-brand leading-tight">
                    {pesoSeco != null ? fmt1(pesoSeco) : '—'}
                  </span>
                  {pesoSeco != null && <span className="text-[10px] text-muted hidden lg:inline">seco</span>}
                </div>
              </div>
            </div>

            {/* 2. IMC */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-brand shrink-0 hidden lg:block" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted leading-none">
                    IMC
                  </span>
                  {imcLabel && (
                    <span
                      className={`inline-flex items-center rounded-full border px-1.5 py-0 text-[10px] font-medium leading-tight truncate max-w-24 sm:max-w-28 ${badgeTone}`}
                      title={imcLabel}
                    >
                      {imcLabel}
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-1 mt-0.5 flex-wrap">
                  <span className="num tabular-nums text-xs sm:text-sm font-semibold text-ink leading-tight">
                    {fmt1(imc)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-muted">kg/m²</span>
                  {imcSeco != null && (
                    <span className="num tabular-nums text-[10px] sm:text-[11px] text-brand font-medium">
                      ({fmt1(imcSeco)} seco)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Calorías Totales (VCT) */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Flame className="w-3.5 h-3.5 text-brand shrink-0 hidden lg:block" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted leading-none truncate">
                  Calorías (VCT)
                </div>
                <div className="flex items-baseline gap-1 mt-0.5 flex-wrap">
                  <span className="num tabular-nums text-xs sm:text-sm font-semibold text-ink leading-tight">
                    {fmt0(vct)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-muted">kcal</span>
                  {kcalkg != null && (
                    <span className="num tabular-nums text-[11px] text-muted hidden lg:inline">
                      · {fmt1(kcalkg)}/kg
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Proteína (g totales y g/kg) */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Beef className="w-3.5 h-3.5 text-brand shrink-0 hidden lg:block" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted leading-none truncate">
                  Proteína
                </div>
                <div className="flex items-baseline gap-1 mt-0.5 flex-wrap">
                  <span className="num tabular-nums text-xs sm:text-sm font-semibold text-ink leading-tight">
                    {fmt0(protG)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-muted">g</span>
                  <span className="text-[10px] text-muted/70">·</span>
                  <span className="num tabular-nums text-xs font-medium text-brand leading-tight">
                    {protGkg != null ? fmt2(protGkg) : '—'}
                  </span>
                  <span className="text-[10px] text-muted">g/kg</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
