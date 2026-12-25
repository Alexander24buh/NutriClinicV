import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getProfessionalProfileStorageKey,
  loadLocalProfessionalProfile,
  saveLocalProfessionalProfile,
  clearLocalProfessionalProfile,
  resolveProfessionalProfile,
  hasProfessionalProfileDetails,
  formatProfessionalSignatureLines,
  formatLicenseLabel
} from '../src/utils/professionalProfile.js';
import { generateClinicalNoteData, parseRawClinicalNoteLines } from '../src/lib/clinicalNoteEngine.js';

describe('Perfil profesional y trazas de encabezado/firma', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('genera claves de almacenamiento aisladas por cuenta', () => {
    expect(getProfessionalProfileStorageKey('usr-123')).toBe('nutriclinica_prof_profile_v1_usr-123');
    expect(getProfessionalProfileStorageKey('')).toBe('nutriclinica_prof_profile_v1_local');
    expect(getProfessionalProfileStorageKey(null)).toBe('nutriclinica_prof_profile_v1_local');
  });

  it('combina perfil en la nube, campos locales y metadatos respetando campos vacíos de nube', () => {
    const resolved = resolveProfessionalProfile({
      profile: { id: 'usr-1', full_name: 'Ana Cloud', license_number: 'JVPN-99', clinic_name: '' },
      localProfile: {
        full_name: 'Ana Local',
        professional_title: 'Lic. en Nutrición Clínica',
        license_number: 'JVPN-11',
        clinic_name: 'Clínica Vieja',
        contact_info: '7000-0000'
      },
      user: { user_metadata: { full_name: 'Ana Meta' } }
    });

    expect(resolved).toEqual({
      full_name: 'Ana Cloud',
      professional_title: 'Lic. en Nutrición Clínica',
      license_number: 'JVPN-99',
      clinic_name: '',
      contact_info: '7000-0000'
    });
    expect(hasProfessionalProfileDetails(resolved)).toBe(true);
    expect(hasProfessionalProfileDetails({})).toBe(false);
  });

  it('guarda, lee, limpia y reporta fallos honestos de localStorage y JSON corrupto', () => {
    const store = new Map();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.stubGlobal('localStorage', {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    });

    const saved = saveLocalProfessionalProfile('u1', {
      full_name: 'Ana\nMartínez',
      professional_title: 'Lic.\r\nen Nutrición',
      license_number: 'JVPN-4321',
      clinic_name: 'Clínica\nCentral',
      contact_info: '7000-0000\nana@clinica.sv'
    });
    expect(saved.persisted).toBe(true);
    expect(saved.profile.full_name).toBe('Ana Martínez');
    expect(saved.profile.professional_title).toBe('Lic. en Nutrición');
    expect(loadLocalProfessionalProfile('u1').clinic_name).toBe('Clínica Central');

    // JSON corrupto
    store.set(getProfessionalProfileStorageKey('u1'), '{corrupt');
    expect(loadLocalProfessionalProfile('u1').full_name).toBe('');
    expect(warnSpy).toHaveBeenCalled();

    // Limpieza
    clearLocalProfessionalProfile('u1');
    expect(store.has(getProfessionalProfileStorageKey('u1'))).toBe(false);

    // Fallo de cuota
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => {}
    });
    const failedSave = saveLocalProfessionalProfile('u1', { full_name: 'Ana' });
    expect(failedSave.persisted).toBe(false);
    expect(failedSave.error).toContain('QuotaExceededError');
    warnSpy.mockRestore();
  });

  it('formatea líneas de firma y evita prefijos duplicados de JVPN', () => {
    expect(formatLicenseLabel('1234')).toBe('JVPN: 1234');
    expect(formatLicenseLabel('JVPN-1234')).toBe('JVPN-1234');
    expect(formatLicenseLabel('JVPM-5678')).toBe('JVPM-5678');

    const lines = formatProfessionalSignatureLines({
      full_name: 'Lic. Sofía Méndez',
      professional_title: 'Lic. en Nutrición',
      license_number: 'JVPN-4321',
      clinic_name: 'Clínica Salud',
      contact_info: 'sofia@salud.sv'
    });
    expect(lines).toEqual([
      'Lic. Sofía Méndez',
      'Lic. en Nutrición',
      'JVPN-4321',
      'Clínica Salud',
      'sofia@salud.sv'
    ]);
  });

  it('inyecta título, registro, clínica y contacto en Notas clínicas sin duplicar ni mezclar autoría', () => {
    const patient = {
      gen: { nombre: 'Juan Pérez', sexo: 'M', edad: '40', expediente: '1001' },
      antro: { peso: '70', talla: '170' },
      bio: {},
      clin: { sint: {}, pat: {} },
      dieta: { rec: {} },
      req: {},
      plan: { menu: {}, seg: [] }
    };
    const calc = { imc: 24.2, imcCl: { label: 'Normopeso' } };

    const plain = generateClinicalNoteData(patient, calc);
    expect(plain.headerLine2).toBe('Hecho por: Victor Rosales');
    expect(plain.headerLine3).toBe('NUTRICIÓN');
    expect(plain.footerContactLine).toBe('');

    const enriched = generateClinicalNoteData(patient, calc, {
      defaultAuthor: 'Ana Martínez',
      professionalProfile: {
        full_name: 'Ana Martínez',
        professional_title: 'Lic. en Nutrición',
        license_number: 'JVPN-8899',
        clinic_name: 'Clínica Central',
        contact_info: '7123-4567'
      }
    });
    expect(enriched.headerLine2).toBe('Hecho por: Ana Martínez · Lic. en Nutrición · JVPN-8899');
    expect(enriched.headerLine3).toBe('NUTRICIÓN · Clínica Central');
    expect(enriched.footerContactLine).toBe('Contacto: 7123-4567');
    expect(enriched.fullRawText).toContain('Contacto: 7123-4567');

    // No mezcla el título/JVPN de la cuenta con otro responsable explícito en el expediente
    const otherAuthor = generateClinicalNoteData(
      { ...patient, gen: { ...patient.gen, responsable: 'Lic. Carlos Mejía' } },
      calc,
      {
        professionalProfile: {
          full_name: 'Ana Martínez',
          professional_title: 'Lic. en Nutrición',
          license_number: 'JVPN-8899',
          clinic_name: 'Clínica Central'
        }
      }
    );
    expect(otherAuthor.headerLine2).toBe('Hecho por: Lic. Carlos Mejía');

    // Sanitiza saltos de línea para mantener el encabezado en 3 líneas exactas
    const multilineProf = generateClinicalNoteData(patient, calc, {
      defaultAuthor: 'Ana Martínez',
      professionalProfile: {
        full_name: 'Ana Martínez',
        professional_title: 'Lic.\nen Nutrición',
        license_number: 'JVPN-8899',
        clinic_name: 'Clínica\nCentral',
        contact_info: '7123-4567\nana@clinica.sv'
      }
    });
    const blocks = parseRawClinicalNoteLines(multilineProf.fullRawText);
    expect(blocks[1]).toMatchObject({ type: 'header', text: 'Hecho por: Ana Martínez · Lic. en Nutrición · JVPN-8899' });
    expect(blocks[2]).toMatchObject({ type: 'header', text: 'NUTRICIÓN · Clínica Central' });
  });
});
