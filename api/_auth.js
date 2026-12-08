import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Lee variables de entorno de servidor de forma segura (process.env + .env.local en desarrollo).
 * Nunca debe invocarse desde código cliente.
 */
export function getServerEnv(key, fallback = '') {
  if (process.env[key] && String(process.env[key]).trim()) {
    return String(process.env[key]).trim();
  }
  for (const [envKey, envVal] of Object.entries(process.env)) {
    if (envKey.trim() === key && envVal && String(envVal).trim()) {
      return String(envVal).trim();
    }
  }
  if (process.env.VERCEL === '1') {
    return fallback;
  }
  const candidatePaths = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(__dirname, '..', '.env.local'),
  ];
  for (const envPath of candidatePaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
        const lines = content.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx === -1) continue;
          const k = trimmed.slice(0, eqIdx).trim();
          if (k === key) {
            const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '').trim();
            if (val) return val;
          }
        }
      }
    } catch {
      // ignorar error de lectura local
    }
  }
  return fallback;
}

/**
 * Verifica que las peticiones POST provengan del mismo origen en producción.
 */
export function isSameOriginAllowed(req) {
  const host = req.headers['x-forwarded-host'] || req.headers['host'];
  const origin = req.headers['origin'];
  const referer = req.headers['referer'];
  const isProdVercel = process.env.VERCEL === '1';

  const checkUrlMatchesHost = (urlStr) => {
    if (!urlStr || !host) return false;
    try {
      return new URL(urlStr).host.toLowerCase() === String(host).toLowerCase();
    } catch {
      return false;
    }
  };

  if (origin) return checkUrlMatchesHost(origin);
  if (referer) return checkUrlMatchesHost(referer);
  if (isProdVercel) return false;
  return true;
}

/**
 * Valida el JWT Bearer de Supabase directamente contra Supabase Auth en el servidor.
 * Nunca confía en un user_id enviado en el body de la petición.
 */
export async function requireAuthenticatedUser(req) {
  const supabaseUrl = getServerEnv('SUPABASE_URL') || getServerEnv('VITE_SUPABASE_URL');
  const supabaseAnonKey = getServerEnv('SUPABASE_ANON_KEY') || getServerEnv('VITE_SUPABASE_ANON_KEY');

  if (!supabaseUrl || !supabaseAnonKey) {
    return {
      ok: false,
      status: 500,
      error: 'El servicio de autenticación en la nube no está configurado en el servidor.',
    };
  }

  const authHeader = req.headers['authorization'] || req.headers['Authorization'] || '';
  const bearerMatch = typeof authHeader === 'string'
    ? authHeader.trim().match(/^Bearer\s+(.+)$/i)
    : null;
  const token = bearerMatch ? bearerMatch[1].trim() : '';

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'No autorizado. Inicia sesión en tu cuenta para utilizar este servicio.',
    };
  }

  try {
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const { data: { user }, error } = await authClient.auth.getUser(token);

    if (error || !user?.id) {
      return {
        ok: false,
        status: 401,
        error: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
      };
    }

    return {
      ok: true,
      user,
      token,
      supabaseUrl,
      supabaseAnonKey,
    };
  } catch (err) {
    console.error('Error validando JWT de Supabase en servidor:', err?.message || err);
    return {
      ok: false,
      status: 502,
      error: 'No se pudo verificar la sesión con el servicio de autenticación.',
    };
  }
}

/**
 * Crea un cliente administrativo de Supabase usando exclusivamente SUPABASE_SERVICE_ROLE_KEY.
 * Solo debe usarse en el servidor (nunca exponer al navegador).
 */
export function createSupabaseAdminClient() {
  const supabaseUrl = getServerEnv('SUPABASE_URL') || getServerEnv('VITE_SUPABASE_URL');
  const serviceRoleKey = getServerEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
