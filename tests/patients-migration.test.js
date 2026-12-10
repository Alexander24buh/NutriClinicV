import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('src/lib/supabase.js — Migración y sincronización segura de pacientes', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://demo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key-123');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reintenta 1 vez renovando JWT si PostgREST devuelve 42501 permission denied for table patients', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'permission denied for table patients' },
      })
      .mockResolvedValueOnce({
        data: null,
        error: null,
      });

    const refreshSession = vi.fn().mockResolvedValue({
      data: {
        session: {
          access_token: 'fresh-jwt',
          expires_at: validExp,
          user: { id: 'uid-nutri-1', email: 'nutri@clinica.sv' },
        },
      },
      error: null,
    });

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'initial-jwt',
                expires_at: validExp,
                user: { id: 'uid-nutri-1', email: 'nutri@clinica.sv' },
              },
            },
            error: null,
          }),
          refreshSession,
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(
      [{ id: 'p-1', gen: { nombre: 'Ana López', expediente: 'EXP-01' } }],
      'uid-nutri-1'
    );

    expect(res.success).toBe(true);
    expect(res.count).toBe(1);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledTimes(2);
  });

  it('devuelve mensaje clínico claro y detalle técnico separado ante 42501 persistente', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied for table patients' },
    });

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-1',
                expires_at: validExp,
                user: { id: 'uid-nutri-1' },
              },
            },
            error: null,
          }),
          refreshSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-2',
                expires_at: validExp,
                user: { id: 'uid-nutri-1' },
              },
            },
            error: null,
          }),
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(
      [{ id: 'p-1', gen: { nombre: 'Ana López' } }],
      'uid-nutri-1'
    );

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/datos locales siguen intactos/i);
    expect(res.error).not.toMatch(/rol authenticated|supabase\/migrations/i);
    expect(res.technicalError).toMatch(/42501/);
    expect(res.technicalError).toMatch(/002_fix_table_grants_and_rls\.sql/);
  });

  it('reporta unauthenticated=true y NO enmascara como 42501 si el refresh falla por sesión expirada', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied for table patients' },
    });

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'revoked-jwt',
                expires_at: validExp,
                user: { id: 'uid-nutri-1' },
              },
            },
            error: null,
          }),
          refreshSession: vi.fn().mockResolvedValue({
            data: { session: null },
            error: { code: 'session_expired', message: 'Invalid Refresh Token: Refresh Token Not Found' },
          }),
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(
      [{ id: 'p-1', gen: { nombre: 'Ana López' } }],
      'uid-nutri-1'
    );

    expect(res.success).toBe(false);
    expect(res.unauthenticated).toBe(true);
    expect(res.error).toMatch(/sesión ha expirado/i);
    expect(res.technicalError || '').not.toMatch(/002_fix_table_grants_and_rls\.sql/);
  });

  it('preserva pacientes sin id, evita pérdida por colisión tras sanitizar y deduplica solo rawId exactos', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi.fn().mockResolvedValue({ data: null, error: null });

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-ok',
                expires_at: validExp,
                user: { id: 'uid-nutri-1' },
              },
            },
            error: null,
          }),
          refreshSession: vi.fn(),
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(
      [
        { id: 'dup-1', gen: { nombre: 'Versión Antigua' } },
        { id: 'dup-1', gen: { nombre: 'Versión Nueva' } },
        { id: 'a/b', gen: { nombre: 'Paciente Barra' } },
        { id: 'a_b', gen: { nombre: 'Paciente Guion Bajo' } },
        { id: '', gen: { nombre: 'Paciente Sin ID' } },
        { id: '../..', gen: { nombre: 'Paciente Traversal' } },
      ],
      'uid-nutri-1'
    );

    expect(res.success).toBe(true);
    // 6 entradas con 1 duplicado exacto ('dup-1') => 5 registros únicos preservados sin pérdida
    expect(res.count).toBe(5);
    expect(upsertMock).toHaveBeenCalledTimes(1);
    const [records, options] = upsertMock.mock.calls[0];
    expect(options).toEqual({ onConflict: 'id,user_id' });
    expect(records).toHaveLength(5);

    const names = records.map(r => r.full_name);
    expect(names).toContain('Versión Nueva');
    expect(names).not.toContain('Versión Antigua');
    expect(names).toContain('Paciente Barra');
    expect(names).toContain('Paciente Guion Bajo');
    expect(names).toContain('Paciente Sin ID');
    expect(names).toContain('Paciente Traversal');

    const ids = records.map(r => r.id);
    expect(new Set(ids).size).toBe(5);
    for (const id of ids) {
      expect(id.length).toBeGreaterThan(0);
      expect(id).not.toContain('/');
      expect(id).not.toContain('\\');
      expect(id).not.toContain('..');
    }
  });

  it('divide migraciones grandes en lotes de máximo 50 pacientes', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi.fn().mockResolvedValue({ data: null, error: null });

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-ok',
                expires_at: validExp,
                user: { id: 'uid-nutri-1' },
              },
            },
            error: null,
          }),
          refreshSession: vi.fn(),
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const batch = Array.from({ length: 65 }, (_, i) => ({
      id: `pac-${i + 1}`,
      gen: { nombre: `Paciente ${i + 1}` },
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(batch, 'uid-nutri-1');

    expect(res.success).toBe(true);
    expect(res.count).toBe(65);
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(upsertMock.mock.calls[0][0]).toHaveLength(50);
    expect(upsertMock.mock.calls[1][0]).toHaveLength(15);
  });

  it('cancela la migración si detecta cambio de cuenta entre sesiones', async () => {
    const validExp = Math.floor(Date.now() / 1000) + 3600;
    const upsertMock = vi.fn();

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          getSession: vi.fn().mockResolvedValue({
            data: {
              session: {
                access_token: 'jwt-other',
                expires_at: validExp,
                user: { id: 'uid-other-account' },
              },
            },
            error: null,
          }),
          refreshSession: vi.fn(),
        },
        from: () => ({
          upsert: upsertMock,
        }),
      }),
    }));

    const { syncAllPatientsToCloud } = await import('../src/lib/supabase.js');
    const res = await syncAllPatientsToCloud(
      [{ id: 'p-1', gen: { nombre: 'Paciente Privado' } }],
      'uid-original-account'
    );

    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Cambio de cuenta detectado/i);
    expect(upsertMock).not.toHaveBeenCalled();
  });
});

describe('Migraciones SQL Supabase — Privilegios mínimos, bloqueo PUBLIC/anon y RLS estricto', () => {
  const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const files = [
    '001_saas_multitenant.sql',
    '001_auth_rls_storage.sql',
    '002_fix_table_grants_and_rls.sql',
  ];

  for (const file of files) {
    it(`${file} aplica privilegios mínimos (sin PUBLIC/anon ni TRUNCATE en uso_ia_mensual) y mantiene RLS`, () => {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8').toLowerCase();
      expect(sql).toMatch(/grant usage on schema public to authenticated, service_role/);
      expect(sql).toMatch(/revoke all on table public\.patients from public, anon, authenticated/);
      expect(sql).toMatch(/grant select, insert, update, delete on table public\.patients to authenticated, service_role/);
      expect(sql).toMatch(/revoke all on table public\.uso_ia_mensual from public, anon, authenticated/);
      expect(sql).toMatch(/grant select on table public\.uso_ia_mensual to authenticated/);
      expect(sql).toMatch(/revoke all on all sequences in schema public from public, anon/);
      expect(sql).toMatch(/alter table public\.patients enable row level security/);
      expect(sql).toMatch(/notify pgrst, 'reload schema'/);
    });
  }

  it('002_fix_table_grants_and_rls.sql purga dinámicamente pg_policies, promueve PK compuesta y cubre las 5 tablas', () => {
    const sql = fs.readFileSync(path.join(migrationsDir, '002_fix_table_grants_and_rls.sql'), 'utf8').toLowerCase();
    expect(sql).toMatch(/from pg_policies/);
    expect(sql).toMatch(/add primary key \(id, user_id\)/);
    expect(sql).toMatch(/create policy "profiles_select_own"/);
    expect(sql).toMatch(/create policy "patients_insert_own"/);
    expect(sql).toMatch(/create policy "consultations_select_own"/);
    expect(sql).toMatch(/create policy "patient_files_insert_own"/);
    expect(sql).toMatch(/create policy "uso_ia_select_own"/);
  });
});
