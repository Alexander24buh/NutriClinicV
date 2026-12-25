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
    const promise = client.auth
      .refreshSession()
      .finally(() => {
        if (inFlightSessionRefresh === promise) {
          inFlightSessionRefresh = null;
        }
      });
    inFlightSessionRefresh = promise;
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

  let cachedSession = null;
  try {
    const { data: { session }, error: sessErr } = await client.auth.getSession();
    if (sessErr) {
      if (isNetworkAuthError(sessErr)) {
        return { session: null, user: null, expired: false, offline: true, error: translateAuthError(sessErr) };
      }
      await client.auth.signOut().catch(() => {});
      return { session: null, user: null, expired: true, error: translateAuthError(sessErr) };
    }
    if (!session) {
      return { session: null, user: null, expired: false };
    }
    cachedSession = session;

    const { data: { user }, error: userErr } = await client.auth.getUser();
    if (userErr || !user) {
      // Si es caída momentánea de red (incluye "Load failed" de iOS Safari), conservar sesión local en caché
      if (isNetworkAuthError(userErr)) {
        return { session, user: session.user, expired: false, offline: true };
      }
      // Si el access_token caducó pero existe refresh_token, intentar renovar 1 vez antes de cerrar sesión
      if (session.refresh_token) {
        const { data: refreshedData, error: refreshErr } = await refreshSupabaseSessionDeduped(client);
        const refreshedSession = refreshedData?.session || null;
        if (!refreshErr && refreshedSession?.user) {
          return { session: refreshedSession, user: refreshedSession.user, expired: false };
        }
        if (refreshErr && isNetworkAuthError(refreshErr)) {
          return { session, user: session.user, expired: false, offline: true };
        }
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
    if (isNetworkAuthError(e) && cachedSession?.user) {
      return { session: cachedSession, user: cachedSession.user, expired: false, offline: true };
    }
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

function isAuthOrPermissionDbError(error) {
  if (!error) return false;
  const code = String(error?.code || '').toUpperCase();
  const status = typeof error?.status === 'number' ? error.status : 0;
  const msg = String(error?.message || error?.details || error?.hint || '');
  if (code === '42501' || code === 'PGRST301' || code === 'PGRST302') return true;
  if (status === 401 || status === 403) return true;
  return /permission denied|row-level security|jwt expired|invalid jwt|bad_jwt|not authenticated|auth session missing/i.test(msg);
}

const RAW_TECHNICAL_DB_ERROR_REGEX = /^(typeerror|syntaxerror|referenceerror|aborterror|error:|fetch|load failed|unexpected token|new row|duplicate key|null value|invalid input|relation |column |syntax error|violates |permission denied|cannot )/i;

export function formatDbError(error, fallback = 'No se pudo completar la sincronización en la nube. Tus datos locales siguen intactos.') {
  const code = String(error?.code || '').toUpperCase();
  const msg = String(error?.message || error?.error_description || '').trim();

  if (/permission denied for table/i.test(msg) || (code === '42501' && !/row-level security/i.test(msg))) {
    return {
      message: 'No se pudo sincronizar con la nube por permisos del servidor. Tus datos locales siguen intactos; descarga tu respaldo JSON o continúa en modo local y avisa a soporte.',
      technicalError: `Código ${code || '42501'} · ${msg || 'permission denied for table patients'} · Ejecutar supabase/migrations/002_fix_table_grants_and_rls.sql en Supabase SQL Editor.`,
    };
  }
  if (/row-level security/i.test(msg) || code === '42501') {
    return {
      message: 'No se pudo validar el acceso a tu cuenta en la nube. Tus datos locales siguen intactos; cierra sesión, vuelve a iniciar sesión o descarga tu respaldo JSON.',
      technicalError: `Código ${code || '42501'} · ${msg || 'RLS policy violation'} · Verificar sesión y ejecutar supabase/migrations/002_fix_table_grants_and_rls.sql.`,
    };
  }
  if (/no unique or exclusion constraint matching the on conflict/i.test(msg) || code === '42P10') {
    return {
      message: 'La base de datos en la nube requiere una actualización de esquema antes de migrar. Tus datos locales siguen intactos; descarga tu respaldo JSON y avisa a soporte.',
      technicalError: `Código ${code || '42P10'} · Falta restricción única (id, user_id) · Ejecutar supabase/migrations/002_fix_table_grants_and_rls.sql en Supabase SQL Editor.`,
    };
  }
  if (/jwt expired|invalid jwt|bad_jwt|not authenticated|auth session missing/i.test(msg) || code === 'PGRST301') {
    return {
      message: 'Tu sesión ha expirado o no se pudo validar. Tus datos locales siguen intactos; cierra sesión e inicia sesión nuevamente.',
      technicalError: code ? `Código ${code} · ${msg || 'Sesión no válida'}` : msg,
    };
  }
  if (NETWORK_ERROR_REGEX.test(msg)) {
    return {
      message: 'No se pudo conectar con la nube. Verifica tu conexión a internet e intenta nuevamente; tus datos locales siguen intactos.',
      technicalError: msg,
    };
  }
  if (!msg || RAW_TECHNICAL_DB_ERROR_REGEX.test(msg)) {
    return {
      message: fallback,
      technicalError: code ? `Código ${code} · ${msg}` : msg,
    };
  }
  return {
    message: msg,
    technicalError: code ? `Código ${code}` : '',
  };
}

export function translateDbError(error, fallback = 'No se pudo completar la sincronización en la nube. Tus datos locales siguen intactos.') {
  return formatDbError(error, fallback).message;
}

async function ensureCloudSession({ expectedUserId = null, forceRefresh = false } = {}) {
  const auth = await getValidAuthSession({ forceRefresh });
  if (!auth.configured) {
    return { ok: false, unconfigured: true, error: 'Servicio en la nube no configurado.' };
  }
  if (auth.networkError) {
    return { ok: false, networkError: true, error: auth.error || 'Error de conexión al verificar la sesión.' };
  }
  const userId = auth.session?.user?.id || null;
  if (!userId || !auth.accessToken) {
    return {
      ok: false,
      unauthenticated: true,
      error: auth.error || 'Tu sesión ha expirado o no está activa. Inicia sesión nuevamente.',
    };
  }
  if (expectedUserId && userId !== expectedUserId) {
    return {
      ok: false,
      accountChanged: true,
      error: 'Cambio de cuenta detectado; operación cancelada por seguridad.',
    };
  }
  return {
    ok: true,
    session: auth.session,
    userId,
    accessToken: auth.accessToken,
  };
}

/**
 * Ejecuta una consulta autenticada a Supabase garantizando un JWT vigente.
 * Si PostgREST responde error de permiso/JWT (42501/401/403/PGRST301),
 * fuerza 1 renovación de sesión y reintenta la operación antes de reportar fallo.
 * Si la renovación falla por sesión expirada, cambio de cuenta o red, propaga sessionError
 * en lugar de enmascarar el fallo como un error 42501 de tabla.
 */
async function runWithCloudSessionRetry(expectedUserId, operation) {
  const firstSession = await ensureCloudSession({ expectedUserId, forceRefresh: false });
  if (!firstSession.ok) {
    return { ok: false, sessionError: firstSession, data: null, error: null };
  }

  const firstResult = await operation(firstSession);
  if (!firstResult?.error) {
    return { ok: true, data: firstResult?.data ?? null, error: null, session: firstSession };
  }

  if (isAuthOrPermissionDbError(firstResult.error)) {
    const refreshedSession = await ensureCloudSession({ expectedUserId, forceRefresh: true });
    if (!refreshedSession.ok) {
      return { ok: false, sessionError: refreshedSession, data: null, error: null };
    }
    const retryResult = await operation(refreshedSession);
    if (!retryResult?.error) {
      return { ok: true, data: retryResult?.data ?? null, error: null, session: refreshedSession };
    }
    return { ok: false, data: null, error: retryResult.error, session: refreshedSession };
  }

  return { ok: false, data: null, error: firstResult.error, session: firstSession };
}

export async function fetchUserProfile(userId) {
  const client = getSupabaseClient();
  if (!client || !userId) return { success: false, profile: null };
  try {
    const exec = await runWithCloudSessionRetry(userId, (sess) =>
      client
        .from('profiles')
        .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, created_at, updated_at')
        .eq('id', sess.userId)
        .maybeSingle()
    );
    if (!exec.ok) {
      if (exec.sessionError) {
        return { success: false, profile: null, unauthenticated: Boolean(exec.sessionError.unauthenticated), error: exec.sessionError.error };
      }
      throw exec.error;
    }
    return { success: true, profile: exec.data || null };
  } catch (e) {
    console.warn('Advertencia leyendo perfil profesional:', e?.message);
    return { success: false, profile: null, error: translateDbError(e, 'No se pudo cargar el perfil profesional.') };
  }
}

export async function updateUserProfile(userId, fields, userEmail = '') {
  const client = getSupabaseClient();
  if (!client || !userId) return { success: false, error: 'Sesión no válida.' };

  try {
    const exec = await runWithCloudSessionRetry(userId, (sess) => {
      const payload = {
        id: sess.userId,
        email: userEmail || sess.session.user.email || '',
        full_name: String(fields.full_name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120),
        license_number: String(fields.license_number || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 60),
        clinic_name: String(fields.clinic_name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 140),
        updated_at: new Date().toISOString(),
      };
      if (typeof fields.specialty === 'string' && fields.specialty.trim()) {
        payload.specialty = fields.specialty.replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
      }
      return client
        .from('profiles')
        .upsert(payload, { onConflict: 'id' })
        .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, created_at, updated_at')
        .single();
    });

    if (!exec.ok) {
      if (exec.sessionError) {
        return { success: false, unauthenticated: Boolean(exec.sessionError.unauthenticated), error: exec.sessionError.error };
      }
      throw exec.error;
    }
    return { success: true, profile: exec.data };
  } catch (e) {
    return { success: false, error: translateDbError(e, 'No se pudo actualizar el perfil.') };
  }
}

// ==========================================
// PACIENTES MULTIUSUARIO (RLS ESTRICTO + SOFT DELETE)
// ==========================================

function normalizePatientIdForDb(rawId) {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) return '';
  // Mantener intacto cualquier id seguro para evitar duplicados; limpiar solo caracteres prohibidos por chk_patients_id_safe
  if (!trimmed.includes('/') && !trimmed.includes('\\') && !trimmed.includes('..')) {
    return trimmed;
  }
  return trimmed
    .replace(/\.\./g, '_')
    .replace(/[\\/]+/g, '_')
    .replace(/^_+|_+$/g, '') || '';
}

function generateFallbackPatientId(index = 0) {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `p_mig_${Date.now().toString(36)}_${index}_${rand}`;
}

function buildPatientRecord(patient, userId, overrideId = null) {
  const safeId = overrideId || normalizePatientIdForDb(patient?.id);
  const normalizedData = safeId && safeId !== patient?.id ? { ...patient, id: safeId } : patient;
  return {
    id: safeId,
    user_id: userId,
    full_name: String(patient?.gen?.nombre || '').trim(),
    record_number: String(patient?.gen?.expediente || '').trim(),
    is_example: Boolean(patient?.ejemplo),
    data: normalizedData,
    updated_at: new Date().toISOString(),
    deleted_at: null,
  };
}

/**
 * Prepara un lote de pacientes para upsert compuesto (id, user_id) sin descartar
 * ningún expediente válido:
 * - Solo deduplica cuando el rawId original no vacío es idéntico.
 * - Si un paciente carece de id o su id sanitizado queda vacío, genera un id seguro único.
 * - Si dos rawId distintos colisionan tras sanitizar (ej. "a/b" y "a_b"), agrega sufijo único
 *   para preservar ambos expedientes.
 */
function preparePatientBatchRecords(patients, userId) {
  const rawIdToFinalId = new Map();
  const usedFinalIds = new Set();
  const finalRecordsById = new Map();

  for (let i = 0; i < patients.length; i += 1) {
    const p = patients[i];
    if (!p || typeof p !== 'object') continue;

    const rawId = p.id != null ? String(p.id).trim() : '';
    let finalId;

    if (rawId && rawIdToFinalId.has(rawId)) {
      // Exactamente el mismo rawId repetido en el lote -> actualizar con la versión más reciente
      finalId = rawIdToFinalId.get(rawId);
    } else {
      const baseId = normalizePatientIdForDb(rawId) || generateFallbackPatientId(i);
      finalId = baseId;
      let suffix = 2;
      while (usedFinalIds.has(finalId)) {
        finalId = `${baseId}_${suffix}`;
        suffix += 1;
      }
      if (rawId) {
        rawIdToFinalId.set(rawId, finalId);
      }
      usedFinalIds.add(finalId);
    }

    finalRecordsById.set(finalId, buildPatientRecord(p, userId, finalId));
  }

  return Array.from(finalRecordsById.values());
}

const SYNC_BATCH_SIZE = 50;

export async function fetchAllPatientsFromCloud(expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.', patients: [] };

  try {
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) =>
      client
        .from('patients')
        .select('id, data, updated_at')
        .eq('user_id', sess.userId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(500)
    );

    if (!exec.ok) {
      if (exec.sessionError) {
        return {
          success: false,
          unauthenticated: Boolean(exec.sessionError.unauthenticated),
          error: exec.sessionError.error,
          patients: [],
        };
      }
      throw exec.error;
    }

    const data = exec.data;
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
    const formatted = formatDbError(e, 'No se pudieron cargar los pacientes desde la nube. Tus datos locales siguen intactos.');
    return {
      success: false,
      error: formatted.message,
      technicalError: formatted.technicalError,
      patients: [],
    };
  }
}

export async function savePatientToCloud(patient, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!patient || !normalizePatientIdForDb(patient.id)) return { success: false, error: 'Paciente inválido (falta id).' };

  try {
    let updatedAt = null;
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) => {
      const record = buildPatientRecord(patient, sess.userId);
      updatedAt = record.updated_at;
      return client
        .from('patients')
        .upsert(record, { onConflict: 'id,user_id' });
    });

    if (!exec.ok) {
      if (exec.sessionError) {
        return { success: false, unauthenticated: Boolean(exec.sessionError.unauthenticated), error: exec.sessionError.error };
      }
      throw exec.error;
    }
    return { success: true, updatedAt };
  } catch (e) {
    const formatted = formatDbError(e, 'No se pudo sincronizar el paciente en la nube. Tus datos locales siguen intactos.');
    return { success: false, error: formatted.message, technicalError: formatted.technicalError };
  }
}

export async function syncAllPatientsToCloud(patients, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!Array.isArray(patients) || patients.length === 0) {
    return { success: true, count: 0, migratedPatients: [] };
  }

  try {
    // Preparar registros una sola vez para mantener IDs consistentes entre lotes y reintentos
    let preparedRecords = null;
    const initialSession = await ensureCloudSession({ expectedUserId, forceRefresh: false });
    if (!initialSession.ok) {
      return {
        success: false,
        unauthenticated: Boolean(initialSession.unauthenticated),
        error: initialSession.error,
      };
    }

    preparedRecords = preparePatientBatchRecords(patients, initialSession.userId);
    if (preparedRecords.length === 0) {
      return {
        success: false,
        error: 'No se encontraron expedientes válidos para migrar. Tus datos locales siguen intactos.',
      };
    }

    for (let offset = 0; offset < preparedRecords.length; offset += SYNC_BATCH_SIZE) {
      const chunk = preparedRecords.slice(offset, offset + SYNC_BATCH_SIZE);
      const exec = await runWithCloudSessionRetry(expectedUserId || initialSession.userId, (sess) => {
        const batchWithOwner = chunk.map(r => (r.user_id === sess.userId ? r : { ...r, user_id: sess.userId }));
        return client
          .from('patients')
          .upsert(batchWithOwner, { onConflict: 'id,user_id' });
      });

      if (!exec.ok) {
        if (exec.sessionError) {
          return {
            success: false,
            unauthenticated: Boolean(exec.sessionError.unauthenticated),
            error: exec.sessionError.error,
          };
        }
        throw exec.error;
      }
    }

    return {
      success: true,
      count: preparedRecords.length,
      migratedPatients: preparedRecords.map(r => r.data),
    };
  } catch (e) {
    const formatted = formatDbError(e, 'No se pudieron migrar los pacientes a la nube. Tus datos locales siguen intactos.');
    return {
      success: false,
      error: formatted.message,
      technicalError: formatted.technicalError,
    };
  }
}

export async function softDeletePatientInCloud(patientId, expectedUserId = null) {
  const client = getSupabaseClient();
  const normalizedId = normalizePatientIdForDb(patientId);
  if (!client || !normalizedId) return { success: false, error: 'Parámetros inválidos.' };

  try {
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) =>
      client
        .from('patients')
        .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', normalizedId)
        .eq('user_id', sess.userId)
    );

    if (!exec.ok) {
      if (exec.sessionError) {
        return { success: false, unauthenticated: Boolean(exec.sessionError.unauthenticated), error: exec.sessionError.error };
      }
      throw exec.error;
    }
    return { success: true };
  } catch (e) {
    const formatted = formatDbError(e, 'No se pudo eliminar el paciente en la nube.');
    return { success: false, error: formatted.message, technicalError: formatted.technicalError };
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

export async function listPatientFiles(patientId, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.', files: [] };
  const normalizedId = normalizePatientIdForDb(patientId);
  if (!normalizedId) return { success: true, files: [] };

  try {
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) =>
      client
        .from('patient_files')
        .select('id, user_id, patient_id, file_name, file_path, mime_type, file_size, created_at')
        .eq('user_id', sess.userId)
        .eq('patient_id', normalizedId)
        .order('created_at', { ascending: false })
        .limit(200)
    );

    if (!exec.ok) {
      if (exec.sessionError) {
        return {
          success: false,
          unauthenticated: Boolean(exec.sessionError.unauthenticated),
          error: exec.sessionError.error,
          files: [],
        };
      }
      throw exec.error;
    }
    return { success: true, files: exec.data || [] };
  } catch (e) {
    return {
      success: false,
      error: translateDbError(e, 'No se pudieron cargar los archivos del paciente.'),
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

  const sess = await ensureCloudSession({ expectedUserId });
  if (!sess.ok) {
    return { success: false, unauthenticated: Boolean(sess.unauthenticated), error: sess.error };
  }
  const userId = sess.userId;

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
    const uploadExec = await runWithCloudSessionRetry(userId, () =>
      client.storage
        .from(PATIENT_FILES_BUCKET)
        .upload(filePath, file, {
          contentType: validation.mimeType,
          upsert: false,
        })
    );

    if (!uploadExec.ok) {
      if (uploadExec.sessionError) {
        return { success: false, unauthenticated: Boolean(uploadExec.sessionError.unauthenticated), error: uploadExec.sessionError.error };
      }
      throw uploadExec.error;
    }

    const dbExec = await runWithCloudSessionRetry(userId, (activeSess) =>
      client
        .from('patient_files')
        .insert({
          user_id: activeSess.userId,
          patient_id: safePatientId,
          file_name: String(file.name || cleanName).trim().slice(0, 200),
          file_path: filePath,
          mime_type: validation.mimeType,
          file_size: file.size,
        })
        .select('id, user_id, patient_id, file_name, file_path, mime_type, file_size, created_at')
        .single()
    );

    if (!dbExec.ok) {
      // Rollback: eliminar el objeto recién subido para no dejar archivos huérfanos en Storage
      try {
        const { error: rmErr } = await client.storage.from(PATIENT_FILES_BUCKET).remove([filePath]);
        if (rmErr) {
          console.error('Error eliminando objeto huérfano en Storage tras fallo de BD:', rmErr.message);
        }
      } catch (rmEx) {
        console.error('Excepción eliminando objeto huérfano en Storage:', rmEx?.message || rmEx);
      }
      if (dbExec.sessionError) {
        return { success: false, unauthenticated: Boolean(dbExec.sessionError.unauthenticated), error: dbExec.sessionError.error };
      }
      throw dbExec.error;
    }

    return { success: true, file: dbExec.data };
  } catch (e) {
    return {
      success: false,
      error: translateDbError(e, 'No se pudo subir el archivo clínico.'),
    };
  }
}

export async function getSignedPatientFileUrl(fileRecord, { download = false, expectedUserId = null } = {}) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!fileRecord?.file_path) return { success: false, error: 'Archivo inválido.' };

  const options = download ? { download: fileRecord.file_name || true } : undefined;
  try {
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) => {
      if (!String(fileRecord.file_path).startsWith(`${sess.userId}/`)) {
        return Promise.resolve({
          data: null,
          error: { message: 'Acceso denegado: este archivo no pertenece a tu cuenta.' },
        });
      }
      return client.storage
        .from(PATIENT_FILES_BUCKET)
        .createSignedUrl(fileRecord.file_path, SIGNED_URL_TTL_SECONDS, options);
    });

    if (!exec.ok) {
      if (exec.sessionError) {
        return { success: false, unauthenticated: Boolean(exec.sessionError.unauthenticated), error: exec.sessionError.error };
      }
      throw exec.error;
    }
    if (!exec.data?.signedUrl) {
      throw new Error('No se pudo generar el enlace temporal firmado.');
    }

    return { success: true, signedUrl: exec.data.signedUrl, expiresIn: SIGNED_URL_TTL_SECONDS };
  } catch (e) {
    return {
      success: false,
      error: translateDbError(e, 'No se pudo generar el enlace temporal del archivo.'),
    };
  }
}

export async function deletePatientFile(fileRecord, expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Servicio en la nube no configurado.' };
  if (!fileRecord?.id || !fileRecord?.file_path) {
    return { success: false, error: 'Referencia de archivo inválida.' };
  }

  const sess = await ensureCloudSession({ expectedUserId });
  if (!sess.ok) {
    return { success: false, unauthenticated: Boolean(sess.unauthenticated), error: sess.error };
  }
  const userId = sess.userId;
  if (!String(fileRecord.file_path).startsWith(`${userId}/`)) {
    return { success: false, error: 'Acceso denegado: no puedes eliminar archivos de otra cuenta.' };
  }

  try {
    const storageExec = await runWithCloudSessionRetry(userId, () =>
      client.storage
        .from(PATIENT_FILES_BUCKET)
        .remove([fileRecord.file_path])
    );

    if (!storageExec.ok) {
      if (storageExec.sessionError) {
        return { success: false, unauthenticated: Boolean(storageExec.sessionError.unauthenticated), error: storageExec.sessionError.error };
      }
      // Si el objeto ya no existía en Storage, continuar borrando el registro en BD; otro error sí detiene
      if (!/not found/i.test(storageExec.error?.message || '')) {
        throw storageExec.error;
      }
    }

    const dbExec = await runWithCloudSessionRetry(userId, (activeSess) =>
      client
        .from('patient_files')
        .delete()
        .eq('id', fileRecord.id)
        .eq('user_id', activeSess.userId)
    );

    if (!dbExec.ok) {
      if (dbExec.sessionError) {
        return { success: false, unauthenticated: Boolean(dbExec.sessionError.unauthenticated), error: dbExec.sessionError.error };
      }
      throw dbExec.error;
    }
    return { success: true };
  } catch (e) {
    return {
      success: false,
      error: translateDbError(e, 'No se pudo eliminar el archivo.'),
    };
  }
}

// ==========================================
// CONSULTA DE LÍMITES DE USO DE IA (RLS SELECT)
// ==========================================

export async function getMonthlyAiUsage(expectedUserId = null) {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, unconfigured: true, usos_actuales: 0, limite_mensual: 20, usos_restantes: 20 };
  }

  const periodo = new Date().toISOString().slice(0, 7);

  try {
    const exec = await runWithCloudSessionRetry(expectedUserId, (sess) =>
      client
        .from('uso_ia_mensual')
        .select('usos_actuales, limite_mensual')
        .eq('user_id', sess.userId)
        .eq('periodo', periodo)
        .maybeSingle()
    );

    if (!exec.ok) {
      if (exec.sessionError) {
        return {
          success: false,
          unauthenticated: Boolean(exec.sessionError.unauthenticated),
          error: exec.sessionError.error,
          usos_actuales: 0,
          limite_mensual: 20,
          usos_restantes: 0,
          periodo,
        };
      }
      console.warn('Advertencia al consultar uso_ia_mensual:', exec.error?.message);
      return {
        success: false,
        error: translateDbError(exec.error, 'No se pudo consultar la cuota de IA.'),
        usos_actuales: 0,
        limite_mensual: 20,
        usos_restantes: 0,
        periodo,
      };
    }

    const data = exec.data;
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
    return {
      success: false,
      error: translateDbError(e, 'No se pudo consultar la cuota de IA.'),
      usos_actuales: 0,
      limite_mensual: 20,
      usos_restantes: 0,
    };
  }
}
