import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  requireAuthenticatedUser,
  createSupabaseAdminClient,
  getSupabaseAuthConfig,
  getClientIp,
} from '../api/_auth.js';

const ENV_KEYS = [
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VERCEL',
];

function saveEnv() {
  const saved = {};
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
  }
  return saved;
}

function restoreEnv(saved) {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = saved[k];
    }
  }
}

describe('api/_auth.js — Validación JWT y compatibilidad modo local / Node 20', () => {
  let savedEnv;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    savedEnv = saveEnv();
    for (const k of ENV_KEYS) {
      delete process.env[k];
    }
    // Evitar que getServerEnv lea .env.local durante pruebas aisladas de configuración
    process.env.VERCEL = '1';
  });

  afterEach(() => {
    restoreEnv(savedEnv);
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('permite operar en modo local no configurado solo cuando allowUnconfigured=true', async () => {
    const cfg = getSupabaseAuthConfig();
    expect(cfg.isConfigured).toBe(false);
    expect(cfg.isPartiallyConfigured).toBe(false);

    const allowed = await requireAuthenticatedUser({ headers: {} }, { allowUnconfigured: true });
    expect(allowed.ok).toBe(true);
    expect(allowed.user).toBeNull();
    expect(allowed.authMode).toBe('local_unconfigured');

    const blocked = await requireAuthenticatedUser({ headers: {} });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(500);
  });

  it('falla cerrado (500) cuando la configuración de Supabase es parcial aunque allowUnconfigured=true', async () => {
    process.env.VITE_SUPABASE_URL = 'https://demo.supabase.co';
    const res = await requireAuthenticatedUser({ headers: {} }, { allowUnconfigured: true });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(500);
  });

  it('exige Bearer JWT cuando Supabase está configurado y rechaza peticiones sin token con 401', async () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';

    const res = await requireAuthenticatedUser({ headers: {} }, { allowUnconfigured: true });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
  });

  it('rechaza con 401 inmediato tokens Bearer malformados sin consultar a GoTrue', async () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock;

    const resSpace = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer bad token with spaces' },
    });
    expect(resSpace.ok).toBe(false);
    expect(resSpace.status).toBe(401);

    const resCtrl = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer bad\ntoken' },
    });
    expect(resCtrl.ok).toBe(false);
    expect(resCtrl.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('valida JWT contra /auth/v1/user sin depender de WebSocket (compatible con Node 20)', async () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co/';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'user-uuid-1', email: 'nutri@clinica.sv' }),
    });
    globalThis.fetch = fetchMock;

    const res = await requireAuthenticatedUser(
      { headers: { authorization: 'Bearer valid-jwt-token' } },
      { allowUnconfigured: true }
    );

    expect(res.ok).toBe(true);
    expect(res.user.id).toBe('user-uuid-1');
    expect(res.authMode).toBe('supabase_jwt');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledOpts] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('https://demo.supabase.co/auth/v1/user');
    expect(calledOpts.headers.apikey).toBe('anon-key-123');
    expect(calledOpts.headers.Authorization).toBe('Bearer valid-jwt-token');
  });

  it('devuelve 401 si Supabase Auth rechaza el token con 401 o 403', async () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'JWT expired' }),
    });
    const res401 = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer expired-jwt' },
    });
    expect(res401.ok).toBe(false);
    expect(res401.status).toBe(401);

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Forbidden' }),
    });
    const res403 = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer revoked-jwt' },
    });
    expect(res403.ok).toBe(false);
    expect(res403.status).toBe(401);
  });

  it('devuelve 502 (no falso 401) cuando Supabase Auth sufre fallo 5xx, AbortError o error de red', async () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key-123';

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ message: 'Service Unavailable' }),
    });
    const res503 = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer some-jwt' },
    });
    expect(res503.ok).toBe(false);
    expect(res503.status).toBe(502);

    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);
    const resAbort = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer some-jwt' },
    });
    expect(resAbort.ok).toBe(false);
    expect(resAbort.status).toBe(502);

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('fetch failed'));
    const resNet = await requireAuthenticatedUser({
      headers: { authorization: 'Bearer some-jwt' },
    });
    expect(resNet.ok).toBe(false);
    expect(resNet.status).toBe(502);
  });

  it('createSupabaseAdminClient no lanza excepción incluso cuando globalThis.WebSocket es undefined (Node 20)', () => {
    process.env.SUPABASE_URL = 'https://demo.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key-test';

    const originalWebSocket = globalThis.WebSocket;
    try {
      globalThis.WebSocket = undefined;
      const client = createSupabaseAdminClient();
      expect(client).not.toBeNull();
      expect(typeof client.rpc).toBe('function');
    } finally {
      globalThis.WebSocket = originalWebSocket;
    }
  });

  it('getClientIp prioriza x-vercel-forwarded-for sobre x-forwarded-for', () => {
    expect(
      getClientIp({
        headers: {
          'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1',
          'x-forwarded-for': '198.51.100.5',
        },
      })
    ).toBe('203.0.113.10');
  });
});

describe('src/lib/supabase.js — getValidAuthSession (renovación, deduplicación y AuthRetryableFetchError)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key-123');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('renueva proactivamente tokens próximos a vencer (<60s) y deduplica llamadas concurrentes', async () => {
    const soonExpiresAt = Math.floor(Date.now() / 1000) + 20;
    const freshExpiresAt = Math.floor(Date.now() / 1000) + 3600;

    const refreshSession = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                data: { session: { access_token: 'dedup-fresh-token', expires_at: freshExpiresAt } },
                error: null,
              }),
            20
          )
        )
    );

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { access_token: 'expiring-token', expires_at: soonExpiresAt } },
            error: null,
          }),
          refreshSession,
        },
      }),
    }));

    const { getValidAuthSession } = await import('../src/lib/supabase.js');
    const [r1, r2] = await Promise.all([getValidAuthSession(), getValidAuthSession()]);

    expect(r1.accessToken).toBe('dedup-fresh-token');
    expect(r2.accessToken).toBe('dedup-fresh-token');
    expect(r1.refreshed).toBe(true);
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it('clasifica AuthRetryableFetchError (status 503) como networkError y NO como sesión expirada', async () => {
    const expiredAt = Math.floor(Date.now() / 1000) - 30;
    const retryableErr = new Error('{}');
    retryableErr.name = 'AuthRetryableFetchError';
    retryableErr.status = 503;

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: { session: { access_token: 'old-token', expires_at: expiredAt } },
            error: null,
          }),
          refreshSession: vi.fn().mockResolvedValue({
            data: { session: null },
            error: retryableErr,
          }),
        },
      }),
    }));

    const { getValidAuthSession } = await import('../src/lib/supabase.js');
    const res = await getValidAuthSession();

    expect(res.networkError).toBe(true);
    expect(res.expired).toBe(false);
    expect(res.accessToken).toBeNull();
  });
});

describe('documentScanner.js — Manejo de sesión local, renovación y reintento 401', () => {
  const originalFetch = globalThis.fetch;
  const originalFileReader = globalThis.FileReader;

  beforeEach(() => {
    vi.resetModules();

    // FileReader mínimo para procesar PDF en entorno Node/Vitest
    globalThis.FileReader = class MockFileReader {
      readAsDataURL() {
        setTimeout(() => {
          this.result = 'data:application/pdf;base64,JVBERi0xLjQK';
          if (typeof this.onload === 'function') this.onload();
        }, 0);
      }
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.FileReader = originalFileReader;
    vi.restoreAllMocks();
  });

  function createFakePdfFile() {
    return {
      name: 'laboratorio.pdf',
      type: 'application/pdf',
      size: 1024,
    };
  }

  it('permite escanear sin sesión cuando Supabase no está configurado (modo local)', async () => {
    vi.doMock('../src/lib/supabase.js', () => ({
      getValidAuthSession: vi.fn().mockResolvedValue({
        configured: false,
        session: null,
        accessToken: null,
        refreshed: false,
        expired: false,
        networkError: false,
        error: '',
      }),
    }));

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        tipo: 'laboratorios',
        documentoValido: true,
        detectados: 1,
        valores: { glucosa: { valor: 95, unidad: 'mg/dL' } },
      }),
    });
    globalThis.fetch = fetchMock;

    const { scanClinicalDocument } = await import('../src/utils/documentScanner.js');
    const result = await scanClinicalDocument({
      file: createFakePdfFile(),
      tipo: 'laboratorios',
    });

    expect(result.documentoValido).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('renueva automáticamente el token y reintenta 1 vez si el servidor responde HTTP 401', async () => {
    const getValidAuthSession = vi
      .fn()
      .mockResolvedValueOnce({
        configured: true,
        session: { access_token: 'stale-token' },
        accessToken: 'stale-token',
        refreshed: false,
        expired: false,
        networkError: false,
        error: '',
      })
      .mockResolvedValueOnce({
        configured: true,
        session: { access_token: 'fresh-token' },
        accessToken: 'fresh-token',
        refreshed: true,
        expired: false,
        networkError: false,
        error: '',
      });

    vi.doMock('../src/lib/supabase.js', () => ({ getValidAuthSession }));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Tu sesión ha expirado o no es válida.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          tipo: 'laboratorios',
          documentoValido: true,
          detectados: 1,
          valores: { creatinina: { valor: 1.1, unidad: 'mg/dL' } },
        }),
      });
    globalThis.fetch = fetchMock;

    const { scanClinicalDocument } = await import('../src/utils/documentScanner.js');
    const result = await scanClinicalDocument({
      file: createFakePdfFile(),
      tipo: 'laboratorios',
    });

    expect(result.documentoValido).toBe(true);
    expect(getValidAuthSession).toHaveBeenCalledTimes(2);
    expect(getValidAuthSession).toHaveBeenNthCalledWith(2, { forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer stale-token');
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh-token');
  });

  it('reporta error de sesión expirada cuando Supabase está configurado y la renovación falla', async () => {
    const getValidAuthSession = vi.fn().mockResolvedValue({
      configured: true,
      session: null,
      accessToken: null,
      refreshed: false,
      expired: true,
      networkError: false,
      error: 'Tu sesión ha expirado. Inicia sesión nuevamente.',
    });

    vi.doMock('../src/lib/supabase.js', () => ({ getValidAuthSession }));
    globalThis.fetch = vi.fn();

    const { scanClinicalDocument } = await import('../src/utils/documentScanner.js');
    await expect(
      scanClinicalDocument({ file: createFakePdfFile(), tipo: 'laboratorios' })
    ).rejects.toThrow(/sesión ha expirado/i);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
