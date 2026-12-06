import React from 'react';
import { Scale, Activity, Flame, Beef } from 'lucide-react';

const fmt0 = (n) => (n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US'));
const fmt1 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(1));
const fmt2 = (n) => (n == null || !Number.isFinite(n) ? '—' : n.toFixed(2));

/**
 * Barra fija superior (Sticky Summary) con los 4 indicadores clínicos clave e identidad del paciente activo.
 * - sticky top-0 z-30 con translucidez real (bg-surface/90 + backdrop-blur-md) y borde inferior sutil.
 * - Identidad clínica visible en todos los breakpoints (nombre, expediente, edad efectiva años/meses y sexo biológico).
 * - Los 4 datos clave en tiempo real con tabular-nums: Peso (Actual / Seco), IMC, Calorías Totales (VCT) y Proteína (g y g/kg).
 */
export default function StickyPatientSummary({ p, c, isWideMode = false }) {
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
      ? `${edadAnos} a`
      : Number.isFinite(edadMeses) && edadMeses >= 0
        ? `${edadMeses} m`
        : Number.isFinite(edadAnos) && edadAnos === 0
          ? '0 a'
          : null;

  const sexTag = p?.gen?.sexo === 'M' ? 'Masc' : p?.gen?.sexo === 'F' ? 'Fem' : 'Sin sexo';
  const expTag = p?.gen?.expediente ? `Exp: ${p.gen.expediente}` : null;
  const patientMeta = [expTag, ageTag, sexTag].filter(Boolean).join(' · ');

  return (
    <div
      className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line shadow-sm no-print transition-colors"
      role="region"
      aria-label="Resumen clínico fijo del paciente activo"
    >
      <div className={`w-full mx-auto ${isWideMode ? 'max-w-screen-2xl' : 'max-w-7xl'} px-3 sm:px-6 py-1.5 sm:py-2 transition-all duration-200`}>
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-1.5 xl:gap-3">
          {/* Identidad clínica del paciente activo: visible en TODOS los dispositivos */}
          <div className="flex items-center justify-between xl:justify-start gap-2 min-w-0 xl:max-w-xs shrink-0 pb-1 xl:pb-0 border-b border-line/60 xl:border-b-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-brand shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-ink truncate">
                {p?.gen?.nombre || 'Paciente sin nombre'}
              </span>
            </div>
            <span className="text-[11px] text-muted truncate tabular-nums shrink-0 xl:hidden">
              {patientMeta}
            </span>
            <div className="hidden xl:block min-w-0">
              <div className="text-[11px] text-muted truncate tabular-nums leading-tight">
                {patientMeta}
              </div>
            </div>
          </div>

          {/* 4 Indicadores Clínicos Clave en tiempo real */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 w-full xl:flex-1 xl:max-w-4xl min-w-0">
            {/* 1. Peso (Actual / Seco) */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Scale className="w-3.5 h-3.5 text-brand shrink-0 hidden sm:block" aria-hidden="true" />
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
                  {pesoSeco != null && <span className="text-[10px] text-muted hidden sm:inline">seco</span>}
                </div>
              </div>
            </div>

            {/* 2. IMC */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Activity className="w-3.5 h-3.5 text-brand shrink-0 hidden sm:block" aria-hidden="true" />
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
              <Flame className="w-3.5 h-3.5 text-brand shrink-0 hidden sm:block" aria-hidden="true" />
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
                    <span className="num tabular-nums text-[11px] text-muted hidden md:inline">
                      · {fmt1(kcalkg)}/kg
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 4. Proteína (g totales y g/kg) */}
            <div className="flex items-center gap-2 rounded-xl bg-sunken/85 border border-line px-2.5 sm:px-3 py-1 sm:py-1.5 min-w-0">
              <Beef className="w-3.5 h-3.5 text-brand shrink-0 hidden sm:block" aria-hidden="true" />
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
