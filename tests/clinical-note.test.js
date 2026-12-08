import { describe, it, expect } from 'vitest';
import {
  generateClinicalNoteData,
  formatMedicalDiagnosis,
  formatDateShortES,
  sanitizeXmlText,
  parseRawClinicalNoteLines,
  getClinicalNotePrefsKey
} from '../src/lib/clinicalNoteEngine.js';
import { evaluateHemograma } from '../src/data/hemogramaDatabase.js';

describe('Nota Clínica de Nutrición — Estructura Hospitalaria Dinámica', () => {
  it('formatea fechas a DD/MM/YY sin desfase de zona horaria', () => {
    expect(formatDateShortES('2026-12-01')).toBe('01/12/26');
    expect(formatDateShortES('01/12/2026')).toBe('01/12/26');
    expect(formatDateShortES('')).toBe('');
  });

  it('enumera diagnósticos médicos como p1., p2., p3. preservando prioridad clínica y decimales iniciales', () => {
    expect(formatMedicalDiagnosis('HTA, DM2, ERC estadio 4')).toBe('p1. HTA, p2. DM2, p3. ERC estadio 4');
    expect(formatMedicalDiagnosis('p1. Neumonía, p2. Sepsis, p3. HTA')).toBe('p1. Neumonía, p2. Sepsis, p3. HTA');
    expect(formatMedicalDiagnosis('DIABETES MELLITUS TIPO II\nHTA')).toBe('p1. diabetes mellitus tipo II, p2. HTA');
    expect(formatMedicalDiagnosis('2.5 cm masa hepática, HTA')).toBe('p1. 2.5 cm masa hepática, p2. HTA');
    expect(formatMedicalDiagnosis('')).toBe('');
  });

  it('genera la estructura hospitalaria exacta rellenando dinámicamente los datos ingresados', () => {
    const hemo = evaluateHemograma(
      {
        globulosRojos: '4.5',
        hemoglobina: '12.1',
        hematocrito: '37',
        globulosBlancos: '8.2',
        neutrofilosSegPct: '65',
        plaquetas: '240'
      },
      { sexo: 'M', edad: 56 }
    );

    const patient = {
      gen: {
        titularNota: 'Licda. Diana Cortez',
        responsable: 'Rosario Vásquez',
        expediente: '45210',
        nombre: 'Carlos Méndez',
        sexo: 'M',
        edad: '56',
        deih: '3',
        dx: 'Neumonía adquirida en la comunidad, HTA, DM2'
      },
      antro: {
        peso: '68',
        talla: '172',
        metodoEstimacion: 'altura_rodilla_cmb'
      },
      bio: {
        fecha: '2026-12-01',
        acidoUrico: '5.1',
        albumina: '3.6',
        calcio: '9.0',
        cloro: '102',
        creatinina: '0.9',
        glucosa: '80',
        magnesio: '2.0',
        potasio: '4.2',
        sodio: '140',
        tg: '145',
        hemoglobina: '12.1',
        hemograma: hemo.values
      },
      clin: { sint: {} },
      dieta: {
        apetito: 'disminuido',
        ingesta: '50-75'
      },
      req: {},
      plan: {
        snackConfig: 'both',
        riss: {
          primaryDiet: 'blanda',
          secondaryDiets: ['hiperproteica', 'hiposodica_leve']
        }
      }
    };

    const calc = {
      imc: 22.99,
      imcCl: { label: 'Peso normal' },
      nrs2002: { completed: true, isAtRisk: true, totalScore: 5 },
      vct: 1850,
      macros: { p: { g: 90, gkg: 1.32, pct: 19.5 }, c: { g: 240, pct: 52 }, l: { g: 59, pct: 28.5 } },
      bio: [],
      hemograma: hemo
    };

    const note = generateClinicalNoteData(patient, calc);

    expect(note.headerLine1).toBe('Nota de la Licda. Diana Cortez - #45210 – Carlos Méndez');
    expect(note.headerLine2).toBe('Hecho por: Rosario Vásquez');
    expect(note.headerLine3).toBe('NUTRICIÓN');
    expect(note.parrafoIntro1).toBe(
      'Paciente del sexo masculino de 56 años de edad en su 3 DEIH con diagnóstico médico de p1. Neumonía adquirida en la comunidad, p2. HTA, p3. DM2.'
    );
    expect(note.parrafoIntro2).toContain('Paciente orientado y colaborador durante el interrogatorio, en la anamnesis alimentaria refiere');
    expect(note.parrafoIntro2).toContain('apetito disminuido');

    // En varón adulto Hb 12.1 < 13.0 OMS -> resaltado en negrita en laboratorio y anemia leve en diagnóstico
    const hbEntry = note.labEntries.find(e => e.text.startsWith('Hemoglobina'));
    expect(hbEntry?.isAltered).toBe(true);
    expect(note.diagNutri).toContain('anemia leve');

    expect(note.labHeaderTitle).toBe('Datos de laboratorio:');
    expect(note.datosLaboratorioTexto).toMatch(/^01\/12\/26 Glóbulos rojos 4\.5 10e\^6\/uL, Hemoglobina 12\.1 g\/dL, Hematocrito 37 %, Glóbulos blancos 8\.2 10e\^3\/uL, Neutrófilos 65 %, Plaquetas 240 10e\^3\/uL, Ácido úrico 5\.1 mg\/dL, Albúmina 3\.6 g\/dL, Calcio 9\.0 mg\/dL, Cloro 102 mEq\/L, Creatinina 0\.9 mg\/dL, Glucosa 80 mg\/dL, Magnesio 2\.0 mg\/dL, Potasio 4\.2 mEq\/L, Sodio 140 mEq\/L, Triglicéridos 145 mg\/dL\.$/);

    expect(note.antroHeaderTitle).toBe('Datos antropométricos: (estimados por altura de rodilla y circunferencia media del brazo).');
    expect(note.antroLines).toEqual([
      'Peso: 68 kg',
      'Talla: 1.72 m',
      'IMC: 22.99 kg/m²'
    ]);
    expect(note.diagNutri).toContain('Peso normal según el IMC del adulto');
    expect(note.diagNutri).toContain('riesgo de desnutrición evidenciado por NRS 2002 (5 puntos)');

    expect(note.reqLines).toEqual([
      'Calóricos: 1,850 kcal/día.',
      'Proteicos: 90 g/día.'
    ]);
    expect(note.prescripcionTexto).toBe('Dieta blanda, hiperproteica e hiposódica leve fraccionada en 5 tiempos de comida.');

    expect(note.fullRawText).toContain('NUTRICIÓN\nPaciente del sexo masculino de 56 años de edad en su 3 DEIH');
    expect(note.fullRawText).toContain('* Peso: 68 kg\n* Talla: 1.72 m\n* IMC: 22.99 kg/m²\n* Diagnóstico nutricional:');
    expect(note.fullRawText).toContain('Requerimientos nutricionales:\n* Calóricos: 1,850 kcal/día.\n* Proteicos: 90 g/día.');
    expect(note.fullRawText).toContain('Prescripción dietoterapéutica:\n* Dieta blanda, hiperproteica e hiposódica leve fraccionada en 5 tiempos de comida.');
    expect(note.fullRawText).not.toContain('Educación alimentaria y nutricional:');
  });

  it('no inventa datos faltantes, no fabrica kcal/prot desde defaults ni trunca el párrafo 2 sin anamnesis', () => {
    const note = generateClinicalNoteData(
      {
        gen: { sexo: 'F', edad: '30', embarazada: false },
        antro: { peso: '120', talla: '0' },
        dieta: { alergias: 'ninguna' },
        req: { formula: 'mifflin', kcalkg: '30', modo: 'pct', gkg: { p: '1' } }
      },
      { vct: null, macros: null }
    );

    expect(note.headerLine1).toBe('Nota de la Licda. Diana Cortez - # –');
    expect(note.parrafoIntro1).not.toContain('DEIH');
    expect(note.parrafoIntro1).toContain('Paciente del sexo femenino de 30 años de edad con diagnóstico médico en estudio clínico.');
    expect(note.parrafoIntro2).toBe('Paciente orientada y colaboradora durante el interrogatorio. Niega alergias alimentarias.');
    expect(note.antroHeaderTitle).toBe('Datos antropométricos:');
    expect(note.antroLines[1]).toBe('Talla: — m');
    expect(note.datosLaboratorioTexto).toContain('Sin resultados de laboratorio registrados');
    // No fabrica 3,600 kcal ni 120 g proteína cuando vct/macros son null y la fórmula es Mifflin
    expect(note.reqLines).toEqual([
      'Calóricos: — kcal/día.',
      'Proteicos: — g/día.'
    ]);

    // Entrada numérica incompleta '.' no debe producir 0 kcal/día ni 0 g/día
    const notePartial = generateClinicalNoteData(
      { antro: { peso: '.' }, req: { formula: 'kg', kcalkg: '30', modo: 'gkg', gkg: { p: '1.2' } } },
      {}
    );
    expect(notePartial.reqLines).toEqual([
      'Calóricos: — kcal/día.',
      'Proteicos: — g/día.'
    ]);
  });

  it('aplica umbrales OMS exactos de severidad de anemia y coherencia con negritas en adulto, gestante y pediátrico < 5 años', () => {
    // 1) Adulto con Hb 10.5 g/dL -> OMS moderada (8.0 - 10.9) y resaltado en laboratorio
    const hemoAdultMod = evaluateHemograma({ hemoglobina: '10.5' }, { sexo: 'F', edad: 40 });
    const noteAdultMod = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '40' }, bio: { hemograma: hemoAdultMod.values } },
      { hemograma: hemoAdultMod }
    );
    expect(noteAdultMod.diagNutri).toContain('anemia moderada');
    expect(noteAdultMod.labEntries.find(e => e.text.startsWith('Hemoglobina'))?.isAltered).toBe(true);

    // 2) Embarazada con Hb 11.5 g/dL -> normal en gestación (>= 11.0), NO negrita ni anemia
    const hemoPregOk = evaluateHemograma({ hemoglobina: '11.5' }, { sexo: 'F', edad: 28 });
    const notePregOk = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '28', embarazada: true, semGestacional: '24' }, bio: { hemograma: hemoPregOk.values } },
      { isEmbarazada: true, pregnancyEval: { diagnosis: 'Peso adecuado', targetGain: '11.5 - 16 kg' }, hemograma: hemoPregOk }
    );
    expect(notePregOk.diagNutri.toLowerCase()).not.toContain('anemia');
    expect(notePregOk.labEntries.find(e => e.text.startsWith('Hemoglobina'))?.isAltered).toBe(false);

    // 3) Embarazada con Hb 9.5 g/dL -> anemia moderada (7.0 - 9.9 OMS gestación)
    const hemoPregMod = evaluateHemograma({ hemoglobina: '9.5' }, { sexo: 'F', edad: 28 });
    const notePregMod = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '28', embarazada: true, semGestacional: '24' }, bio: { hemograma: hemoPregMod.values } },
      { isEmbarazada: true, hemograma: hemoPregMod }
    );
    expect(notePregMod.diagNutri).toContain('anemia moderada');

    // 4) Niño de 3 años (< 5 años) con Hb 7.5 g/dL -> anemia moderada (7.0 - 9.9), NO severa
    const hemoChild3 = evaluateHemograma({ hemoglobina: '7.5' }, { sexo: 'M', edad: 3 });
    const noteChild3 = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '3' }, bio: { hemograma: hemoChild3.values } },
      { hemograma: hemoChild3 }
    );
    expect(noteChild3.diagNutri).toContain('anemia moderada');
    expect(noteChild3.diagNutri).not.toContain('anemia severa');

    // 5) Protección de sexo biológico: varón con bandera residual embarazada:true NO aplica gestación
    const noteMaleGuard = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '35', embarazada: true, semGestacional: '20', dx: 'HTA' } },
      {}
    );
    expect(noteMaleGuard.parrafoIntro1).not.toContain('Embarazo');
  });

  it('maneja adulto mayor OPS, lactantes, calcio corregido con hipoalbuminemia, realimentación ASPEN y sanitización XML', () => {
    // Adulto mayor (>= 60 años) sin duplicar "(adulto mayor)" + calcio corregido solo con albúmina < 4.0 + refeeding
    const noteSenior = generateClinicalNoteData(
      {
        gen: { sexo: 'M', edad: '82' },
        antro: { peso: '52', talla: '165', cb: '23' },
        bio: { calcio: '8.2', albumina: '2.8', fosforo: '2.1' },
        req: { formula: 'kg', kcalkg: '25' }
      },
      {
        imc: 19.1,
        imcCl: { label: 'Bajo peso / Riesgo de desnutrición (adulto mayor)' },
        caCorregido: 9.16,
        egfr: 48,
        cmb: 19.4,
        kgMode: true,
        geb: 1300,
        etaKcal: 130,
        vct: 1300,
        macros: { p: { g: 65, gkg: 1.25, pct: 20 }, c: { g: 162, pct: 50 }, l: { g: 43, pct: 30 } },
        refeeding: { isRisk: true, initialPrescriptionKcalKg: { min: 10, max: 20 } }
      },
      { includeDetailedMacros: true }
    );

    expect(noteSenior.diagNutri).toContain('Bajo peso / Riesgo de desnutrición según el IMC del adulto mayor (OPS)');
    expect(noteSenior.diagNutri).not.toContain('(adulto mayor) según el IMC del adulto mayor');
    expect(noteSenior.diagNutri).toContain('riesgo de síndrome de realimentación (ASPEN 2020)');
    expect(noteSenior.diagNutri).toContain('hipofosfatemia');
    expect(noteSenior.diagNutri).toContain('compromiso de la función renal');
    expect(noteSenior.datosLaboratorioTexto).toContain('Calcio corregido 9.2 mg/dL');
    expect(noteSenior.antroLines).toContain('Circunferencia media del brazo (CB): 23 cm');
    expect(noteSenior.antroLines).toContain('Circunferencia muscular del brazo (CMB): 19.4 cm');
    // En kgMode no debe imprimir [GEB, ETA] contradictorio
    expect(noteSenior.reqLines[0]).not.toContain('ETA');
    expect(noteSenior.reqLines.some(l => l.includes('Realimentación (ASPEN 2020)'))).toBe(true);

    // Sin hipoalbuminemia (albúmina >= 4.0) NO reportar Calcio corregido
    const noteNormAlb = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '40' }, bio: { calcio: '9.2', albumina: '4.3' } },
      { caCorregido: 9.2 }
    );
    expect(noteNormAlb.datosLaboratorioTexto).not.toContain('Calcio corregido');

    // Lactante de 0 años y 6 meses no debe decir "0 años y 6 meses"
    const noteInfant = generateClinicalNoteData({ gen: { sexo: 'F', edad: '0', edadMeses: '6' } }, {});
    expect(noteInfant.parrafoIntro1).toContain('de 6 meses de edad');
    expect(noteInfant.parrafoIntro1).not.toContain('0 años');

    // Sanitización XML 1.0, parser de bloques editados y clave de preferencias por usuario
    expect(sanitizeXmlText('Glucosa\x00 80\x0B mg/dL')).toBe('Glucosa 80 mg/dL');
    expect(getClinicalNotePrefsKey('user-123')).toBe('nutriclinica_note_prefs_v1_user-123');
    expect(getClinicalNotePrefsKey(null)).toBe('nutriclinica_note_prefs_v1_local');
    const parsed = parseRawClinicalNoteLines('Nota de la Licda. Diana Cortez\nHecho por: Rosario\nNUTRICIÓN\n* Peso: 60 kg\n* Talla: 1.65 m');
    expect(parsed.filter(b => b.type === 'header')).toHaveLength(3);
    expect(parsed.find(b => b.type === 'list')?.items).toEqual(['Peso: 60 kg', 'Talla: 1.65 m']);
  });
});
