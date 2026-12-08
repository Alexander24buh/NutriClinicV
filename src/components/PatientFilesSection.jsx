import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  AlertTriangle, CheckCircle2, Download, ExternalLink, FileImage, FileSpreadsheet,
  FileText, FolderLock, Loader2, Paperclip, RefreshCw, ShieldCheck, Trash2, Upload, X
} from 'lucide-react';
import {
  MAX_PATIENT_FILE_BYTES,
  deletePatientFile,
  getSignedPatientFileUrl,
  listPatientFiles,
  uploadPatientFile,
  validatePatientFile,
} from '../lib/supabase.js';

const ACCEPT_ATTR = [
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.docx',
  '.xlsx',
  'application/pdf',
  'image/jpeg',
  'image/png',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
].join(',');

function formatFileSize(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateEs(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-SV', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 16).replace('T', ' ');
  }
}

function getFileTypeMeta(mimeType, fileName = '') {
  const mime = String(mimeType || '').toLowerCase();
  const ext = String(fileName || '').toLowerCase().split('.').pop();
  if (mime === 'application/pdf' || ext === 'pdf') {
    return { label: 'PDF', Icon: FileText, badgeClass: 'low', canInlineView: true };
  }
  if (mime.startsWith('image/') || ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
    return { label: 'IMG', Icon: FileImage, badgeClass: 'ok', canInlineView: true };
  }
  if (mime.includes('spreadsheet') || ext === 'xlsx') {
    return { label: 'XLSX', Icon: FileSpreadsheet, badgeClass: 'ok', canInlineView: false };
  }
  return { label: 'DOCX', Icon: FileText, badgeClass: 'low', canInlineView: false };
}

export default function PatientFilesSection({ patient, userId, isCloudActive }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [busyAction, setBusyAction] = useState(null); // { id, action: 'view' | 'download' | 'delete' }
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const inputRef = useRef(null);
  const requestSeqRef = useRef(0);

  const patientId = patient?.id || null;

  const loadFiles = useCallback(async () => {
    if (!isCloudActive || !userId || !patientId) {
      setFiles([]);
      setLoading(false);
      return;
    }
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    const res = await listPatientFiles(patientId);
    if (requestSeqRef.current !== seq) return;
    setLoading(false);
    if (res.success) {
      setFiles(res.files || []);
    } else {
      setFiles([]);
      setError(res.error || 'No se pudieron cargar los archivos clínicos.');
    }
  }, [isCloudActive, userId, patientId]);

  useEffect(() => {
    setConfirmDeleteId(null);
    setBusyAction(null);
    setError('');
    setInfo('');
    loadFiles();
  }, [loadFiles]);

  const processUpload = async (file) => {
    if (!file || uploading) return;
    setError('');
    setInfo('');

    const check = validatePatientFile(file);
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setUploading(true);
    const res = await uploadPatientFile(patient, file, userId);
    setUploading(false);

    if (!res.success) {
      setError(res.error || 'No se pudo subir el archivo.');
      return;
    }

    setFiles(prev => [res.file, ...prev]);
    setInfo(`Archivo "${res.file.file_name}" guardado de forma privada.`);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await processUpload(file);
    }
  };

  const handleDragOver = (e) => {
    if (!isCloudActive || uploading) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isCloudActive || uploading) return;
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      await processUpload(dropped);
    }
  };

  const handleOpenOrDownload = async (fileRec, download = false) => {
    setError('');
    setInfo('');
    setBusyAction({ id: fileRec.id, action: download ? 'download' : 'view' });
    const res = await getSignedPatientFileUrl(fileRec, { download });
    setBusyAction(null);

    if (!res.success || !res.signedUrl) {
      setError(res.error || 'No se pudo generar el enlace temporal seguro.');
      return;
    }

    if (download) {
      const a = document.createElement('a');
      a.href = res.signedUrl;
      a.download = fileRec.file_name || 'archivo';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }

    const win = window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    if (!win) {
      const a = document.createElement('a');
      a.href = res.signedUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  const handleDelete = async (fileRec) => {
    setError('');
    setInfo('');
    setBusyAction({ id: fileRec.id, action: 'delete' });
    const res = await deletePatientFile(fileRec, userId);
    setBusyAction(null);
    setConfirmDeleteId(null);

    if (!res.success) {
      setError(res.error || 'No se pudo eliminar el archivo.');
      return;
    }

    setFiles(prev => prev.filter(item => item.id !== fileRec.id));
    setInfo(`Archivo "${fileRec.file_name}" eliminado permanentemente.`);
  };

  return (
    <section
      className={`card p-5 grid gap-4 transition-colors ${isDragging ? 'border-brand bg-brand-soft/40' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="grid gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h3 className="h3 mb-0 flex items-center gap-2">
              <Paperclip className="w-4 h-4 text-brand shrink-0" />
              <span>Archivos clínicos</span>
            </h3>
            <span className="pill ok">
              <FolderLock className="w-3 h-3 shrink-0" /> Privado · 60 s
            </span>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Laboratorios, recetas, imágenes o planes (PDF, JPG, PNG, DOCX, XLSX · máx. {Math.round(MAX_PATIENT_FILE_BYTES / (1024 * 1024))} MB).
          </p>
        </div>

        {isCloudActive && (
          <div className="flex items-center gap-2.5 w-full">
            <button
              type="button"
              className="btn btn-primary btn-sm flex-1 min-h-[44px] xl:min-h-[38px] px-3.5"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Subiendo...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Subir archivo</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-sm min-h-[44px] min-w-[44px] xl:min-h-[38px] xl:min-w-[38px] shrink-0"
              onClick={loadFiles}
              disabled={loading || uploading}
              title="Actualizar lista de archivos"
              aria-label="Actualizar lista de archivos"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT_ATTR}
              onChange={handleFileChange}
              className="hidden"
              aria-label="Seleccionar archivo clínico para subir"
            />
          </div>
        )}
      </div>

      {!isCloudActive && (
        <div className="p-3.5 rounded-xl border border-line bg-sunken text-xs text-muted leading-relaxed flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-brand shrink-0 mt-0.5" />
          <span>
            El repositorio privado de documentos clínicos requiere una sesión activa conectada a Supabase Storage. Inicia sesión en modo nube para adjuntar archivos a este expediente.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 rounded-xl border border-crit-border bg-crit-soft text-xs text-crit flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 flex-1 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-snug break-words [overflow-wrap:anywhere]">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError('')}
            className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] -my-2 -mr-2 flex items-center justify-center shrink-0"
            aria-label="Cerrar alerta"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {info && (
        <div role="status" className="p-3 rounded-xl border border-ok-border bg-ok-soft text-xs text-brand-dark flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 flex-1 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-ok" />
            <span className="leading-snug break-words [overflow-wrap:anywhere]">{info}</span>
          </div>
          <button
            type="button"
            onClick={() => setInfo('')}
            className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] -my-2 -mr-2 flex items-center justify-center shrink-0"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isCloudActive && (
        <>
          {loading && files.length === 0 ? (
            <div className="p-4 rounded-xl border border-line bg-sunken text-xs text-muted flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>Cargando archivos del expediente...</span>
            </div>
          ) : files.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-line bg-sunken/60 text-center grid gap-2.5">
              <div className="text-xs font-medium text-ink">
                {isDragging ? 'Suelta el archivo aquí para subirlo' : 'Sin archivos adjuntos'}
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Arrastra un documento aquí o selecciona exámenes, recetas o planes para guardarlos con enlaces privados temporales.
              </p>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] xl:min-h-[36px] mx-auto"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Subir primer documento</span>
              </button>
            </div>
          ) : (
            <ul className="grid gap-2.5" aria-label="Lista de archivos del paciente">
              {files.map(fileRec => {
                const { label, Icon, badgeClass, canInlineView } = getFileTypeMeta(fileRec.mime_type, fileRec.file_name);
                const isThisBusy = busyAction?.id === fileRec.id;
                const isViewing = isThisBusy && busyAction.action === 'view';
                const isDownloading = isThisBusy && busyAction.action === 'download';
                const isDeleting = isThisBusy && busyAction.action === 'delete';
                const isConfirming = confirmDeleteId === fileRec.id;

                return (
                  <li
                    key={fileRec.id}
                    className="p-3 rounded-xl border border-line bg-sunken/50 grid gap-2.5 min-w-0"
                  >
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4 text-brand" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-sm font-medium text-ink break-words [overflow-wrap:anywhere] line-clamp-2"
                          title={fileRec.file_name}
                        >
                          {fileRec.file_name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-muted tabular-nums">
                          <span className={`pill ${badgeClass}`}>{label}</span>
                          <span>{formatFileSize(fileRec.file_size)}</span>
                          <span>·</span>
                          <span>{formatDateEs(fileRec.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 w-full pt-2.5 border-t border-line/60">
                      {isConfirming ? (
                        <>
                          <span className="text-xs text-crit font-medium w-full">
                            ¿Eliminar este archivo permanentemente?
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm flex-1 min-h-[44px] xl:min-h-[36px] text-xs"
                            disabled={isThisBusy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger flex-1 min-h-[44px] xl:min-h-[36px] text-xs"
                            disabled={isThisBusy}
                            onClick={() => handleDelete(fileRec)}
                          >
                            {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : 'Sí, eliminar'}
                          </button>
                        </>
                      ) : (
                        <>
                          {canInlineView && (
                            <button
                              type="button"
                              className="btn btn-sm flex-1 min-h-[44px] xl:min-h-[36px] text-xs"
                              disabled={isThisBusy}
                              onClick={() => handleOpenOrDownload(fileRec, false)}
                              title="Abrir vista previa con enlace temporal de 60 segundos"
                            >
                              {isViewing ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ExternalLink className="w-3.5 h-3.5 shrink-0" />}
                              <span>Ver</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm flex-1 min-h-[44px] xl:min-h-[36px] text-xs"
                            disabled={isThisBusy}
                            onClick={() => handleOpenOrDownload(fileRec, true)}
                            title="Descargar archivo con enlace temporal de 60 segundos"
                          >
                            {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Download className="w-3.5 h-3.5 shrink-0" />}
                            <span>Descargar</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] ml-auto text-crit hover:bg-crit-soft shrink-0"
                            disabled={isThisBusy}
                            onClick={() => setConfirmDeleteId(fileRec.id)}
                            title="Eliminar archivo"
                            aria-label={`Eliminar ${fileRec.file_name}`}
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
