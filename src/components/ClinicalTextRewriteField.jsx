import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, RotateCcw, Loader2, AlertTriangle, X, Check } from 'lucide-react';
import { getValidAuthSession } from '../lib/supabase.js';

/**
 * Ejecuta de forma aislada la petición de reescritura clínica contra /api/formatear-nota.
 * Envía únicamente { texto, modo } sin PII adicional y soporta renovación automática en 401.
 */
export async function requestClinicalTextRewrite({
  texto,
  modo = 'narrativa',
  signal,
  getAuthSession = getValidAuthSession,
  fetchImpl = fetch
}) {
  const auth = await getAuthSession();
  if (signal?.aborted) {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }
  if (auth.configured && !auth.accessToken) {
    throw new Error(
      auth.error || 'Tu sesión ha expirado o no está activa. Inicia sesión para usar la redacción clínica.'
    );
  }

  const sendRewrite = async (accessToken) => {
    const headers = { 'Content-Type': 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    try {
      return await fetchImpl('/api/formatear-nota', {
        method: 'POST',
        headers,
        // Privacidad: enviar únicamente el contenido de este campo y el modo, sin datos identificativos
        body: JSON.stringify({ texto, modo }),
        signal
      });
    } catch (fetchErr) {
      if (fetchErr?.name === 'AbortError') throw fetchErr;
      throw new Error('No se pudo conectar con el servidor de redacción. Verifica tu conexión a internet. Tu texto original se mantiene intacto.');
    }
  };

  let res = await sendRewrite(auth.accessToken);
  if (res.status === 401 && auth.configured && !signal?.aborted) {
    const refreshed = await getAuthSession({ forceRefresh: true });
    if (signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (refreshed.accessToken) {
      res = await sendRewrite(refreshed.accessToken);
    } else if (refreshed.networkError) {
      throw new Error(
        refreshed.error || 'No se pudo renovar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.'
      );
    }
  }

  const data = await res.json().catch(() => null);
  if (signal?.aborted) {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error(
        data?.error || 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente para usar la redacción clínica.'
      );
    }
    throw new Error(
      data?.error || `No se pudo convertir el texto en este momento (error ${res.status}).`
    );
  }

  const formatted = typeof data?.textoFormateado === 'string' ? data.textoFormateado.trim() : '';
  if (!formatted) {
    throw new Error('No se recibió una respuesta válida del servidor. Su texto original se mantiene intacto.');
  }

  return formatted;
}

export default function ClinicalTextRewriteField({
  id,
  label,
  patientId,
  resetKey,
  value,
  onChange,
  onLoadingChange,
  mode = 'narrativa',
  rows = 3,
  placeholder = 'Ej. Paciente refiere dolor abdominal desde el lunes, sin alergias...',
  buttonLabel = 'Traducir a lenguaje clínico',
  loadingLabel = 'Redactando...',
  successBadgeLabel = 'Versión clínica',
  undoTitle = 'Volver a la versión anterior',
  helpText = '',
  statusMessages = {},
  compact = false,
  ariaDescribedBy,
  textareaClassName = '',
  headerSlot = null,
  textareaRef = null
}) {
  const [loading, setLoading] = useState(false);
  const [originalText, setOriginalText] = useState(null);
  const [formattedSnapshot, setFormattedSnapshot] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const abortRef = useRef(null);
  const internalTextareaRef = useRef(null);
  const onLoadingChangeRef = useRef(onLoadingChange);

  useEffect(() => {
    onLoadingChangeRef.current = onLoadingChange;
  }, [onLoadingChange]);

  const setTextareaEl = (el) => {
    internalTextareaRef.current = el;
    if (typeof textareaRef === 'function') {
      textareaRef(el);
    } else if (textareaRef && typeof textareaRef === 'object') {
      textareaRef.current = el;
    }
  };

  const focusTextarea = () => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        internalTextareaRef.current?.focus();
      });
    } else {
      internalTextareaRef.current?.focus();
    }
  };

  const updateLoading = (next) => {
    setLoading(next);
    if (typeof onLoadingChangeRef.current === 'function') {
      onLoadingChangeRef.current(next);
    }
  };

  // Reiniciar estado local y cancelar solicitudes pendientes al cambiar de paciente o reabrir modal
  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    updateLoading(false);
    setOriginalText(null);
    setFormattedSnapshot(null);
    setErrorMsg('');
    setStatusMsg('');
  }, [patientId, resetKey]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      if (typeof onLoadingChangeRef.current === 'function') {
        onLoadingChangeRef.current(false);
      }
    };
  }, []);

  const currentVal = typeof value === 'string' ? value : '';
  const trimmed = currentVal.trim();
  const isFormattedActive = originalText !== null && formattedSnapshot !== null && currentVal === formattedSnapshot;
  const isManuallyEditedAfterFormat = originalText !== null && formattedSnapshot !== null && currentVal !== formattedSnapshot && Boolean(trimmed);
  const canUndo = originalText !== null && currentVal !== originalText;

  const msgLoading = statusMessages?.loading || 'Redactando en lenguaje clínico...';
  const msgSuccess = statusMessages?.success || 'Texto traducido a lenguaje clínico. Puedes pulsar Deshacer para volver al texto original.';
  const msgUndone = statusMessages?.undone || 'Texto original restaurado.';
  const msgCancelled = statusMessages?.cancelled || 'Redacción en lenguaje clínico cancelada.';

  const handleCancel = () => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    abortRef.current = null;
    updateLoading(false);
    setStatusMsg(msgCancelled);
    focusTextarea();
  };

  const handleConvert = async () => {
    if (!trimmed || loading) return;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    updateLoading(true);
    setErrorMsg('');
    setStatusMsg(msgLoading);
    // Mantener foco dentro del campo mientras el botón pasa a disabled (WCAG 2.4.3)
    focusTextarea();
    const snapshotOriginal = currentVal;

    try {
      const formatted = await requestClinicalTextRewrite({
        texto: trimmed,
        modo: mode,
        signal: ctrl.signal
      });
      if (ctrl.signal.aborted || abortRef.current !== ctrl) return;

      setOriginalText(snapshotOriginal);
      setFormattedSnapshot(formatted);
      setStatusMsg(msgSuccess);
      onChange(formatted);
    } catch (err) {
      if (err?.name === 'AbortError' || ctrl.signal.aborted || abortRef.current !== ctrl) return;
      setStatusMsg('');
      setErrorMsg(
        err?.message || 'Error de conexión con el servidor. Su texto original se mantiene intacto.'
      );
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        updateLoading(false);
      }
    }
  };

  const handleUndo = () => {
    if (!canUndo || loading) return;
    onChange(originalText);
    setOriginalText(null);
    setFormattedSnapshot(null);
    setErrorMsg('');
    setStatusMsg(msgUndone);
    focusTextarea();
  };

  const helpId = helpText ? `${id}-help` : '';
  const errorId = `${id}-error`;
  const describedByCombined = Array.from(
    new Set(
      [ariaDescribedBy, helpId, errorMsg ? errorId : '']
        .flatMap(s => String(s || '').trim().split(/\s+/))
        .filter(Boolean)
    )
  ).join(' ') || undefined;

  const primaryActionButtons = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleConvert}
        disabled={!trimmed || loading}
        className="btn btn-sm min-h-[44px] xl:min-h-[36px] text-xs flex items-center gap-1.5 disabled:opacity-50 border-brand/60 bg-brand-soft text-brand-dark font-semibold hover:bg-brand-soft/80 hover:text-brand-dark"
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-current shrink-0" />
            <span>{loadingLabel}</span>
          </>
        ) : (
          <>
            <Sparkles className="w-3.5 h-3.5 text-current shrink-0" />
            <span>{buttonLabel}</span>
          </>
        )}
      </button>

      {loading && (
        <button
          type="button"
          onClick={handleCancel}
          className="btn btn-sm min-h-[44px] xl:min-h-[36px] text-xs flex items-center gap-1 text-muted hover:text-ink"
        >
          <X className="w-3.5 h-3.5 shrink-0" />
          <span>Cancelar</span>
        </button>
      )}
    </div>
  );

  const undoAndBadgeControls = !loading && (canUndo || isFormattedActive || isManuallyEditedAfterFormat) ? (
    <div className="flex flex-wrap items-center gap-2">
      {canUndo && (
        <button
          type="button"
          onClick={handleUndo}
          className="btn btn-sm min-h-[44px] xl:min-h-[36px] text-xs flex items-center gap-1.5 text-muted hover:text-ink"
          title={undoTitle}
          aria-label={`Deshacer: ${undoTitle}`}
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>Deshacer</span>
        </button>
      )}
      {isFormattedActive && successBadgeLabel && (
        <span className="pill ok text-[11px] py-0.5 px-2 inline-flex items-center gap-1">
          <Check className="w-3 h-3 shrink-0" />
          <span>{successBadgeLabel}</span>
        </span>
      )}
      {isManuallyEditedAfterFormat && (
        <span className="pill na text-[11px] py-0.5 px-2 inline-flex items-center">
          Editado manualmente
        </span>
      )}
    </div>
  ) : null;

  return (
    <div className="min-w-0">
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {statusMsg}
      </span>

      {compact ? (
        <label htmlFor={id} className="lbl text-xs">
          {label}
        </label>
      ) : (
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label htmlFor={id} className="lbl mb-0">
            {label}
          </label>
          <div className="hidden sm:block shrink-0">
            {primaryActionButtons}
          </div>
        </div>
      )}

      {headerSlot && (
        <div className="mb-2">
          {headerSlot}
        </div>
      )}

      <textarea
        ref={setTextareaEl}
        id={id}
        className={`inp text-base lg:text-sm ${loading ? 'opacity-75' : ''} ${textareaClassName}`.trim()}
        rows={rows}
        value={currentVal}
        readOnly={loading}
        aria-busy={loading}
        aria-describedby={describedByCombined}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
      />

      {compact ? (
        <>
          {helpText && (
            <p id={helpId} className="hint mt-1.5">
              {helpText}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {primaryActionButtons}
            {undoAndBadgeControls}
          </div>
        </>
      ) : (
        <>
          <div className="mt-2 sm:hidden">
            {primaryActionButtons}
          </div>
          {(helpText || undoAndBadgeControls) && (
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              {helpText ? (
                <p id={helpId} className="hint mt-0 flex-1 min-w-[12rem]">
                  {helpText}
                </p>
              ) : (
                <span />
              )}
              {undoAndBadgeControls}
            </div>
          )}
        </>
      )}

      {errorMsg && (
        <div
          id={errorId}
          role="alert"
          className="mt-2 p-2.5 rounded-xl bg-warn-soft border border-warn-border text-xs text-ink flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
            <span className="leading-snug min-w-0 break-words">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              focusTextarea();
            }}
            className="min-h-[44px] min-w-[44px] xl:min-h-[32px] xl:min-w-[32px] rounded-lg flex items-center justify-center text-muted hover:text-ink shrink-0 -mt-2 -mr-2 xl:-mt-1 xl:-mr-1"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
