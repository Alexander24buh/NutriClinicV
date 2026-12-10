import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Download, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export default function MigrationModal({
  isOpen,
  localPatients = [],
  onDownloadBackup,
  onConfirmMigrate,
  onSkip,
}) {
  const [backedUp, setBackedUp] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState('');
  const [technicalDetail, setTechnicalDetail] = useState('');
  const [doneCount, setDoneCount] = useState(null);

  const dialogRef = useRef(null);
  const errorRef = useRef(null);
  const previousFocusRef = useRef(null);
  const migratingRef = useRef(migrating);
  const onSkipRef = useRef(onSkip);

  useEffect(() => {
    migratingRef.current = migrating;
  }, [migrating]);

  useEffect(() => {
    onSkipRef.current = onSkip;
  }, [onSkip]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setTechnicalDetail('');
    setDoneCount(null);
    setBackedUp(false);
    setMigrating(false);
  }, [isOpen]);

  // Efecto 1 (solo al abrir/cerrar): bloqueo de scroll, captura de foco inicial y restauración al cerrar
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const container = dialogRef.current;
      if (!container) return;
      const focusables = container.querySelectorAll(FOCUSABLE_SELECTOR);
      if (focusables.length > 0 && focusables[0] instanceof HTMLElement) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  // Efecto 2: listener de teclado (Escape + focus trap Tab/Shift+Tab) sin re-enfocar ni alterar overflow
  useEffect(() => {
    if (!isOpen) return;

    const handleKey = (e) => {
      if (e.key === 'Escape' && !migratingRef.current) {
        e.preventDefault();
        if (onSkipRef.current) onSkipRef.current();
        return;
      }
      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el instanceof HTMLElement && el.offsetParent !== null
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  // Auto-scroll hacia la alerta de error en móviles o pantallas de baja altura
  useEffect(() => {
    if (error && errorRef.current && typeof errorRef.current.scrollIntoView === 'function') {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [error]);

  if (!isOpen) return null;

  const handleBackup = () => {
    if (onDownloadBackup) onDownloadBackup();
    setBackedUp(true);
  };

  const handleMigrate = async () => {
    if (migrating || localPatients.length === 0) return;
    setError('');
    setTechnicalDetail('');
    setMigrating(true);
    try {
      const res = await onConfirmMigrate();
      if (res && res.success) {
        setDoneCount(res.count ?? localPatients.length);
      } else {
        setError(
          res?.error ||
            'No se pudieron migrar tus expedientes en este momento. Tus datos locales siguen intactos; puedes descargar un respaldo JSON e intentarlo más tarde.'
        );
        setTechnicalDetail(res?.technicalError || '');
      }
    } catch (e) {
      setError(
        'Ocurrió un error inesperado al migrar tus expedientes. Tus datos locales siguen intactos; descarga tu respaldo JSON e intenta nuevamente.'
      );
      setTechnicalDetail(String(e?.message || ''));
    } finally {
      setMigrating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-modal-title"
      aria-describedby="migration-modal-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget && !migrating) onSkip();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="card max-w-lg w-full min-w-0 p-4 sm:p-6 max-h-[90dvh] overflow-y-auto shadow-2xl grid gap-4 outline-none"
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-line min-w-0">
          <div className="min-w-0 flex-1">
            <h3 id="migration-modal-title" className="h3 mb-0.5">
              Migrar expedientes locales a tu cuenta
            </h3>
            <p id="migration-modal-desc" className="text-xs sm:text-[13px] text-muted leading-relaxed">
              Detectamos <strong>{localPatients.length} paciente(s)</strong> guardados localmente en este navegador antes de iniciar sesión.
            </p>
          </div>
          {doneCount == null && (
            <button
              type="button"
              className="btn btn-sm p-0 min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] shrink-0"
              onClick={onSkip}
              disabled={migrating}
              aria-label="Cerrar asistente de migración"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {doneCount != null ? (
          <div className="grid gap-3 min-w-0">
            <div
              className="min-w-0 p-3.5 rounded-xl border border-ok-border bg-ok-soft text-xs sm:text-[13px] text-brand-dark leading-relaxed flex items-start gap-2.5"
              role="status"
            >
              <CheckCircle2 className="w-4 h-4 text-ok shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <strong>¡Migración completada!</strong> Se sincronizaron <strong>{doneCount} expediente(s)</strong> a tu cuenta privada en la nube sin duplicados.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-primary min-h-[44px] w-full"
              onClick={onSkip}
            >
              Continuar a NutriClínica
            </button>
          </div>
        ) : (
          <>
            <div className="min-w-0 p-3.5 rounded-xl border border-line bg-sunken text-xs sm:text-[13px] text-muted leading-relaxed grid gap-1.5">
              <div className="font-semibold text-ink flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                Migración segura sin pérdida de datos
              </div>
              <ul className="list-disc pl-4 grid gap-1">
                <li>Tus expedientes locales <strong>no se borrarán</strong> hasta confirmar el guardado seguro en la nube.</li>
                <li>Se evita cualquier duplicación mediante el identificador único de cada paciente.</li>
                <li>Recomendamos descargar primero una copia JSON preventiva.</li>
              </ul>
            </div>

            {error && (
              <div
                ref={errorRef}
                className="min-w-0 p-3.5 rounded-xl border border-crit-border bg-crit-soft text-xs sm:text-[13px] text-crit leading-relaxed grid gap-2"
                role="alert"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{error}</span>
                </div>
                {technicalDetail && (
                  <details className="min-w-0 pl-6 text-[11px] text-crit/90">
                    <summary className="inline-flex items-center py-1.5 min-h-[36px] cursor-pointer font-medium hover:underline select-none">
                      Ver detalle técnico para soporte
                    </summary>
                    <div className="mt-1.5 p-2 rounded-lg bg-surface/80 border border-crit-border font-mono text-[11px] break-words [overflow-wrap:anywhere]">
                      {technicalDetail}
                    </div>
                  </details>
                )}
              </div>
            )}

            <div className="grid gap-2.5 min-w-0">
              <button
                type="button"
                className={`btn min-h-[44px] py-2.5 w-full justify-start sm:justify-center text-left sm:text-center ${
                  backedUp ? 'border-ok-border bg-ok-soft text-brand-dark font-medium' : ''
                }`}
                onClick={handleBackup}
                disabled={migrating}
              >
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 border ${
                    backedUp
                      ? 'bg-ok text-brand-ink border-ok'
                      : 'bg-sunken text-ink border-line'
                  }`}
                  aria-hidden="true"
                >
                  {backedUp ? <Check className="w-3 h-3" /> : '1'}
                </span>
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  {backedUp
                    ? 'Respaldo JSON descargado'
                    : 'Descargar respaldo JSON preventivo'}
                </span>
              </button>

              <button
                type="button"
                className="btn btn-primary min-h-[44px] py-2.5 w-full justify-start sm:justify-center text-left sm:text-center"
                onClick={handleMigrate}
                disabled={migrating || localPatients.length === 0}
              >
                <span
                  className="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 bg-brand-ink/15 text-brand-ink border border-brand-ink/25"
                  aria-hidden="true"
                >
                  2
                </span>
                {migrating ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  {migrating
                    ? 'Migrando a la nube...'
                    : `Migrar ${localPatients.length} paciente(s) a mi cuenta`}
                </span>
              </button>

              <button
                type="button"
                className="btn btn-sm min-h-[44px] xl:min-h-[36px] py-2.5 mt-1 w-full bg-transparent border-transparent hover:border-line text-muted"
                onClick={onSkip}
                disabled={migrating}
              >
                Omitir por ahora (mantener respaldo local sin subir)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
