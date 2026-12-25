// Utilidades de perfil profesional del nutricionista.
// Almacena los campos adicionales (título profesional, contacto) y respaldo local
// aislados por cuenta de usuario, sin alterar el esquema actual de Supabase.

export const EMPTY_PROFESSIONAL_PROFILE = Object.freeze({
  full_name: '',
  professional_title: '',
  license_number: '',
  clinic_name: '',
  contact_info: ''
});

export const PROFESSIONAL_PROFILE_LIMITS = Object.freeze({
  full_name: 120,
  professional_title: 120,
  license_number: 60,
  clinic_name: 140,
  contact_info: 160
});

const cleanField = (value, maxLen = 180) => {
  if (typeof value !== 'string') return '';
  const collapsed = value.replace(/[\r\n]+/g, ' ').trim();
  return maxLen > 0 ? collapsed.slice(0, maxLen) : collapsed;
};

export function getProfessionalProfileStorageKey(userId) {
  const safeId = typeof userId === 'string' && userId.trim() ? userId.trim() : 'local';
  return `nutriclinica_prof_profile_v1_${safeId}`;
}

export function loadLocalProfessionalProfile(userId) {
  try {
    if (typeof localStorage === 'undefined') return { ...EMPTY_PROFESSIONAL_PROFILE };
    const raw = localStorage.getItem(getProfessionalProfileStorageKey(userId));
    if (!raw) return { ...EMPTY_PROFESSIONAL_PROFILE };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...EMPTY_PROFESSIONAL_PROFILE };
    }
    return {
      full_name: cleanField(parsed.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name),
      professional_title: cleanField(parsed.professional_title, PROFESSIONAL_PROFILE_LIMITS.professional_title),
      license_number: cleanField(parsed.license_number, PROFESSIONAL_PROFILE_LIMITS.license_number),
      clinic_name: cleanField(parsed.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name),
      contact_info: cleanField(parsed.contact_info, PROFESSIONAL_PROFILE_LIMITS.contact_info)
    };
  } catch (err) {
    console.warn('No se pudo leer el perfil profesional local:', err?.message || err);
    return { ...EMPTY_PROFESSIONAL_PROFILE };
  }
}

export function saveLocalProfessionalProfile(userId, fields = {}) {
  const normalized = {
    full_name: cleanField(fields.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name),
    professional_title: cleanField(fields.professional_title, PROFESSIONAL_PROFILE_LIMITS.professional_title),
    license_number: cleanField(fields.license_number, PROFESSIONAL_PROFILE_LIMITS.license_number),
    clinic_name: cleanField(fields.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name),
    contact_info: cleanField(fields.contact_info, PROFESSIONAL_PROFILE_LIMITS.contact_info)
  };
  try {
    if (typeof localStorage === 'undefined') {
      return { profile: normalized, persisted: false, error: 'Almacenamiento local no disponible.' };
    }
    localStorage.setItem(getProfessionalProfileStorageKey(userId), JSON.stringify(normalized));
    return { profile: normalized, persisted: true };
  } catch (err) {
    console.warn('No se pudo guardar el perfil profesional local:', err?.message || err);
    return {
      profile: normalized,
      persisted: false,
      error: err?.message || 'Almacenamiento bloqueado o sin espacio disponible.'
    };
  }
}

export function clearLocalProfessionalProfile(userId) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(getProfessionalProfileStorageKey(userId));
    }
  } catch (err) {
    console.warn('No se pudo limpiar el perfil profesional local:', err?.message || err);
  }
}

export function resolveProfessionalProfile({ profile = null, localProfile = null, user = null } = {}) {
  const cloud = profile && typeof profile === 'object' ? profile : {};
  const local = localProfile && typeof localProfile === 'object' ? localProfile : {};
  const meta = user?.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  const hasCloudRow = Boolean(cloud.id);

  const cloudFullName = cleanField(cloud.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name);
  const localFullName = cleanField(local.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name);
  const metaFullName = cleanField(meta.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name) ||
    cleanField(meta.name, PROFESSIONAL_PROFILE_LIMITS.full_name);

  return {
    full_name: hasCloudRow
      ? (cloudFullName || metaFullName)
      : (cloudFullName || localFullName || metaFullName),
    professional_title: cleanField(local.professional_title, PROFESSIONAL_PROFILE_LIMITS.professional_title),
    license_number: hasCloudRow
      ? cleanField(cloud.license_number, PROFESSIONAL_PROFILE_LIMITS.license_number)
      : (cleanField(cloud.license_number, PROFESSIONAL_PROFILE_LIMITS.license_number) ||
         cleanField(local.license_number, PROFESSIONAL_PROFILE_LIMITS.license_number)),
    clinic_name: hasCloudRow
      ? cleanField(cloud.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name)
      : (cleanField(cloud.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name) ||
         cleanField(local.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name)),
    contact_info: cleanField(local.contact_info, PROFESSIONAL_PROFILE_LIMITS.contact_info)
  };
}

export function hasProfessionalProfileDetails(prof) {
  if (!prof || typeof prof !== 'object') return false;
  return Boolean(
    cleanField(prof.full_name) ||
    cleanField(prof.professional_title) ||
    cleanField(prof.license_number) ||
    cleanField(prof.clinic_name) ||
    cleanField(prof.contact_info)
  );
}

export function formatLicenseLabel(licenseNumber) {
  const clean = cleanField(licenseNumber, PROFESSIONAL_PROFILE_LIMITS.license_number);
  if (!clean) return '';
  return /^(?:jvpn|jvpm|reg\.?)\b/i.test(clean) ? clean : `JVPN: ${clean}`;
}

export function formatProfessionalSignatureLines(prof, { fallbackTitle = 'Nutricionista Clínico' } = {}) {
  const p = prof && typeof prof === 'object' ? prof : {};
  const fullName = cleanField(p.full_name, PROFESSIONAL_PROFILE_LIMITS.full_name);
  const title = cleanField(p.professional_title, PROFESSIONAL_PROFILE_LIMITS.professional_title);
  const licenseLabel = formatLicenseLabel(p.license_number);
  const clinic = cleanField(p.clinic_name, PROFESSIONAL_PROFILE_LIMITS.clinic_name);
  const contact = cleanField(p.contact_info, PROFESSIONAL_PROFILE_LIMITS.contact_info);

  const lines = [];
  if (fullName) lines.push(fullName);
  if (title) lines.push(title);
  else if (fallbackTitle) lines.push(fallbackTitle);
  if (licenseLabel) lines.push(licenseLabel);
  if (clinic) lines.push(clinic);
  if (contact) lines.push(contact);
  return lines;
}
