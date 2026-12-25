import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { MEAL_TIMES } from '../data/exchangeDatabase.js';
import { RISS_DIETS } from '../data/rissDatabase.js';
import { formatLicenseLabel } from '../utils/professionalProfile.js';

const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const f0 = n => n == null || !Number.isFinite(n) ? '—' : Math.round(n).toLocaleString('en-US');
const f1 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const f2 = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(2);
const fs = n => n == null ? '—' : (n > 0.049 ? '+' : n < -0.049 ? '-' : '') + Math.abs(n).toFixed(1);

// Limpia cualquier símbolo extraño o etiqueta para que jsPDF renderice texto 100% limpio
const cleanStr = (s) => {
  if (s === null || s === undefined || s === '') return '—';
  return String(s)
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[−–—]/g, '-')
    .replace(/·/g, '|')
    .replace(/⁶/g, '^6')
    .replace(/³/g, '^3')
    .replace(/✓/g, '[OK]')
    .replace(/↑/g, '[Alto]')
    .replace(/↓/g, '[Bajo]')
    .trim() || '—';
};

export function exportClinicalReportPDF({ p, c, SINT, PATOL, RECALL, FORMULAS, pesText, professionalProfile = null }) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const brandColor = [41, 84, 54]; // #295436 verde bosque acorde al logo V
  const goldAccent = [192, 170, 96]; // #C0AA60 dorado suave del logo V
  const inkColor = [19, 30, 25];    // #131E19
  const mutedColor = [62, 73, 67];  // #3E4943
  const softBg = [231, 244, 235];   // #E7F4EB

  const checkPageBreak = (neededHeight = 25) => {
    if (y + neededHeight > pageHeight - 18) {
      doc.addPage();
      y = 16;
    }
  };

  const addSectionHeader = (title) => {
    checkPageBreak(16);
    y += 3;
    doc.setFillColor(...softBg);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setDrawColor(...brandColor);
    doc.setLineWidth(0.5);
    doc.line(margin, y, margin, y + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...brandColor);
    doc.text(title.toUpperCase(), margin + 3, y + 4.8);
    y += 10;
  };

  // ==== ENCABEZADO DEL DOCUMENTO ====
  doc.setFillColor(...brandColor);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(...goldAccent);
  doc.rect(0, 26, pageWidth, 1.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(255, 255, 255);
  doc.text('V', margin, 12.2);

  const prof = professionalProfile && typeof professionalProfile === 'object' ? professionalProfile : {};
  const profName = typeof prof.full_name === 'string' ? prof.full_name.trim() : '';
  const profTitle = typeof prof.professional_title === 'string' ? prof.professional_title.trim() : '';
  const profLicense = typeof prof.license_number === 'string' ? prof.license_number.trim() : '';
  const profClinic = typeof prof.clinic_name === 'string' ? prof.clinic_name.trim() : '';
  const profContact = typeof prof.contact_info === 'string' ? prof.contact_info.trim() : '';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('FICHA CLÍNICA DE VALORACIÓN Y PLAN NUTRICIONAL', margin, profClinic ? 16.8 : 18.2);
  if (profClinic) {
    doc.setFontSize(8.2);
    doc.setTextColor(231, 244, 235);
    const maxClinicWidth = contentWidth - 52;
    const clinicParts = doc.splitTextToSize(cleanStr(profClinic), maxClinicWidth);
    const clippedClinic = clinicParts.length > 1
      ? `${clinicParts[0].slice(0, Math.max(0, clinicParts[0].length - 3)).trimEnd()}...`
      : (clinicParts[0] || cleanStr(profClinic));
    doc.text(clippedClinic, margin, 21.8);
    doc.setTextColor(255, 255, 255);
  }

  const g = p.gen || {};
  const fechaTexto = `Fecha: ${g.fecha || '—'}`;
  const expTexto = `Expediente: ${g.expediente || 'S/N'}`;
  doc.setFontSize(9);
  doc.text(fechaTexto, pageWidth - margin, 11, { align: 'right' });
  doc.text(expTexto, pageWidth - margin, 17, { align: 'right' });

  y = 33;

  // ==== 1. IDENTIFICACIÓN DEL PACIENTE ====
  addSectionHeader('1. Identificación y Datos Clínicos Generales');

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: inkColor,
      lineColor: [217, 230, 221],
      lineWidth: 0.2
    },
    headStyles: {
      fillColor: [240, 253, 244],
      textColor: mutedColor,
      fontStyle: 'bold'
    },
    body: [
      [
        { content: 'Paciente:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: cleanStr(g.nombre), colSpan: 3 },
        { content: 'Edad / Sexo:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: `${g.edad ? g.edad + ' años' : '—'} / ${g.sexo === 'M' ? 'Masculino' : g.sexo === 'F' ? 'Femenino' : '—'}` }
      ],
      [
        { content: 'Diagnóstico médico:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: cleanStr(g.dx), colSpan: 5 }
      ],
      [
        { content: 'Motivo de consulta:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: cleanStr(g.motivo), colSpan: 5 }
      ],
      [
        { content: 'Medicamentos / Supl.:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: cleanStr(g.meds), colSpan: 2 },
        { content: 'Antecedentes:', styles: { fontStyle: 'bold', fillColor: [248, 250, 251] } },
        { content: cleanStr(g.antecedentes), colSpan: 2 }
      ]
    ]
  });
  y = doc.lastAutoTable.finalY + 3;

  // Subtabla estructurada de Fármacos / Suplementos y Horarios
  const medList = Array.isArray(g.medList) ? g.medList : [];
  if (medList.length > 0) {
    const medTableRows = medList.map(m => {
      const relLabel = m.relacionComidas === 'con_comidas' ? 'Con comidas' : m.relacionComidas === 'en_ayunas' ? 'En ayunas' : m.relacionComidas === 'separado_comidas' ? 'Separado comidas' : 'Indiferente';
      const tiemposText = (m.tiemposComida || []).map(tk => {
        const mt = MEAL_TIMES.find(o => o.k === tk);
        return mt ? mt.n.split(' ')[0] : tk;
      }).join(', ') || '—';
      return [
        cleanStr(m.nombre),
        cleanStr(m.categoria),
        cleanStr(m.dosisFrecuencia),
        cleanStr(relLabel),
        cleanStr(tiemposText),
        cleanStr(m.observacion || '—')
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 7, cellPadding: 1.6, textColor: inkColor, lineColor: [211, 224, 226] },
      headStyles: { fillColor: [83, 104, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['Medicamento / Suplemento', 'Categoría', 'Dosis / Frecuencia', 'Toma c/ alimentos', 'Tiempos', 'Observaciones']],
      body: medTableRows
    });
    y = doc.lastAutoTable.finalY + 3;
  }

  // Alertas / Sinergias Fármaco–Alimento si existen
  const drugAlerts = (c.medAlerts?.alerts || []).slice(0, 3);
  if (drugAlerts.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { fontSize: 7.2, cellPadding: 1.8, textColor: inkColor },
      body: [
        [
          {
            content: `ALERTAS Y SINERGIAS FÁRMACO–ALIMENTO:\n` +
              drugAlerts.map(a => `• [${a.med}] ${a.titulo}: ${a.accion}`).join('\n'),
            styles: { fillColor: [254, 249, 195], textColor: [113, 63, 18] }
          }
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 4;
  }

  // ==== 2. ANTROPOMETRÍA ====
  addSectionHeader('2. A. Valoración Antropométrica');

  const imcText = c.imc != null ? `${f1(c.imc)} kg/m² ${c.imcCl ? '(' + c.imcCl.label + ')' : ''}` : '—';
  const cambioText = c.cambio != null ? `${fs(-c.cambio)}% en ${c.per.l.toLowerCase()} ${c.cambioCl ? '(' + c.cambioCl.label + ')' : ''}` : '—';
  const piText = c.pi ? `${f1(c.pi)} kg (${f0(c.pctPI)}% del ideal)` : '—';
  const cintText = c.cintura != null ? `${f1(c.cintura)} cm ${c.cinturaCl ? '(' + c.cinturaCl.label + ')' : ''}` : '—';

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.2, textColor: inkColor, lineColor: [211, 224, 226] },
    head: [['Indicador', 'Valor', 'Indicador', 'Valor']],
    headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
    body: [
      ['Peso actual / Talla', `${p.antro.peso || '—'} kg / ${p.antro.talla || '—'} cm`, (c.pesoSeco != null || p.antro.pesoSeco) ? 'Peso seco estimado' : 'Peso habitual', c.pesoSeco != null ? `${f1(c.pesoSeco)} kg` : (p.antro.pesoSeco ? `${p.antro.pesoSeco} kg` : `${p.antro.habitual || '—'} kg`)],
      ['IMC', cleanStr(imcText), 'Cambio de peso', cleanStr(cambioText)],
      ['Peso ideal (Hamwi)', cleanStr(piText), 'Peso ajustado', c.pAj ? `${f1(c.pAj)} kg` : '—'],
      ['Circunf. Cintura', cleanStr(cintText), 'Índice Cintura/Cadera', c.icc != null ? `${f2(c.icc)} ${c.iccCl ? '(' + c.iccCl.label + ')' : ''}` : '—'],
      ['CMB / AMB', c.cmb != null ? `${f1(c.cmb)} cm / ${f1(c.amb)} cm²` : '—', 'AMB corregida (Heymsfield)', c.ambc != null ? `${f1(c.ambc)} cm²` : '—'],
      ['Grasa corporal (4 pliegues)', c.gc != null ? `${f1(c.gc)}% (${f1(c.mg)} kg)` : '—', 'Masa libre de grasa', c.mlg != null ? `${f1(c.mlg)} kg` : '—']
    ]
  });
  y = doc.lastAutoTable.finalY + 3;

  // Cuadro específico para Embarazo o Pediatría según modelo activo
  if (c.isEmbarazada && c.pregnancyEval) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: 2, textColor: inkColor },
      body: [
        [
          {
            content: `EVALUACIÓN NUTRICIONAL GESTACIONAL (Curvas Atalah / MINSAL El Salvador):\n` +
              `• Semana gestacional: ${c.pregnancyEval.week} semanas  |  IMC actual: ${f1(c.pregnancyEval.imc)} kg/m²\n` +
              `• Diagnóstico antropométrico: ${c.pregnancyEval.diagnosis}\n` +
              `• Meta de ganancia ponderal (IOM / MINSAL): ${c.pregnancyEval.targetGain} (${c.pregnancyEval.weeklyGainRate})` +
              (p.gen.pesoPregestacional ? `  |  Peso pregestacional: ${p.gen.pesoPregestacional} kg` : ''),
            styles: { fillColor: [240, 249, 255], textColor: [12, 74, 96] }
          }
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 3;
  } else if (c.isPediatrico && c.pediatricEval && c.pediatricEval.primaryDiagnosis) {
    const inds = c.pediatricEval.indicators || {};
    const indLines = Object.values(inds).map(ind => `• ${ind.name}: ${ind.value} -> ${ind.diag}`).join('\n');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: 2, textColor: inkColor },
      body: [
        [
          {
            content: `EVALUACIÓN DE CRECIMIENTO INFANTIL Y ADOLESCENTE (Patrones OMS 2006 / 2007 - MINSAL):\n` +
              `• Diagnóstico antropométrico primario: ${c.pediatricEval.primaryDiagnosis}\n` +
              (indLines ? `${indLines}\n` : '') +
              (p.antro.pc ? `• Perímetro cefálico: ${p.antro.pc} cm  ` : '') +
              (p.gen.edadMeses ? `• Edad en meses: ${p.gen.edadMeses} m` : ''),
            styles: { fillColor: [254, 252, 232], textColor: [113, 63, 18] }
          }
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 3;
  }

  // ==== 3. BIOQUÍMICA Y HEMOGRAMA ====
  const bs = (c.bio || []).filter(b => b.v != null);
  const hemoFilled = c.hemograma?.filledItems || [];
  if (bs.length > 0 || c.egfr != null || c.caCorregido != null || hemoFilled.length > 0) {
    addSectionHeader('3. B. Parámetros Bioquímicos, Función Renal y Hemograma');

    const extraBioRows = [];
    if (c.egfr != null) {
      extraBioRows.push(['TFG Estimada (CKD-EPI 2021)', f1(c.egfr), 'mL/min/1.73m²', '>= 90', cleanStr(c.egfrStage)]);
    }
    if (c.caCorregido != null) {
      extraBioRows.push(['Calcio corregido por albúmina', f1(c.caCorregido), 'mg/dL', '8.5 - 10.2', cleanStr(c.caCorregidoFlag?.label)]);
    }

    if (bs.length > 0 || extraBioRows.length > 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'striped',
        styles: { fontSize: 8, cellPadding: 2, textColor: inkColor },
        headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
        head: [['Parámetro de Laboratorio', 'Resultado', 'Unidad', 'Referencia', 'Interpretación Clínica']],
        body: [
          ...extraBioRows,
          ...bs.map(b => [
            b.n,
            String(b.v),
            cleanStr(b.u),
            cleanStr(b.ref),
            cleanStr(`${b.flag?.dir || ''} ${b.flag?.label || ''}`)
          ])
        ]
      });
      y = doc.lastAutoTable.finalY + 3;
    }

    // Subtabla de Hemograma (solo parámetros ingresados, destacando los alterados)
    if (hemoFilled.length > 0) {
      const hemoRows = hemoFilled.map(it => {
        const isAltered = Boolean(it.flag && it.flag.level !== 'ok');
        const statusColor = !isAltered
          ? inkColor
          : it.flag.level === 'low'
            ? [29, 78, 216]
            : it.flag.level === 'crit'
              ? [172, 46, 40]
              : [168, 100, 12];
        const statusTxt = it.flag ? cleanStr(it.flag.label) : '-';
        return [
          { content: cleanStr(it.n), styles: isAltered ? { fontStyle: 'bold', textColor: statusColor } : {} },
          { content: String(it.v), styles: isAltered ? { fontStyle: 'bold', textColor: statusColor } : {} },
          cleanStr(it.u),
          cleanStr(it.ref),
          { content: statusTxt, styles: isAltered ? { fontStyle: 'bold', textColor: statusColor } : {} }
        ];
      });

      if (c.hemograma?.rtl) {
        const rtl = c.hemograma.rtl;
        const rtlColor = rtl.level === 'crit' ? [172, 46, 40] : rtl.level === 'warn' ? [168, 100, 12] : [21, 128, 61];
        hemoRows.push([
          { content: 'Recuento Total de Linfocitos (RTL)', styles: { fontStyle: 'bold', fillColor: [243, 247, 248] } },
          { content: f0(rtl.value), styles: { fontStyle: 'bold', fillColor: [243, 247, 248], textColor: rtlColor } },
          { content: 'células/mm^3', styles: { fillColor: [243, 247, 248] } },
          { content: '>= 1,500', styles: { fillColor: [243, 247, 248] } },
          { content: cleanStr(rtl.label), styles: { fontStyle: 'bold', fillColor: [243, 247, 248], textColor: rtlColor } }
        ]);
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'striped',
        styles: { fontSize: 8, cellPadding: 1.9, textColor: inkColor },
        headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
        head: [['Hemograma (SIS MINSAL)', 'Resultado', 'Unidad', 'Referencia', 'Estado']],
        body: hemoRows
      });
      y = doc.lastAutoTable.finalY + 3;

      if (c.hemograma?.anemia) {
        const an = c.hemograma.anemia;
        const anParts = [`Hb: ${an.hb} g/dL`];
        if (an.mcv != null) anParts.push(`MCV: ${an.mcv} fL`);
        if (an.mchc != null) anParts.push(`MCHC: ${an.mchc} g/dL`);
        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          theme: 'plain',
          styles: { fontSize: 7.8, cellPadding: 2, textColor: inkColor },
          body: [
            [
              {
                content: cleanStr(
                  `CLASIFICACIÓN MORFOLÓGICA ORIENTATIVA DE ANEMIA: ${an.title} (${anParts.join(' | ')}).\n${an.nutritionalHint}`
                ),
                styles: {
                  fillColor: an.level === 'crit' ? [255, 241, 242] : [254, 249, 195],
                  textColor: an.level === 'crit' ? [153, 27, 27] : [113, 63, 18]
                }
              }
            ]
          ]
        });
        y = doc.lastAutoTable.finalY + 3;
      }
    }
    y += 1;
  }

  // ==== 4. CLÍNICA Y DIETÉTICA ====
  addSectionHeader('4. C y D. Evaluación Clínica, Tamizaje y Dietética');
  const labList = (map, list) => list.filter(x => map && map[x[0]]).map(x => x[1]);
  const sintTxt = labList(p.clin?.sint, SINT).join(', ') || 'Ninguno referido';
  const patTxt = labList(p.clin?.pat, PATOL).join(', ') || 'Ninguna registrada';
  const efTxt = `Masa muscular: ${p.clin?.musculo || 'normal'} | Grasa subcutánea: ${p.clin?.grasa || 'normal'} | Edema: ${p.clin?.edema === 'no' ? 'ausente' : p.clin?.edema} | Ascitis: ${p.clin?.ascitis === 'si' ? 'presente' : 'ausente'}`;

  const recallItems = RECALL
    .filter(([k]) => p.dieta?.rec?.[k] && (p.dieta.rec[k].txt || p.dieta.rec[k].hora))
    .map(([k, n]) => `${n}${p.dieta.rec[k].hora ? ' (' + p.dieta.rec[k].hora + ')' : ''}: ${p.dieta.rec[k].txt}`);

  const clinBody = [
    [{ content: 'Síntomas digestivos:', styles: { fontStyle: 'bold', width: 42 } }, cleanStr(sintTxt)],
    [{ content: 'Patologías coexistentes:', styles: { fontStyle: 'bold' } }, cleanStr(patTxt)],
    [{ content: 'Exploración física:', styles: { fontStyle: 'bold' } }, cleanStr(efTxt)],
    [{ content: 'Tamizaje (ASPEN/AND):', styles: { fontStyle: 'bold' } }, `${c.tamizaje?.n || 0} de 6 criterios. ${cleanStr(c.tamizaje?.msg)}`],
  ];

  if (c.nrs2002?.completed) {
    const nrsLabel = c.nrs2002.label || '';
    const nrsAction = c.nrs2002.action || '';
    const nrsDetail = c.nrs2002.requiresFinalScreening
      ? `${nrsLabel} (Nutricional: ${c.nrs2002.nutritionalScore ?? 0} + Enfermedad: ${c.nrs2002.diseaseScore ?? 0} + Edad: ${c.nrs2002.ageAdjustment ?? 0}). ${nrsAction}`
      : `${nrsLabel}. ${nrsAction}`;
    clinBody.push([
      { content: 'Cribado NRS-2002:', styles: { fontStyle: 'bold', textColor: c.nrs2002.isAtRisk ? [172, 46, 40] : inkColor } },
      { content: cleanStr(nrsDetail), styles: { textColor: c.nrs2002.isAtRisk ? [172, 46, 40] : inkColor } }
    ]);
  }

  if (c.glim?.completed) {
    const glimLabel = c.glim.label || '';
    const glimAction = c.glim.action || '';
    const glimDetail = `${glimLabel} (Fenotípicos: ${c.glim.phenotypicCount ?? 0}/3 | Etiológicos: ${c.glim.etiologicCount ?? 0}/2). ${glimAction}`;
    clinBody.push([
      { content: 'Diagnóstico GLIM:', styles: { fontStyle: 'bold', textColor: c.glim.isMalnourished ? [172, 46, 40] : inkColor } },
      { content: cleanStr(glimDetail), styles: { textColor: c.glim.isMalnourished ? [172, 46, 40] : inkColor } }
    ]);
  }

  if (c.mna?.completed) {
    const mnaLabel = c.mna.label || '';
    const mnaAction = c.mna.action || '';
    const mnaBreak = c.mna.mode === 'full'
      ? `Cribado: ${c.mna.screenScore ?? 0}/14 | Evaluación: ${c.mna.assessmentScore ?? 0}/16 | Total: ${c.mna.totalScore ?? 0}/30`
      : `Cribado MNA-SF: ${c.mna.screenScore ?? 0}/14${c.mna.fMode === 'cp' ? ' (CP)' : ''}`;
    const mnaDetail = `${mnaLabel} (${mnaBreak}). ${mnaAction}`;
    const mnaColor = c.mna.isMalnourished ? [172, 46, 40] : (c.mna.isAtRisk ? [168, 100, 12] : inkColor);
    clinBody.push([
      { content: 'MNA (Adulto Mayor):', styles: { fontStyle: 'bold', textColor: mnaColor } },
      { content: cleanStr(mnaDetail), styles: { textColor: mnaColor } }
    ]);
  }

  if (c.refeeding?.isRisk) {
    clinBody.push([
      { content: 'ALERTA REALIMENTACIÓN:', styles: { fontStyle: 'bold', textColor: [172, 46, 40] } },
      { content: cleanStr(`Riesgo detectado (${c.refeeding.reasons.join('; ')}). Iniciar con 10-15 kcal/kg/día y vigilar P, K, Mg.`), styles: { textColor: [172, 46, 40] } }
    ]);
  }

  if (recallItems.length > 0) {
    clinBody.push([{ content: 'Recordatorio 24h:', styles: { fontStyle: 'bold' } }, cleanStr(recallItems.join('\n'))]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2, textColor: inkColor, lineColor: [211, 224, 226] },
    columnStyles: { 0: { cellWidth: 42, fillColor: [248, 250, 251] } },
    body: clinBody
  });
  y = doc.lastAutoTable.finalY + 4;

  // ==== 5. DIAGNÓSTICO NUTRICIONAL (PES) ====
  if (p.pes?.items?.length > 0) {
    addSectionHeader('5. Diagnóstico Nutricional (Formato PES)');
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: inkColor, lineColor: [211, 224, 226] },
      headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['#', 'Enunciado Diagnóstico (Problema — Etiología — Signos y Síntomas)']],
      columnStyles: { 0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' } },
      body: p.pes.items.map((it, idx) => [String(idx + 1), cleanStr(pesText(it))])
    });
    y = doc.lastAutoTable.finalY + 4;
  }

  // ==== 6. DIAGNÓSTICO Y CLASIFICACIÓN DE DIETA SEGÚN RISS (MINSAL) ====
  const rissData = p.plan?.riss;
  if (rissData) {
    addSectionHeader('6. Diagnóstico y Clasificación de Dieta según RISS (MINSAL)');
    const primObj = RISS_DIETS.find(d => d.id === (rissData.primaryDiet || 'normal')) || RISS_DIETS[0];
    const secObjs = (rissData.secondaryDiets || []).map(id => RISS_DIETS.find(d => d.id === id)).filter(Boolean);
    const prescrTitle = [primObj.name, ...secObjs.map(s => s.name)].join(' + ');
    const activeDiets = [primObj, ...secObjs];
    const allowedSummary = activeDiets.flatMap(d => d.allowed).slice(0, 4).join('; ');
    const forbiddenSummary = activeDiets.flatMap(d => d.forbidden).slice(0, 4).join('; ');

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 8.2, cellPadding: 2.2, textColor: inkColor, lineColor: [211, 224, 226] },
      columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold', fillColor: [248, 250, 251] } },
      body: [
        [
          { content: 'Dieta RISS Prescrita:', styles: { fontStyle: 'bold' } },
          { content: cleanStr(prescrTitle), styles: { fontStyle: 'bold', textColor: brandColor } }
        ],
        [
          { content: 'Justificación Clínica:', styles: { fontStyle: 'bold' } },
          cleanStr(rissData.justificacion || primObj.description)
        ],
        [
          { content: 'Alimentos Permitidos:', styles: { fontStyle: 'bold', textColor: [16, 120, 70] } },
          cleanStr(allowedSummary || 'Alimentos según requerimiento individual')
        ],
        [
          { content: 'Restricciones RISS:', styles: { fontStyle: 'bold', textColor: [180, 40, 40] } },
          cleanStr(forbiddenSummary || 'Sin restricciones severas adicionales')
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 4;
  }

  // ==== 7. REQUERIMIENTOS ENERGÉTICOS Y MACRONUTRIENTES ====
  addSectionHeader('7. Prescripción Calórica y Distribución de Macronutrientes');
  const F = FORMULAS.find(x => x.k === p.req.formula) || FORMULAS[0];
  const m = c.macros;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2, textColor: inkColor, lineColor: [211, 224, 226] },
    headStyles: { fillColor: [243, 247, 248], textColor: inkColor, fontStyle: 'bold' },
    body: [
      [
        { content: 'Fórmula:', styles: { fontStyle: 'bold' } },
        cleanStr(F.n + (p.req.formula === 'riss' ? (c.riissCalc ? ` [${c.riissCalc.tablaOrigen} · ${c.riissCalc.dietaNombre}]` : ' [Lineamientos RIISS 2014]') : c.kgMode ? '' : ` (GEB: ${f0(c.geb)} kcal, ETA: +${f0(c.etaKcal)} kcal)`)),
        { content: 'Peso de cálculo:', styles: { fontStyle: 'bold' } },
        c.wCalc != null ? `${f1(c.wCalc)} kg${p.req.pesoBase === 'seco' ? ' (Seco)' : ''}` : '—',
        { content: 'VCT Prescrito:', styles: { fontStyle: 'bold' } },
        { content: `${f0(c.vct)} kcal/día`, styles: { fontStyle: 'bold', textColor: brandColor } }
      ]
    ]
  });
  y = doc.lastAutoTable.finalY + 2;

  if (m) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      styles: { fontSize: 8.5, cellPadding: 2, textColor: inkColor },
      headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['Macronutriente', 'Gramos / día', 'Calorías (kcal)', '% del VCT', 'g / kg de peso']],
      body: [
        ['Carbohidratos (CHO)', `${f1(m.c.g)} g`, `${f0(m.c.kcal)} kcal`, `${f1(m.c.pct)} %`, `${f2(m.c.gkg)} g/kg`],
        ['Proteínas (CHON)', `${f1(m.p.g)} g`, `${f0(m.p.kcal)} kcal`, `${f1(m.p.pct)} %`, `${f2(m.p.gkg)} g/kg`],
        ['Grasas / Lípidos (COOH)', `${f1(m.l.g)} g`, `${f0(m.l.kcal)} kcal`, `${f1(m.l.pct)} %`, `${f2(m.l.gkg)} g/kg`],
        [
          { content: 'TOTAL', styles: { fontStyle: 'bold' } },
          { content: `${f1(m.c.g + m.p.g + m.l.g)} g`, styles: { fontStyle: 'bold' } },
          { content: `${f0(m.totalKcal)} kcal`, styles: { fontStyle: 'bold' } },
          { content: `${f1(m.totalPct)} %`, styles: { fontStyle: 'bold' } },
          { content: `Fibra: ${f0(c.fibra)} g | Agua: ${c.liquidos ? f0(c.liquidos) + ' mL' : '—'}`, styles: { fontStyle: 'bold' } }
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 4;
  }

  // ==== 8. PLAN DE INTERCAMBIOS Y DISTRIBUCIÓN POR TIEMPOS DE COMIDA ====
  const T = c.plan;
  if (T && T.tot && T.tot.eq > 0) {
    addSectionHeader('8. Distribución de Intercambios por Tiempo de Comida');

    const activeRows = T.rows.filter(r => r.tot > 0);
    const baseVct = c.vct > 0 ? c.vct : (T.tot.kcal || 1);

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 1.8, textColor: inkColor, lineColor: [211, 224, 226] },
      headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'bold' },
        1: { halign: 'center' },
        2: { halign: 'center' },
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'center' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' }
      },
      head: [[
        'Grupo de Alimento',
        ...MEAL_TIMES.map(mt => mt.n),
        'Total Int.',
        'Kcal'
      ]],
      body: [
        ...activeRows.map(r => [
          r.g.n,
          ...r.eq.map(val => val > 0 ? String(val) : '—'),
          String(r.tot),
          `${f0(r.kcal)}`
        ]),
        [
          { content: 'Aporte por tiempo (kcal)', styles: { fontStyle: 'bold', fillColor: [243, 247, 248] } },
          ...T.meal.map(ml => ({ content: `${f0(ml.kcal)} kcal`, styles: { fontStyle: 'bold', fillColor: [243, 247, 248] } })),
          { content: `${f1(T.tot.eq)}`, styles: { fontStyle: 'bold', fillColor: [243, 247, 248] } },
          { content: `${f0(T.tot.kcal)} kcal`, styles: { fontStyle: 'bold', fillColor: [243, 247, 248] } }
        ],
        [
          { content: '% Distribución calórica', styles: { fontStyle: 'bold', textColor: brandColor } },
          ...T.meal.map(ml => ({
            content: `${f1((ml.kcal / baseVct) * 100)} %`,
            styles: { fontStyle: 'bold', textColor: brandColor }
          })),
          { content: '100 %', styles: { fontStyle: 'bold' } },
          { content: `P:${f0(T.tot.P)}g C:${f0(T.tot.C)}g G:${f0(T.tot.L)}g`, styles: { fontSize: 7 } }
        ]
      ]
    });
    y = doc.lastAutoTable.finalY + 4;
  }

  // ==== 9. MENÚ EN 5 TIEMPOS DE COMIDA Y RECOMENDACIONES ====
  const hasMenu = MEAL_TIMES.some(mt => p.plan?.menu?.[mt.k]);
  if (hasMenu || p.plan?.objetivos || p.plan?.recs) {
    addSectionHeader('9. Menú en 5 Tiempos de Comida y Recomendaciones');

    if (p.plan?.objetivos) {
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2.2, textColor: inkColor },
        body: [[{ content: 'Objetivos del Plan:', styles: { fontStyle: 'bold', width: 38, fillColor: [248, 250, 251] } }, cleanStr(p.plan.objetivos)]]
      });
      y = doc.lastAutoTable.finalY + 3;
    }

    if (hasMenu) {
      const costLevelMap = {
        economico: 'Económico ($)',
        regular: 'Regular ($$)',
        costoso: 'Más costoso ($$$)'
      };
      const activeCostStr = costLevelMap[p.plan?.costLevel] || 'Regular ($$)';

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'grid',
        styles: { fontSize: 8.2, cellPadding: 2.2, textColor: inkColor, lineColor: [211, 224, 226] },
        headStyles: { fillColor: brandColor, textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold', fillColor: [248, 250, 251] } },
        head: [[`Tiempo de Comida (${activeCostStr})`, 'Plato Típico Salvadoreño Adaptado (Porciones e Intercambios)']],
        body: MEAL_TIMES
          .filter(mt => p.plan?.menu?.[mt.k])
          .map(mt => [mt.n, cleanStr(p.plan.menu[mt.k])])
      });
      y = doc.lastAutoTable.finalY + 3;
    }

    if (p.plan?.recs) {
      const recsList = p.plan.recs
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .map(r => {
          const cleaned = cleanStr(r);
          if (cleaned.startsWith('---') || cleaned.startsWith('===')) {
            return `\n[ ${cleaned.replace(/[-=]/g, '').trim()} ]`;
          }
          if (cleaned.startsWith('•') || cleaned.startsWith('-') || cleaned.startsWith('*')) {
            return cleaned;
          }
          return `• ${cleaned}`;
        })
        .join('\n');
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'grid',
        styles: { fontSize: 8.2, cellPadding: 2.5, textColor: inkColor },
        headStyles: { fillColor: [240, 253, 244], textColor: brandColor, fontStyle: 'bold' },
        head: [['Recomendaciones Nutricionales Personalizadas']],
        body: [[recsList]]
      });
      y = doc.lastAutoTable.finalY + 3;
    }
  }

  // ==== 10. SEGUIMIENTO Y FIRMA ====
  const sigColWidth = 74;
  const sigLineHeight = 4.1;
  const rawSigEntries = [];
  if (profName) rawSigEntries.push({ text: cleanStr(profName), bold: true, fontSize: 8.8 });
  rawSigEntries.push({ text: cleanStr(profTitle || 'Nutricionista Clínico'), bold: false, fontSize: 8.1 });
  const profLicenseLabel = formatLicenseLabel(profLicense);
  if (profLicenseLabel) rawSigEntries.push({ text: cleanStr(profLicenseLabel), bold: false, fontSize: 8.1 });
  if (profContact) rawSigEntries.push({ text: cleanStr(profContact), bold: false, fontSize: 8.1 });

  const wrappedSigEntries = rawSigEntries.map((entry) => {
    doc.setFont('helvetica', entry.bold ? 'bold' : 'normal');
    doc.setFontSize(entry.fontSize);
    return { ...entry, lines: doc.splitTextToSize(entry.text, sigColWidth) };
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const wrappedRightClinic = profClinic ? doc.splitTextToSize(cleanStr(profClinic), sigColWidth) : [];

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const proximaText = p.plan?.proxima ? cleanStr(`Próxima cita programada: ${p.plan.proxima}`) : '';
  const wrappedProxima = proximaText ? doc.splitTextToSize(proximaText, contentWidth) : [];

  const leftTotalLines = wrappedSigEntries.reduce((sum, entry) => sum + entry.lines.length, 0);
  const leftHeight = Math.max(sigLineHeight, leftTotalLines * sigLineHeight);
  const rightHeight = 4.4 + (wrappedRightClinic.length * sigLineHeight);
  const nextApptHeight = wrappedProxima.length > 0 ? 4 + (wrappedProxima.length * 4.2) : 0;

  checkPageBreak(22 + Math.max(leftHeight, rightHeight) + nextApptHeight);
  y += 14;
  doc.setDrawColor(160, 175, 180);
  doc.setLineWidth(0.3);
  doc.line(margin + 10, y, margin + 80, y);
  doc.line(pageWidth - margin - 80, y, pageWidth - margin - 10, y);

  let sigY = y + 5;
  wrappedSigEntries.forEach((entry) => {
    doc.setFont('helvetica', entry.bold ? 'bold' : 'normal');
    doc.setFontSize(entry.fontSize);
    doc.setTextColor(...(entry.bold ? inkColor : mutedColor));
    entry.lines.forEach((subLine) => {
      doc.text(subLine, margin + 45, sigY, { align: 'center' });
      sigY += sigLineHeight;
    });
  });

  let rightY = y + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedColor);
  doc.text('Firma y Sello Profesional', pageWidth - margin - 45, rightY, { align: 'center' });
  rightY += 4.4;
  if (wrappedRightClinic.length > 0) {
    doc.setFontSize(8);
    wrappedRightClinic.forEach((subLine) => {
      doc.text(subLine, pageWidth - margin - 45, rightY, { align: 'center' });
      rightY += sigLineHeight;
    });
  }

  if (wrappedProxima.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...brandColor);
    let nextApptY = Math.max(sigY, rightY) + 4;
    wrappedProxima.forEach((subLine) => {
      doc.text(subLine, pageWidth / 2, nextApptY, { align: 'center' });
      nextApptY += 4.2;
    });
  }

  // Numeración de páginas
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedColor);
    doc.text(
      `V · Reporte Clínico Confidencial · Página ${i} de ${pageCount}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
  }

  const safeName = (String(g.nombre || 'Paciente'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '') || 'Paciente';
  const safeDate = String(g.fecha || 'consulta').replace(/[^a-zA-Z0-9_-]/g, '-');
  doc.save(`Reporte_V_${safeName}_${safeDate}.pdf`);
}
