import React, { useEffect, useMemo } from 'react';
import { Droplets, AlertTriangle, CheckCircle2, Info, Scale } from 'lucide-react';
import {
  DRY_WEIGHT_EDEMA_OPTIONS,
  DRY_WEIGHT_ASCITIS_OPTIONS,
  calculateDryWeight
} from '../utils/clinicalCalculations.js';
import { FxBtn, FxLine } from './FormulaTrace.jsx';

const DEFAULT_CALC = {
  activo: false,
  modo: 'sin_peso_previo',
  edemaGrado: '0',
  ascitisGrado: '0',
  pesoAnterior: ''
};

export default function DryWeightCalculator({ p, c, upd }) {
  const antro = p?.antro || {};
  const rawCfg = { ...DEFAULT_CALC, ...(antro.pesoSecoCalc || {}) };
  const calcCfg = {
    ...rawCfg,
    modo: rawCfg.modo === 'con_peso_previo' ? 'con_peso_previo' : 'sin_peso_previo',
    pesoAnterior: rawCfg.pesoAnterior ?? ''
  };

  const result = useMemo(
    () =>
      calculateDryWeight({
        pesoActual: antro.peso,
        activo: calcCfg.activo,
        modo: calcCfg.modo,
        edemaGrado: calcCfg.edemaGrado,
        ascitisGrado: calcCfg.ascitisGrado,
        pesoAnterior: calcCfg.pesoAnterior
      }),
    [
      antro.peso,
      calcCfg.activo,
      calcCfg.modo,
      calcCfg.edemaGrado,
      calcCfg.ascitisGrado,
      calcCfg.pesoAnterior
    ]
  );

  // Sincronizar automáticamente p.antro.pesoSeco cuando el peso actual cambie y la calculadora esté activa
  useEffect(() => {
    if (!calcCfg.activo) return;
    const expected = result.valid && result.pesoSeco != null ? result.pesoSecoStr : '';
    const current = antro.pesoSeco == null ? '' : String(antro.pesoSeco);
    if (current !== expected) {
      upd(prev => ({
        ...prev,
        antro: {
          ...(prev.antro || {}),
          pesoSeco: expected
        }
      }));
    }
  }, [calcCfg.activo, result.valid, result.pesoSeco, result.pesoSecoStr, antro.pesoSeco, upd]);

  const updateCalc = (patch) => {
    upd(prev => {
      const prevAntro = prev.antro || {};
      const nextCfg = {
        ...DEFAULT_CALC,
        ...(prevAntro.pesoSecoCalc || {}),
        ...patch
      };
      nextCfg.modo = nextCfg.modo === 'con_peso_previo' ? 'con_peso_previo' : 'sin_peso_previo';
      const nextRes = calculateDryWeight({
        pesoActual: prevAntro.peso,
        activo: nextCfg.activo,
        modo: nextCfg.modo,
        edemaGrado: nextCfg.edemaGrado,
        ascitisGrado: nextCfg.ascitisGrado,
        pesoAnterior: nextCfg.pesoAnterior
      });
      const nextPesoSeco = nextCfg.activo && nextRes.valid && nextRes.pesoSeco != null
        ? nextRes.pesoSecoStr
        : '';
      return {
        ...prev,
        antro: {
          ...prevAntro,
          pesoSecoCalc: nextCfg,
          pesoSeco: nextPesoSeco
        }
      };
    });
  };

  const handleSelectMode = (modeKey) => {
    if (modeKey === 'no_aplica') {
      updateCalc({ activo: false });
    } else {
      updateCalc({ activo: true, modo: modeKey });
    }
  };

  const activeTab = !calcCfg.activo ? 'no_aplica' : calcCfg.modo;
  const hasLegacyPesoSeco = !calcCfg.activo && Boolean(antro.pesoSeco && String(antro.pesoSeco).trim() !== '');
  const pesoActualNum = parseFloat(String(antro.peso ?? '').replace(',', '.'));
  const hasPesoActual = Number.isFinite(pesoActualNum) && pesoActualNum > 0;
  const habitualStr = antro.habitual != null ? String(antro.habitual).trim() : '';
  const hasHabitual = habitualStr !== '' && Number.isFinite(parseFloat(habitualStr.replace(',', '.'))) && parseFloat(habitualStr.replace(',', '.')) > 0;

  const isValidationError =
    calcCfg.activo &&
    (result.error === 'non_positive_result' || result.error === 'invalid_prev_weight');

  const renderHeaderBadge = () => {
    if (!calcCfg.activo) {
      return <span className="pill na">Sin edema / No aplica</span>;
    }
    if (isValidationError) {
      return <span className="pill crit">Revisar valores</span>;
    }
    if (result.estadoHidrico === 'perdida') {
      return <span className="pill warn">Pérdida ponderal</span>;
    }
    if (result.valid && result.pesoSeco != null) {
      return <span className="pill ok num">Peso seco: {result.pesoSeco.toFixed(1)} kg</span>;
    }
    return <span className="pill warn">Pendiente de datos</span>;
  };

  return (
    <section className="card p-5 sm:p-6 min-w-0" aria-labelledby="dry-weight-calc-title">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="dry-weight-calc-title" className="h3 mb-0 flex items-center gap-1.5">
              <Droplets className="w-4 h-4 text-brand shrink-0" />
              <span>Calculadora de Peso Seco</span>
            </h3>
            {renderHeaderBadge()}
            <FxBtn id="peso_seco" variant="chip" label="Fórmula" />
          </div>
          <p className="text-xs text-muted mt-1">
            Ajuste ponderal para pacientes con edema periférico, ascitis o retención hídrica. Actualiza IMC, requerimientos y reportes automáticamente.
          </p>
        </div>

        <div className="pill na shrink-0">
          <Scale className="w-3.5 h-3.5 text-brand shrink-0" />
          <span>Peso actual:</span>
          <strong className="num tabular-nums text-ink">
            {hasPesoActual ? `${pesoActualNum.toFixed(1)} kg` : 'Sin dato'}
          </strong>
        </div>
      </div>

      {/* Selector de modo: No aplica / Sin peso anterior / Con peso anterior */}
      <div
        role="tablist"
        aria-label="Modo de cálculo de peso seco"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-xl bg-sunken border border-line"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'no_aplica'}
          onClick={() => handleSelectMode('no_aplica')}
          className={`btn btn-sm min-h-[44px] sm:min-h-[42px] justify-center text-xs font-medium transition-colors ${
            activeTab === 'no_aplica'
              ? 'btn-primary shadow-sm'
              : 'bg-surface text-muted hover:text-ink border-transparent'
          }`}
        >
          Sin edema / No aplica
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sin_peso_previo'}
          onClick={() => handleSelectMode('sin_peso_previo')}
          className={`btn btn-sm min-h-[44px] sm:min-h-[42px] justify-center text-xs font-medium transition-colors ${
            activeTab === 'sin_peso_previo'
              ? 'btn-primary shadow-sm'
              : 'bg-surface text-muted hover:text-ink border-transparent'
          }`}
        >
          Sin peso anterior
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'con_peso_previo'}
          onClick={() => handleSelectMode('con_peso_previo')}
          className={`btn btn-sm min-h-[44px] sm:min-h-[42px] justify-center text-xs font-medium transition-colors ${
            activeTab === 'con_peso_previo'
              ? 'btn-primary shadow-sm'
              : 'bg-surface text-muted hover:text-ink border-transparent'
          }`}
        >
          Con peso anterior
        </button>
      </div>

      {/* Estado: Sin edema / No aplica */}
      {!calcCfg.activo && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-muted flex items-start gap-2">
            <Info className="w-4 h-4 text-muted shrink-0 mt-0.5" />
            <span>
              No se aplica corrección por retención hídrica; el expediente utilizará el peso actual registrado. Si el paciente presenta edema o ascitis, seleccione <strong>Sin peso anterior</strong> o <strong>Con peso anterior</strong>.
            </span>
          </p>
          {hasLegacyPesoSeco && (
            <div className="p-3.5 rounded-xl bg-sunken border border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <span className="text-ink">
                Este expediente conserva un peso seco previo de <strong className="num tabular-nums">{antro.pesoSeco} kg</strong>. Puede recalcularlo arriba o limpiarlo.
              </span>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] sm:min-h-[42px] shrink-0"
                onClick={() => updateCalc({ activo: false })}
              >
                Limpiar peso seco
              </button>
            </div>
          )}
        </div>
      )}

      {/* Estado activo: Aviso si falta peso actual */}
      {calcCfg.activo && !hasPesoActual && (
        <div className="mt-4 flex flex-wrap items-center gap-2" role="alert">
          <span className="pill warn">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Falta peso actual
          </span>
          <span className="text-xs text-muted">
            Ingrese primero el <strong>Peso actual (kg)</strong> en «Peso y talla» para calcular el peso seco automáticamente.
          </span>
        </div>
      )}

      {/* MODO A: Sin peso anterior (Edema + Ascitis) */}
      {calcCfg.activo && calcCfg.modo === 'sin_peso_previo' && (
        <div className="mt-5 space-y-4">
          {(c?.isPediatrico || c?.isEmbarazada) && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill warn">
                <Info className="w-3.5 h-3.5 shrink-0" /> Contexto {c?.isPediatrico ? 'pediátrico' : 'gestacional'}
              </span>
              <span className="text-xs text-muted">
                Descuentos fijos estandarizados para adultos no gestantes; considere usar <strong>Con peso anterior</strong> o criterio especializado.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label htmlFor="dw-edema" className="lbl">Grado de edema</label>
              <select
                id="dw-edema"
                className="inp min-h-[44px] sm:min-h-[42px] max-w-full truncate"
                value={calcCfg.edemaGrado}
                onChange={e => updateCalc({ edemaGrado: e.target.value })}
              >
                {DRY_WEIGHT_EDEMA_OPTIONS.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.kg === 0
                      ? `${opt.label} (0 kg)`
                      : `${opt.label} — ${opt.detail} (-${opt.kg} kg)`}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="dw-ascitis" className="lbl">Ascitis (opcional, acumulable)</label>
              <select
                id="dw-ascitis"
                className="inp min-h-[44px] sm:min-h-[42px] max-w-full truncate"
                value={calcCfg.ascitisGrado}
                onChange={e => updateCalc({ ascitisGrado: e.target.value })}
              >
                {DRY_WEIGHT_ASCITIS_OPTIONS.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.kg === 0
                      ? `${opt.label} (0 kg)`
                      : `${opt.label} (-${opt.kg} kg)`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Validación: resultado <= 0 kg */}
          {hasPesoActual && result.error === 'non_positive_result' && (
            <div className="flex flex-wrap items-center gap-2" role="alert">
              <span className="pill crit">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Descuento excesivo
              </span>
              <span className="text-xs text-crit">
                El líquido a descontar (<strong className="num tabular-nums">{result.totalLiquidoDescontado.toFixed(1)} kg</strong>) iguala o supera el peso actual (<strong className="num tabular-nums">{pesoActualNum.toFixed(1)} kg</strong>).
              </span>
            </div>
          )}

          {/* Desglose Modo A */}
          {hasPesoActual && result.valid && (
            <div className="p-4 rounded-xl bg-sunken border border-line space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Descuento por edema</div>
                  <div className="num tabular-nums text-base font-semibold text-ink mt-0.5">
                    {result.descuentoEdema > 0 ? `-${result.descuentoEdema.toFixed(1)} kg` : '0.0 kg'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Descuento por ascitis</div>
                  <div className="num tabular-nums text-base font-semibold text-ink mt-0.5">
                    {result.descuentoAscitis > 0 ? `-${result.descuentoAscitis.toFixed(1)} kg` : '0.0 kg'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Total líquido descontado</div>
                  <div className={`num tabular-nums text-base font-semibold mt-0.5 ${result.totalLiquidoDescontado > 0 ? 'text-warn' : 'text-ink'}`}>
                    {result.totalLiquidoDescontado > 0 ? `-${result.totalLiquidoDescontado.toFixed(1)} kg` : '0.0 kg'}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-ok shrink-0" />
                  <span className="text-xs font-medium text-ink">Peso seco resultante:</span>
                  <strong className="num tabular-nums text-lg text-brand">{result.pesoSeco.toFixed(1)} kg</strong>
                </div>
                <div className="text-xs text-muted num tabular-nums">
                  {c?.imcSeco != null
                    ? `IMC peso seco: ${c.imcSeco.toFixed(1)} kg/m²`
                    : `${pesoActualNum.toFixed(1)} − ${result.totalLiquidoDescontado.toFixed(1)} kg`}
                </div>
              </div>

              {result.estadoHidrico === 'sin_descuento' && (
                <p className="text-xs text-muted">
                  Sin descuento seleccionado (0 kg). Si el paciente no tiene edema ni ascitis, puede cambiar a «Sin edema / No aplica».
                </p>
              )}
              <FxLine id="peso_seco" />
            </div>
          )}
        </div>
      )}

      {/* MODO B: Con peso anterior */}
      {calcCfg.activo && calcCfg.modo === 'con_peso_previo' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0">
              <label htmlFor="dw-peso-anterior" className="lbl">Peso anterior sin edema</label>
              <div className="relative">
                <input
                  id="dw-peso-anterior"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0.1"
                  className="inp pr-10 min-h-[44px] sm:min-h-[42px] num tabular-nums"
                  placeholder="Ej. 62.5"
                  value={calcCfg.pesoAnterior}
                  onKeyDown={e => {
                    if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                  }}
                  onChange={e => updateCalc({ pesoAnterior: e.target.value })}
                />
                <span className="unit">kg</span>
              </div>
            </div>

            {hasHabitual && String(calcCfg.pesoAnterior).trim() !== habitualStr && (
              <button
                type="button"
                className="btn btn-sm btn-secondary min-h-[44px] sm:min-h-[42px] text-xs shrink-0 sm:whitespace-nowrap"
                onClick={() => updateCalc({ pesoAnterior: habitualStr })}
              >
                Usar peso habitual (<span className="num tabular-nums">{habitualStr} kg</span>)
              </button>
            )}
          </div>

          {/* Validación: peso anterior <= 0 */}
          {hasPesoActual && result.error === 'invalid_prev_weight' && (
            <div className="flex flex-wrap items-center gap-2" role="alert">
              <span className="pill crit">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Valor inválido
              </span>
              <span className="text-xs text-crit">
                El peso anterior sin edema debe ser mayor a 0 kg.
              </span>
            </div>
          )}

          {/* Alerta clínica: peso anterior > peso actual (pérdida de peso, sin retención) */}
          {hasPesoActual && result.valid && result.estadoHidrico === 'perdida' && (
            <div className="p-4 rounded-xl bg-sunken border border-line space-y-3" role="alert">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pill warn">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Pérdida de peso detectada (sin retención)
                </span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                El peso anterior (<strong className="num tabular-nums text-ink">{parseFloat(String(calcCfg.pesoAnterior).replace(',', '.')).toFixed(1)} kg</strong>) es mayor al actual (<strong className="num tabular-nums text-ink">{pesoActualNum.toFixed(1)} kg</strong>): pérdida de <strong className="num tabular-nums text-ink">{result.perdidaPeso.toFixed(1)} kg ({result.pctPerdida.toFixed(1)}%)</strong>. No se registra retención hídrica negativa ni se sobrescribe el peso actual.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-line">
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Exceso de líquido</div>
                  <div className="num tabular-nums font-semibold text-ink mt-0.5">0.0 kg</div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">% Retención hídrica</div>
                  <div className="num tabular-nums font-semibold text-ink mt-0.5">0.0 %</div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Pérdida respecto al previo</div>
                  <div className="num tabular-nums font-semibold text-warn mt-0.5">
                    -{result.perdidaPeso.toFixed(1)} kg (-{result.pctPerdida.toFixed(1)}%)
                  </div>
                </div>
              </div>
              <FxLine id="peso_seco" />
            </div>
          )}

          {/* Resultado Modo B: Retención hídrica o peso estable */}
          {hasPesoActual && result.valid && (result.estadoHidrico === 'retencion' || result.estadoHidrico === 'estable') && (
            <div className="p-4 rounded-xl bg-sunken border border-line space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Exceso de líquido</div>
                  <div className={`num tabular-nums text-base font-semibold mt-0.5 ${result.excesoLiquido > 0 ? 'text-warn' : 'text-ok'}`}>
                    {result.excesoLiquido > 0 ? `+${result.excesoLiquido.toFixed(1)} kg` : '0.0 kg'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">% Retención hídrica</div>
                  <div className={`num tabular-nums text-base font-semibold mt-0.5 ${result.pctRetencion > 0 ? 'text-warn' : 'text-ok'}`}>
                    {result.pctRetencion.toFixed(1)} %
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line min-w-0">
                  <div className="text-muted">Estado ponderal</div>
                  <div className="text-xs font-semibold text-ink mt-1">
                    {result.estadoHidrico === 'retencion' ? 'Ganancia hídrica' : 'Sin exceso hídrico'}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-ok shrink-0" />
                  <span className="text-xs font-medium text-ink">Peso seco (referencia libre de edema):</span>
                  <strong className="num tabular-nums text-lg text-brand">{result.pesoSeco.toFixed(1)} kg</strong>
                </div>
                <div className="text-xs text-muted num tabular-nums">
                  {c?.imcSeco != null ? `IMC peso seco: ${c.imcSeco.toFixed(1)} kg/m²` : 'Aplicado al expediente'}
                </div>
              </div>
              <FxLine id="peso_seco" />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
