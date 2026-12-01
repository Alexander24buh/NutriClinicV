import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, RefreshCw, ShieldCheck, Upload, X } from 'lucide-react';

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
  const [doneCount, setDoneCount] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !migrating) onSkip();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, migrating, onSkip]);

  if (!isOpen) return null;

  const handleBackup = () => {
    if (onDownloadBackup) onDownloadBackup();
    setBackedUp(true);
  };

  const handleMigrate = async () => {
    setError('');
    setMigrating(true);
    const res = await onConfirmMigrate();
    setMigrating(false);
    if (res && res.success) {
      setDoneCount(res.count ?? localPatients.length);
    } else {
      setError(res?.error || 'Ocurrió un error al migrar los expedientes. Tus datos locales siguen intactos.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-modal-title"
      onClick={e => { if (e.target === e.currentTarget && !migrating) onSkip(); }}
    >
      <div className="card max-w-lg w-full p-5 sm:p-6 max-h-[90vh] overflow-y-auto shadow-2xl grid gap-4">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
          <div className="min-w-0">
            <h3 id="migration-modal-title" className="h3 mb-0.5">Migrar expedientes locales a tu cuenta</h3>
            <p className="text-xs text-muted leading-relaxed">
              Detectamos <strong>{localPatients.length} paciente(s)</strong> guardados localmente en este navegador antes de iniciar sesión.
            </p>
          </div>
          {doneCount == null && (
            <button
              type="button"
              className="btn btn-sm min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px] shrink-0"
              onClick={onSkip}
              disabled={migrating}
              aria-label="Cerrar asistente de migración"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {doneCount != null ? (
          <div className="grid gap-3">
            <div className="p-3.5 rounded-lg border border-ok bg-ok-soft text-xs text-ok leading-relaxed flex items-start gap-2" role="status">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>¡Migración completada!</strong> Se sincronizaron <strong>{doneCount} expediente(s)</strong> a tu cuenta privada en la nube sin duplicados.
              </span>
            </div>
            <button type="button" className="btn btn-primary min-h-[44px] w-full" onClick={onSkip}>
              Continuar a NutriClínica
            </button>
          </div>
        ) : (
          <>
            <div className="p-3 rounded-lg border border-line bg-sunken text-xs text-muted leading-relaxed grid gap-1.5">
              <div className="font-semibold text-ink flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-brand shrink-0" />
                Migración segura sin pérdida de datos
              </div>
              <ul className="list-disc pl-4 grid gap-1">
                <li>Tus expedientes locales <strong>no se borrarán</strong> hasta confirmar el guardado seguro en la nube.</li>
                <li>Se evita cualquier duplicación mediante el identificador único de cada paciente.</li>
                <li>Recomendamos descargar primero una copia JSON preventiva.</li>
              </ul>
            </div>

            {error && (
              <div className="p-3 rounded-lg border border-crit bg-crit-soft text-xs text-crit leading-relaxed flex items-start gap-2" role="alert">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid gap-2.5">
              <button
                type="button"
                className={`btn min-h-[44px] py-2.5 w-full text-left sm:text-center ${backedUp ? 'border-ok bg-ok-soft text-ok font-medium' : ''}`}
                onClick={handleBackup}
                disabled={migrating}
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{backedUp ? 'Paso 1 completado: Respaldo JSON descargado ✓' : 'Paso 1: Descargar respaldo JSON preventivo'}</span>
              </button>

              <button
                type="button"
                className="btn btn-primary min-h-[44px] py-2.5 w-full text-left sm:text-center"
                onClick={handleMigrate}
                disabled={migrating}
              >
                {migrating ? <RefreshCw className="w-4 h-4 animate-spin shrink-0" /> : <Upload className="w-4 h-4 shrink-0" />}
                <span>{migrating ? 'Migrando a la nube...' : `Paso 2: Migrar ${localPatients.length} paciente(s) a mi cuenta`}</span>
              </button>

              <button
                type="button"
                className="btn btn-sm min-h-[44px] lg:min-h-[36px] w-full text-muted"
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
