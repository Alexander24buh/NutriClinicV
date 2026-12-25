import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  FileText, Download, Copy, Printer, Check, X, Edit3, Eye, RotateCcw,
  Building2, Calendar, Sparkles, SlidersHorizontal, AlertTriangle, Loader2
} from 'lucide-react';
import {
  ANTRO_ESTIMATION_PRESETS,
  DEFAULT_TITULAR_NOTA,
  DEFAULT_AUTHOR_NAME,
  applyOrientacionPresetToNarrativa,
  composeLegacyNarrativaClinica,
  getDefaultOrientacion,
  getOrientacionPresets,
  getClinicalNotePrefsKey,
  generateClinicalNoteData,
  downloadClinicalNoteDocx,
  parseRawClinicalNoteLines,
  splitLabelValue
} from '../lib/clinicalNoteEngine.js';
import ClinicalTextRewriteField from './ClinicalTextRewriteField.jsx';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asPlainObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const asStr = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

const parseOptionalNonNegNum = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== 'string') return null;
  const trimmed = v.trim().replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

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

const renderEditedHeading = (text) => {
  const { label, value } = splitLabelValue(text);
  if (label && value) {
    return (
      <>
        <strong className="font-bold text-ink">{label.trimEnd()}</strong>{' '}
        <span className="font-normal">{value}</span>
      </>
    );
  }
  return <strong className="font-bold text-ink">{text}</strong>;
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

export default function ClinicalNoteModal({
  isOpen,
  onClose,
  p,
  c,
  set,
  upd,
  userId = null,
  defaultAuthorName = '',
  professionalProfile = null
}) {
  const g = asPlainObj(p?.gen);
  const a = asPlainObj(p?.antro);
  const b = asPlainObj(p?.bio);
  const d = asPlainObj(p?.dieta);

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const narrativaTextareaRef = useRef(null);
  const previousFocusRef = useRef(null);
  const copiedTimerRef = useRef(null);

  // Estado local para los metadatos hospitalarios (siempre strings seguros)
  const [titularNota, setTitularNota] = useState('');
  const [responsable, setResponsable] = useState('');
  const [servicio, setServicio] = useState('');
  const [cama, setCama] = useState('');
  const [deih, setDeih] = useState('');
  const [narrativaClinica, setNarrativaClinica] = useState('');
  const [narrativaDirty, setNarrativaDirty] = useState(false);
  const [isRewritingNarrativa, setIsRewritingNarrativa] = useState(false);
  const [obstetricos, setObstetricos] = useState('');
  const [fechaExamenes, setFechaExamenes] = useState('');
  const [metodoPreset, setMetodoPreset] = useState('');
  const [metodoCustom, setMetodoCustom] = useState('');

  // Preferencias recordadas de titular/autor para vista previa sin mutar el expediente
  const [prefDefaults, setPrefDefaults] = useState({ titularNota: '', responsable: '' });

  // Switch opcional desactivado por defecto para mantener la nota concisa
  const [includeEducationAndDetailedMacros, setIncludeEducationAndDetailedMacros] = useState(false);

  // Pestaña móvil/tablet (< lg): abre en Vista previa para revisión inmediata
  const [mobileTab, setMobileTab] = useState('preview');
  const [showAuthorFields, setShowAuthorFields] = useState(false);

  // Modo de edición libre de la nota
  const [isEditingRaw, setIsEditingRaw] = useState(false);
  const [hasRawEdits, setHasRawEdits] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [customText, setCustomText] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [actionError, setActionError] = useState('');

  const resolvedMetodoEstimacion = metodoPreset === '__custom__' ? metodoCustom.trim() : metodoPreset;
  const isEstimadoNext = Boolean(resolvedMetodoEstimacion);
  const fallbackTitular = prefDefaults.titularNota || DEFAULT_TITULAR_NOTA;
  const fallbackAuthor = asStr(professionalProfile?.full_name).trim() || prefDefaults.responsable || asStr(defaultAuthorName).trim() || DEFAULT_AUTHOR_NAME;

  // Sincronizar campos al abrir el modal o cambiar de paciente/usuario
  useEffect(() => {
    if (!isOpen) return;
    const prefs = loadNotePrefs(userId);
    setPrefDefaults(prefs);

    setTitularNota(asStr(g.titularNota));
    setResponsable(asStr(g.responsable));
    setServicio(asStr(g.servicio));
    setCama(asStr(g.cama));
    setDeih(asStr(g.deih));

    const savedNarrativa = asStr(g.narrativaClinica);
    const hydratedLegacyNarrativa = savedNarrativa
      ? ''
      : composeLegacyNarrativaClinica({
          orientacion: asStr(g.orientacion),
          observacionEntrevista: asStr(g.observacionEntrevista),
          notasDieteticas: asStr(d.notas)
        });
    setNarrativaClinica(savedNarrativa || hydratedLegacyNarrativa);
    setNarrativaDirty(false);
    setIsRewritingNarrativa(false);
    setObstetricos(asStr(g.obstetricos));

    const savedMetodo = asStr(a.metodoEstimacion) || (a.esEstimado === true ? 'altura_rodilla_cmb' : '');
    if (!savedMetodo || PRESET_IDS.has(savedMetodo)) {
      setMetodoPreset(savedMetodo);
      setMetodoCustom('');
    } else {
      setMetodoPreset('__custom__');
      setMetodoCustom(savedMetodo);
    }

    setIncludeEducationAndDetailedMacros(false);
    setMobileTab('preview');
    setShowAuthorFields(false);
    setIsEditingRaw(false);
    setHasRawEdits(false);
    setConfirmRestore(false);
    setActionError('');
  }, [isOpen, p?.id, userId]);

  // Sincronizar únicamente la fecha de exámenes sin reiniciar otros campos no guardados
  useEffect(() => {
    if (!isOpen) return;
    setFechaExamenes(asStr(b.fecha));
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
    const trimmedTitular = asStr(titularNota).trim();
    const trimmedResponsable = asStr(responsable).trim();
    const effectiveTitular = trimmedTitular || prefDefaults.titularNota;
    const effectiveResponsable = trimmedResponsable || prefDefaults.responsable;

    if (trimmedTitular || trimmedResponsable) {
      saveNotePrefs(userId, {
        titularNota: effectiveTitular,
        responsable: effectiveResponsable
      });
    }

    const savedMetodoBaseline = asStr(a.metodoEstimacion) || (a.esEstimado === true ? 'altura_rodilla_cmb' : '');
    const savedEsEstimadoBaseline = Boolean(savedMetodoBaseline);
    const hasNarrativaChange =
      narrativaDirty && (
        asStr(g.narrativaClinica) !== narrativaClinica ||
        Boolean(asStr(g.orientacion)) ||
        Boolean(asStr(g.observacionEntrevista))
      );

    const hasChanges =
      asStr(g.titularNota) !== titularNota ||
      asStr(g.responsable) !== responsable ||
      asStr(g.servicio) !== servicio ||
      asStr(g.cama) !== cama ||
      asStr(g.deih) !== deih ||
      hasNarrativaChange ||
      asStr(g.obstetricos) !== obstetricos ||
      savedMetodoBaseline !== resolvedMetodoEstimacion ||
      savedEsEstimadoBaseline !== isEstimadoNext ||
      asStr(b.fecha) !== fechaExamenes;

    if (!hasChanges || !upd) return;

    upd(prev => ({
      ...prev,
      gen: {
        ...(prev.gen || {}),
        titularNota,
        servicio,
        cama,
        deih,
        responsable,
        ...(hasNarrativaChange
          ? {
              narrativaClinica,
              orientacion: '',
              observacionEntrevista: ''
            }
          : {}),
        obstetricos
      },
      antro: {
        ...(prev.antro || {}),
        metodoEstimacion: resolvedMetodoEstimacion,
        esEstimado: isEstimadoNext
      },
      bio: {
        ...(prev.bio || {}),
        fecha: fechaExamenes
      }
    }));
  }, [
    userId, upd, g, a, b, prefDefaults,
    titularNota, servicio, cama, deih,
    responsable, narrativaClinica, narrativaDirty, obstetricos, resolvedMetodoEstimacion, isEstimadoNext,
    fechaExamenes
  ]);

  const handleClose = useCallback(() => {
    syncHospitalMetadata();
    onClose();
  }, [syncHospitalMetadata, onClose]);

  // Escape (cancela confirmación de Restaurar primero) + focus trap dentro del modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmRestore) {
          setConfirmRestore(false);
          return;
        }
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
  }, [isOpen, confirmRestore, handleClose]);

  // Cortocircuitar cómputo del motor cuando el modal está cerrado
  const patientWithMeta = useMemo(() => {
    if (!isOpen) return null;
    return {
      ...p,
      gen: {
        ...g,
        titularNota: titularNota || fallbackTitular,
        servicio,
        cama,
        deih,
        responsable: responsable || fallbackAuthor,
        ...(narrativaDirty
          ? {
              narrativaClinica,
              orientacion: '',
              observacionEntrevista: ''
            }
          : {}),
        obstetricos
      },
      antro: {
        ...a,
        metodoEstimacion: resolvedMetodoEstimacion,
        esEstimado: isEstimadoNext
      },
      bio: {
        ...b,
        fecha: fechaExamenes
      }
    };
  }, [
    isOpen, p, g, a, b, fallbackTitular, fallbackAuthor, titularNota, servicio, cama, deih,
    responsable, narrativaClinica, narrativaDirty, obstetricos, resolvedMetodoEstimacion, isEstimadoNext,
    fechaExamenes
  ]);

  const noteData = useMemo(() => {
    if (!isOpen || !patientWithMeta) return null;
    return generateClinicalNoteData(patientWithMeta, c, {
      includeEducationAndDetailedMacros,
      defaultAuthor: fallbackAuthor,
      professionalProfile
    });
  }, [isOpen, patientWithMeta, c, includeEducationAndDetailedMacros, fallbackAuthor, professionalProfile]);

  const parsedCustomBlocks = useMemo(() => {
    if (!isOpen || !hasRawEdits) return [];
    return parseRawClinicalNoteLines(customText);
  }, [isOpen, hasRawEdits, customText]);

  const handleNarrativaChange = useCallback((nextVal) => {
    setNarrativaClinica(nextVal);
    setNarrativaDirty(true);
  }, []);

  // Mantener sincronizado el texto editable mientras el modal está abierto y sin ediciones manuales
  useEffect(() => {
    if (!isOpen || !noteData) return;
    if (!hasRawEdits) {
      setCustomText(noteData.fullRawText);
    }
  }, [isOpen, noteData, hasRawEdits]);

  if (!isOpen || !noteData) return null;

  const activeRawText = hasRawEdits ? customText : noteData.fullRawText;
  const hasAlteredLabs = noteData.hasLabs && Array.isArray(noteData.labEntries) && noteData.labEntries.some(e => e.isAltered);
  const isNoteBodyEmpty =
    !noteData.parrafoIntro1 &&
    !noteData.parrafoIntro2 &&
    !noteData.hasLabs &&
    !noteData.hasAntroSection &&
    !noteData.hasReqSection &&
    !noteData.hasPrescripcion;

  // Contexto permanente del paciente para el encabezado fijo (sin falso "Recién nacido" con espacios)
  const edadAnos = parseOptionalNonNegNum(g.edad);
  const edadMeses = parseOptionalNonNegNum(g.edadMeses);
  const edadTotalAnos = edadAnos != null
    ? edadAnos + ((edadMeses || 0) / 12)
    : (edadMeses != null ? edadMeses / 12 : null);
  const isEmbarazada = g.sexo === 'F' && Boolean(c?.isEmbarazada || g.embarazada === true || g.embarazada === 'true');
  const isInfantUnder2 = !isEmbarazada && edadTotalAnos != null && edadTotalAnos < 2;
  const isChildUnder5 = !isEmbarazada && edadTotalAnos != null && edadTotalAnos < 5;
  const defaultOrientacionLabel = getDefaultOrientacion(g.sexo);
  const orientacionPresets = getOrientacionPresets(g.sexo, { isInfantUnder2, isChildUnder5 });
  const safeNombre = asStr(g.nombre).trim();
  const safeExpediente = asStr(g.expediente).trim();
  const activeTitularDisplay = titularNota.trim() || fallbackTitular;
  const activeAuthorDisplay = responsable.trim() || fallbackAuthor;
  const autoClinObsList = Array.isArray(noteData.clinObsItems) ? noteData.clinObsItems : [];
  const edadHeaderLabel = edadAnos != null && edadAnos > 0
    ? `${asStr(g.edad).trim()} ${edadAnos === 1 ? 'año' : 'años'}${edadMeses != null && edadMeses > 0 ? ` ${asStr(g.edadMeses).trim()} m` : ''}`
    : edadMeses != null && edadMeses > 0
      ? `${asStr(g.edadMeses).trim()} ${edadMeses === 1 ? 'mes' : 'meses'}`
      : (edadAnos === 0 && edadMeses === 0 ? 'Recién nacido' : 'Edad N/E');
  const sexoHeaderLabel = g.sexo === 'F' ? 'Femenino' : g.sexo === 'M' ? 'Masculino' : 'Sexo N/E';
  const pendingHospitalFields = [!asStr(servicio).trim(), !asStr(cama).trim(), !asStr(deih).trim()].filter(Boolean).length;

  const sectionChips = [
    { key: 'labs', label: 'Labs', active: noteData.hasLabs },
    { key: 'antro', label: 'Antro', active: noteData.hasAntroSection },
    { key: 'req', label: 'Req', active: noteData.hasReqSection },
    { key: 'dieta', label: 'Dieta', active: noteData.hasPrescripcion }
  ];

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

  // Imprimir nota (endurecido con opener=null inmediato, CSP y reporte de errores)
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
    try { printWin.opener = null; } catch {}

    const formatBulletHtml = (line) => {
      const { label, value } = splitLabelValue(line);
      if (!label) return `<li>${escapeHtml(line)}</li>`;
      return `<li><span class="label-bold">${escapeHtml(label.trimEnd())}</span> ${escapeHtml(value)}</li>`;
    };

    const formatEditedHeadingHtml = (text) => {
      const { label, value } = splitLabelValue(text);
      if (label && value) {
        return `<div class="section-title-raw"><span class="label-bold">${escapeHtml(label.trimEnd())}</span> ${escapeHtml(value)}</div>`;
      }
      return `<div class="section-title">${escapeHtml(text)}</div>`;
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
            return formatEditedHeadingHtml(block.text);
          }
          return `<p>${escapeHtml(block.text)}</p>`;
        })
        .join('');
    } else {
      const htmlParts = [
        `<div class="header-bold">${escapeHtml(noteData.headerLine1)}</div>`,
        `<div class="header-bold">${escapeHtml(noteData.headerLine2)}</div>`,
        `<div class="header-bold" style="margin-bottom: 1em;">${escapeHtml(noteData.headerLine3 || 'NUTRICIÓN')}</div>`
      ];

      if (noteData.parrafoIntro1) {
        htmlParts.push(`<p>${escapeHtml(noteData.parrafoIntro1)}</p>`);
      }
      if (noteData.parrafoIntro2) {
        htmlParts.push(`<p>${escapeHtml(noteData.parrafoIntro2)}</p>`);
      }

      if (noteData.hasLabs && Array.isArray(noteData.labEntries) && noteData.labEntries.length > 0) {
        const safePrintLabs = noteData.labEntries.filter(e => e && typeof e === 'object' && typeof e.text === 'string' && e.text.trim());
        if (safePrintLabs.length > 0) {
          const labHtml = `${noteData.labDateShort ? `${escapeHtml(noteData.labDateShort)} ` : ''}${safePrintLabs.map(e => (e.isAltered ? `<strong>${escapeHtml(e.text)}</strong>` : escapeHtml(e.text))).join(', ')}.`;
          htmlParts.push(
            `<div class="section-title">${escapeHtml(noteData.labHeaderTitle || 'Datos de laboratorio:')}</div>`,
            `<p>${labHtml}</p>`
          );
        }
      }

      if (noteData.hasAntroSection) {
        const antroTitleHtml = noteData.antroMethodText
          ? `<span class="label-bold">Datos antropométricos:</span> (${escapeHtml(noteData.antroMethodText)}).`
          : '<span class="label-bold">Datos antropométricos:</span>';
        const antroItemsHtml = [
          ...noteData.antroLines.map(formatBulletHtml),
          ...(noteData.diagNutri
            ? [`<li><span class="label-bold">Diagnóstico nutricional:</span> ${escapeHtml(noteData.diagNutri)}</li>`]
            : [])
        ].join('');
        htmlParts.push(
          `<div class="section-title-raw">${antroTitleHtml}</div>`,
          `<ul>${antroItemsHtml}</ul>`
        );
      }

      if (noteData.hasReqSection && noteData.reqLines.length > 0) {
        htmlParts.push(
          '<div class="section-title">Requerimientos nutricionales:</div>',
          `<ul>${noteData.reqLines.map(formatBulletHtml).join('')}</ul>`
        );
      }

      if (noteData.hasPrescripcion && noteData.prescripcionTexto) {
        htmlParts.push(
          '<div class="section-title">Prescripción dietoterapéutica:</div>',
          `<ul><li>${escapeHtml(noteData.prescripcionTexto)}</li></ul>`
        );
      }

      if (noteData.includeEducation && noteData.eduParagraphs.length > 0) {
        htmlParts.push(
          '<div class="section-title">Educación alimentaria y nutricional:</div>',
          ...noteData.eduParagraphs.map(parr => `<p>${escapeHtml(parr)}</p>`)
        );
      }

      if (noteData.footerContactLine) {
        htmlParts.push(`<p style="margin-top: 0.9em; color: #4b5563; font-size: 9.5pt;">${escapeHtml(noteData.footerContactLine)}</p>`);
      }

      bodyHtml = htmlParts.join('\n');
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
          <title>Nota Nutricional - ${escapeHtml(safeNombre || 'Paciente')}</title>
          <style>
            body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.3; color: #111; margin: 2.5cm; overflow-wrap: anywhere; word-break: break-word; }
            p, div, li { overflow-wrap: anywhere; word-break: break-word; }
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
        } catch (printErr) {
          console.error('Error al invocar impresión:', printErr);
          setActionError('No se pudo abrir el diálogo de impresión. Intente copiar el texto o descargar Word.');
        }
      }, 300);
    } catch (err) {
      console.error('Error al imprimir nota:', err);
      try {
        if (!printWin.closed) printWin.close();
      } catch {}
      setActionError('No se pudo preparar la vista de impresión: ' + (err?.message || 'Error inesperado'));
    }
  };

  const handleOrientacionPresetClick = (presetValue) => {
    if (isRewritingNarrativa) return;
    const nextVal = applyOrientacionPresetToNarrativa(narrativaClinica, presetValue, orientacionPresets);
    handleNarrativaChange(nextVal);
    requestAnimationFrame(() => {
      const ta = narrativaTextareaRef.current;
      if (ta && typeof ta.focus === 'function') {
        ta.focus();
        const len = nextVal.length;
        try {
          ta.setSelectionRange(len, len);
        } catch {
          // Ignorar si el navegador no soporta setSelectionRange
        }
      }
    });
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
        className="bg-surface rounded-none sm:rounded-xl border-0 sm:border border-line shadow-2xl max-w-6xl w-full h-[100dvh] sm:h-[min(90dvh,56rem)] flex flex-col overflow-hidden"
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
              <p className="text-xs text-muted mt-0.5 truncate" title={`${safeNombre || 'Paciente sin nombre'} · ${edadHeaderLabel} · ${sexoHeaderLabel}${safeExpediente ? ` · Exp. #${safeExpediente}` : ''}`}>
                <span className="font-medium text-ink">{safeNombre || 'Paciente sin nombre'}</span>
                {' · '}
                <span>{edadHeaderLabel}</span>
                {' · '}
                <span>{sexoHeaderLabel}</span>
                {safeExpediente ? ` · Exp. #${safeExpediente}` : ''}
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

        {/* Selector de Vista para Móvil y Tablet (< lg) */}
        <div className="lg:hidden px-4 py-2 border-b border-line bg-surface shrink-0" role="group" aria-label="Secciones del generador de nota">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={mobileTab === 'preview'}
              className={`btn btn-sm min-h-[44px] justify-center text-xs font-semibold ${
                mobileTab === 'preview' ? 'btn-primary' : 'text-muted'
              }`}
              onClick={() => setMobileTab('preview')}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Vista previa</span>
            </button>
            <button
              type="button"
              aria-pressed={mobileTab === 'params'}
              className={`btn btn-sm min-h-[44px] justify-center text-xs font-semibold ${
                mobileTab === 'params' ? 'btn-primary' : 'text-muted'
              }`}
              onClick={() => setMobileTab('params')}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>Datos y redacción</span>
              {pendingHospitalFields > 0 && mobileTab !== 'params' && (
                <span className="pill na text-[10px] py-0 px-1.5 ml-0.5">{pendingHospitalFields}</span>
              )}
            </button>
          </div>
        </div>

        {/* Banner global de edición manual (visible en ambas pestañas móvil/tablet y en escritorio) */}
        {hasRawEdits && (
          <div className="mx-3.5 sm:mx-5 mt-3 px-3 py-2 rounded-lg border border-warn-border bg-warn-soft text-warn text-xs flex flex-wrap items-center justify-between gap-2 shrink-0" role="status">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Edición manual activa: los cambios en «Datos y redacción» u opciones adicionales no modifican este texto{hasAlteredLabs ? ' y el resaltado automático de laboratorios alterados queda pausado' : ''} hasta que pulses <strong>Restaurar</strong>.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {mobileTab === 'params' && (
                <button
                  type="button"
                  className="lg:hidden btn btn-sm min-h-[44px] px-2.5 text-xs bg-surface border-warn-border text-ink"
                  onClick={() => setMobileTab('preview')}
                >
                  Ver nota
                </button>
              )}
              <button
                type="button"
                className={`btn btn-sm min-h-[44px] lg:min-h-[32px] px-2.5 text-xs flex items-center gap-1 ${
                  confirmRestore ? 'btn-danger' : 'bg-surface border-warn-border text-warn font-semibold'
                }`}
                onClick={handleRestoreClick}
                onBlur={() => setConfirmRestore(false)}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{confirmRestore ? '¿Confirmar?' : 'Restaurar'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Cuerpo del Modal (Columna única con scroll limpio en < lg / Doble Columna en >= lg) */}
        <div className="flex-1 min-h-0 overflow-hidden p-3.5 sm:p-5 flex flex-col lg:grid lg:grid-cols-[24rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)] gap-4 sm:gap-5">

          {/* Columna Izquierda: Parámetros del Entorno Hospitalario y Redacción Párrafo 2 */}
          <div className={`${mobileTab === 'params' ? 'flex-1 overflow-y-auto' : 'hidden'} lg:block lg:overflow-y-auto lg:pr-1.5 space-y-3.5 min-h-0`}>
            <div className="p-3.5 sm:p-4 rounded-xl bg-sunken border border-line">
              <div className="flex items-center gap-1.5 font-semibold text-xs text-brand mb-3">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Encabezado y Datos Hospitalarios</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 text-xs">
                {/* Resumen compacto expandible para Titular y Autor (sube Párrafo 2 por encima del pliegue) */}
                <div className="sm:col-span-2 lg:col-span-1">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface border border-line">
                    <div className="min-w-0 text-[11px] leading-snug text-muted">
                      <span className="font-medium text-ink">{activeTitularDisplay}</span>
                      {' · '}
                      <span>Hecho por: <span className="font-medium text-ink">{activeAuthorDisplay}</span></span>
                    </div>
                    <button
                      type="button"
                      aria-expanded={showAuthorFields}
                      onClick={() => setShowAuthorFields(prev => !prev)}
                      className="btn btn-sm min-h-[44px] xl:min-h-[30px] px-2.5 text-xs xl:text-[11px] shrink-0 text-brand-dark"
                    >
                      {showAuthorFields ? 'Ocultar' : 'Cambiar'}
                    </button>
                  </div>

                  {showAuthorFields && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 mt-2.5 pt-2.5 border-t border-line/70">
                      <div>
                        <label htmlFor="cn-titular" className="lbl text-xs">Titular de la nota (Nota de)</label>
                        <input
                          id="cn-titular"
                          type="text"
                          className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                          placeholder={fallbackTitular}
                          value={titularNota}
                          onChange={e => setTitularNota(e.target.value)}
                        />
                        {!titularNota.trim() && (
                          <p className="text-[11px] text-muted mt-1">Por defecto en la nota: {fallbackTitular}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="cn-responsable" className="lbl text-xs">Hecho por</label>
                        <input
                          id="cn-responsable"
                          type="text"
                          className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                          placeholder={fallbackAuthor}
                          value={responsable}
                          onChange={e => setResponsable(e.target.value)}
                        />
                        {!responsable.trim() && (
                          <p className="text-[11px] text-muted mt-1">Por defecto en la nota: {fallbackAuthor}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="cn-servicio" className="lbl text-xs">Servicio / Unidad</label>
                  <input
                    id="cn-servicio"
                    type="text"
                    className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                    placeholder="Servicio o unidad hospitalaria"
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
                      inputMode="text"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                      placeholder="Cama"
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
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                      placeholder="Días estancia"
                      value={deih}
                      onChange={e => setDeih(e.target.value)}
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 lg:col-span-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="cn-fecha-labs" className="lbl text-xs flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
                      Fecha de labs
                    </label>
                    <input
                      id="cn-fecha-labs"
                      type="date"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                      value={fechaExamenes}
                      onChange={e => {
                        const v = e.target.value;
                        setFechaExamenes(v);
                        if (set) set('bio.fecha', v);
                      }}
                    />
                    {!noteData.hasLabs && (
                      <p className="text-[11px] text-muted mt-1 leading-snug">Se muestra al registrar al menos un laboratorio.</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="cn-metodo-antro" className="lbl text-xs">Método antropométrico</label>
                    <select
                      id="cn-metodo-antro"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                      value={metodoPreset}
                      onChange={e => setMetodoPreset(e.target.value)}
                    >
                      {ANTRO_ESTIMATION_PRESETS.map(opt => (
                        <option key={opt.id || 'directa'} value={opt.id}>{opt.label}</option>
                      ))}
                      <option value="__custom__">Otro método de estimación...</option>
                    </select>
                    {!noteData.hasAntroSection && (
                      <p className="text-[11px] text-muted mt-1 leading-snug">Aplica cuando haya peso, talla o diagnóstico.</p>
                    )}
                  </div>

                  {metodoPreset === '__custom__' && (
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                        placeholder="Describa el método de estimación"
                        value={metodoCustom}
                        onChange={e => setMetodoCustom(e.target.value)}
                        aria-label="Descripción personalizada del método antropométrico"
                      />
                    </div>
                  )}
                </div>

                {/* Separador semántico: Narrativa clínica · Párrafo 2 */}
                <div className="sm:col-span-2 lg:col-span-1 pt-2 border-t border-line/70 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand">
                    Narrativa clínica · Párrafo 2
                  </span>
                </div>

                <div className="sm:col-span-2 lg:col-span-1">
                  <ClinicalTextRewriteField
                    id="cn-narrativa-p2"
                    label="Estado general, entrevista y anamnesis alimentaria"
                    patientId={p?.id}
                    resetKey={isOpen ? 'open' : 'closed'}
                    value={narrativaClinica}
                    onChange={handleNarrativaChange}
                    onLoadingChange={setIsRewritingNarrativa}
                    textareaRef={narrativaTextareaRef}
                    rows={5}
                    compact
                    buttonLabel="Traducir a lenguaje clínico"
                    ariaDescribedBy="cn-narrativa-help"
                    textareaClassName="min-h-[124px] py-2"
                    headerSlot={(
                      <div>
                        <span className="block text-[11px] text-muted mb-1.5">Inicio rápido · Estado general</span>
                        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-1.5" role="group" aria-label="Opciones rápidas de estado general">
                          {orientacionPresets.map((preset) => {
                            const presetStartRe = new RegExp(`^(?:Paciente\\s+)?${escapeRegex(preset.value)}(?:[.;,\\s]|$)`, 'i');
                            const isSelected = presetStartRe.test(narrativaClinica.trim());
                            const isAutoDefault = !narrativaClinica.trim()
                              && noteData.usedDefaultOrientacion
                              && preset.value.toLowerCase() === defaultOrientacionLabel.toLowerCase();
                            return (
                              <button
                                key={preset.value}
                                type="button"
                                disabled={isRewritingNarrativa}
                                aria-pressed={isSelected}
                                onClick={() => handleOrientacionPresetClick(preset.value)}
                                className={`btn btn-sm min-h-[44px] lg:min-h-[32px] max-w-full whitespace-normal text-left justify-start px-2.5 py-1.5 text-xs lg:text-[11px] leading-snug disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isSelected
                                    ? 'btn-primary'
                                    : isAutoDefault
                                      ? 'border-brand/55 bg-brand-soft text-brand-dark font-medium'
                                      : 'text-muted bg-surface'
                                }`}
                              >
                                <span className="break-words">
                                  {preset.label}
                                  {isAutoDefault ? ' (auto)' : ''}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    placeholder={
                      isChildUnder5
                        ? (g.sexo === 'F'
                            ? 'Ej. Activa, reactiva en brazos de su madre (anamnesis indirecta); alimentación complementaria/lactancia, buena tolerancia oral, sin alergias...'
                            : 'Ej. Activo, reactivo en brazos de su madre (anamnesis indirecta); alimentación complementaria/lactancia, buena tolerancia oral, sin alergias...')
                        : (g.sexo === 'F'
                            ? 'Ej. Orientada y colaboradora; en cama, eupneica, acompañada de familiar; refiere poco apetito, 2 tiempos de comida, náuseas, sin alergias...'
                            : 'Ej. Orientado y colaborador; en cama, eupneico, acompañado de familiar; refiere poco apetito, 2 tiempos de comida, náuseas, sin alergias...')
                    }
                  />

                  <p id="cn-narrativa-help" className={`text-[11px] mt-2 leading-snug ${noteData.hasContraindicatedDefaultOrientacion && !narrativaClinica.trim() ? 'text-warn font-medium' : 'text-muted'}`}>
                    {narrativaClinica.trim()
                      ? 'Unifica estado general, entrevista y anamnesis alimentaria en un solo bloque. Los hallazgos clínicos o dietéticos no mencionados aquí se complementan automáticamente.'
                      : isChildUnder5
                        ? 'Menor de 5 años (lactante/preescolar): estado automático omitido. Indique estado observado, si la anamnesis es indirecta con madre/cuidador y resumen alimentario.'
                        : noteData.hasContraindicatedDefaultOrientacion
                          ? 'Estado por defecto omitido (UCI o alerta de sedación/conciencia detectada): redacte estado general, entrevista y anamnesis.'
                          : `Por defecto en la nota: ${defaultOrientacionLabel}. Escriba aquí libremente y pulse «Traducir a lenguaje clínico».`}
                  </p>

                  {autoClinObsList.length > 0 && (
                    <p className="text-[11px] text-brand-dark mt-1.5 leading-snug">
                      Auto-incluidos desde Clínica: {autoClinObsList.join(', ')}.
                    </p>
                  )}
                </div>

                {/* Mini vista previa en vivo del Párrafo 2 en móvil/tablet (< lg) */}
                {noteData.parrafoIntro2 && (
                  <div className={`lg:hidden sm:col-span-2 p-2.5 rounded-lg bg-surface border border-line text-xs space-y-1.5 ${hasRawEdits ? 'opacity-70' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-semibold text-brand-dark">Vista rápida · Párrafo 2</span>
                        {hasRawEdits && (
                          <span className="pill warn text-[10px] py-0 px-1.5">pausada por edición manual</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobileTab('preview')}
                        className="btn btn-sm min-h-[44px] px-2.5 text-xs shrink-0 text-brand-dark"
                      >
                        Ver nota
                      </button>
                    </div>
                    <p className="text-ink leading-relaxed">{noteData.parrafoIntro2}</p>
                  </div>
                )}

                {(g.sexo === 'F' || isEmbarazada) && (
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label htmlFor="cn-obstetricos" className="lbl text-xs">Antecedentes Gineco-Obstétricos (opcional)</label>
                    <input
                      id="cn-obstetricos"
                      type="text"
                      className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[36px]"
                      placeholder="Opcional"
                      value={obstetricos}
                      onChange={e => setObstetricos(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Tarjetas Secundarias en 2 columnas en Tablet, 1 columna en Móvil y Desktop */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
              <div className="p-3.5 rounded-xl border border-line bg-surface text-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-ink font-semibold">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Opciones adicionales</span>
                  </div>
                  <span className={`pill text-[10px] py-0 px-1.5 ${includeEducationAndDetailedMacros ? 'ok' : 'na'}`}>
                    {includeEducationAndDetailedMacros ? 'Detallada' : 'Concisa'}
                  </span>
                </div>

                <label
                  htmlFor="cn-opt-detailed"
                  className="flex items-start justify-between gap-3 cursor-pointer select-none min-h-[44px] py-1"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-ink leading-snug">
                      Incluir educación y macros detallados
                    </span>
                    <span className="block text-[11px] text-muted mt-0.5 leading-snug">
                      Agrega carbohidratos, lípidos, líquidos, kcal/kg y educación nutricional.
                    </span>
                  </span>
                  <span className="relative inline-flex items-center shrink-0 mt-0.5">
                    <input
                      id="cn-opt-detailed"
                      type="checkbox"
                      role="switch"
                      aria-checked={includeEducationAndDetailedMacros}
                      checked={includeEducationAndDetailedMacros}
                      onChange={e => setIncludeEducationAndDetailedMacros(e.target.checked)}
                      className="sr-only peer"
                    />
                    <span
                      aria-hidden="true"
                      className="w-11 h-6 rounded-full bg-line transition-colors peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-surface shadow-sm transition-transform peer-checked:translate-x-5"
                    />
                  </span>
                </label>
              </div>

              <div className="p-3.5 rounded-xl border border-line bg-surface text-xs space-y-1.5 text-muted">
                <div className="flex items-center gap-1.5 text-ink font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>Compatibilidad Word / Docs</span>
                </div>
                <p className="leading-relaxed">
                  Los valores de laboratorio alterados se resaltan en negrita automáticamente. Las secciones sin datos registrados se omiten.
                </p>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Vista Previa (Hoja Clínica) y Edición */}
          <div className={`${mobileTab === 'preview' ? 'flex flex-1' : 'hidden'} lg:flex flex-col min-w-0 min-h-0`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-line shrink-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold text-xs text-ink uppercase tracking-wider shrink-0">
                  Vista Previa
                </span>
                {hasRawEdits ? (
                  <span className="pill warn text-[11px]">Editada manualmente</span>
                ) : (
                  <div className="hidden sm:flex items-center gap-1" aria-label="Secciones incluidas en la nota">
                    {sectionChips.map(ch => (
                      <span
                        key={ch.key}
                        className={`pill text-[10px] py-0 px-1.5 ${ch.active ? 'ok' : 'na'}`}
                      >
                        {ch.label} {ch.active ? '✓' : '–'}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  className="lg:hidden btn btn-sm min-h-[44px] px-2.5 text-xs text-brand-dark border-brand/35 bg-brand-soft/60 font-medium"
                  onClick={() => setMobileTab('params')}
                >
                  Datos y redacción{pendingHospitalFields > 0 ? ` (${pendingHospitalFields})` : ''}
                </button>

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
                isEditingRaw
                  ? 'flex overflow-hidden p-0 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30'
                  : 'overflow-y-auto p-2.5 sm:p-4'
              }`}
            >
              {isEditingRaw ? (
                <textarea
                  className="flex-1 w-full h-full min-h-[14rem] sm:min-h-[20rem] p-4 sm:p-6 overflow-y-auto bg-surface border-0 resize-none font-['Arial',sans-serif] text-base xl:text-sm leading-relaxed focus:outline-none text-ink"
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
                          return <div key={idx} className="text-sm pt-1">{renderEditedHeading(block.text)}</div>;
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
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-sm tracking-wide break-words [overflow-wrap:anywhere]">{noteData.headerLine1}</div>
                        <div className="font-bold text-sm break-words [overflow-wrap:anywhere]">{noteData.headerLine2}</div>
                        <div className="font-bold text-sm tracking-wider break-words [overflow-wrap:anywhere]">{noteData.headerLine3}</div>
                      </div>

                      {/* Estado vacío útil en la vista previa si aún no hay datos clínicos registrados */}
                      {isNoteBodyEmpty && (
                        <div className="p-3.5 rounded-lg border border-dashed border-line bg-sunken/70 text-xs text-muted leading-relaxed">
                          Aún no hay datos clínicos registrados en el expediente. Completa las pestañas de Valoración (ABCD), Requerimientos o Plan para poblar esta nota automáticamente, o pulsa <strong>Editar texto</strong>.
                        </div>
                      )}

                      {/* Identificación y narrativa clínica */}
                      {noteData.parrafoIntro1 && (
                        <p className="text-left sm:text-justify leading-relaxed">{noteData.parrafoIntro1}</p>
                      )}
                      {noteData.parrafoIntro2 && (
                        <p className="text-left sm:text-justify leading-relaxed">{noteData.parrafoIntro2}</p>
                      )}

                      {/* Datos de laboratorio (omitido por completo si no hay resultados) */}
                      {noteData.hasLabs && noteData.labEntries.length > 0 && (
                        <div>
                          <div className="font-bold text-sm">{noteData.labHeaderTitle}</div>
                          <p className="text-left sm:text-justify leading-relaxed mt-0.5">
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
                          </p>
                        </div>
                      )}

                      {/* Datos antropométricos + Diagnóstico nutricional */}
                      {noteData.hasAntroSection && (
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
                            {noteData.diagNutri && (
                              <li>
                                <strong className="font-semibold text-ink">Diagnóstico nutricional:</strong>{' '}
                                <span>{noteData.diagNutri}</span>
                              </li>
                            )}
                          </ul>
                        </div>
                      )}

                      {/* Requerimientos nutricionales */}
                      {noteData.hasReqSection && noteData.reqLines.length > 0 && (
                        <div>
                          <div className="font-bold text-sm">Requerimientos nutricionales:</div>
                          <ul className="list-disc pl-5 space-y-0.5 mt-1">
                            {noteData.reqLines.map((line, idx) => (
                              <li key={idx}>{renderLabelValue(line)}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Prescripción dietoterapéutica */}
                      {noteData.hasPrescripcion && noteData.prescripcionTexto && (
                        <div>
                          <div className="font-bold text-sm">Prescripción dietoterapéutica:</div>
                          <ul className="list-disc pl-5 space-y-0.5 mt-1">
                            <li>{noteData.prescripcionTexto}</li>
                          </ul>
                        </div>
                      )}

                      {/* Educación alimentaria y nutricional (solo si el switch opcional está activado) */}
                      {noteData.includeEducation && noteData.eduParagraphs.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <div className="font-bold text-sm">Educación alimentaria y nutricional:</div>
                          {noteData.eduParagraphs.map((parr, idx) => (
                            <p key={idx} className="text-left sm:text-justify leading-relaxed">{parr}</p>
                          ))}
                        </div>
                      )}

                      {noteData.footerContactLine && (
                        <p className="text-xs text-muted pt-2 border-t border-line/60 break-words [overflow-wrap:anywhere]">{noteData.footerContactLine}</p>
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
              className="btn btn-sm min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] p-1 shrink-0"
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
              className="btn btn-sm min-h-[44px] xl:min-h-[38px] justify-center flex items-center gap-1.5"
              onClick={handleCopy}
            >
              {copied ? <Check className="w-4 h-4 text-ok shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
              <span>{copied ? '¡Copiado!' : 'Copiar texto'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm min-h-[44px] xl:min-h-[38px] justify-center flex items-center gap-1.5"
              onClick={handlePrint}
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className="hidden sm:inline-flex btn btn-sm min-h-[44px] xl:min-h-[38px] justify-center"
              onClick={handleClose}
            >
              Cerrar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-[44px] xl:min-h-[38px] w-full sm:w-auto justify-center flex items-center gap-2 px-4 shadow-sm"
              disabled={downloading}
              aria-busy={downloading}
              onClick={handleDownloadDocx}
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span>{downloading ? 'Generando Word...' : 'Descargar Word (.docx)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
