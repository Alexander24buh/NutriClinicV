import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import formatearNotaHandler from '../api/formatear-nota.js';
import { requestClinicalTextRewrite } from '../src/components/ClinicalTextRewriteField.jsx';
import {
  generateClinicalNoteData,
  generateClinicalNoteDocx,
  applyOrientacionPresetToNarrativa,
  composeLegacyNarrativaClinica,
  formatMedicalDiagnosis,
  formatCleanDietPrescription,
  formatDateShortES,
  getOrientacionPresets,
  hasContraindicatedDefaultOrientacion,
  stripLeadingPaciente,
  sanitizeXmlText,
  splitLabelValue,
  parseRawClinicalNoteLines,
  getClinicalNotePrefsKey
} from '../src/lib/clinicalNoteEngine.js';
import { evaluateHemograma } from '../src/data/hemogramaDatabase.js';

const FORBIDDEN_EXAMPLE_STRINGS = [
  '56 años',
  '3 DEIH',
  '01/12/26',
  'Glucosa 80 mg/dL',
  'NRS 2002 (5 puntos)',
  'Rosario Vásquez'
];

describe('Nota Clínica de Nutrición — Refactorización Dinámica Estricta', () => {
  it('formatea fechas a DD/MM/AA sin desfase de zona horaria', () => {
    expect(formatDateShortES('2026-08-15')).toBe('15/08/26');
    expect(formatDateShortES('15/08/2026')).toBe('15/08/26');
    expect(formatDateShortES('15/08/26')).toBe('15/08/26');
    expect(formatDateShortES('')).toBe('');
    expect(formatDateShortES(null)).toBe('');
  });

  it('toma el diagnóstico médico tal cual (p1., p2., etc.) sin mezclar motivo ni duplicar prefijos', () => {
    expect(formatMedicalDiagnosis('p1. Colecistitis aguda, p2. Hipertensión arterial')).toBe(
      'p1. Colecistitis aguda, p2. Hipertensión arterial'
    );
    expect(formatMedicalDiagnosis('p1. NAC\np2. DM2 descompensada')).toBe(
      'p1. NAC, p2. DM2 descompensada'
    );
    expect(formatMedicalDiagnosis('Diagnóstico médico de p1. Sepsis urinaria, p2. ERC estadio 4.')).toBe(
      'p1. Sepsis urinaria, p2. ERC estadio 4'
    );
    expect(formatMedicalDiagnosis('')).toBe('');
  });

  it('genera la estructura exacta solicitada con guiones, sin datos de ejemplo ni secciones excluidas por defecto', () => {
    const hemo = evaluateHemograma(
      {
        hemoglobina: '10.7',
        plaquetas: '',
        globulosBlancos: ''
      },
      { sexo: 'F', edad: 68 }
    );

    const patient = {
      gen: {
        titularNota: 'Licda. Diana Cortez',
        servicio: 'Medicina Interna',
        cama: '14',
        sexo: 'F',
        edad: '68',
        deih: '6',
        dx: 'p1. Pie diabético infectado, p2. Diabetes mellitus tipo 2 descompensada',
        motivo: 'Fiebre y úlcera plantar de 5 días de evolución',
        orientacion: 'colaboradora, anamnesis directa'
      },
      antro: {
        peso: '62',
        talla: '158',
        metodoEstimacion: 'altura_rodilla_cmb'
      },
      bio: {
        fecha: '2026-08-15',
        glucosa: '275',
        creatinina: '0.66',
        sodio: '',
        potasio: null,
        albumina: undefined,
        hemograma: hemo.values
      },
      clin: {
        sint: { nauseas: true, masticacion: true }
      },
      dieta: {
        apetito: 'disminuido',
        rec: {
          des: { txt: 'Avena y huevo' },
          alm: { txt: 'Pollo con arroz' },
          cen: { txt: 'Sopa de verduras' }
        },
        alergias: 'ninguna'
      },
      req: {},
      plan: {
        riss: {
          primaryDiet: 'blanda',
          secondaryDiets: ['baja_cho']
        }
      }
    };

    const calc = {
      imc: 24.84,
      imcCl: { label: 'Peso normal' },
      mna: { completed: true, mode: 'full', totalScore: 19.5, isAtRisk: true, isMalnourished: false },
      vct: 1620,
      macros: { p: { g: 81, gkg: 1.31, pct: 20 }, c: { g: 190, pct: 47 }, l: { g: 59, pct: 33 } },
      liquidos: 1860,
      pi: 51.9,
      pAj: 54.4,
      bio: [],
      hemograma: hemo
    };

    const note = generateClinicalNoteData(patient, calc);

    const expectedExact = [
      'Nota de la Licda. Diana Cortez - Medicina Interna · Cama 14',
      'Hecho por: Victor Rosales',
      'NUTRICIÓN',
      'Paciente del sexo femenino de 68 años de edad en su 6 DEIH con diagnóstico médico de p1. Pie diabético infectado, p2. Diabetes mellitus tipo 2 descompensada.',
      'Paciente colaboradora, anamnesis directa, en la anamnesis alimentaria refiere apetito disminuido, realizar 3 tiempos de comida habituales, presentar náuseas y dificultad para la masticación. Niega alergias alimentarias.',
      'Datos de laboratorio:',
      '15/08/26 Hemoglobina 10.7 g/dL, Creatinina 0.66 mg/dL, Glucosa 275 mg/dL.',
      'Datos antropométricos: (estimados por altura de rodilla y circunferencia media del brazo).',
      '- Peso: 62 kg',
      '- Talla: 1.58 m',
      '- IMC: 24.84 kg/m2',
      '- Diagnóstico nutricional: Peso normal según el IMC del adulto mayor (OPS), riesgo de malnutrición evidenciado por MNA (19.5/30 puntos), anemia moderada.',
      'Requerimientos nutricionales:',
      '- Calóricos: 1,620 kcal/día.',
      '- Proteicos: 81 g/día.',
      'Prescripción dietoterapéutica:',
      '- Dieta blanda, baja en carbohidratos simples.'
    ].join('\n');

    expect(note.fullRawText).toBe(expectedExact);

    for (const forbidden of FORBIDDEN_EXAMPLE_STRINGS) {
      expect(note.fullRawText).not.toContain(forbidden);
    }
    expect(note.fullRawText).not.toContain('masculino');
    expect(note.fullRawText).not.toContain('Plaquetas');
    expect(note.fullRawText).not.toContain('Sodio');
    expect(note.fullRawText).not.toContain('Fiebre y úlcera');
    expect(note.fullRawText).not.toContain('Hamwi');
    expect(note.fullRawText).not.toContain('Peso ideal');
    expect(note.fullRawText).not.toContain('Peso ajustado');
    expect(note.fullRawText).not.toContain('Carbohidratos');
    expect(note.fullRawText).not.toContain('Lípidos');
    expect(note.fullRawText).not.toContain('Líquidos');
    expect(note.fullRawText).not.toContain('Educación alimentaria y nutricional');
  });

  it('omite secciones y campos vacíos, null o undefined sin imprimir etiquetas ni unidades sueltas', () => {
    const emptyNote = generateClinicalNoteData({}, {});

    expect(emptyNote.fullRawText).toBe([
      'Nota de la Licda. Diana Cortez - –',
      'Hecho por: Victor Rosales',
      'NUTRICIÓN'
    ].join('\n'));

    expect(emptyNote.hasLabs).toBe(false);
    expect(emptyNote.hasAntroSection).toBe(false);
    expect(emptyNote.hasReqSection).toBe(false);
    expect(emptyNote.hasPrescripcion).toBe(false);
    expect(emptyNote.fullRawText).not.toContain('Datos de laboratorio:');
    expect(emptyNote.fullRawText).not.toContain('Datos antropométricos:');
    expect(emptyNote.fullRawText).not.toContain('Requerimientos nutricionales:');
    expect(emptyNote.fullRawText).not.toContain('Prescripción dietoterapéutica:');
    expect(emptyNote.fullRawText).not.toContain('—');
    expect(emptyNote.fullRawText).not.toContain('masculino');

    const partialNote = generateClinicalNoteData(
      {
        gen: { sexo: 'F', edad: '34' },
        antro: { peso: '60', talla: '', metodoEstimacion: '', esEstimado: false },
        bio: {
          fecha: '2026-09-10',
          glucosa: '.',
          creatinina: '   ',
          plaquetas: '',
          hemograma: { plaquetas: '', hemoglobina: '' }
        },
        req: { formula: 'kg', kcalkg: '.', modo: 'gkg', gkg: { p: '' } }
      },
      { vct: null, macros: null }
    );

    expect(partialNote.hasLabs).toBe(false);
    expect(partialNote.fullRawText).not.toContain('Datos de laboratorio:');
    expect(partialNote.fullRawText).not.toContain('Plaquetas');
    expect(partialNote.fullRawText).not.toContain('10e^3/uL');
    expect(partialNote.antroHeaderTitle).toBe('Datos antropométricos:');
    expect(partialNote.antroHeaderTitle).not.toContain('estimados');
    expect(partialNote.antroLines).toEqual(['Peso: 60 kg']);
    expect(partialNote.fullRawText).not.toContain('Talla:');
    expect(partialNote.fullRawText).not.toContain('IMC:');
    expect(partialNote.fullRawText).not.toContain('Requerimientos nutricionales:');
  });

  it('elimina duplicación de prefijos y preposiciones huérfanas ("hija del paciente", "Paciente Paciente", "Dieta Dieta")', () => {
    expect(stripLeadingPaciente('Paciente Paciente colaborador')).toBe('colaborador');
    expect(formatCleanDietPrescription('Dieta Dieta blanda', ['hiperproteica'])).toBe(
      'Dieta blanda, hiperproteica.'
    );
    expect(formatCleanDietPrescription('NPO', [])).toBe('NPO.');

    const note = generateClinicalNoteData(
      {
        gen: {
          titularNota: 'Nota de la Licda. Diana Cortez',
          responsable: 'Hecho por: Dra. Ana López',
          cama: 'Cama 12A',
          expediente: '#9981',
          sexo: 'M',
          edad: '45',
          deih: '4 DEIH',
          dx: 'Diagnóstico: p1. Pancreatitis aguda leve',
          orientacion: 'Paciente Paciente colaborador, no verbal, anamnesis indirecta con hija del paciente'
        },
        dieta: {
          notas: 'Paciente refiere buena tolerancia vía oral. Paciente niega vómitos.',
          apetito: 'apetito conservado',
          agua: 'consumo de agua de 1.5 L/día',
          alergias: 'alergia a mariscos'
        },
        plan: {
          riss: {
            primaryDiet: 'Dieta Dieta líquida completa',
            secondaryDiets: []
          }
        }
      },
      {}
    );

    expect(note.headerLine1).toBe('Nota de la Licda. Diana Cortez - Cama 12A · #9981');
    expect(note.headerLine2).toBe('Hecho por: Dra. Ana López');
    expect(note.parrafoIntro1).toBe(
      'Paciente del sexo masculino de 45 años de edad en su 4 DEIH con diagnóstico médico de p1. Pancreatitis aguda leve.'
    );
    expect(note.parrafoIntro2).not.toMatch(/paciente\s+paciente/i);
    expect(note.parrafoIntro2).not.toMatch(/\bdel[,.;]/i);
    const pacienteMatches = note.parrafoIntro2.match(/\bpaciente\b/gi) || [];
    expect(pacienteMatches).toHaveLength(1);
    expect(note.parrafoIntro2.startsWith('Paciente ')).toBe(true);
    expect(note.parrafoIntro2).not.toContain('apetito apetito');
    expect(note.parrafoIntro2).not.toContain('agua de consumo de agua');
    expect(note.parrafoIntro2).not.toContain('alergia a alergia');
    expect(note.prescripcionTexto).toBe('Dieta líquida completa.');
    expect(note.prescripcionTexto).not.toMatch(/dieta\s+dieta/i);
  });

  it('protege criterios clínicos en pediatría, gestación, lactantes < 6m, GLIM y ASPEN realimentación', () => {
    // 1) Niño sano de 8 años con IMC 15.8 SIN pediatricEval: JAMÁS usar IMC adulto ("Delgadez severa")
    const pedNoEval = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '8' }, antro: { peso: '26', talla: '128' } },
      {}
    );
    expect(pedNoEval.diagNutri).toBe('');
    expect(pedNoEval.fullRawText).not.toContain('IMC del adulto');
    expect(pedNoEval.fullRawText).not.toContain('Delgadez');

    // 2) Niño de 8 años CON pediatricEval OMS
    const pedWithEval = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '8' }, antro: { peso: '26', talla: '128' } },
      { isPediatrico: true, pediatricEval: { primaryDiagnosis: 'IMC Normal para la Edad (N)' } }
    );
    expect(pedWithEval.diagNutri).toBe('IMC Normal para la Edad (N) según las curvas de crecimiento OMS (MINSAL).');

    // 3) Gestante sin semanas/Atalah: JAMÁS aplicar IMC adulto ("Sobrepeso")
    const pregNoEval = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '27', embarazada: true }, antro: { peso: '70', talla: '162' } },
      {}
    );
    expect(pregNoEval.diagNutri).toBe('');
    expect(pregNoEval.fullRawText).not.toContain('Sobrepeso');

    // 4) Gestante con evaluación Atalah
    const pregWithEval = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '27', embarazada: true, semGestacional: '28' }, antro: { peso: '70', talla: '162' } },
      { isEmbarazada: true, pregnancyEval: { diagnosis: 'Peso adecuado' } }
    );
    expect(pregWithEval.diagNutri).toContain('Peso adecuado según la gráfica para evaluación nutricional de la embarazada (Atalah / MINSAL) (28 semanas).');

    // 5) Lactante de 3 meses (< 6m) con Hb 10.2 g/dL (nadir fisiológico): NO etiquetar anemia OMS automáticamente
    const infant3m = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '0', edadMeses: '3' }, bio: { hemoglobina: '10.2' } },
      {}
    );
    expect(infant3m.diagNutri).toBe('');
    expect(infant3m.labEntries[0]?.isAltered).toBe(false);

    // 6) GLIM Estadio 2 + ASPEN 2020 realimentación + doble "%" eliminado en hemograma
    const hemoLinf = evaluateHemograma({ linfocitosPct: '25', hemoglobina: '12.5' }, { sexo: 'M', edad: 50 });
    const glimRefeed = generateClinicalNoteData(
      {
        gen: { sexo: 'M', edad: '50' },
        antro: { peso: '46', talla: '170' },
        bio: { hemograma: hemoLinf.values }
      },
      {
        imc: 15.92,
        vct: 1150,
        macros: { p: { g: 60 } },
        glim: { completed: true, isMalnourished: true, stage: 2 },
        refeeding: { isRisk: true, initialPrescriptionKcalKg: { min: 10, max: 15 } },
        hemograma: hemoLinf
      }
    );
    expect(glimRefeed.datosLaboratorioTexto).toContain('Linfocitos 25 %');
    expect(glimRefeed.datosLaboratorioTexto).not.toContain('Linfocitos % 25 %');
    expect(glimRefeed.diagNutri).toContain('desnutrición severa según criterios GLIM (Estadio 2)');
    expect(glimRefeed.diagNutri).toContain('riesgo de síndrome de realimentación (ASPEN 2020)');
    expect(glimRefeed.diagNutri).toContain('anemia leve');
    expect(glimRefeed.reqLines.some(l => l.includes('Realimentación (ASPEN 2020): inicio progresivo con 10–15 kcal/kg/día'))).toBe(true);
  });

  it('resiste entradas corruptas/NaN/sin pct sin crashear ni imprimir "null"/"NaN"', () => {
    const corruptNote = generateClinicalNoteData(
      {
        gen: { sexo: 'M', edad: '60', cama: 14, deih: 5 },
        antro: { peso: [70], talla: '0x10', esEstimado: false },
        bio: { hemoglobina: '10.2', hemograma: { hemoglobina: '   ' } },
        clin: { sint: 'corrupto' }
      },
      {
        bio: {},
        vct: 1500,
        geb: 1300,
        etaKcal: NaN,
        macros: {
          p: { g: 70, gkg: NaN, pct: NaN },
          c: { g: 180 },
          l: { g: 50, pct: undefined }
        },
        nrs2002: { completed: true, isAtRisk: true, totalScore: NaN },
        mna: { completed: true, mode: 'full', totalScore: NaN, screenScore: NaN, isAtRisk: true }
      },
      { includeEducationAndDetailedMacros: true }
    );

    expect(corruptNote.fullRawText).not.toContain('null');
    expect(corruptNote.fullRawText).not.toContain('NaN');
    expect(corruptNote.headerLine1).toBe('Nota de la Licda. Diana Cortez - Cama 14');
    expect(corruptNote.parrafoIntro2).toBe('Paciente orientado, colaborador durante la entrevista.');
    expect(corruptNote.diagNutri).toContain('anemia moderada');
    expect(corruptNote.reqLines).toContain('Carbohidratos: 180 g/día.');
    expect(corruptNote.reqLines).toContain('Lípidos: 50 g/día.');
    expect(corruptNote.reqLines).toContain('Proteicos: 70 g/día.');
    expect(corruptNote.antroLines).toEqual([]);
  });

  it('soporta switch opcional "Incluir educación y macros detallados", NRS 2002 / MNA reales y defaultAuthor', () => {
    const patient = {
      gen: { sexo: 'M', edad: '74', dx: 'p1. Insuficiencia cardiaca' },
      antro: { peso: '55', talla: '168' },
      bio: { calcio: '8.1', albumina: '2.9', creatinina: '1.6' },
      clin: { pat: { hta: true, erc: true } },
      req: { formula: 'kg', kcalkg: '25' },
      plan: { riss: { primaryDiet: 'normal', secondaryDiets: ['hiposodica_moderada'] } }
    };

    const calc = {
      imc: 19.49,
      imcCl: { label: 'Bajo peso / Riesgo de desnutrición (adulto mayor)' },
      nrs2002: { completed: true, isAtRisk: true, totalScore: 4 },
      mna: { completed: true, mode: 'short', screenScore: 13, isAtRisk: false, isMalnourished: false },
      caCorregido: 8.98,
      egfr: 44.2,
      kgMode: true,
      vct: 1375,
      kcalkg: 25,
      macros: { p: { g: 66, gkg: 1.2, pct: 19.2 }, c: { g: 172, pct: 50 }, l: { g: 47, pct: 30.8 } },
      liquidos: 1500
    };

    const concise = generateClinicalNoteData(patient, calc, { defaultAuthor: 'Lic. Carlos Mejía' });
    expect(concise.headerLine2).toBe('Hecho por: Lic. Carlos Mejía');
    expect(concise.antroHeaderTitle).toBe('Datos antropométricos:');
    expect(concise.diagNutri).toBe(
      'Bajo peso / Riesgo de desnutrición según el IMC del adulto mayor (OPS), riesgo de desnutrición evidenciado por NRS 2002 (4 puntos), estado nutricional normal según MNA-SF (13/14 puntos).'
    );
    expect(concise.reqLines).toEqual([
      'Calóricos: 1,375 kcal/día.',
      'Proteicos: 66 g/día.'
    ]);
    expect(concise.fullRawText).not.toContain('Carbohidratos:');
    expect(concise.fullRawText).not.toContain('Educación alimentaria y nutricional:');

    const detailed = generateClinicalNoteData(patient, calc, {
      includeEducationAndDetailedMacros: true
    });
    expect(detailed.reqLines.some(l => l.startsWith('Carbohidratos:'))).toBe(true);
    expect(detailed.reqLines.some(l => l.startsWith('Lípidos:'))).toBe(true);
    expect(detailed.reqLines.some(l => l.startsWith('Líquidos:'))).toBe(true);
    expect(detailed.fullRawText).toContain('Educación alimentaria y nutricional:');
  });

  it('exporta .docx correctamente y sanitiza XML 1.0 (incl. surrogates huérfanos), splitLabelValue y CRLF/CR', async () => {
    const emptyBlob = await generateClinicalNoteDocx({}, {});
    expect(emptyBlob).toBeInstanceOf(Blob);
    expect(emptyBlob.size).toBeGreaterThan(0);

    const fullBlob = await generateClinicalNoteDocx(
      {
        gen: { sexo: 'F', edad: '40', dx: 'p1. Gastritis crónica' },
        antro: { peso: '58', talla: '160', esEstimado: true },
        bio: { fecha: '2026-10-02', glucosa: '95', hemoglobina: '11.4' },
        plan: { riss: { primaryDiet: 'blanda', secondaryDiets: [] } }
      },
      { imc: 22.66, vct: 1500, macros: { p: { g: 70 } } }
    );
    expect(fullBlob).toBeInstanceOf(Blob);
    expect(fullBlob.size).toBeGreaterThan(0);

    expect(sanitizeXmlText('Glucosa\x00 95\x0B\uFFFE\uFFFF\uD800 \uDC00mg/dL 🍎')).toBe('Glucosa 95 mg/dL 🍎');
    expect(splitLabelValue(123)).toEqual({ label: '', value: '123' });
    expect(splitLabelValue('Peso: 60 kg')).toEqual({ label: 'Peso: ', value: '60 kg' });
    expect(getClinicalNotePrefsKey('user-123')).toBe('nutriclinica_note_prefs_v1_user-123');
    expect(getClinicalNotePrefsKey(null)).toBe('nutriclinica_note_prefs_v1_local');

    const crParsed = parseRawClinicalNoteLines('a\rb\r\nc');
    expect(crParsed.map(b => b.text)).toEqual(['a', 'b', 'c']);

    const parsed = parseRawClinicalNoteLines(
      'Nota de la Licda. Diana Cortez - –\nHecho por: Victor Rosales\nNUTRICIÓN\n- Peso: 60 kg\n- Talla: 1.65 m'
    );
    expect(parsed.filter(b => b.type === 'header')).toHaveLength(3);
    expect(parsed.find(b => b.type === 'list')?.items).toEqual(['Peso: 60 kg', 'Talla: 1.65 m']);
  });

  it('incluye datos del paciente con diagnósticos en el Párrafo 1 y orientado/colaborador + observaciones de entrevista en el Párrafo 2', () => {
    // 1) Paciente masculino con nombre, estancia, día de evolución, diagnósticos y observaciones de entrevista + hallazgos físicos
    const maleNote = generateClinicalNoteData(
      {
        gen: {
          nombre: 'Carlos Alberto Méndez',
          sexo: 'M',
          edad: '71',
          deih: '2°',
          diaEvolucion: '4°',
          dx: 'p1. Enfermedad renal crónica estadio 4, p2. Hipertensión arterial',
          observacionEntrevista: 'Durante la entrevista se observa en cama, eupneico, acompañado de familiar'
        },
        clin: {
          musculo: 'moderada',
          edema: '+',
          fuerza: 'disminuida',
          sint: { nauseas: true }
        },
        dieta: {
          apetito: 'disminuido',
          alergias: 'ninguna'
        }
      },
      {}
    );

    expect(maleNote.parrafoIntro1).toBe(
      'Paciente Carlos Alberto Méndez, del sexo masculino de 71 años de edad, en su 2° DEIH, en su 4° día de evolución, con diagnóstico médico de p1. Enfermedad renal crónica estadio 4, p2. Hipertensión arterial.'
    );
    expect(maleNote.parrafoIntro2).toBe(
      'Paciente orientado, colaborador; durante la entrevista se observa en cama, eupneico, acompañado de familiar, con pérdida moderada de masa muscular, edema leve (+) y fuerza de prensión disminuida. En la anamnesis alimentaria refiere apetito disminuido, presentar náuseas. Niega alergias alimentarias.'
    );

    // 2) Paciente femenino sin orientacion manual ni anamnesis -> usa concordancia femenina por defecto + fallback a clin.pat si dx vacío
    const femaleDefault = generateClinicalNoteData(
      {
        gen: {
          nombre: 'Ana María López',
          sexo: 'F',
          edad: '52'
        },
        clin: {
          pat: { dm2: true, hta: true }
        }
      },
      {}
    );
    expect(femaleDefault.parrafoIntro1).toBe(
      'Paciente Ana María López, del sexo femenino de 52 años de edad, con diagnóstico médico de diabetes mellitus tipo 2 e hipertensión arterial.'
    );
    expect(femaleDefault.parrafoIntro2).toBe(
      'Paciente orientada, colaboradora durante la entrevista.'
    );

    // 3) Deduplica hallazgos ya mencionados en observacionEntrevista (ej. edema)
    const dedupObs = generateClinicalNoteData(
      {
        gen: {
          sexo: 'M',
          edad: '64',
          dx: 'p1. Insuficiencia cardiaca',
          observacionEntrevista: 'con edema en miembros inferiores y palidez'
        },
        clin: {
          edema: '++',
          ascitis: 'si'
        }
      },
      {}
    );
    expect(dedupObs.parrafoIntro2).toBe(
      'Paciente orientado, colaborador; durante la entrevista se observa con edema en miembros inferiores y palidez, con ascitis.'
    );

    // 4) Lactante < 2 años NO recibe "orientado, colaborador" automático, pero sí muestra observaciones de entrevista
    const infantNote = generateClinicalNoteData(
      {
        gen: {
          nombre: 'Mateo Rivera',
          sexo: 'M',
          edad: '0',
          edadMeses: '8',
          dx: 'p1. Bronquiolitis aguda',
          observacionEntrevista: 'lactante activo, reactivo, acompañado de su madre'
        }
      },
      {}
    );
    expect(infantNote.parrafoIntro1).toBe(
      'Paciente Mateo Rivera, del sexo masculino de 8 meses de edad, con diagnóstico médico de p1. Bronquiolitis aguda.'
    );
    expect(infantNote.parrafoIntro2).toBe(
      'Durante la entrevista se observa lactante activo, reactivo, acompañado de su madre.'
    );
    expect(infantNote.parrafoIntro2).not.toMatch(/orientado/i);

    // 5) Estado personalizado (ej. somnoliento/UCI) sobrescribe el valor por defecto
    const customState = generateClinicalNoteData(
      {
        gen: {
          sexo: 'M',
          edad: '67',
          dx: 'p1. EVC isquémico',
          orientacion: 'somnoliento, anamnesis indirecta con hija',
          observacionEntrevista: 'en cama con sonda nasogástrica'
        }
      },
      {}
    );
    expect(customState.parrafoIntro2).toBe(
      'Paciente somnoliento, anamnesis indirecta con hija; durante la entrevista se observa en cama con sonda nasogástrica.'
    );
  });

  it('evita inyección automática de "orientado, colaborador" en UCI, sedación/somnolencia o dx crítico, y ofrece presets pediátricos para lactantes', () => {
    // 1) Observación con sedación / ventilación mecánica sin orientación manual
    const sedatedNote = generateClinicalNoteData(
      {
        gen: {
          sexo: 'M',
          edad: '58',
          dx: 'p1. Insuficiencia respiratoria aguda',
          observacionEntrevista: 'sedado bajo ventilación mecánica invasiva'
        }
      },
      {}
    );
    expect(sedatedNote.hasContraindicatedDefaultOrientacion).toBe(true);
    expect(sedatedNote.usedDefaultOrientacion).toBe(false);
    expect(sedatedNote.parrafoIntro2).toBe(
      'Durante la entrevista se observa sedado bajo ventilación mecánica invasiva.'
    );
    expect(sedatedNote.parrafoIntro2).not.toMatch(/orientado|colaborador/i);

    // 2) Servicio UCI sin orientación manual -> no estampa "orientado, colaborador" automático
    const icuNote = generateClinicalNoteData(
      {
        gen: {
          servicio: 'UCIA',
          sexo: 'F',
          edad: '61',
          dx: 'p1. Sepsis abdominal'
        }
      },
      {}
    );
    expect(icuNote.hasContraindicatedDefaultOrientacion).toBe(true);
    expect(icuNote.parrafoIntro2).toBe('');

    // 3) Si el clínico SÍ escribe orientación manual en UCI, se respeta explícitamente
    const icuExplicit = generateClinicalNoteData(
      {
        gen: {
          servicio: 'UCI',
          sexo: 'F',
          edad: '61',
          dx: 'p1. Sepsis abdominal',
          orientacion: 'despierta, colaboradora con cánula nasal',
          observacionEntrevista: 'Durante la entrevista la paciente se observa tranquila'
        }
      },
      {}
    );
    expect(icuExplicit.parrafoIntro2).toBe(
      'Paciente despierta, colaboradora con cánula nasal; durante la entrevista se observa tranquila.'
    );

    // 4) Presets pediátricos para lactantes (< 2 años) no incluyen "orientado/colaborador"
    const infantPresetsF = getOrientacionPresets('F', { isInfantUnder2: true });
    expect(infantPresetsF.length).toBeGreaterThan(0);
    expect(infantPresetsF.every(p => typeof p.label === 'string' && typeof p.value === 'string')).toBe(true);
    expect(infantPresetsF.some(p => /orientad|colaborador/i.test(p.label) || /orientad|colaborador/i.test(p.value))).toBe(false);
    expect(hasContraindicatedDefaultOrientacion({ servicio: 'Cuidados Intensivos' })).toBe(true);
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Encefalopatía hepática grado III' })).toBe(true);

    // 5) Recién nacida, textos genéricos negativos en clin.piel/oral/otros y gestante sin semanas
    const newbornF = generateClinicalNoteData(
      {
        gen: { sexo: 'F', edad: '0', edadMeses: '0', diaEvolucion: '2°' },
        clin: { piel: 'Normal', oral: 'Sin alteraciones', otros: 'Ninguno' }
      },
      {}
    );
    expect(newbornF.parrafoIntro1).toBe('Paciente del sexo femenino recién nacida, en su 2° día de evolución.');
    expect(newbornF.parrafoIntro2).toBe('');

    const pregNoWeeks = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '26', embarazada: true, semGestacional: '0', dx: 'p1. Hiperémesis gravídica' } },
      {}
    );
    expect(pregNoWeeks.parrafoIntro1).toContain('con embarazo en curso y diagnóstico médico de p1. Hiperémesis gravídica.');
    expect(pregNoWeeks.parrafoIntro1).not.toContain('0 semanas');
  });

  it('resiste claves de Object.prototype, observacionEntrevista corrupta/XSS/XML y customNoteData/rawTextOverride corruptos en .docx', async () => {
    // 1) Prototype keys y entradas corruptas en generateClinicalNoteData
    const protoNote = generateClinicalNoteData(
      {
        gen: {
          nombre: { bad: true },
          sexo: 'M',
          edad: '55',
          observacionEntrevista: { invalid: true },
          dx: 'p1. Gastritis'
        },
        antro: { metodoEstimacion: 'constructor' },
        clin: { edema: 'constructor', pat: { constructor: true, toString: true }, sint: { toString: true } },
        plan: { riss: { primaryDiet: 'constructor', secondaryDiets: ['constructor', 'toString', null, 123] } }
      },
      {}
    );
    expect(protoNote.fullRawText).not.toContain('[object Object]');
    expect(protoNote.fullRawText).not.toContain('native code');
    expect(protoNote.fullRawText).not.toContain('function ');

    // 2) observacionEntrevista con null, array, número, XSS y XML inválido
    for (const badObs of [null, 123, {}, []]) {
      const n = generateClinicalNoteData({ gen: { sexo: 'F', edad: '40', observacionEntrevista: badObs } }, {});
      expect(n.parrafoIntro2).toBe('Paciente orientada, colaboradora durante la entrevista.');
      expect(n.fullRawText).not.toContain('[object Object]');
    }

    const xssXmlPatient = {
      gen: {
        nombre: 'Elena\x00 Gómez',
        sexo: 'F',
        edad: '42',
        fecha: '---',
        dx: 'p1. Colelitiasis',
        observacionEntrevista: 'en cama <img src=x onerror=alert(1)>\x00\x0B\uD800 tolerando vía oral'
      }
    };
    const xssBlob = await generateClinicalNoteDocx(xssXmlPatient, {});
    expect(xssBlob).toBeInstanceOf(Blob);
    expect(xssBlob.size).toBeGreaterThan(0);

    // 3) customNoteData corrupto (null en labEntries, o arreglo) no crashea .docx
    const corruptCustomBlob = await generateClinicalNoteDocx(
      { gen: { sexo: 'M', edad: '50' } },
      {},
      { headerLine1: 'Nota', headerLine2: 'Hecho por: Test', headerLine3: 'NUTRICIÓN', hasLabs: true, labEntries: [null, undefined, { text: 'Glucosa 90 mg/dL', isAltered: false }] }
    );
    expect(corruptCustomBlob).toBeInstanceOf(Blob);
    expect(corruptCustomBlob.size).toBeGreaterThan(0);

    const arrayCustomBlob = await generateClinicalNoteDocx({ gen: { sexo: 'M', edad: '50' } }, {}, []);
    expect(arrayCustomBlob).toBeInstanceOf(Blob);
    expect(arrayCustomBlob.size).toBeGreaterThan(0);

    // 4) rawTextOverride que queda vacío tras sanitizar XML debe lanzar error controlado
    await expect(generateClinicalNoteDocx({}, {}, null, '\x00\x0B\uD800')).rejects.toThrow(/vacía/i);
  });

  it('soporta narrativaClinica unificada en Párrafo 2 sin duplicar estado por defecto ni hallazgos ya mencionados', () => {
    // 1) Narrativa unificada que ya cubre estado general, entrevista, apetito, náuseas y alergias;
    //    solo complementa hallazgos clínicos/dietéticos no mencionados (edema, tiempos de comida, obstétricos)
    const unified = generateClinicalNoteData(
      {
        gen: {
          nombre: 'Sofía Morales',
          sexo: 'F',
          edad: '46',
          dx: 'p1. Litiasis biliar',
          orientacion: 'valor heredado que debe ignorarse',
          observacionEntrevista: 'observación heredada que debe ignorarse',
          narrativaClinica: 'Paciente orientada y colaboradora; en cama, eupneica. Refiere hiporexia y náuseas, niega alergias alimentarias.',
          obstetricos: 'G2, P2, A0, V2'
        },
        clin: {
          edema: '+',
          sint: { nauseas: true, distension: true }
        },
        dieta: {
          notas: 'nota dietética heredada que debe ignorarse',
          apetito: 'disminuido',
          rec: { des: { txt: 'Avena' }, alm: { txt: 'Pollo' } },
          alergias: 'ninguna'
        }
      },
      {}
    );

    expect(unified.usedDefaultOrientacion).toBe(false);
    expect(unified.parrafoIntro2).toBe(
      'Paciente orientada y colaboradora; en cama, eupneica. Refiere hiporexia y náuseas, niega alergias alimentarias. Durante la valoración clínica se observa edema leve (+). En la anamnesis alimentaria refiere realizar 2 tiempos de comida habituales, presentar distensión abdominal. Antecedentes gineco-obstétricos: G2, P2, A0, V2.'
    );
    expect(unified.parrafoIntro2).not.toContain('valor heredado');
    expect(unified.parrafoIntro2).not.toContain('observación heredada');
    expect(unified.parrafoIntro2).not.toContain('nota dietética heredada');
    expect(unified.parrafoIntro2).not.toContain('apetito disminuido');
    expect(unified.parrafoIntro2).not.toContain('presentar náuseas');
    expect(unified.parrafoIntro2.match(/niega alergias alimentarias/gi)).toHaveLength(1);

    // 2) Lactante / UCI con narrativaClinica redactada en el cuadro unificado: jamás antepone "Paciente orientado, colaborador"
    const infantUnified = generateClinicalNoteData(
      {
        gen: {
          sexo: 'M',
          edad: '0',
          edadMeses: '6',
          servicio: 'UCIP',
          dx: 'p1. Neumonía grave',
          narrativaClinica: 'Lactante sedado bajo ventilación mecánica invasiva; nutrición enteral por sonda orogástrica.'
        }
      },
      {}
    );
    expect(infantUnified.usedDefaultOrientacion).toBe(false);
    expect(infantUnified.hasContraindicatedDefaultOrientacion).toBe(true);
    expect(infantUnified.parrafoIntro2).toBe(
      'Lactante sedado bajo ventilación mecánica invasiva; nutrición enteral por sonda orogástrica.'
    );
    expect(infantUnified.parrafoIntro2).not.toMatch(/orientad|colaborador/i);

    // 3) Helper composeLegacyNarrativaClinica migra limpiamente los 3 campos previos a un solo párrafo
    expect(
      composeLegacyNarrativaClinica({
        orientacion: 'Paciente orientada, colaboradora',
        observacionEntrevista: 'Durante la entrevista se observa en cama, eupneica',
        notasDieteticas: 'Refiere buena tolerancia a dieta blanda'
      })
    ).toBe(
      'Paciente orientada, colaboradora; durante la entrevista se observa en cama, eupneica. En la anamnesis alimentaria refiere buena tolerancia a dieta blanda.'
    );
    expect(composeLegacyNarrativaClinica({})).toBe('');

    // 4) Entradas corruptas en narrativaClinica no crashean ni producen "[object Object]"
    for (const badVal of [null, 42, {}, []]) {
      const n = generateClinicalNoteData({ gen: { sexo: 'F', edad: '35', narrativaClinica: badVal } }, {});
      expect(n.parrafoIntro2).toBe('Paciente orientada, colaboradora durante la entrevista.');
      expect(n.fullRawText).not.toContain('[object Object]');
    }
  });

  it('protege seguridad clínica en narrativa unificada: alergia positiva + intolerancia oral, ingesta <50% + ingesta hídrica, preescolares <5a, presets sin contradicción y customNoteData corrupto en .docx', async () => {
    // 1) Alergia alimentaria positiva NO se suprime si narrativa menciona "intolerancia a la vía oral"
    //    Ingesta oral deficiente (< 50 %) NO se suprime si narrativa menciona "ingesta hídrica adecuada"
    const safetyNote = generateClinicalNoteData(
      {
        gen: {
          sexo: 'F',
          edad: '55',
          dx: 'p1. Pancreatitis aguda',
          narrativaClinica: 'Paciente consciente en cama con intolerancia a la vía oral e ingesta hídrica fraccionada.'
        },
        dieta: {
          ingesta: '<50',
          alergias: 'alergia a mariscos y maní'
        }
      },
      {}
    );
    expect(safetyNote.parrafoIntro2).toContain('ingesta oral deficiente (< 50 % de lo requerido)');
    expect(safetyNote.parrafoIntro2).toContain('Refiere alergia o intolerancia alimentaria a mariscos y maní.');

    // 2) Preescolar de 3 años (< 5 años): NO recibe "orientado, colaborador" automático y usa presets pediátricos
    const preschoolNote = generateClinicalNoteData(
      {
        gen: { sexo: 'M', edad: '3', dx: 'p1. Neumonía comunitaria' },
        dieta: { apetito: 'disminuido' }
      },
      {}
    );
    expect(preschoolNote.usedDefaultOrientacion).toBe(false);
    expect(preschoolNote.parrafoIntro2).not.toMatch(/orientado|colaborador/i);
    const preschoolPresets = getOrientacionPresets('M', { isChildUnder5: true });
    expect(preschoolPresets.some(p => /orientad|colaborador/i.test(p.value))).toBe(false);

    // 3) Presets de estado general reemplazan cláusulas heredadas/reescritas sin contradicción ni doble "Paciente"
    const presetsF = getOrientacionPresets('F');
    const replacedLegacy = applyOrientacionPresetToNarrativa(
      'Paciente orientada y colaboradora durante la evaluación nutricional. Refiere poco apetito.',
      'somnolienta, anamnesis indirecta',
      presetsF
    );
    expect(replacedLegacy).toBe('Paciente somnolienta, anamnesis indirecta. Refiere poco apetito.');
    expect(replacedLegacy).not.toMatch(/orientada/i);
    expect(replacedLegacy.match(/\bpaciente\b/gi)).toHaveLength(1);

    // 4) Voz impersonal cuando la narrativa indica anamnesis indirecta
    const indirectNote = generateClinicalNoteData(
      {
        gen: {
          sexo: 'M',
          edad: '78',
          narrativaClinica: 'Paciente somnoliento, anamnesis indirecta con hija.'
        },
        dieta: { apetito: 'disminuido' }
      },
      {}
    );
    expect(indirectNote.parrafoIntro2).toContain('En la anamnesis alimentaria se refiere apetito disminuido.');

    // 5) generateClinicalNoteDocx filtra reqLines y eduParagraphs corruptos sin crashear
    const corruptReqEduBlob = await generateClinicalNoteDocx(
      { gen: { sexo: 'M', edad: '50' } },
      {},
      {
        headerLine1: 'Nota',
        headerLine2: 'Hecho por: Test',
        headerLine3: 'NUTRICIÓN',
        hasReqSection: true,
        reqLines: [null, { bad: true }, 'Calóricos: 1,500 kcal/día.'],
        includeEducation: true,
        eduParagraphs: [undefined, 123, 'Recomendación válida.']
      }
    );
    expect(corruptReqEduBlob).toBeInstanceOf(Blob);
    expect(corruptReqEduBlob.size).toBeGreaterThan(0);

    // 6) hasContraindicatedDefaultOrientacion detecta formas expandidas de diagnósticos críticos
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Traumatismo craneoencefálico grave' })).toBe(true);
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Shock séptico de origen pulmonar' })).toBe(true);
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Estado epiléptico refractario' })).toBe(true);
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Status epiléptico' })).toBe(true);
    expect(hasContraindicatedDefaultOrientacion({ dx: 'Encefalopatía hepática severa' })).toBe(true);

    // 7) generateClinicalNoteData integra diagnósticos ordenados y estandarizados en Párrafo 1
    const orderedDxNote = generateClinicalNoteData(
      {
        gen: {
          nombre: 'Lucía Fernández',
          sexo: 'F',
          edad: '63',
          dx: 'Neumonía adquirida en la comunidad, hipertensión arterial y diabetes mellitus tipo 2'
        }
      },
      {}
    );
    expect(orderedDxNote.parrafoIntro1).toBe(
      'Paciente Lucía Fernández, del sexo femenino de 63 años de edad, con diagnóstico médico de Neumonía adquirida en la comunidad, hipertensión arterial y diabetes mellitus tipo 2.'
    );
  });
});

const FORMATEAR_ENV_KEYS = [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GEMINI_MODEL',
  'VERCEL'
];

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    end(payload) {
      if (typeof payload === 'string') {
        try {
          this.body = JSON.parse(payload);
        } catch {
          this.body = payload;
        }
      }
      return this;
    }
  };
  return res;
}

describe('api/formatear-nota.js — Modos narrativa y diagnostico', () => {
  let savedEnv = {};
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    savedEnv = {};
    for (const k of FORMATEAR_ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    process.env.VERCEL = '1';
    process.env.GEMINI_API_KEY = 'test-gemini-key';
  });

  afterEach(() => {
    for (const k of FORMATEAR_ENV_KEYS) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('usa prompt clínico de diagnósticos y temperature 0.1 en modo "diagnostico", limpiando viñetas/saltos residuales', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: 'Diagnósticos médicos:\n- Neumonía adquirida en la comunidad,\n- hipertensión arterial y diabetes mellitus tipo 2.'
              }
            ]
          }
        ]
      })
    });
    globalThis.fetch = fetchMock;

    const req = {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        'x-vercel-forwarded-for': '203.0.113.10'
      },
      body: {
        texto: '- DM2 DESCOMPENSADA - HTA / NAC',
        modo: 'diagnostico'
      }
    };
    const res = createMockRes();

    await formatearNotaHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.textoFormateado).toBe(
      'Neumonía adquirida en la comunidad, hipertensión arterial y diabetes mellitus tipo 2'
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [, fetchOpts] = fetchMock.mock.calls[0];
    const sentPayload = JSON.parse(fetchOpts.body);
    expect(sentPayload.generation_config.temperature).toBe(0.1);
    expect(sentPayload.system_instruction).toContain('abreviaturas médicas');
    expect(sentPayload.system_instruction).toContain('"DM" -> "diabetes mellitus"');
    expect(sentPayload.system_instruction).toContain('"IRA" aislada');
    expect(sentPayload.system_instruction).not.toContain('Párrafo 2');
  });

  it('limpia guiones tipográficos, encabezados sin dos puntos y conjunción en salto de línea en modo "diagnostico"', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        outputs: [
          {
            type: 'text',
            text: 'Diagnósticos médicos\n– Neumonía adquirida en la comunidad.\n— Hipertensión arterial,\ny diabetes mellitus tipo 2.'
          }
        ]
      })
    });
    globalThis.fetch = fetchMock;

    const req = {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        'x-vercel-forwarded-for': '203.0.113.101'
      },
      body: {
        texto: 'NAC HTA DM2',
        modo: 'diagnostico'
      }
    };
    const res = createMockRes();
    await formatearNotaHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.textoFormateado).toBe(
      'Neumonía adquirida en la comunidad, Hipertensión arterial y diabetes mellitus tipo 2'
    );
  });

  it('usa modo "narrativa" por defecto (y cuando se envía explícito) con temperature 0.2', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        outputs: [
          {
            type: 'text',
            text: 'Paciente refiere hiporexia desde hace 3 días; niega alergias alimentarias.'
          }
        ]
      })
    });
    globalThis.fetch = fetchMock;

    for (const body of [
      { texto: 'poco apetito hace 3 dias, sin alergias' },
      { texto: 'poco apetito hace 3 dias, sin alergias', modo: 'narrativa' }
    ]) {
      const req = {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'x-vercel-forwarded-for': '203.0.113.11'
        },
        body
      };
      const res = createMockRes();

      await formatearNotaHandler(req, res);

      expect(res.statusCode).toBe(200);
      expect(res.body.textoFormateado).toBe(
        'Paciente refiere hiporexia desde hace 3 días; niega alergias alimentarias.'
      );
    }

    const [, fetchOpts] = fetchMock.mock.calls[0];
    const sentPayload = JSON.parse(fetchOpts.body);
    expect(sentPayload.generation_config.temperature).toBe(0.2);
    expect(sentPayload.system_instruction).toContain('Párrafo 2');
  });

  it('rechaza con HTTP 400 valores inválidos/vacíos de "modo", JSON malformado y arreglos sin consultar a Gemini', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    for (const badMode of ['', '   ', null, 'invalido', 123, { a: 1 }]) {
      const req = {
        method: 'POST',
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'x-vercel-forwarded-for': '203.0.113.12'
        },
        body: {
          texto: 'DM2 e HTA',
          modo: badMode
        }
      };
      const res = createMockRes();
      await formatearNotaHandler(req, res);

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/Modo de formateo no válido/i);
    }

    // Body como arreglo o getter lanzando SyntaxError -> HTTP 400
    const arrayReq = {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-vercel-forwarded-for': '203.0.113.13' },
      body: []
    };
    const arrayRes = createMockRes();
    await formatearNotaHandler(arrayReq, arrayRes);
    expect(arrayRes.statusCode).toBe(400);

    const brokenJsonReq = {
      method: 'POST',
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-vercel-forwarded-for': '203.0.113.14' },
      get body() {
        throw new SyntaxError('Unexpected token');
      }
    };
    const brokenJsonRes = createMockRes();
    await formatearNotaHandler(brokenJsonReq, brokenJsonRes);
    expect(brokenJsonRes.statusCode).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valida MAX_INPUT_CHARS (413), respuesta vacía/solo-prefijos (502) y rechazo 401 con Supabase configurado', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        outputs: [{ type: 'text', text: 'Dx:\n—\nDiagnósticos médicos:' }]
      })
    });
    globalThis.fetch = fetchMock;

    // 1) Excede MAX_INPUT_CHARS en modo diagnostico -> HTTP 413
    const longRes = createMockRes();
    await formatearNotaHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-vercel-forwarded-for': '203.0.113.15' },
        body: { texto: 'A'.repeat(4001), modo: 'diagnostico' }
      },
      longRes
    );
    expect(longRes.statusCode).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();

    // 2) Salida vacía tras limpiar prefijos en modo diagnostico -> HTTP 502
    const emptyOutRes = createMockRes();
    await formatearNotaHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-vercel-forwarded-for': '203.0.113.16' },
        body: { texto: 'DM2', modo: 'diagnostico' }
      },
      emptyOutRes
    );
    expect(emptyOutRes.statusCode).toBe(502);

    // 3) Supabase configurado sin Authorization Bearer -> HTTP 401
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';
    const unauthRes = createMockRes();
    await formatearNotaHandler(
      {
        method: 'POST',
        headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'x-vercel-forwarded-for': '203.0.113.17' },
        body: { texto: 'DM2', modo: 'diagnostico' }
      },
      unauthRes
    );
    expect(unauthRes.statusCode).toBe(401);
  });

  it('requestClinicalTextRewrite envía solo { texto, modo }, renueva JWT en 401 y respeta AbortSignal', async () => {
    const getAuthSession = vi
      .fn()
      .mockResolvedValueOnce({ configured: true, accessToken: 'expired-jwt' })
      .mockResolvedValueOnce({ configured: true, accessToken: 'fresh-jwt' });

    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'expired' })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ textoFormateado: 'Hipertensión arterial y diabetes mellitus tipo 2' })
      });

    const formatted = await requestClinicalTextRewrite({
      texto: 'HTA - DM2',
      modo: 'diagnostico',
      getAuthSession,
      fetchImpl
    });

    expect(formatted).toBe('Hipertensión arterial y diabetes mellitus tipo 2');
    expect(getAuthSession).toHaveBeenNthCalledWith(2, { forceRefresh: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
      texto: 'HTA - DM2',
      modo: 'diagnostico'
    });
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh-jwt');

    // AbortSignal previo cancela inmediatamente sin llamar a fetch
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    const fetchAfterAbort = vi.fn();
    await expect(
      requestClinicalTextRewrite({
        texto: 'DM2',
        modo: 'diagnostico',
        signal: abortCtrl.signal,
        getAuthSession: async () => ({ configured: false, accessToken: null }),
        fetchImpl: fetchAfterAbort
      })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchAfterAbort).not.toHaveBeenCalled();
  });
});
