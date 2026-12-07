import { describe, it, expect } from 'vitest';
import {
  HEMOGRAMA_SECTIONS,
  HEMOGRAMA_PARAMS,
  HEMOGRAMA_DEFAULT_STATE,
  parseHemogramaNum,
  evaluateHemogramaParam,
  calculateRTL,
  evaluateAnemiaMorphology,
  evaluateHemograma,
  normalizeHemogramaData,
  formatHemogramaUnitAscii
} from '../src/data/hemogramaDatabase.js';
import { generateClinicalNoteData } from '../src/lib/clinicalNoteEngine.js';

describe('Hemograma (Biometría Hemática) — Formato SIS (MINSAL)', () => {
  it('contiene exactamente 35 parámetros distribuidos en 4 subsecciones SIS MINSAL', () => {
    expect(HEMOGRAMA_SECTIONS).toHaveLength(4);
    expect(HEMOGRAMA_PARAMS).toHaveLength(35);

    const bySec = (id) => HEMOGRAMA_PARAMS.filter(p => p.section === id);
    expect(bySec('linea_roja')).toHaveLength(9);
    expect(bySec('linea_blanca')).toHaveLength(13);
    expect(bySec('formula_manual')).toHaveLength(11);
    expect(bySec('linea_plaquetaria')).toHaveLength(2);

    const manualSec = HEMOGRAMA_SECTIONS.find(s => s.id === 'formula_manual');
    expect(manualSec.collapsible).toBe(true);
    expect(manualSec.defaultOpen).toBe(false);
    expect(bySec('formula_manual').every(p => p.u === '%' && p.ref === '-' && p.min === null && p.max === null)).toBe(true);
  });

  it('evalúa correctamente Bajo, Normal y Alto, y omite alerta cuando está vacío o el rango es "-"', () => {
    const hb = HEMOGRAMA_PARAMS.find(p => p.k === 'hemoglobina');
    expect(evaluateHemogramaParam(hb, '')).toBeNull();
    expect(evaluateHemogramaParam(hb, '11.9')).toEqual({ level: 'low', label: 'Bajo', dir: '↓' });
    expect(evaluateHemogramaParam(hb, '12')).toEqual({ level: 'ok', label: 'Normal', dir: '✓' });
    expect(evaluateHemogramaParam(hb, '16')).toEqual({ level: 'ok', label: 'Normal', dir: '✓' });
    expect(evaluateHemogramaParam(hb, '16.1')).toEqual({ level: 'warn', label: 'Alto', dir: '↑' });

    const eritro = HEMOGRAMA_PARAMS.find(p => p.k === 'eritroblastosPct');
    expect(evaluateHemogramaParam(eritro, '2.5')).toBeNull();

    const blastos = HEMOGRAMA_PARAMS.find(p => p.k === 'manualBlastosPct');
    expect(evaluateHemogramaParam(blastos, '1')).toBeNull();

    const rdwSd = HEMOGRAMA_PARAMS.find(p => p.k === 'rdwSd');
    expect(evaluateHemogramaParam(rdwSd, '35.0')).toEqual({ level: 'low', label: 'Bajo', dir: '↓' });
    expect(evaluateHemogramaParam(rdwSd, '46.3')).toEqual({ level: 'ok', label: 'Normal', dir: '✓' });
    expect(evaluateHemogramaParam(rdwSd, '46.4')).toEqual({ level: 'warn', label: 'Alto', dir: '↑' });
  });

  it('calcula RTL con Linfocitos # × 1,000 (prioritario), respaldo con % <= 100 y rechaza % > 100', () => {
    // Prioridad 1: Linfocitos # = 1.65 -> 1,650 (Normal >= 1,500)
    const rNormal = calculateRTL({ linfocitosAbs: '1.65', globulosBlancos: '8', linfocitosPct: '10' });
    expect(rNormal.value).toBe(1650);
    expect(rNormal.source).toBe('abs');
    expect(rNormal.label).toBe('Normal');
    expect(rNormal.isDepleted).toBe(false);

    // Respaldo: GB = 6.5, Linfocitos % = 20 -> 6.5 * 20 * 10 = 1,300 (Depleción leve: 1,200 - 1,499)
    const rLeve = calculateRTL({ globulosBlancos: '6.5', linfocitosPct: '20' });
    expect(rLeve.value).toBe(1300);
    expect(rLeve.source).toBe('pct');
    expect(rLeve.label).toBe('Depleción leve');
    expect(rLeve.isDepleted).toBe(true);

    // Rechazar porcentaje biológicamente imposible (> 100 %)
    expect(calculateRTL({ globulosBlancos: '6.0', linfocitosPct: '250' })).toBeNull();
    expect(calculateRTL({ globulosBlancos: '6.0', manualLinfocitosPct: '120' })).toBeNull();

    // Depleción moderada: 800 - 1,199
    const rMod = calculateRTL({ linfocitosAbs: '0.95' });
    expect(rMod.value).toBe(950);
    expect(rMod.label).toBe('Depleción moderada');

    // Depleción severa: < 800
    const rSev = calculateRTL({ globulosBlancos: '4.0', linfocitosPct: '15' });
    expect(rSev.value).toBe(600);
    expect(rSev.label).toBe('Depleción severa');
    expect(rSev.level).toBe('crit');

    // Límites exactos
    expect(calculateRTL({ linfocitosAbs: '1.5' }).label).toBe('Normal');
    expect(calculateRTL({ linfocitosAbs: '1.499' }).label).toBe('Depleción leve');
    expect(calculateRTL({ linfocitosAbs: '1.2' }).label).toBe('Depleción leve');
    expect(calculateRTL({ linfocitosAbs: '1.199' }).label).toBe('Depleción moderada');
    expect(calculateRTL({ linfocitosAbs: '0.8' }).label).toBe('Depleción moderada');
    expect(calculateRTL({ linfocitosAbs: '0.799' }).label).toBe('Depleción severa');
  });

  it('clasifica morfología orientativa de anemia (incluyendo patrón dimórfico) cuando Hemoglobina < 12 g/dL', () => {
    expect(evaluateAnemiaMorphology({ hemoglobina: '12.0', mcv: '75', mchc: '30' })).toBeNull();

    const microHipo = evaluateAnemiaMorphology({ hemoglobina: '9.4', mcv: '72', mchc: '30.5' });
    expect(microHipo.isAnemia).toBe(true);
    expect(microHipo.title).toBe('Anemia microcítica hipocrómica');
    expect(microHipo.complete).toBe(true);

    const normoNormo = evaluateAnemiaMorphology({ hemoglobina: '10.8', mcv: '88', mchc: '34' });
    expect(normoNormo.title).toBe('Anemia normocítica normocrómica');

    const macroNormo = evaluateAnemiaMorphology({ hemoglobina: '8.9', mcv: '108', mchc: '34.5' });
    expect(macroNormo.title).toBe('Anemia macrocítica normocrómica');

    // Patrón mixto/dimórfico (macrocítica + hipocrómica) menciona tanto hierro como B12/folatos
    const dimorfica = evaluateAnemiaMorphology({ hemoglobina: '9.2', mcv: '106', mchc: '31' });
    expect(dimorfica.title).toBe('Anemia macrocítica hipocrómica');
    expect(dimorfica.nutritionalHint).toContain('B12');
    expect(dimorfica.nutritionalHint).toContain('ferritina');

    const soloHb = evaluateAnemiaMorphology({ hemoglobina: '11.2' });
    expect(soloHb.isAnemia).toBe(true);
    expect(soloHb.missingIndices).toEqual(['MCV', 'MCHC']);
  });

  it('sanea datos corruptos/parciales y respeta nota OMS solo en varones >= 15 años', () => {
    expect(parseHemogramaNum([5])).toBeNull();
    expect(parseHemogramaNum({ a: 1 })).toBeNull();
    expect(parseHemogramaNum('0x10')).toBeNull();
    expect(parseHemogramaNum('-5')).toBeNull();
    expect(parseHemogramaNum(NaN)).toBeNull();
    expect(parseHemogramaNum(Infinity)).toBeNull();
    expect(parseHemogramaNum('12.5')).toBe(12.5);
    expect(parseHemogramaNum('0')).toBe(0);

    const corruptNorm = normalizeHemogramaData(
      { hemoglobina: null, mcv: { bad: 1 }, plaquetas: -5, rdwCv: 'abc', globulosRojos: 4.8 },
      '10.2'
    );
    expect(corruptNorm.hemoglobina).toBe('10.2');
    expect(corruptNorm.mcv).toBe('');
    expect(corruptNorm.plaquetas).toBe('');
    expect(corruptNorm.rdwCv).toBe('');
    expect(corruptNorm.globulosRojos).toBe('4.8');
    expect(Object.keys(corruptNorm)).toHaveLength(Object.keys(HEMOGRAMA_DEFAULT_STATE).length);

    // Opciones null explícitas no deben lanzar error
    const evalNullOpts = evaluateHemograma([], null);
    expect(evalNullOpts.filledCount).toBe(0);

    // Nota OMS varones solo >= 15 años, no en niño de 8 años
    const maleAdult = evaluateHemograma({ hemoglobina: '12.4' }, { sexo: 'M', edad: 35 });
    expect(maleAdult.maleBorderlineHbNote).not.toBeNull();

    const maleChild = evaluateHemograma({ hemoglobina: '12.4' }, { sexo: 'M', edad: 8 });
    expect(maleChild.maleBorderlineHbNote).toBeNull();
  });

  it('aplica umbrales OMS exactos y normaliza unidades ASCII en clinicalNoteEngine', () => {
    expect(formatHemogramaUnitAscii('10e⁶/uL')).toBe('10e^6/uL');
    expect(formatHemogramaUnitAscii('10e³/uL')).toBe('10e^3/uL');

    // Varón adulto con Hb 13.2 g/dL: normal por OMS (< 13.0), NO debe diagnosticar anemia
    const hemoMaleOk = evaluateHemograma({ globulosRojos: '4.9', hemoglobina: '13.2', plaquetas: '250' }, { sexo: 'M', edad: 40 });
    const noteMaleOk = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '40' }, antro: {}, bio: { hemoglobina: '13.2', hemograma: hemoMaleOk.values }, clin: {}, dieta: {}, req: {}, plan: {} },
      { bio: [], hemograma: hemoMaleOk }
    );
    expect(noteMaleOk.diagNutri.toLowerCase()).not.toContain('anemia');
    expect(noteMaleOk.datosLaboratorioTexto).toContain('10e^6/uL');
    expect(noteMaleOk.datosLaboratorioTexto).toContain('10e^3/uL');
    expect(noteMaleOk.datosLaboratorioTexto).not.toContain('⁶');

    // Embarazada con Hb 11.4 g/dL: fisiológica (>= 11.0 OMS), NO debe diagnosticar anemia
    const hemoPregOk = evaluateHemograma({ hemoglobina: '11.4' }, { sexo: 'F', edad: 26 });
    const notePregOk = generateClinicalNoteData(
      { gen: { sexo: 'F', edad: '26', embarazada: true, semGestacional: '28' }, antro: {}, bio: { hemoglobina: '11.4', hemograma: hemoPregOk.values }, clin: {}, dieta: {}, req: {}, plan: {} },
      { isEmbarazada: true, bio: [], hemograma: hemoPregOk }
    );
    expect(notePregOk.diagNutri.toLowerCase()).not.toContain('anemia');

    // Niño varón de 6 años con Hb 11.8 g/dL: normal OMS (>= 11.5), NO debe diagnosticar anemia
    const hemoChildOk = evaluateHemograma({ hemoglobina: '11.8' }, { sexo: 'M', edad: 6 });
    const noteChildOk = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '6' }, antro: {}, bio: { hemoglobina: '11.8', hemograma: hemoChildOk.values }, clin: {}, dieta: {}, req: {}, plan: {} },
      { isPediatrico: true, bio: [], hemograma: hemoChildOk }
    );
    expect(noteChildOk.diagNutri.toLowerCase()).not.toContain('anemia');

    // Varón adulto con Hb 12.5 g/dL (< 13.0 OMS): sí registra anemia leve
    const hemoMaleLow = evaluateHemograma({ hemoglobina: '12.5' }, { sexo: 'M', edad: 45 });
    const noteMaleLow = generateClinicalNoteData(
      { gen: { sexo: 'M', edad: '45' }, antro: {}, bio: { hemoglobina: '12.5', hemograma: hemoMaleLow.values }, clin: {}, dieta: {}, req: {}, plan: {} },
      { bio: [], hemograma: hemoMaleLow }
    );
    expect(noteMaleLow.diagNutri.toLowerCase()).toContain('anemia leve');
  });
});
