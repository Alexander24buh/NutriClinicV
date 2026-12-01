import { createClient } from '@supabase/supabase-js';

let clientInstance = null;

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
// AUTENTICACIÓN (CORREO + GOOGLE OAUTH + RECUPERACIÓN)
// ==========================================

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
    return { success: false, error: 'Ingrese su correo electrónico y contraseña.' };
  }
  try {
    const { data, error } = await client.auth.signInWithPassword({ email: cleanEmail, password });
    if (error) throw error;
    return { success: true, user: data.user, session: data.session };
  } catch (e) {
    const msg = e?.message || 'Error al iniciar sesión.';
    if (/email not confirmed/i.test(msg)) {
      return {
        success: false,
        needsEmailConfirmation: true,
        error: 'Tu correo electrónico aún no ha sido confirmado. Revisa tu bandeja de entrada o spam.'
      };
    }
    if (/invalid login credentials/i.test(msg)) {
      return { success: false, error: 'Correo o contraseña incorrectos.' };
    }
    return { success: false, error: msg };
  }
}

export async function signUpWithEmail(email, password, fullName = '') {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(fullName || '').trim();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Complete su correo electrónico y contraseña.' };
  }
  if (password.length < 8) {
    return { success: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }
  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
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
    const needsEmailConfirmation = Boolean(data?.user && !data?.session);
    return {
      success: true,
      user: data.user,
      session: data.session,
      needsEmailConfirmation,
    };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al registrar usuario.' };
  }
}

export async function resendConfirmationEmail(email) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return { success: false, error: 'Ingrese un correo válido.' };
  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'No se pudo reenviar el correo de confirmación.' };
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
    return { success: false, error: e?.message || 'Error al iniciar sesión con Google.' };
  }
}

export async function sendPasswordResetEmail(email) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return { success: false, error: 'Ingrese su correo electrónico.' };
  try {
    const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al enviar correo de recuperación.' };
  }
}

export async function updateUserPassword(newPassword) {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'El servicio en la nube no está configurado.' };
  if (!newPassword || newPassword.length < 8) {
    return { success: false, error: 'La nueva contraseña debe tener al menos 8 caracteres.' };
  }
  try {
    const { data, error } = await client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return { success: true, user: data.user };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al actualizar la contraseña.' };
  }
}

export async function signOutUser() {
  const client = getSupabaseClient();
  if (!client) return { success: true };
  try {
    const { error } = await client.auth.signOut();
    if (error) throw error;
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'Error al cerrar sesión.' };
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
      .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, updated_at')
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
      .select('id, email, full_name, license_number, clinic_name, specialty, role, plan_tier, updated_at')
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
    return { success: false, error: e?.message, usos_actuales: 0, limite_mensual: 20, usos_restantes: 20 };
  }
}
