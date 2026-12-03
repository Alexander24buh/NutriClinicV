import React, { useState, useMemo, useEffect } from 'react';
import {
  FileText, Download, Copy, Printer, Check, X, Edit3, Eye, RefreshCw,
  Building2, Bed, Calendar, UserCheck, AlertCircle, Sparkles
} from 'lucide-react';
import {
  generateClinicalNoteData,
  downloadClinicalNoteDocx
} from '../lib/clinicalNoteEngine.js';

const escapeHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

export default function ClinicalNoteModal({ isOpen, onClose, p, c, set, upd }) {
  const g = p?.gen || {};
  const b = p?.bio || {};

  // Estado local para los metadatos hospitalarios (con persistencia en paciente vía upd)
  const [servicio, setServicio] = useState(g.servicio || 'Unidad de Cuidados Intermedios Adultos');
  const [cama, setCama] = useState(g.cama || '05');
  const [deih, setDeih] = useState(g.deih || '3°');
  const [diaEvolucion, setDiaEvolucion] = useState(g.diaEvolucion || '5°');
  const [responsable, setResponsable] = useState(g.responsable || 'Lic. Nutricionista Clínico');
  const [orientacion, setOrientacion] = useState(
    g.orientacion || (g.sexo === 'M' ? 'orientado y colaborador durante el interrogatorio' : 'orientada y colaboradora durante el interrogatorio')
  );
  const [obstetricos, setObstetricos] = useState(g.obstetricos || '');
  const [fechaExamenes, setFechaExamenes] = useState(b.fecha || '');

  // Modo de edición libre de la nota
  const [isEditingRaw, setIsEditingRaw] = useState(false);
  const [customText, setCustomText] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Sincronizar campos al abrir el modal o cambiar de paciente
  useEffect(() => {
    if (!isOpen) return;
    setServicio(g.servicio || 'Unidad de Cuidados Intermedios Adultos');
    setCama(g.cama || '05');
    setDeih(g.deih || '3°');
    setDiaEvolucion(g.diaEvolucion || '5°');
    setResponsable(g.responsable || 'Lic. Nutricionista Clínico');
    setOrientacion(
      g.orientacion || (g.sexo === 'M' ? 'orientado y colaborador durante el interrogatorio' : 'orientada y colaboradora durante el interrogatorio')
    );
    setObstetricos(g.obstetricos || '');
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, p?.id, onClose]);

  // Sincronizar únicamente la fecha de exámenes sin reiniciar otros campos no guardados
  useEffect(() => {
    if (!isOpen) return;
    setFechaExamenes(b.fecha || '');
  }, [isOpen, p?.id, b.fecha]);

  // Sincronizar metadatos en el paciente
  const syncHospitalMetadata = () => {
    upd(prev => {
      const next = {
        ...prev,
        gen: {
          ...(prev.gen || {}),
          servicio,
          cama,
          deih,
          diaEvolucion,
          responsable,
          orientacion,
          obstetricos,
        },
        bio: {
          ...(prev.bio || {}),
          fecha: fechaExamenes,
        }
      };
      return next;
    });
  };

  // Crear un objeto paciente temporal con los metadatos actualizados
  const patientWithMeta = useMemo(() => {
    return {
      ...p,
      gen: {
        ...g,
        servicio,
        cama,
        deih,
        diaEvolucion,
        responsable,
        orientacion,
        obstetricos
      },
      bio: {
        ...b,
        fecha: fechaExamenes
      }
    };
  }, [p, g, b, servicio, cama, deih, diaEvolucion, responsable, orientacion, obstetricos, fechaExamenes]);

  // Generar datos de la nota
  const noteData = useMemo(() => {
    return generateClinicalNoteData(patientWithMeta, c);
  }, [patientWithMeta, c]);

  // Inicializar o actualizar texto libre si no se está editando activamente
  useEffect(() => {
    if (!isEditingRaw) {
      setCustomText(noteData.fullRawText);
    }
  }, [noteData, isEditingRaw]);

  if (!isOpen) return null;

  // Copiar al portapapeles
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(customText || noteData.fullRawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = customText || noteData.fullRawText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  // Descargar Word (.docx)
  const handleDownloadDocx = async () => {
    try {
      setDownloading(true);
      syncHospitalMetadata();
      await downloadClinicalNoteDocx(patientWithMeta, c, noteData);
    } catch (err) {
      console.error('Error al generar Word:', err);
      alert('Error al generar el documento Word (.docx): ' + (err.message || err));
    } finally {
      setDownloading(false);
    }
  };

  // Imprimir nota
  const handlePrint = () => {
    const printWin = window.open('', '_blank');
    if (!printWin) {
      alert('Por favor permita ventanas emergentes para imprimir la nota.');
      return;
    }
    const labHtml = Array.isArray(noteData.labEntries) && noteData.labEntries.length > 0
      ? noteData.labEntries.map(e => (e.isAltered ? `<strong>${escapeHtml(e.text)}</strong>` : escapeHtml(e.text))).join(', ') + '.'
      : escapeHtml(noteData.datosLaboratorioTexto || '');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8" />
          <title>Nota Nutricional - ${escapeHtml(g.nombre || 'Paciente')}</title>
          <style>
            body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.25; color: #111; margin: 2.5cm; }
            h2, h3, h4 { margin-top: 1em; margin-bottom: 0.3em; font-size: 11pt; }
            p { margin-top: 0; margin-bottom: 0.8em; text-align: justify; }
            .header-bold { font-weight: bold; margin-bottom: 0.2em; }
            .label-bold { font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="header-bold">${escapeHtml(noteData.headerLine1)}</div>
          <div class="header-bold" style="margin-bottom: 1.2em;">${escapeHtml(noteData.headerLine2)}</div>
          <p>${escapeHtml(noteData.parrafoIntro1)}</p>
          <p>${escapeHtml(noteData.parrafoIntro2)}</p>
          <div class="label-bold">${escapeHtml(noteData.labHeaderTitle || 'Datos de laboratorio')}</div>
          <p>${labHtml}</p>
          <div class="label-bold">Datos Antropométricos:</div>
          ${noteData.antroLines.map(l => `<div>${escapeHtml(l)}</div>`).join('')}
          <div style="margin-top: 0.8em;"><span class="label-bold">Diagnóstico nutricional: </span>${escapeHtml(noteData.diagNutri)}</div>
          <div style="margin-top: 0.8em;" class="label-bold">Requerimientos nutricionales:</div>
          ${noteData.reqLines.map(l => `<div>${escapeHtml(l)}</div>`).join('')}
          <div style="margin-top: 0.8em;"><span class="label-bold">Prescripción dietoterapéutica: </span>${escapeHtml(noteData.prescripcionTexto)}</div>
          <div style="margin-top: 0.8em;" class="label-bold">Educación alimentaria y nutricional:</div>
          ${noteData.eduParagraphs.map(parr => `<p>${escapeHtml(parr)}</p>`).join('')}
        </body>
      </html>
    `;
    printWin.document.write(htmlContent);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
      printWin.close();
    }, 400);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clinical-note-modal-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-surface rounded-xl border border-line shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Encabezado del Modal */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-line flex items-center justify-between gap-2 bg-sunken">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-brand" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="clinical-note-modal-title" className="h3 mb-0 text-sm sm:text-base">Generador de Nota de Atención Nutricional</h3>
                <span className="pill ok text-[10px] font-semibold">Word (.docx) editable</span>
              </div>
              <p className="hidden sm:block text-xs text-muted mt-0.5 leading-snug">
                Redacción clínica profesional estructurada según estándares hospitalarios y lineamientos RIISS
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px] shrink-0"
            onClick={onClose}
            aria-label="Cerrar generador de nota clínica"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo del Modal con Doble Columna (Ajuste de Parámetros + Vista Previa) */}
        <div className="flex-1 overflow-y-auto lg:overflow-hidden p-4 sm:p-5 grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)] min-h-0">
          
          {/* Columna Izquierda: Parámetros del Entorno Hospitalario */}
          <div className="space-y-4 lg:overflow-y-auto lg:pr-1">
            <div className="p-3.5 rounded-lg bg-sunken border border-line">
              <div className="flex items-center gap-1.5 font-semibold text-xs text-brand mb-2.5">
                <Building2 className="w-4 h-4" />
                <span>Datos del Servicio Hospitalario</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 text-xs">
                <div>
                  <label htmlFor="cn-servicio" className="lbl text-[11px]">Servicio / Unidad</label>
                  <input
                    id="cn-servicio"
                    type="text"
                    className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                    placeholder="Ej. Cuidados Intermedios Adultos"
                    value={servicio}
                    onChange={e => setServicio(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="cn-cama" className="lbl text-[11px]">Cama</label>
                    <input
                      id="cn-cama"
                      type="text"
                      className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                      placeholder="Ej. 05"
                      value={cama}
                      onChange={e => setCama(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="cn-deih" className="lbl text-[11px]">DEIH</label>
                    <input
                      id="cn-deih"
                      type="text"
                      className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                      placeholder="Ej. 3° DEIH"
                      value={deih}
                      onChange={e => setDeih(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cn-fecha-labs" className="lbl text-[11px] flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-brand" />
                    Fecha de exámenes de laboratorio
                  </label>
                  <input
                    id="cn-fecha-labs"
                    type="date"
                    className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                    value={fechaExamenes}
                    onChange={e => {
                      const v = e.target.value;
                      setFechaExamenes(v);
                      if (set) set('bio.fecha', v);
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="cn-dia-evolucion" className="lbl text-[11px]">Día de evolución de enfermedad</label>
                  <input
                    id="cn-dia-evolucion"
                    type="text"
                    className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                    placeholder="Ej. 5° día"
                    value={diaEvolucion}
                    onChange={e => setDiaEvolucion(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cn-responsable" className="lbl text-[11px]">Responsable de la nota</label>
                  <input
                    id="cn-responsable"
                    type="text"
                    className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                    placeholder="Ej. Lic. Alexa / Nutricionista"
                    value={responsable}
                    onChange={e => setResponsable(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="cn-orientacion" className="lbl text-[11px]">Estado de orientación y cooperación</label>
                  <input
                    id="cn-orientacion"
                    type="text"
                    className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                    placeholder="Orientada y colaboradora..."
                    value={orientacion}
                    onChange={e => setOrientacion(e.target.value)}
                  />
                </div>

                {(g.sexo === 'F' || c.isEmbarazada) && (
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label htmlFor="cn-obstetricos" className="lbl text-[11px]">Antecedentes Gineco-Obstétricos</label>
                    <input
                      id="cn-obstetricos"
                      type="text"
                      className="inp text-base lg:text-xs min-h-[44px] lg:min-h-[34px]"
                      placeholder="Ej. G5, P3, A1, V3, AU 40 cm"
                      value={obstetricos}
                      onChange={e => setObstetricos(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-line bg-surface text-xs space-y-1.5 text-muted">
              <div className="flex items-center gap-1.5 text-ink font-medium">
                <Sparkles className="w-3.5 h-3.5 text-brand" />
                <span>Compatibilidad Total Word / Docs</span>
              </div>
              <p className="leading-relaxed">
                El archivo descargado se genera con márgenes clínicos de 2.54 cm, tipografía Arial, encabezados en negrita y estructura idéntica a las notas hospitalarias institucionales.
              </p>
            </div>
          </div>

          {/* Columna Derecha: Vista Previa y Edición */}
          <div className="flex flex-col min-w-0 min-h-0">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 mb-2 border-b border-line">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-xs text-ink uppercase tracking-wider shrink-0">
                  Vista Previa del Documento
                </span>
                <span className="text-xs text-muted truncate">
                  ({g.nombre || 'Paciente'})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  className={`btn btn-sm text-xs min-h-[44px] lg:min-h-[34px] px-2.5 flex items-center gap-1 ${
                    !isEditingRaw ? 'btn-primary' : 'text-muted'
                  }`}
                  onClick={() => setIsEditingRaw(false)}
                >
                  <Eye className="w-3.5 h-3.5" /> Formateada
                </button>
                <button
                  type="button"
                  className={`btn btn-sm text-xs min-h-[44px] lg:min-h-[34px] px-2.5 flex items-center gap-1 ${
                    isEditingRaw ? 'btn-primary' : 'text-muted'
                  }`}
                  onClick={() => setIsEditingRaw(true)}
                >
                  <Edit3 className="w-3.5 h-3.5" /> Editar texto
                </button>
              </div>
            </div>

            {/* Contenedor de la Nota (Estilo Hoja de Hospital) */}
            <div className="flex-1 min-h-0 lg:overflow-y-auto bg-sunken rounded-lg border border-line p-4 sm:p-6 font-sans text-sm leading-relaxed text-ink">
              {isEditingRaw ? (
                <textarea
                  className="w-full h-full min-h-[46vh] bg-transparent border-0 resize-none font-sans text-sm leading-relaxed focus:outline-none focus:ring-0 text-ink"
                  value={customText}
                  onChange={e => setCustomText(e.target.value)}
                  placeholder="Redacción de la nota clínica..."
                />
              ) : (
                <div className="space-y-4">
                  {/* Encabezado */}
                  <div>
                    <div className="font-bold text-sm tracking-wide">{noteData.headerLine1}</div>
                    <div className="font-bold text-sm tracking-wide">{noteData.headerLine2}</div>
                  </div>

                  {/* Introducción clínica */}
                  <p className="text-justify leading-relaxed">{noteData.parrafoIntro1}</p>
                  <p className="text-justify leading-relaxed">{noteData.parrafoIntro2}</p>

                  {/* Laboratorio (exámenes alterados resaltados en negrita + fecha) */}
                  <div>
                    <div className="font-bold text-sm">{noteData.labHeaderTitle || 'Datos de laboratorio'}</div>
                    <p className="text-justify leading-relaxed mt-0.5">
                      {noteData.labEntries && noteData.labEntries.length > 0 ? (
                        <>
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

                  {/* Antropometría */}
                  <div>
                    <div className="font-bold text-sm">Datos Antropométricos:</div>
                    <div className="space-y-0.5 mt-0.5">
                      {noteData.antroLines.map((line, idx) => (
                        <div key={idx}>{line}</div>
                      ))}
                    </div>
                  </div>

                  {/* Diagnóstico */}
                  <div>
                    <span className="font-bold text-sm">Diagnóstico nutricional: </span>
                    <span>{noteData.diagNutri}</span>
                  </div>

                  {/* Requerimientos */}
                  <div>
                    <div className="font-bold text-sm">Requerimientos nutricionales:</div>
                    <div className="space-y-0.5 mt-0.5">
                      {noteData.reqLines.map((line, idx) => (
                        <div key={idx}>{line}</div>
                      ))}
                    </div>
                  </div>

                  {/* Prescripción */}
                  <div>
                    <span className="font-bold text-sm">Prescripción dietoterapéutica: </span>
                    <span>{noteData.prescripcionTexto}</span>
                  </div>

                  {/* Educación y recomendaciones */}
                  <div className="space-y-2.5">
                    <div className="font-bold text-sm">Educación alimentaria y nutricional:</div>
                    {noteData.eduParagraphs.map((parr, idx) => (
                      <p key={idx} className="text-justify leading-relaxed">{parr}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Barra de Acciones Inferior */}
        <div className="p-3 sm:px-5 sm:py-3.5 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-sunken">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-sm min-h-[44px] lg:min-h-[36px] flex items-center gap-1.5"
              onClick={handleCopy}
            >
              {copied ? <Check className="w-4 h-4 text-ok" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? '¡Copiado!' : 'Copiar texto'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm min-h-[44px] lg:min-h-[36px] flex items-center gap-1.5"
              onClick={handlePrint}
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir</span>
            </button>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              className="btn btn-sm min-h-[44px] lg:min-h-[36px] w-full sm:w-auto justify-center"
              onClick={onClose}
            >
              Cerrar
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-[44px] lg:min-h-[36px] w-full sm:w-auto justify-center flex items-center gap-2 px-4 shadow-sm"
              disabled={downloading}
              onClick={handleDownloadDocx}
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Generando Word...' : 'Descargar Word (.docx)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
