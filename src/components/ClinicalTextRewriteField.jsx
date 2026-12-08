import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, RotateCcw, Loader2, AlertTriangle, X } from 'lucide-react';
import { getAuthSession } from '../lib/supabase.js';

export default function ClinicalTextRewriteField({
  id,
  label,
  patientId,
  value,
  onChange,
  rows = 3,
  placeholder = 'Ej. Paciente refiere dolor abdominal desde el lunes, sin alergias...'
}) {
  const [loading, setLoading] = useState(false);
  const [originalText, setOriginalText] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const abortRef = useRef(null);

  // Reiniciar estado local y cancelar solicitudes pendientes al cambiar de paciente
  useEffect(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setLoading(false);
    setOriginalText(null);
    setErrorMsg('');
  }, [patientId]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  const currentVal = value ?? '';
  const trimmed = currentVal.trim();

  const handleConvert = async () => {
    if (!trimmed || loading) return;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setErrorMsg('');
    const snapshotOriginal = currentVal;

    try {
      const session = await getAuthSession();
      if (!session?.access_token) {
        throw new Error('Tu sesión ha expirado o no está activa. Inicia sesión para usar la redacción clínica.');
      }

      const res = await fetch('/api/formatear-nota', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        // Privacidad: enviar únicamente el contenido de este campo, sin datos identificativos
        body: JSON.stringify({ texto: trimmed }),
        signal: ctrl.signal
      });

      const data = await res.json().catch(() => null);
      if (ctrl.signal.aborted || abortRef.current !== ctrl) return;

      if (!res.ok) {
        throw new Error(
          data?.error || `No se pudo convertir el texto en este momento (error ${res.status}).`
        );
      }

      const formatted = typeof data?.textoFormateado === 'string' ? data.textoFormateado.trim() : '';
      if (!formatted) {
        throw new Error('No se recibió una respuesta válida del servidor. Su texto original se mantiene intacto.');
      }

      setOriginalText(snapshotOriginal);
      onChange(formatted);
    } catch (err) {
      if (err?.name === 'AbortError' || ctrl.signal.aborted || abortRef.current !== ctrl) return;
      setErrorMsg(
        err?.message || 'Error de conexión con el servidor. Su texto original se mantiene intacto.'
      );
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleUndo = () => {
    if (originalText === null) return;
    onChange(originalText);
    setOriginalText(null);
    setErrorMsg('');
  };

  return (
    <div className="min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-1.5">
        <label htmlFor={id} className="lbl mb-0">
          {label}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          {originalText !== null && !loading && (
            <button
              type="button"
              onClick={handleUndo}
              className="btn btn-sm min-h-[44px] lg:min-h-[34px] text-xs flex items-center gap-1.5 text-muted hover:text-ink"
              title="Volver a la versión coloquial anterior"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Deshacer</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleConvert}
            disabled={!trimmed || loading}
            className="btn btn-sm min-h-[44px] lg:min-h-[34px] text-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand shrink-0" />
                <span>Redactando...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>Convertir a lenguaje clínico</span>
              </>
            )}
          </button>
        </div>
      </div>

      <textarea
        id={id}
        className={`inp text-base lg:text-sm ${loading ? 'opacity-75' : ''}`}
        rows={rows}
        value={currentVal}
        readOnly={loading}
        aria-busy={loading}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
      />

      {errorMsg && (
        <div
          role="alert"
          className="mt-2 p-2.5 rounded-lg bg-warn-soft border border-warn text-xs text-ink flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center text-muted hover:text-ink shrink-0 -mt-2 -mr-2 lg:-mt-1 lg:-mr-1"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
