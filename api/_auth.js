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
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '..', '.env'),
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
 * Obtiene la IP real del cliente priorizando cabeceras confiables de Vercel.
 */
export function getClientIp(req) {
  const vercelFwd = req.headers?.['x-vercel-forwarded-for'];
  if (typeof vercelFwd === 'string' && vercelFwd.trim()) {
    return vercelFwd.split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Verifica que las peticiones POST provengan del mismo origen en producción.
 */
export function isSameOriginAllowed(req) {
  const rawHost = req.headers?.['x-forwarded-host'] || req.headers?.['host'];
  const host = typeof rawHost === 'string' ? rawHost.split(',')[0].trim() : '';
  const origin = req.headers?.['origin'];
  const referer = req.headers?.['referer'];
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

const AUTH_VERIFY_TIMEOUT_MS = 10_000;
const MAX_BEARER_TOKEN_LEN = 8192;
let warnedUnconfiguredOnVercel = false;

class DisabledServerWebSocket {
  constructor() {
    throw new Error('Realtime WebSocket deshabilitado en cliente administrativo de servidor.');
  }
}

/**
 * Lee y clasifica la configuración de Supabase Auth en el servidor.
 */
export function getSupabaseAuthConfig() {
  const supabaseUrl = getServerEnv('SUPABASE_URL') || getServerEnv('VITE_SUPABASE_URL');
  const supabaseAnonKey = getServerEnv('SUPABASE_ANON_KEY') || getServerEnv('VITE_SUPABASE_ANON_KEY');
  const isConfigured = Boolean(supabaseUrl && supabaseAnonKey);
  const isPartiallyConfigured = Boolean(supabaseUrl) !== Boolean(supabaseAnonKey);

  return {
    supabaseUrl,
    supabaseAnonKey,
    isConfigured,
    isPartiallyConfigured,
  };
}

/**
 * Valida el JWT Bearer de Supabase directamente contra GoTrue (/auth/v1/user) en el servidor.
 * - Usa fetch nativo (sin inicializar Realtime/WebSocket, 100% compatible con Node 18/20/22+ y Vercel).
 * - Nunca confía en un user_id enviado en el body de la petición.
 * - Si allowUnconfigured=true y Supabase no está configurado en el servidor (ni URL ni anon key),
 *   permite operar en modo local/monousuario protegido por Same-Origin y rate limit por IP.
 *   Si solo falta una de las dos variables (configuración parcial), falla cerrado con HTTP 500.
 */
export async function requireAuthenticatedUser(req, { allowUnconfigured = false } = {}) {
  const {
    supabaseUrl,
    supabaseAnonKey,
    isConfigured,
    isPartiallyConfigured,
  } = getSupabaseAuthConfig();

  if (isPartiallyConfigured) {
    return {
      ok: false,
      status: 500,
      error: 'Configuración incompleta del servicio de autenticación en el servidor (revise SUPABASE_URL y SUPABASE_ANON_KEY).',
    };
  }

  if (!isConfigured) {
    if (allowUnconfigured) {
      if (process.env.VERCEL === '1' && !warnedUnconfiguredOnVercel) {
        warnedUnconfiguredOnVercel = true;
        console.warn('Advertencia: Supabase Auth no está configurado en Vercel; endpoint operando en modo local_unconfigured.');
      }
      return {
        ok: true,
        user: null,
        token: '',
        supabaseUrl: '',
        supabaseAnonKey: '',
        authMode: 'local_unconfigured',
      };
    }
    return {
      ok: false,
      status: 500,
      error: 'El servicio de autenticación en la nube no está configurado en el servidor.',
    };
  }

  const authHeader = req.headers?.['authorization'] || req.headers?.['Authorization'] || '';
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

  if (token.length > MAX_BEARER_TOKEN_LEN || !/^[\x21-\x7E]+$/.test(token)) {
    return {
      ok: false,
      status: 401,
      error: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
    };
  }

  const authEndpoint = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`;
  const abortCtrl = new AbortController();
  const timeoutId = setTimeout(() => abortCtrl.abort(), AUTH_VERIFY_TIMEOUT_MS);

  try {
    const authRes = await fetch(authEndpoint, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: abortCtrl.signal,
    });

    if (authRes.status === 401 || authRes.status === 403) {
      return {
        ok: false,
        status: 401,
        error: 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.',
      };
    }

    if (!authRes.ok) {
      console.error('Supabase Auth /auth/v1/user respondió HTTP:', authRes.status);
      return {
        ok: false,
        status: 502,
        error: 'No se pudo verificar la sesión con el servicio de autenticación. Intenta nuevamente en unos segundos.',
      };
    }

    const user = await authRes.json().catch(() => null);
    if (!user?.id) {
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
      authMode: 'supabase_jwt',
    };
  } catch (err) {
    console.error('Error validando JWT de Supabase en servidor:', err?.name || err?.message || err);
    return {
      ok: false,
      status: 502,
      error: 'No se pudo verificar la sesión con el servicio de autenticación. Intenta nuevamente.',
    };
  } finally {
    clearTimeout(timeoutId);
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

  const options = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };

  // En Node 20 sin WebSocket global, evitar que RealtimeClient lance excepción al instanciar createClient
  if (typeof globalThis.WebSocket === 'undefined') {
    options.realtime = { transport: DisabledServerWebSocket };
  }

  return createClient(supabaseUrl, serviceRoleKey, options);
}
