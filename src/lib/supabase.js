import { createClient } from '@supabase/supabase-js';

let clientInstance = null;

export const PATIENT_FILES_BUCKET = 'patient-files';
export const MAX_PATIENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const SIGNED_URL_TTL_SECONDS = 60;

const ALLOWED_EXTENSION_TO_MIME = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const ALLOWED_MIME_TYPES = new Set(Object.values(ALLOWED_EXTENSION_TO_MIME));

function getSupabaseEnv() {
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return { url, key };
}

export function isSupabaseEnvConfigured() {
  const { url, key } = getSupabaseEnv();
  return Boolean(url && key);
}

// Alias de compatibilidad
export function isCloudConfigured() {
  return isSupabaseEnvConfigured();
}

export function getSupabaseClient() {
  const { url, key } = getSupabaseEnv();
  if (!url || !key) return null;
  if (!clientInstance) {
    try {
      clientInstance = createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    } catch (e) {
      console.error('Error inicializando cliente Supabase:', e);
      return null;
    }
  }
  return clientInstance;
}

// ==========================================
// VALIDACIÓN DE CONTRASEÑA Y ERRORES EN ESPAÑOL
// ==========================================

export function validateStrongPassword(password) {
  const pwd = String(password || '');
  const checks = {
    minLength: pwd.length >= 8,
    hasUpper: /[A-ZÁÉÍÓÚÑ]/.test(pwd),
    hasLower: /[a-záéíóúñ]/.test(pwd),
    hasNumber: /\d/.test(pwd),
  };
  const errors = [];
  if (!checks.minLength) errors.push('al menos 8 caracteres');
  if (!checks.hasUpper) errors.push('una letra mayúscula');
  if (!checks.hasLower) errors.push('una letra minúscula');
  if (!checks.hasNumber) errors.push('un número');

  return {
    valid: errors.length === 0,
    checks,
    errors,
    message: errors.length > 0
      ? `La contraseña debe incluir ${errors.join(', ')}.`
      : '',
  };
}

const NETWORK_ERROR_REGEX = /failed to fetch|networkerror|network request failed|load failed|timeout|abort/i;

function isNetworkAuthError(err) {
  if (!err) return false;
  if (err?.name === 'AuthRetryableFetchError') return true;
  if (typeof err?.status === 'number' && (err.status === 0 || err.status >= 500 || err.status === 429)) {
    return true;
  }
  const rawMsg = String(err?.message || err?.error_description || err || '');
  return NETWORK_ERROR_REGEX.test(rawMsg);
}

export function translateAuthError(error, fallback = 'Ocurrió un error de autenticación.') {
  const raw = typeof error === 'string' ? error : (error?.message || error?.error_description || '');
  const code = String(error?.code || '').toLowerCase();
  const msg = String(raw || '').trim();

  if (/invalid login credentials|invalid_credentials/i.test(msg) || code === 'invalid_credentials') {
    return 'Correo electrónico o contraseña incorrectos.';
  }
  if (/email not confirmed/i.test(msg) || code === 'email_not_confirmed') {
    return 'Tu correo electrónico aún no ha sido confirmado. Revisa tu bandeja de entrada o carpeta de spam.';
  }
  if (/user already registered|already been registered|already exists/i.test(msg) || code === 'user_already_exists' || code === 'email_exists') {
    return 'Este correo electrónico ya está registrado. Intenta iniciar sesión o recuperar tu contraseña.';
  }
  if (/jwt expired|session.*expired|invalid refresh token|refresh_token_not_found|session_not_found|bad_jwt/i.test(msg) || code === 'session_expired') {
    return 'Tu sesión ha expirado. Por favor inicia sesión nuevamente.';
  }
  if (/auth session missing/i.test(msg)) {
    return 'No hay una sesión activa. Inicia sesión nuevamente para continuar.';
  }
  if (/token has expired|otp_expired|invalid_grant|expired.*link|link.*expired/i.test(msg) || code === 'otp_expired') {
    return 'El enlace de verificación o recuperación ha expirado o ya fue utilizado. Solicita uno nuevo.';
  }
  if (/new password should be different/i.test(msg) || code === 'same_password') {
    return 'La nueva contraseña debe ser diferente a tu contraseña anterior.';
  }
  if (/password should be at least|weak_password|weak password/i.test(msg) || code === 'weak_password') {
    return 'La contraseña no cumple los requisitos mínimos de seguridad (mínimo 8 caracteres, mayúscula, minúscula y número).';
  }
  if (/rate limit|too many requests|for security purposes, you can only request this after/i.test(msg) || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    return 'Has realizado demasiados intentos seguidos. Espera un minuto antes de intentar nuevamente.';
  }
  if (/invalid email|unable to validate email/i.test(msg) || code === 'email_address_invalid') {
    return 'Ingresa una dirección de correo electrónico válida.';
  }
  if (/signup is disabled|signups not allowed/i.test(msg) || code === 'signup_disabled') {
    return 'El registro de nuevas cuentas está deshabilitado temporalmente.';
  }
  if (NETWORK_ERROR_REGEX.test(msg)) {
    return 'No se pudo conectar con el servidor de autenticación. Verifica tu conexión a internet.';
  }
  // Evitar mostrar mensajes técnicos crudos en inglés al usuario clínico
  if (/^(typeerror|syntaxerror|referenceerror|aborterror|error:|fetch|load failed|unexpected token)/i.test(msg)) {
    return fallback;
  }

  return msg || fallback;
}

// ==========================================
// AUTENTICACIÓN (CORREO + GOOGLE OAUTH + RECUPERACIÓN)
// ==========================================

const ACCESS_TOKEN_REFRESH_MARGIN_MS = 60_000;
let inFlightSessionRefresh = null;

function isTokenExpiringSoon(session, marginMs = ACCESS_TOKEN_REFRESH_MARGIN_MS) {
  if (!session?.access_token) return true;
  if (typeof session.expires_at !== 'number' || !Number.isFinite(session.expires_at)) {
    return false;
  }
  return session.expires_at * 1000 <= Date.now() + marginMs;
}

async function refreshSupabaseSessionDeduped(client) {
  if (!inFlightSessionRefresh) {
    inFlightSessionRefresh = client.auth
      .refreshSession()
      .finally(() => {
        inFlightSessionRefresh = null;
      });
  }
  return inFlightSessionRefresh;
}

export async function getAuthSession() {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data: { session }, error } = await client.auth.getSession();
    if (error) throw error;
    return session;
  } catch (e) {
    console.warn('Error obteniendo sesión de Supabase:', e);
    return null;
  }
}

/**
 * Obtiene un access_token vigente para llamadas autenticadas a /api/*.
 * - Si Supabase no está configurado en el entorno, reporta { configured: false }.
 * - Si el JWT está próximo a vencer (<60s), ya expiró o se solicita forceRefresh=true,
 *   renueva automáticamente la sesión con refreshSession() deduplicado (evita carreras de tokens).
 * - Distingue fallos momentáneos de red de sesiones realmente expiradas.
 */
export async function getValidAuthSession({ forceRefresh = false } = {}) {
  if (!isSupabaseEnvConfigured()) {
    return {
      configured: false,
      session: null,
      accessToken: null,
      refreshed: false,
      expired: false,
      networkError: false,
      error: '',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      configured: true,
      session: null,
      accessToken: null,
      refreshed: false,
      expired: false,
      networkError: false,
      error: 'No se pudo inicializar el servicio de autenticación. Recarga la página e intenta nuevamente.',
    };
  }

  try {
    const { data: { session }, error: sessErr } = await client.auth.getSession();
    if (sessErr && isNetworkAuthError(sessErr)) {
      return {
        configured: true,
        session: null,
        accessToken: null,
        refreshed: false,
        expired: false,
        networkError: true,
        error: translateAuthError(sessErr),
      };
    }

    const needsRefresh = forceRefresh || !session?.access_token || isTokenExpiringSoon(session);
    if (!needsRefresh && session?.access_token) {
      return {
        configured: true,
        session,
        accessToken: session.access_token,
        refreshed: false,
        expired: false,
        networkError: false,
        error: '',
      };
    }

    // Si no hay sesión ni refresh_token disponible, intentar refreshSession solo si hubo sesión previa
    if (!session && !forceRefresh) {
      return {
        configured: true,
        session: null,
        accessToken: null,
        refreshed: false,
        expired: true,
        networkError: false,
        error: 'Tu sesión ha expirado o no está activa. Inicia sesión nuevamente.',
      };
    }

    const { data: refreshedData, error: refreshErr } = await refreshSupabaseSessionDeduped(client);
    const refreshedSession = refreshedData?.session || null;

    if (!refreshErr && refreshedSession?.access_token) {
      return {
        configured: true,
        session: refreshedSession,
        accessToken: refreshedSession.access_token,
        refreshed: true,
        expired: false,
        networkError: false,
        error: '',
      };
    }

    if (refreshErr && isNetworkAuthError(refreshErr)) {
      // Si el token en caché aún no venció por completo, permitir intentar la petición
      if (!forceRefresh && session?.access_token && !isTokenExpiringSoon(session, 0)) {
        return {
          configured: true,
          session,
          accessToken: session.access_token,
          refreshed: false,
          expired: false,
          networkError: false,
          error: '',
        };
      }
      return {
        configured: true,
        session: null,
        accessToken: null,
        refreshed: false,
        expired: false,
        networkError: true,
        error: 'No se pudo renovar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.',
      };
    }

    return {
      configured: true,
      session: null,
      accessToken: null,
      refreshed: false,
      expired: true,
      networkError: false,
      error: translateAuthError(refreshErr, 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.'),
    };
  } catch (e) {
    if (isNetworkAuthError(e)) {
      return {
        configured: true,
        session: null,
        accessToken: null,
        refreshed: false,
        expired: false,
        networkError: true,
        error: 'No se pudo verificar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.',
      };
    }
    console.warn('Error validando/renovando sesión de Supabase:', e);
    return {
      configured: true,
      session: null,
      accessToken: null,
      refreshed: false,
      expired: true,
      networkError: false,
      error: translateAuthError(e, 'Tu sesión ha expirado. Inicia sesión nuevamente.'),
    };
  }
}

/**
 * Obtiene y valida el token de sesión contra Supabase Auth (getUser).
 * Si el JWT fue revocado o expiró en servidor, limpia la sesión local y reporta expired: true.
 */
export async function getVerifiedSession() {
  const client = getSupabaseClient();
  if (!client) return { session: null, user: null, expired: false };

  try {
    const { data: { session }, error: sessErr } = await client.auth.getSession();
    if (sessErr) {
      await client.auth.signOut().catch(() => {});
      return { session: null, user: null, expired: true, error: translateAuthError(sessErr) };
    }
    if (!session) {
      return { session: null, user: null, expired: false };
    }

    const { data: { user }, error: userErr } = await client.auth.getUser();
    if (userErr || !user) {
      // Si es caída momentánea de red (incluye "Load failed" de iOS Safari), conservar sesión local en caché
      if (isNetworkAuthError(userErr)) {
        return { session, user: session.user, expired: false, offline: true };
      }
      await client.auth.signOut().catch(() => {});
      return {
        session: null,
        user: null,
        expired: true,
        error: 'Tu sesión ha expirado o fue revocada. Inicia sesión nuevamente.',
      };
    }

    return { session: { ...session, user }, user, expired: false };
  } catch (e) {
    console.warn('Error validando sesión de Supabase:', e);
    return { session: null, user: null, expired: false };
  }
}

export async function getCurrentUser() {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data: { user }, error } = await client.auth.getUser();
    if (error) throw error;
    return user;
  } catch (e) {
    console.warn('Error obteniendo usuario actual:', e);
    return null;
  }
}

export async function signInWithEmail(email, password) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Ingresa tu correo electrónico y contraseña.' };
  }
  try {
    const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
    if (error) throw error;
    return { success: true, user: data.user, session: data.session };
  } catch (e) {
    const rawMsg = e?.message || '';
    const needsEmailConfirmation = /email not confirmed/i.test(rawMsg) || e?.code === 'email_not_confirmed';
    return {
      success: false,
      needsEmailConfirmation,
      error: translateAuthError(e, 'No se pudo iniciar sesión.'),
    };
  }
}

export async function signUpWithEmail(email, password, fullName = '') {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(fullName || '').trim();

  if (cleanName.length < 2) {
    return { success: false, error: 'Ingresa tu nombre profesional completo.' };
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, error: 'Ingresa una dirección de correo electrónico válida.' };
  }
  const pwdCheck = validateStrongPassword(password);
  if (!pwdCheck.valid) {
    return { success: false, error: pwdCheck.message };
  }

  try {
    const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
    const { data, error } = await client.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          full_name: cleanName,
        },
      },
    });
    if (error) throw error;

    // Detección de correo ya registrado cuando Supabase devuelve identities vacías por privacidad
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        success: false,
        alreadyRegistered: true,
        error: 'Este correo electrónico ya está registrado. Intenta iniciar sesión o recuperar tu contraseña.',
      };
    }

    const needsEmailConfirmation = Boolean(data?.user && !data?.session);
    return {
      success: true,
      user: data.user,
      session: data.session,
      needsEmailConfirmation,
    };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'No se pudo registrar la cuenta.') };
  }
}

export async function resendConfirmationEmail(email) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return { success: false, error: 'Ingresa un correo electrónico válido.' };
  try {
    const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
    const { error } = await client.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'No se pudo reenviar el correo de confirmación.') };
  }
}

export async function signInWithGoogle() {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw error;
    return { success: true, data };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'Error al iniciar sesión con Google.') };
  }
}

export async function sendPasswordResetEmail(email) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, error: 'Ingresa una dirección de correo electrónico válida.' };
  }
  try {
    const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'No se pudo enviar el correo de recuperación.') };
  }
}

export async function updateUserPassword(newPassword) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const pwdCheck = validateStrongPassword(newPassword);
  if (!pwdCheck.valid) {
    return { success: false, error: pwdCheck.message };
  }
  try {
    const { data, error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { success: true, user: data.user };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'No se pudo actualizar la contraseña.') };
  }
}

export async function signOutUser() {
  inFlightSessionRefresh = null;
  const client = getSupabaseClient();
  if (!client) return { success: true };
  try {
    const { error } = await client.auth.signOut();
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: translateAuthError(e, 'Error al cerrar sesión.') };
  }
}

export function onAuthStateChange(callback) {
  const client = getSupabaseClient();
  if (!client || !client.auth) return { unsubscribe: () => {} };
  const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return subscription;
}

// ==========================================
// PERFIL PROFESIONAL DEL NUTRICIONISTA (RLS)
// ==========================================

export async function fetchUserProfile(userId) {
  const client = getSupabaseClient();
  if (!client || !userId) return { success: false, profile: null };
  try {
    const { data, error } = await client
      .from('profiles')
      .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, created_at, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw error;
    return { success: true, profile: data || null };
  } catch (e) {
    console.warn('Advertencia leyendo perfil profesional:', e?.message);
    return { success: false, profile: null, error: e?.message };
  }
}

export async function updateUserProfile(userId, fields, userEmail = '') {
  const client = getSupabaseClient();
  if (!client || !userId) return { success: false, error: 'Sesión no válida.' };

  const session = await getAuthSession();
  if (!session?.user?.id || session.user.id !== userId) {
    return { success: false, error: 'La sesión activa no coincide con el perfil solicitado.' };
  }

  const payload = {
    id: userId,
    email: userEmail || session.user.email || '',
    full_name: String(fields.full_name || '').trim(),
    license_number: String(fields.license_number || '').trim(),
    clinic_name: String(fields.clinic_name || '').trim(),
    specialty: String(fields.specialty || 'Nutrición Clínica').trim(),
    updated_at: new Date().toISOString(),
  };

  try {
    const { data, error } = await client
      .from('profiles')
      .upsert(payload, { onConflict: 'id' })
      .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, created_at, updated_at')
      .single();

    if (error) throw error;
    return { success: true, profile: data };
  } catch (e) {
    return { success: false, error: e?.message || 'No se pudo actualizar el perfil.' };
  }
}

// ==========================================
// PACIENTES MULTIUSUARIO (RLS ESTRICTO + SOFT DELETE)
// ==========================================

function buildPatientRecord(patient, userId) {
  return {
    id: String(patient.id),
    user_id: userId,
    full_name: String(patient?.gen?.nombre || '').trim(),
    record_number: String(patient?.gen?.expediente || '').trim(),
    is_example: Boolean(patient?.ejemplo),
    data: patient,
    updated_at: new Date().toISOString(),
    deleted_at: null,
  };
}

export async function fetchAllPatientsFromCloud() {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.', patients: [] };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) return { success: false, unauthenticated: true, error: 'Inicia sesión para acceder a tus pacientes.', patients: [] };

  try {
    const { data, error } = await client
      .from('patients')
      .select('id, data, updated_at')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(500);

    if (error) throw error;
    if (!data || !data.length) return { success: true, patients: [] };

    const patients = data
      .filter(row => row && row.data && typeof row.data === 'object')
      .map(row => ({
        ...row.data,
        id: row.data.id || row.id,
        _cloudUpdatedAt: row.updated_at,
      }));

    return { success: true, patients };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al cargar pacientes desde la nube.', patients: [] };
  }
}

export async function savePatientToCloud(patient, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!patient || !patient.id) return { success: false, error: 'Paciente inválido (falta id).' };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) return { success: false, unauthenticated: true, error: 'Sesión requerida para guardar en la nube.' };
  if (expectedUserId && userId !== expectedUserId) {
    return { success: false, error: 'Cambio de cuenta detectado; guardado cancelado por seguridad.' };
  }

  try {
    const record = buildPatientRecord(patient, userId);
    const { error } = await client
      .from('patients')
      .upsert(record, { onConflict: 'id,user_id' });

    if (error) throw error;
    return { success: true, updatedAt: record.updated_at };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al sincronizar paciente.' };
  }
}

export async function syncAllPatientsToCloud(patients, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!Array.isArray(patients) || patients.length === 0) return { success: true, count: 0 };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) return { success: false, unauthenticated: true, error: 'Sesión requerida para migrar pacientes.' };
  if (expectedUserId && userId !== expectedUserId) {
    return { success: false, error: 'Cambio de cuenta detectado; migración cancelada por seguridad.' };
  }

  try {
    const records = patients
      .filter(p => p && p.id)
      .map(p => buildPatientRecord(p, userId));

    const { error } = await client
      .from('patients')
      .upsert(records, { onConflict: 'id,user_id' });

    if (error) throw error;
    return { success: true, count: records.length };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al migrar pacientes a la nube.' };
  }
}

export async function softDeletePatientInCloud(patientId, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client || !patientId) return { success: false, error: 'Parámetros inválidos.' };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) return { success: false, unauthenticated: true, error: 'Sesión requerida.' };
  if (expectedUserId && userId !== expectedUserId) {
    return { success: false, error: 'Cambio de cuenta detectado; eliminación cancelada por seguridad.' };
  }

  try {
    const { error } = await client
      .from('patients')
      .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', String(patientId))
      .eq('user_id', userId);

    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'No se pudo eliminar el paciente en la nube.' };
  }
}

// ==========================================
// GESTIÓN SEGURA DE ARCHIVOS DE PACIENTES (STORAGE PRIVADO + RLS)
// Ruta: {user_id}/{patient_id}/{timestamp}_{nombre_limpio}
// ==========================================

export function sanitizeStorageFileName(originalName) {
  const raw = String(originalName || 'archivo').trim();
  const lastDot = raw.lastIndexOf('.');
  const baseRaw = lastDot > 0 ? raw.slice(0, lastDot) : raw;
  const extRaw = lastDot > 0 ? raw.slice(lastDot + 1) : '';

  const cleanBase = baseRaw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'documento';

  const cleanExt = extRaw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  return cleanExt ? `${cleanBase}.${cleanExt}` : cleanBase;
}

export function validatePatientFile(file) {
  if (!file) {
    return { valid: false, error: 'No se seleccionó ningún archivo.' };
  }
  if (typeof file.size !== 'number' || file.size <= 0) {
    return { valid: false, error: 'El archivo seleccionado está vacío.' };
  }
  if (file.size > MAX_PATIENT_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return { valid: false, error: `El archivo pesa ${mb} MB y supera el límite máximo permitido de 10 MB.` };
  }

  const name = String(file.name || '').trim();
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const canonicalMime = ALLOWED_EXTENSION_TO_MIME[ext];
  const declaredMime = String(file.type || '').trim().toLowerCase();

  if (!canonicalMime) {
    return {
      valid: false,
      error: 'Formato no permitido. Solo se aceptan archivos PDF, JPG, PNG, DOCX o XLSX.',
    };
  }

  // Si el navegador reporta un MIME explícito, verificar que coincida con el conjunto permitido
  if (declaredMime && declaredMime !== 'application/octet-stream') {
    const normalizedDeclared = declaredMime === 'image/jpg' ? 'image/jpeg' : declaredMime;
    if (!ALLOWED_MIME_TYPES.has(normalizedDeclared) || normalizedDeclared !== canonicalMime) {
      return {
        valid: false,
        error: 'El tipo de archivo no coincide con su extensión. Usa únicamente PDF, JPG, PNG, DOCX o XLSX.',
      };
    }
  }

  return { valid: true, mimeType: canonicalMime, extension: ext };
}

export async function listPatientFiles(patientId) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.', files: [] };
  if (!patientId) return { success: true, files: [] };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, unauthenticated: true, error: 'Inicia sesión para consultar los documentos del paciente.', files: [] };
  }

  try {
    const { data, error } = await client
      .from('patient_files')
      .select('id, user_id, patient_id, file_name, file_path, mime_type, file_size, created_at')
      .eq('user_id', userId)
      .eq('patient_id', String(patientId))
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw error;
    return { success: true, files: data || [] };
  } catch (e) {
    return {
      success: false,
      error: e?.message || 'No se pudieron cargar los archivos del paciente.',
      files: [],
    };
  }
}

export async function uploadPatientFile(patient, file, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!patient?.id) return { success: false, error: 'Expediente de paciente inválido.' };

  const validation = validatePatientFile(file);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, unauthenticated: true, error: 'Tu sesión ha expirado. Inicia sesión nuevamente.' };
  }
  if (expectedUserId && userId !== expectedUserId) {
    return { success: false, error: 'Cambio de cuenta detectado; carga cancelada por seguridad.' };
  }

  const safePatientId = String(patient.id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safePatientId || safePatientId !== String(patient.id)) {
    return { success: false, error: 'Identificador de paciente no válido para almacenamiento seguro.' };
  }

  // Asegurar que el paciente exista en public.patients antes de subir (cumple FK y RLS en Storage)
  const syncRes = await savePatientToCloud(patient, userId);
  if (!syncRes.success) {
    return {
      success: false,
      error: `No se pudo sincronizar el expediente antes de subir el archivo: ${syncRes.error || 'error desconocido'}`,
    };
  }

  const cleanName = sanitizeStorageFileName(file.name);
  const filePath = `${userId}/${safePatientId}/${Date.now()}_${cleanName}`;

  try {
    const { error: uploadError } = await client.storage
      .from(PATIENT_FILES_BUCKET)
      .upload(filePath, file, {
        contentType: validation.mimeType,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    const { data: inserted, error: dbError } = await client
      .from('patient_files')
      .insert({
        user_id: userId,
        patient_id: safePatientId,
        file_name: String(file.name || cleanName).trim().slice(0, 200),
        file_path: filePath,
        mime_type: validation.mimeType,
        file_size: file.size,
      })
      .select('id, user_id, patient_id, file_name, file_path, mime_type, file_size, created_at')
      .single();

    if (dbError) {
      // Rollback: eliminar el objeto recién subido para no dejar archivos huérfanos en Storage
      try {
        const { error: rmErr } = await client.storage.from(PATIENT_FILES_BUCKET).remove([filePath]);
        if (rmErr) {
          console.error('Error eliminando objeto huérfano en Storage tras fallo de BD:', rmErr.message);
        }
      } catch (rmEx) {
        console.error('Excepción eliminando objeto huérfano en Storage:', rmEx?.message || rmEx);
      }
      throw dbError;
    }

    return { success: true, file: inserted };
  } catch (e) {
    return {
      success: false,
      error: e?.message || 'No se pudo subir el archivo clínico.',
    };
  }
}

export async function getSignedPatientFileUrl(fileRecord, { download = false } = {}) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!fileRecord?.file_path) return { success: false, error: 'Archivo inválido.' };

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, unauthenticated: true, error: 'Tu sesión ha expirado. Inicia sesión nuevamente.' };
  }
  if (!String(fileRecord.file_path).startsWith(`${userId}/`)) {
    return { success: false, error: 'Acceso denegado: este archivo no pertenece a tu cuenta.' };
  }

  try {
    const options = download ? { download: fileRecord.file_name || true } : undefined;
    const { data, error } = await client.storage
      .from(PATIENT_FILES_BUCKET)
      .createSignedUrl(fileRecord.file_path, SIGNED_URL_TTL_SECONDS, options);

    if (error || !data?.signedUrl) {
      throw error || new Error('No se pudo generar el enlace temporal firmado.');
    }

    return { success: true, signedUrl: data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS };
  } catch (e) {
    return {
      success: false,
      error: e?.message || 'No se pudo generar el enlace temporal del archivo.',
    };
  }
}

export async function deletePatientFile(fileRecord, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!fileRecord?.id || !fileRecord?.file_path) {
    return { success: false, error: 'Referencia de archivo inválida.' };
  }

  const session = await getAuthSession();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, unauthenticated: true, error: 'Tu sesión ha expirado. Inicia sesión nuevamente.' };
  }
  if (expectedUserId && userId !== expectedUserId) {
    return { success: false, error: 'Cambio de cuenta detectado; eliminación cancelada por seguridad.' };
  }
  if (!String(fileRecord.file_path).startsWith(`${userId}/`)) {
    return { success: false, error: 'Acceso denegado: no puedes eliminar archivos de otra cuenta.' };
  }

  try {
    const { error: storageError } = await client.storage
      .from(PATIENT_FILES_BUCKET)
      .remove([fileRecord.file_path]);

    // Si el objeto ya no existía en Storage, continuar borrando el registro en BD; otro error sí detiene
    if (storageError && !/not found/i.test(storageError.message || '')) {
      throw storageError;
    }

    const { error: dbError } = await client
      .from('patient_files')
      .delete()
      .eq('id', fileRecord.id)
      .eq('user_id', userId);

    if (dbError) throw dbError;
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: e?.message || 'No se pudo eliminar el archivo.',
    };
  }
}

// ==========================================
// CONSULTA DE LÍMITES DE USO DE IA (RLS SELECT)
// ==========================================

export async function getMonthlyAiUsage() {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, unconfigured: true, usos_actuales: 0, limite_mensual: 20, usos_restantes: 20 };
  }

  const session = await getAuthSession();
  if (!session || !session.user) {
    return { success: false, unauthenticated: true, usos_actuales: 0, limite_mensual: 20, usos_restantes: 0 };
  }

  const periodo = new Date().toISOString().slice(0, 7);

  try {
    const { data, error } = await client
      .from('uso_ia_mensual')
      .select('usos_actuales, limite_mensual')
      .eq('user_id', session.user.id)
      .eq('periodo', periodo)
      .maybeSingle();

    if (error) {
      console.warn('Advertencia al consultar uso_ia_mensual:', error.message);
      return { success: false, error: error.message, usos_actuales: 0, limite_mensual: 20, usos_restantes: 0, periodo };
    }

    const usos_actuales = data?.usos_actuales ?? 0;
    const limite_mensual = data?.limite_mensual ?? 20;
    const usos_restantes = Math.max(0, limite_mensual - usos_actuales);

    return {
      success: true,
      usos_actuales,
      limite_mensual,
      usos_restantes,
      periodo,
    };
  } catch (e) {
    return { success: false, error: e?.message, usos_actuales: 0, limite_mensual: 20, usos_restantes: 0 };
  }
}
