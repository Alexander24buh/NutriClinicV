import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  FileText, Download, Copy, Printer, Check, X, Edit3, Eye, RotateCcw,
  Building2, Calendar, Sparkles, SlidersHorizontal, AlertTriangle
} from 'lucide-react';
import {
  ANTRO_ESTIMATION_PRESETS,
  getClinicalNotePrefsKey,
  generateClinicalNoteData,
  downloadClinicalNoteDocx,
  parseRawClinicalNoteLines,
  splitLabelValue
} from '../lib/clinicalNoteEngine.js';

const loadNotePrefs = (userId) => {
  try {
    const raw = localStorage.getItem(getClinicalNotePrefsKey(userId));
    if (!raw) return { titularNota: '', responsable: '' };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { titularNota: '', responsable: '' };
    }
    return {
      titularNota: typeof parsed.titularNota === 'string' ? parsed.titularNota : '',
      responsable: typeof parsed.responsable === 'string' ? parsed.responsable : ''
    };
  } catch {
    return { titularNota: '', responsable: '' };
  }
};

const saveNotePrefs = (userId, prefs) => {
  try {
    const payload = {
      titularNota: typeof prefs?.titularNota === 'string' ? prefs.titularNota : '',
      responsable: typeof prefs?.responsable === 'string' ? prefs.responsable : ''
    };
    localStorage.setItem(getClinicalNotePrefsKey(userId), JSON.stringify(payload));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
};

const escapeHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const PRESET_IDS = new Set(ANTRO_ESTIMATION_PRESETS.map(p => p.id));

const renderLabelValue = (line) => {
  const { label, value } = splitLabelValue(line);
  if (!label) return <span>{line}</span>;
  return (
    <>
      <strong className="font-semibold text-ink">{label.trimEnd()}</strong>{' '}
      <span>{value}</span>
    </>
  );
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

export default function ClinicalNoteModal({ isOpen, onClose, p, c, set, upd, userId = null }) {
  const g = p?.gen || {};
  const a = p?.antro || {};
  const b = p?.bio || {};
  const d = p?.dieta || {};

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const copiedTimerRef = useRef(null);

  // Estado local para los metadatos hospitalarios (sin inyectar defaults en el expediente si no se editan)
  const [titularNota, setTitularNota] = useState('');
  const [responsable, setResponsable] = useState('');
  const [servicio, setServicio] = useState('');
  const [cama, setCama] = useState('');
  const [deih, setDeih] = useState('');
  const [diaEvolucion, setDiaEvolucion] = useState('');
  const [orientacion, setOrientacion] = useState('');
  const [obstetricos, setObstetricos] = useState('');
  const [fechaExamenes, setFechaExamenes] = useState('');
  const [notasDieteticas, setNotasDieteticas] = useState('');
  const [metodoPreset, setMetodoPreset] = useState('');
  const [metodoCustom, setMetodoCustom] = useState('');

  // Preferencias recordadas de titular/autor para vista previa sin mutar el expediente
  const [prefDefaults, setPrefDefaults] = useState({ titularNota: '', responsable: '' });

  // Opciones opcionales (desactivadas por defecto para respetar el formato hospitalario conciso)
  const [includeDetailedMacros, setIncludeDetailedMacros] = useState(false);
  const [includeEducation, setIncludeEducation] = useState(false);

  // Pestaña móvil/tablet (< lg): abre en Vista previa para revisión inmediata
  const [mobileTab, setMobileTab] = useState('preview');

  // Modo de edición libre de la nota
  const [isEditingRaw, setIsEditingRaw] = useState(false);
  const [hasRawEdits, setHasRawEdits] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [customText, setCustomText] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [actionError, setActionError] = useState('');

  const resolvedMetodoEstimacion = metodoPreset === '__custom__' ? metodoCustom : metodoPreset;

  const defaultOrientacionPlaceholder = g.sexo === 'F'
    ? 'orientada y colaboradora durante el interrogatorio'
    : 'orientado y colaborador durante el interrogatorio';

  // Sincronizar campos al abrir el modal o cambiar de paciente/usuario
  useEffect(() => {
    if (!isOpen) return;
    const prefs = loadNotePrefs(userId);
    setPrefDefaults(prefs);

    // Mantener estado fiel al expediente; los fallbacks visuales solo se aplican en preview o si el usuario edita
    setTitularNota(g.titularNota || '');
    setResponsable(g.responsable || '');
    setServicio(g.servicio || '');
    setCama(g.cama || '');
    setDeih(g.deih || '');
    setDiaEvolucion(g.diaEvolucion || '');
    setOrientacion(g.orientacion || '');
    setObstetricos(g.obstetricos || '');
    setNotasDieteticas(d.notas || '');

    const savedMetodo = a.metodoEstimacion || '';
    if (!savedMetodo || PRESET_IDS.has(savedMetodo)) {
      setMetodoPreset(savedMetodo);
      setMetodoCustom('');
    } else {
      setMetodoPreset('__custom__');
      setMetodoCustom(savedMetodo);
    }

    setMobileTab('preview');
    setIsEditingRaw(false);
    setHasRawEdits(false);
    setConfirmRestore(false);
    setActionError('');
  }, [isOpen, p?.id, userId]);

  // Sincronizar únicamente la fecha de exámenes sin reiniciar otros campos no guardados
  useEffect(() => {
    if (!isOpen) return;
    setFechaExamenes(b.fecha || '');
  }, [isOpen, p?.id, b.fecha]);

  // Limpiar temporizador de copiado al desmontar o cerrar
  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Bloqueo de scroll del body y restauración de foco al abrir/cerrar
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  // Guardar solo si realmente hubo cambios respecto al expediente actual (evita escrituras fantasma a Supabase)
  const syncHospitalMetadata = useCallback(() => {
    const effectiveTitular = titularNota.trim() || prefDefaults.titularNota;
    const effectiveResponsable = responsable.trim() || prefDefaults.responsable;

    if (titularNota.trim() || responsable.trim()) {
      saveNotePrefs(userId, {
        titularNota: effectiveTitular,
        responsable: effectiveResponsable
      });
    }

    const hasChanges =
      (g.titularNota || '') !== titularNota ||
      (g.responsable || '') !== responsable ||
      (g.servicio || '') !== servicio ||
      (g.cama || '') !== cama ||
      (g.deih || '') !== deih ||
      (g.diaEvolucion || '') !== diaEvolucion ||
      (g.orientacion || '') !== orientacion ||
      (g.obstetricos || '') !== obstetricos ||
      (a.metodoEstimacion || '') !== resolvedMetodoEstimacion ||
      (b.fecha || '') !== fechaExamenes ||
      (d.notas || '') !== notasDieteticas;

    if (!hasChanges || !upd) return;

    upd(prev => ({
      ...prev,
      gen: {
        ...(prev.gen || {}),
        titularNota,
        servicio,
        cama,
        deih,
        diaEvolucion,
        responsable,
        orientacion,
        obstetricos
      },
      antro: {
        ...(prev.antro || {}),
        metodoEstimacion: resolvedMetodoEstimacion
      },
      bio: {
        ...(prev.bio || {}),
        fecha: fechaExamenes
      },
      dieta: {
        ...(prev.dieta || {}),
        notas: notasDieteticas
      }
    }));
  }, [
    userId, upd, g, a, b, d, prefDefaults,
    titularNota, servicio, cama, deih, diaEvolucion,
    responsable, orientacion, obstetricos, resolvedMetodoEstimacion,
    fechaExamenes, notasDieteticas
  ]);

  const handleClose = useCallback(() => {
    syncHospitalMetadata();
    onClose();
  }, [syncHospitalMetadata, onClose]);

  // Escape + focus trap dentro del modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
          .filter(el => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  // Objeto paciente temporal con los metadatos y preferencias activas para vista previa en vivo
  const patientWithMeta = useMemo(() => ({
    ...p,
    gen: {
      ...g,
      titularNota: titularNota || prefDefaults.titularNota || 'Licda. Diana Cortez',
      servicio,
      cama,
      deih,
      diaEvolucion,
      responsable: responsable || prefDefaults.responsable || '',
      orientacion,
      obstetricos
    },
    antro: {
      ...a,
      metodoEstimacion: resolvedMetodoEstimacion
    },
    bio: {
      ...b,
      fecha: fechaExamenes
    },
    dieta: {
      ...d,
      notas: notasDieteticas
    }
  }), [
    p, g, a, b, d, prefDefaults, titularNota, servicio, cama, deih, diaEvolucion,
    responsable, orientacion, obstetricos, resolvedMetodoEstimacion,
    fechaExamenes, notasDieteticas
  ]);

  // Generar datos de la nota en tiempo real
  const noteData = useMemo(() => {
    return generateClinicalNoteData(patientWithMeta, c, {
      includeDetailedMacros,
      includeEducation
    });
  }, [patientWithMeta, c, includeDetailedMacros, includeEducation]);

  // Bloques formateados del texto editado manualmente (para vista Formateada coherente)
  const parsedCustomBlocks = useMemo(() => {
    if (!hasRawEdits) return [];
    return parseRawClinicalNoteLines(customText);
  }, [hasRawEdits, customText]);

  // Mantener sincronizado el texto editable mientras no existan ediciones manuales activas
  useEffect(() => {
    if (!hasRawEdits) {
      setCustomText(noteData.fullRawText);
    }
  }, [noteData.fullRawText, hasRawEdits]);

  if (!isOpen) return null;

  const activeRawText = hasRawEdits ? customText : noteData.fullRawText;
  const hasAlteredLabs = Array.isArray(noteData.labEntries) && noteData.labEntries.some(e => e.isAltered);

  // Contexto permanente del paciente para el encabezado fijo
  const edadAnos = g.edad !== '' && g.edad != null ? Number(g.edad) : null;
  const edadMeses = g.edadMeses !== '' && g.edadMeses != null ? Number(g.edadMeses) : null;
  const edadHeaderLabel = edadAnos > 0
    ? `${g.edad} ${edadAnos === 1 ? 'año' : 'años'}${edadMeses > 0 ? ` ${g.edadMeses} m` : ''}`
    : edadMeses > 0
      ? `${g.edadMeses} ${edadMeses === 1 ? 'mes' : 'meses'}`
      : (edadAnos === 0 && edadMeses === 0 ? 'Recién nacido' : 'Edad N/E');
  const sexoHeaderLabel = g.sexo === 'F' ? 'Femenino' : g.sexo === 'M' ? 'Masculino' : 'Sexo N/E';
  const pendingHospitalFields = [!servicio.trim(), !cama.trim(), !deih.trim()].filter(Boolean).length;

  const markCopied = () => {
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 2500);
  };

  // Copiar al portapapeles
  const handleCopy = async () => {
    setActionError('');
    if (hasRawEdits && !customText.trim()) {
      setActionError('La nota editada está vacía. Escriba contenido o restaure la nota automática antes de copiar.');
      return;
    }
    syncHospitalMetadata();
    try {
      await navigator.clipboard.writeText(activeRawText);
      markCopied();
    } catch {
      const ta = document.createElement('textarea');
      ta.value = activeRawText;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      let ok = false;
      try {
        ta.select();
        ok = document.execCommand('copy');
      } finally {
        if (ta.parentNode) ta.parentNode.removeChild(ta);
      }
      if (ok) {
        markCopied();
      } else {
        setActionError('No se pudo copiar al portapapeles en este navegador. Seleccione y copie el texto manualmente.');
      }
    }
  };

  // Descargar Word (.docx)
  const handleDownloadDocx = async () => {
    if (downloading) return;
    setActionError('');
    if (hasRawEdits && !customText.trim()) {
      setActionError('La nota editada está vacía. Escriba contenido o restaure la nota automática antes de descargar.');
      return;
    }
    try {
      setDownloading(true);
      syncHospitalMetadata();
      await downloadClinicalNoteDocx(
        patientWithMeta,
        c,
        noteData,
        hasRawEdits ? customText : null
      );
    } catch (err) {
      console.error('Error al generar Word:', err);
      setActionError('Error al generar el documento Word (.docx): ' + (err?.message || 'Error inesperado'));
    } finally {
      setDownloading(false);
    }
  };

  // Imprimir nota
  const handlePrint = () => {
    setActionError('');
    if (hasRawEdits && !customText.trim()) {
      setActionError('La nota editada está vacía. Escriba contenido o restaure la nota automática antes de imprimir.');
      return;
    }
    syncHospitalMetadata();
    const printWin = window.open('', '_blank');
    if (!printWin) {
      setActionError('El navegador bloqueó la ventana de impresión. Permita ventanas emergentes para este sitio.');
      return;
    }

    const formatBulletHtml = (line) => {
      const { label, value } = splitLabelValue(line);
      if (!label) return `<li>${escapeHtml(line)}</li>`;
      return `<li><span class="label-bold">${escapeHtml(label.trimEnd())}</span> ${escapeHtml(value)}</li>`;
    };

    let bodyHtml = '';
    if (hasRawEdits) {
      bodyHtml = parseRawClinicalNoteLines(customText)
        .map((block) => {
          if (block.type === 'blank') return '<div style="height: 0.35em;"></div>';
          if (block.type === 'list') {
            return `<ul>${block.items.map(formatBulletHtml).join('')}</ul>`;
          }
          if (block.type === 'header') {
            return `<div class="header-bold" style="margin-bottom: ${block.lineIndex === 2 ? '1em' : '0.15em'};">${escapeHtml(block.text)}</div>`;
          }
          if (block.type === 'heading') {
            return `<div class="section-title">${escapeHtml(block.text)}</div>`;
          }
          return `<p>${escapeHtml(block.text)}</p>`;
        })
        .join('');
    } else {
      const labHtml = Array.isArray(noteData.labEntries) && noteData.labEntries.length > 0
        ? `${noteData.labDateShort ? `${escapeHtml(noteData.labDateShort)} ` : ''}${noteData.labEntries.map(e => (e.isAltered ? `<strong>${escapeHtml(e.text)}</strong>` : escapeHtml(e.text))).join(', ')}.`
        : escapeHtml(noteData.datosLaboratorioTexto || '');

      const antroTitleHtml = noteData.antroMethodText
        ? `<span class="label-bold">Datos antropométricos:</span> (${escapeHtml(noteData.antroMethodText)}).`
        : '<span class="label-bold">Datos antropométricos:</span>';

      const eduHtml = noteData.includeEducation && noteData.eduParagraphs.length > 0
        ? `<div class="section-title">Educación alimentaria y nutricional:</div>${noteData.eduParagraphs.map(parr => `<p>${escapeHtml(parr)}</p>`).join('')}`
        : '';

      bodyHtml = `
        <div class="header-bold">${escapeHtml(noteData.headerLine1)}</div>
        <div class="header-bold">${escapeHtml(noteData.headerLine2)}</div>
        <div class="header-bold" style="margin-bottom: 1em;">${escapeHtml(noteData.headerLine3 || 'NUTRICIÓN')}</div>
        <p>${escapeHtml(noteData.parrafoIntro1)}</p>
        <p>${escapeHtml(noteData.parrafoIntro2)}</p>
        <div class="section-title">${escapeHtml(noteData.labHeaderTitle || 'Datos de laboratorio:')}</div>
        <p>${labHtml}</p>
        <div class="section-title-raw">${antroTitleHtml}</div>
        <ul>
          ${noteData.antroLines.map(formatBulletHtml).join('')}
          <li><span class="label-bold">Diagnóstico nutricional:</span> ${escapeHtml(noteData.diagNutri)}</li>
        </ul>
        <div class="section-title">Requerimientos nutricionales:</div>
        <ul>
          ${noteData.reqLines.map(formatBulletHtml).join('')}
        </ul>
        <div class="section-title">Prescripción dietoterapéutica:</div>
        <ul>
          <li>${escapeHtml(noteData.prescripcionTexto)}</li>
        </ul>
        ${eduHtml}
      `;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <title>Nota Nutricional - ${escapeHtml(g.nombre || 'Paciente')}</title>
          <style>
            body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.3; color: #111; margin: 2.5cm; }
            p { margin-top: 0; margin-bottom: 0.7em; text-align: justify; }
            ul { margin-top: 0.25em; margin-bottom: 0.8em; padding-left: 1.4em; }
            li { margin-bottom: 0.2em; }
            .header-bold { font-weight: bold; margin-bottom: 0.15em; }
            .label-bold { font-weight: bold; }
            .section-title { font-weight: bold; margin-top: 0.7em; margin-bottom: 0.2em; }
            .section-title-raw { margin-top: 0.7em; margin-bottom: 0.2em; }
          </style>
        </head>
        <body>${bodyHtml}</body>
      </html>
    `;

    try {
      printWin.document.open();
      printWin.document.write(htmlContent);
      printWin.document.close();
      try { printWin.opener = null; } catch {}
      printWin.onafterprint = () => {
        try {
          if (!printWin.closed) printWin.close();
        } catch {}
      };
      setTimeout(() => {
        try {
          if (!printWin.closed) {
            printWin.focus();
            printWin.print();
          }
        } catch {}
      }, 300);
    } catch (err) {
      console.error('Error al imprimir nota:', err);
      setActionError('No se pudo preparar la vista de impresión: ' + (err?.message || 'Error inesperado'));
    }
  };

  const handleRestoreClick = () => {
    if (!confirmRestore) {
      setConfirmRestore(true);
      return;
    }
    setHasRawEdits(false);
    setConfirmRestore(false);
    setCustomText(noteData.fullRawText);
    setActionError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-5 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clinical-note-modal-title"
      onClick={e => { if (e.target === e.currentTarget) handleClose(); }}
    >
      <div
        ref={dialogRef}
        className="bg-surface rounded-none sm:rounded-xl border-0 sm:border border-line shadow-2xl max-w-6xl w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Encabezado Fijo con Identidad del Paciente */}
        <div className="px-4 sm:px-5 py-3 sm:py-3.5 border-b border-line flex items-center justify-between gap-3 bg-sunken shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-brand" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 id="clinical-note-modal-title" className="h3 mb-0 text-sm sm:text-base truncate">
                  Nota Clínica de Nutrición
                </h3>
                <span className="hidden sm:inline-flex pill ok text-[11px] font-semibold shrink-0">
                  Word (.docx) editable
                </span>
              </div>
              <p className="text-xs text-muted mt-0.5 truncate" title={`${g.nombre || 'Paciente sin nombre'} · ${edadHeaderLabel} · ${sexoHeaderLabel}${g.expediente ? ` · Exp. #${g.expediente}` : ''}`}>
                <span className="font-medium text-ink">{g.nombre || 'Paciente sin nombre'}</span>
                {' · '}
                <span>{edadHeaderLabel}</span>
                {' · '}
                <span>{sexoHeaderLabel}</span>
                {g.expediente ? ` · Exp. #${g.expediente}` : ''}
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-sm min-h-[44px] min-w-[44px] lg:min-h-[38px] lg:min-w-[38px] shrink-0"
            onClick={handleClose}
            aria-label="Cerrar generador de nota clínica"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de Pestañas para Móvil y Tablet (< lg) */}
        <div className="lg:hidden px-4 py-2 border-b border-line bg-surface shrink-0" role="tablist" aria-label="Secciones del generador de nota">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'preview'}
              className={`btn btn-sm min-h-[44px] justify-center text-xs font-semibold ${
                mobileTab === 'preview' ? 'btn-primary' : 'text-muted'
              }`}
              onClick={() => setMobileTab('preview')}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Vista previa / Editar</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'params'}
              className={`btn btn-sm min-h-[44px] justify-center text-xs font-semibold ${
                mobileTab === 'params' ? 'btn-primary' : 'text-muted'
              }`}
              onClick={() => setMobileTab('params')}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>Datos hospitalarios</span>
              {pendingHospitalFields > 0 && mobileTab !== 'params' && (
                <span className="pill na text-[10px] py-0 px-1.5 ml-0.5">{pendingHospitalFields}</span>
              )}
            </button>
          </div>
        </div>

        {/* Cuerpo del Modal (Doble Columna en Desktop / Pestañas en Móvil y Tablet) */}
        <div className="flex-1 overflow-y-auto lg:overflow-hidden p-3.5 sm:p-5 grid gap-5 lg:grid-cols-[22rem_minmax(0,1fr)] min-h-0">

          {/* Columna Izquierda: Parámetros del Entorno Hospitalario */}
          <div className={`${mobileTab === 'params' ? 'block' : 'hidden'} lg:block space-y-3.5 lg:overflow-y-auto lg:pr-1.5 min-h-0`}>
            <div className="p-3.5 sm:p-4 rounded-xl bg-sunken border border-line">
              <div className="flex items-center gap-1.5 font-semibold text-xs text-brand mb-3">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Encabezado y Datos Hospitalarios</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 text-xs">
                <div>
                  <label htmlFor="cn-titular" className="lbl text-xs">Titular de la nota (Nota de)</label>
                  <input
                    id="cn-titular"
                    type="text"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    placeholder={prefDefaults.titularNota || 'Licda. Diana Cortez'}
                    value={titularNota}
                    onChange={e => setTitularNota(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cn-responsable" className="lbl text-xs">Hecho por</label>
                  <input
                    id="cn-responsable"
                    type="text"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    placeholder={prefDefaults.responsable || 'Ej. Rosario Vásquez'}
                    value={responsable}
                    onChange={e => setResponsable(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cn-servicio" className="lbl text-xs">Servicio / Unidad</label>
                  <input
                    id="cn-servicio"
                    type="text"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    placeholder="Ej. Medicina Interna"
                    value={servicio}
                    onChange={e => setServicio(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="cn-cama" className="lbl text-xs">No. Cama</label>
                    <input
                      id="cn-cama"
                      type="text"
                      inputMode="numeric"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                      placeholder="Ej. 05"
                      value={cama}
                      onChange={e => setCama(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="cn-deih" className="lbl text-xs">DEIH</label>
                    <input
                      id="cn-deih"
                      type="text"
                      inputMode="numeric"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                      placeholder="Ej. 3"
                      value={deih}
                      onChange={e => setDeih(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cn-fecha-labs" className="lbl text-xs flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
                    Fecha de exámenes de laboratorio
                  </label>
                  <input
                    id="cn-fecha-labs"
                    type="date"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    value={fechaExamenes}
                    onChange={e => {
                      const v = e.target.value;
                      setFechaExamenes(v);
                      if (set) set('bio.fecha', v);
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="cn-orientacion" className="lbl text-xs">Estado durante el interrogatorio</label>
                  <input
                    id="cn-orientacion"
                    type="text"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    placeholder={defaultOrientacionPlaceholder}
                    value={orientacion}
                    onChange={e => setOrientacion(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor="cn-anamnesis" className="lbl text-xs">Anamnesis alimentaria (refiere)</label>
                  <textarea
                    id="cn-anamnesis"
                    rows={2}
                    className="inp text-base lg:text-sm min-h-[72px] py-2"
                    placeholder="Ej. buena tolerancia vía oral, realiza 3 tiempos de comida..."
                    value={notasDieteticas}
                    onChange={e => setNotasDieteticas(e.target.value)}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-1">
                  <label htmlFor="cn-metodo-antro" className="lbl text-xs">Método de datos antropométricos</label>
                  <select
                    id="cn-metodo-antro"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    value={metodoPreset}
                    onChange={e => setMetodoPreset(e.target.value)}
                  >
                    {ANTRO_ESTIMATION_PRESETS.map(opt => (
                      <option key={opt.id || 'directa'} value={opt.id}>{opt.label}</option>
                    ))}
                    <option value="__custom__">Otro método de estimación...</option>
                  </select>
                  {metodoPreset === '__custom__' && (
                    <input
                      type="text"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px] mt-2"
                      placeholder="Ej. estimados por fórmula de Chumlea"
                      value={metodoCustom}
                      onChange={e => setMetodoCustom(e.target.value)}
                      aria-label="Descripción personalizada del método antropométrico"
                    />
                  )}
                </div>

                <div>
                  <label htmlFor="cn-dia-evolucion" className="lbl text-xs">Día de evolución (opcional)</label>
                  <input
                    id="cn-dia-evolucion"
                    type="text"
                    inputMode="numeric"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                    placeholder="Dejar vacío si no aplica"
                    value={diaEvolucion}
                    onChange={e => setDiaEvolucion(e.target.value)}
                  />
                </div>

                {(g.sexo === 'F' || c.isEmbarazada) && (
                  <div>
                    <label htmlFor="cn-obstetricos" className="lbl text-xs">Antecedentes Gineco-Obstétricos</label>
                    <input
                      id="cn-obstetricos"
                      type="text"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                      placeholder="Ej. G5, P3, A1, V3, AU 40 cm"
                      value={obstetricos}
                      onChange={e => setObstetricos(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Tarjetas Secundarias en 2 columnas en Tablet, 1 columna en Móvil y Desktop */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              <div className="p-3.5 rounded-xl border border-line bg-surface text-xs space-y-2">
                <div className="flex items-center gap-1.5 text-ink font-semibold">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>Secciones opcionales</span>
                </div>
                <label htmlFor="cn-opt-macros" className="chk min-h-[44px] lg:min-h-[38px] text-xs">
                  <input
                    id="cn-opt-macros"
                    type="checkbox"
                    checked={includeDetailedMacros}
                    onChange={e => setIncludeDetailedMacros(e.target.checked)}
                  />
                  <span>Detallar CHO, lípidos, líquidos y kcal/kg</span>
                </label>
                <label htmlFor="cn-opt-edu" className="chk min-h-[44px] lg:min-h-[38px] text-xs">
                  <input
                    id="cn-opt-edu"
                    type="checkbox"
                    checked={includeEducation}
                    onChange={e => setIncludeEducation(e.target.checked)}
                  />
                  <span>Añadir educación alimentaria y recomendaciones</span>
                </label>
              </div>

              <div className="p-3.5 rounded-xl border border-line bg-surface text-xs space-y-1.5 text-muted">
                <div className="flex items-center gap-1.5 text-ink font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>Compatibilidad Word / Docs</span>
                </div>
                <p className="leading-relaxed">
                  Los valores de laboratorio alterados se resaltan en negrita automáticamente. El archivo .docx usa márgenes de 2.54 cm y tipografía Arial.
                </p>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Vista Previa (Hoja Clínica) y Edición */}
          <div className={`${mobileTab === 'preview' ? 'flex' : 'hidden'} lg:flex flex-col min-w-0 min-h-0`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-line shrink-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold text-xs text-ink uppercase tracking-wider shrink-0">
                  Vista Previa
                </span>
                {hasRawEdits && (
                  <span className="pill warn text-[11px]">Editada manualmente</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {hasRawEdits && (
                  <button
                    type="button"
                    className={`btn btn-sm text-xs min-h-[44px] lg:min-h-[36px] px-3 flex items-center gap-1.5 mr-1 ${
                      confirmRestore
                        ? 'btn-danger'
                        : 'bg-warn-soft border-warn-border text-warn font-medium'
                    }`}
                    onClick={handleRestoreClick}
                    onBlur={() => setConfirmRestore(false)}
                    title="Descartar cambios manuales y volver a sincronizar con el expediente"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{confirmRestore ? '¿Confirmar restaurar?' : 'Restaurar'}</span>
                  </button>
                )}

                <div className="flex items-center gap-1.5" role="group" aria-label="Modo de visualización de la nota">
                  <button
                    type="button"
                    aria-pressed={!isEditingRaw}
                    className={`btn btn-sm text-xs min-h-[44px] lg:min-h-[36px] px-3 flex items-center gap-1.5 ${
                      !isEditingRaw ? 'btn-primary' : 'text-muted'
                    }`}
                    onClick={() => {
                      setIsEditingRaw(false);
                      setConfirmRestore(false);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" /> Formateada
                  </button>
                  <button
                    type="button"
                    aria-pressed={isEditingRaw}
                    className={`btn btn-sm text-xs min-h-[44px] lg:min-h-[36px] px-3 flex items-center gap-1.5 ${
                      isEditingRaw ? 'btn-primary' : 'text-muted'
                    }`}
                    onClick={() => {
                      setIsEditingRaw(true);
                      setConfirmRestore(false);
                    }}
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" /> Editar texto
                  </button>
                </div>
              </div>
            </div>

            {/* Banner de aviso si la edición manual bloquea la sincronización automática */}
            {hasRawEdits && (
              <div className="mb-2.5 px-3 py-2 rounded-lg border border-warn-border bg-warn-soft text-warn text-xs flex items-start gap-2 shrink-0" role="status">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Edición manual activa: los cambios en «Datos hospitalarios» o secciones opcionales no modifican este texto hasta que pulses <strong>Restaurar</strong>.
                </span>
              </div>
            )}

            {/* Leyenda sutil de negritas en laboratorio */}
            {!isEditingRaw && !hasRawEdits && hasAlteredLabs && (
              <div className="mb-2 text-[11px] text-muted flex items-center gap-1.5 shrink-0">
                <span className="inline-block w-2 h-2 rounded-full bg-brand shrink-0" />
                <span>Valores de laboratorio en <strong>negrita</strong> = fuera de rango de referencia clínico.</span>
              </div>
            )}

            {/* Contenedor de la Nota (Hoja Clínica) */}
            <div
              className={`flex-1 min-h-0 rounded-xl border border-line bg-sunken ${
                isEditingRaw ? 'flex overflow-hidden p-0' : 'overflow-y-auto p-2.5 sm:p-4'
              }`}
            >
              {isEditingRaw ? (
                <textarea
                  className="flex-1 w-full h-full min-h-[46vh] p-4 sm:p-6 overflow-y-auto bg-surface border-0 resize-none font-['Arial',sans-serif] text-base lg:text-sm leading-relaxed focus:outline-none focus:ring-0 text-ink"
                  value={customText}
                  onChange={e => {
                    setCustomText(e.target.value);
                    setHasRawEdits(true);
                    setConfirmRestore(false);
                    if (actionError) setActionError('');
                  }}
                  placeholder="Redacción de la nota clínica..."
                  aria-label="Texto editable de la nota clínica"
                />
              ) : (
                <div className="bg-surface border border-line rounded-lg shadow-sm p-4 sm:p-7 font-['Arial',sans-serif] text-sm leading-relaxed text-ink">
                  {hasRawEdits ? (
                    <div className="space-y-2.5">
                      {parsedCustomBlocks.map((block, idx) => {
                        if (block.type === 'blank') return <div key={idx} className="h-1.5" />;
                        if (block.type === 'header') {
                          return (
                            <div
                              key={idx}
                              className={`font-bold text-sm ${block.lineIndex === 2 ? 'tracking-wider pb-1' : 'tracking-wide'}`}
                            >
                              {block.text}
                            </div>
                          );
                        }
                        if (block.type === 'heading') {
                          return <div key={idx} className="font-bold text-sm pt-1">{block.text}</div>;
                        }
                        if (block.type === 'list') {
                          return (
                            <ul key={idx} className="list-disc pl-5 space-y-0.5">
                              {block.items.map((item, iIdx) => (
                                <li key={iIdx}>{renderLabelValue(item)}</li>
                              ))}
                            </ul>
                          );
                        }
                        return <p key={idx} className="text-left sm:text-justify leading-relaxed">{block.text}</p>;
                      })}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Encabezado 3 líneas */}
                      <div className="space-y-0.5">
                        <div className="font-bold text-sm tracking-wide">{noteData.headerLine1}</div>
                        <div className="font-bold text-sm">{noteData.headerLine2}</div>
                        <div className="font-bold text-sm tracking-wider">{noteData.headerLine3}</div>
                      </div>

                      {/* Identificación y anamnesis alimentaria */}
                      <p className="text-left sm:text-justify leading-relaxed">{noteData.parrafoIntro1}</p>
                      <p className="text-left sm:text-justify leading-relaxed">{noteData.parrafoIntro2}</p>

                      {/* Datos de laboratorio */}
                      <div>
                        <div className="font-bold text-sm">{noteData.labHeaderTitle}</div>
                        <p className="text-left sm:text-justify leading-relaxed mt-0.5">
                          {noteData.labEntries && noteData.labEntries.length > 0 ? (
                            <>
                              {noteData.labDateShort && <span>{noteData.labDateShort} </span>}
                              {noteData.labEntries.map((entry, idx) => (
                                <React.Fragment key={idx}>
                                  {entry.isAltered ? (
                                    <strong className="font-bold text-ink">{entry.text}</strong>
                                  ) : (
                                    <span>{entry.text}</span>
                                  )}
                                  {idx < noteData.labEntries.length - 1 ? ', ' : '.'}
                                </React.Fragment>
                              ))}
                            </>
                          ) : (
                            noteData.datosLaboratorioTexto
                          )}
                        </p>
                      </div>

                      {/* Datos antropométricos + Diagnóstico nutricional */}
                      <div>
                        <div className="text-sm">
                          <span className="font-bold">Datos antropométricos:</span>
                          {noteData.antroMethodText && (
                            <span> ({noteData.antroMethodText}).</span>
                          )}
                        </div>
                        <ul className="list-disc pl-5 space-y-0.5 mt-1">
                          {noteData.antroLines.map((line, idx) => (
                            <li key={idx}>{renderLabelValue(line)}</li>
                          ))}
                          <li>
                            <strong className="font-semibold text-ink">Diagnóstico nutricional:</strong>{' '}
                            <span>{noteData.diagNutri}</span>
                          </li>
                        </ul>
                      </div>

                      {/* Requerimientos nutricionales */}
                      <div>
                        <div className="font-bold text-sm">Requerimientos nutricionales:</div>
                        <ul className="list-disc pl-5 space-y-0.5 mt-1">
                          {noteData.reqLines.map((line, idx) => (
                            <li key={idx}>{renderLabelValue(line)}</li>
                          ))}
                        </ul>
                      </div>

                      {/* Prescripción dietoterapéutica */}
                      <div>
                        <div className="font-bold text-sm">Prescripción dietoterapéutica:</div>
                        <ul className="list-disc pl-5 space-y-0.5 mt-1">
                          <li>{noteData.prescripcionTexto}</li>
                        </ul>
                      </div>

                      {/* Educación y recomendaciones (opcional) */}
                      {noteData.includeEducation && noteData.eduParagraphs.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="font-bold text-sm">Educación alimentaria y nutricional:</div>
                          {noteData.eduParagraphs.map((parr, idx) => (
                            <p key={idx} className="text-left sm:text-justify leading-relaxed">{parr}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Banner inline de errores (accesible, reemplaza window.alert) */}
        {actionError && (
          <div
            role="alert"
            className="mx-3.5 sm:mx-5 mb-2 px-3 py-2 rounded-lg border border-crit-border bg-crit-soft text-crit text-xs flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="leading-snug">{actionError}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] p-1 shrink-0"
              onClick={() => setActionError('')}
              aria-label="Ocultar aviso de error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Región aria-live para feedback de copiado */}
        <span className="sr-only" aria-live="polite">
          {copied ? 'Nota clínica copiada al portapapeles' : ''}
        </span>

        {/* Barra de Acciones Inferior Compacta */}
        <div className="p-3 sm:px-5 sm:py-3.5 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-sunken shrink-0">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-sm min-h-[44px] lg:min-h-[38px] justify-center flex items-center gap-1.5"
              onClick={handleCopy}
            >
              {copied ? <Check className="w-4 h-4 text-ok shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              <span>{copied ? '¡Copiado!' : 'Copiar texto'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm min-h-[44px] lg:min-h-[38px] justify-center flex items-center gap-1.5"
              onClick={handlePrint}
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="hidden sm:inline-flex btn btn-sm min-h-[44px] lg:min-h-[38px] justify-center"
              onClick={handleClose}
            >
              Cerrar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-[44px] lg:min-h-[38px] w-full sm:w-auto justify-center flex items-center gap-2 px-4 shadow-sm"
              disabled={downloading}
              onClick={handleDownloadDocx}
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{downloading ? 'Generando Word...' : 'Descargar Word (.docx)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
