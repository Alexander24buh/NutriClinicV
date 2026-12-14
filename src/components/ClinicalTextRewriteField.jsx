import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, RotateCcw, Loader2, AlertTriangle, X, Check } from 'lucide-react';
import { getValidAuthSession } from '../lib/supabase.js';

export default function ClinicalTextRewriteField({
  id,
  label,
  patientId,
  resetKey,
  value,
  onChange,
  onLoadingChange,
  rows = 3,
  placeholder = 'Ej. Paciente refiere dolor abdominal desde el lunes, sin alergias...',
  buttonLabel = 'Traducir a lenguaje clínico',
  compact = false,
  ariaDescribedBy,
  textareaClassName = '',
  headerSlot = null,
  textareaRef = null
}) {
  const [loading, setLoading] = useState(false);
  const [originalText, setOriginalText] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const abortRef = useRef(null);
  const onLoadingChangeRef = useRef(onLoadingChange);

  useEffect(() => {
    onLoadingChangeRef.current = onLoadingChange;
  }, [onLoadingChange]);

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

  const currentVal = value ?? '';
  const trimmed = currentVal.trim();

  const handleCancel = () => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    abortRef.current = null;
    updateLoading(false);
    setStatusMsg('Redacción en lenguaje clínico cancelada.');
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
    setStatusMsg('Redactando en lenguaje clínico...');
    const snapshotOriginal = currentVal;

    try {
      const auth = await getValidAuthSession();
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
          return await fetch('/api/formatear-nota', {
            method: 'POST',
            headers,
            // Privacidad: enviar únicamente el contenido de este campo, sin datos identificativos
            body: JSON.stringify({ texto: trimmed }),
            signal: ctrl.signal
          });
        } catch (fetchErr) {
          if (fetchErr?.name === 'AbortError') throw fetchErr;
          throw new Error('No se pudo conectar con el servidor de redacción. Verifica tu conexión a internet. Tu texto original se mantiene intacto.');
        }
      };

      let res = await sendRewrite(auth.accessToken);
      if (res.status === 401 && auth.configured && !ctrl.signal.aborted) {
        const refreshed = await getValidAuthSession({ forceRefresh: true });
        if (refreshed.accessToken && !ctrl.signal.aborted) {
          res = await sendRewrite(refreshed.accessToken);
        } else if (refreshed.networkError) {
          throw new Error(
            refreshed.error || 'No se pudo renovar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.'
          );
        }
      }

      const data = await res.json().catch(() => null);
      if (ctrl.signal.aborted || abortRef.current !== ctrl) return;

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

      setOriginalText(snapshotOriginal);
      setStatusMsg('Texto traducido a lenguaje clínico. Puedes pulsar Deshacer para volver al texto original.');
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
    if (originalText === null || loading) return;
    onChange(originalText);
    setOriginalText(null);
    setErrorMsg('');
    setStatusMsg('Texto original restaurado.');
  };

  const errorId = `${id}-error`;
  const describedByCombined = [ariaDescribedBy, errorMsg ? errorId : ''].filter(Boolean).join(' ') || undefined;

  const actionButtons = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleConvert}
        disabled={!trimmed || loading}
        className={`btn btn-sm min-h-[44px] lg:min-h-[34px] text-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
          compact
            ? 'border-brand/45 bg-brand-soft text-brand-dark font-semibold hover:bg-brand-soft/80'
            : ''
        }`}
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin text-current shrink-0" />
            <span>Redactando...</span>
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
          className="btn btn-sm min-h-[44px] lg:min-h-[34px] text-xs flex items-center gap-1 text-muted hover:text-ink"
        >
          <X className="w-3.5 h-3.5 shrink-0" />
          <span>Cancelar</span>
        </button>
      )}

      {originalText !== null && !loading && (
        <>
          <button
            type="button"
            onClick={handleUndo}
            className="btn btn-sm min-h-[44px] lg:min-h-[34px] text-xs flex items-center gap-1.5 text-muted hover:text-ink"
            title="Volver a la versión coloquial anterior"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Deshacer</span>
          </button>
          <span className="pill ok text-[11px] py-0.5 px-2 inline-flex items-center gap-1">
            <Check className="w-3 h-3 shrink-0" />
            <span>Versión clínica</span>
          </span>
        </>
      )}
    </div>
  );

  return (
    <div className="min-w-0">
      <span className="sr-only" aria-live="polite">
        {statusMsg}
      </span>

      {compact ? (
        <label htmlFor={id} className="lbl text-xs">
          {label}
        </label>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-1.5">
          <label htmlFor={id} className="lbl mb-0">
            {label}
          </label>
          {actionButtons}
        </div>
      )}

      {headerSlot && (
        <div className="mb-2">
          {headerSlot}
        </div>
      )}

      <textarea
        ref={textareaRef}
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

      {compact && (
        <div className="mt-2">
          {actionButtons}
        </div>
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
            onClick={() => setErrorMsg('')}
            className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] rounded-lg flex items-center justify-center text-muted hover:text-ink shrink-0 -mt-2 -mr-2 lg:-mt-1 lg:-mr-1"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
