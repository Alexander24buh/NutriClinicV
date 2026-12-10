-- ============================================================================
-- NutriClínica — Reparación integral de permisos (GRANT), PK y RLS estricto
-- Archivo: supabase/migrations/002_fix_table_grants_and_rls.sql
--
-- Soluciona el error PostgreSQL 42501:
--   "permission denied for table patients" (y tablas clínicas relacionadas)
-- al iniciar sesión y migrar/sincronizar expedientes locales a la nube.
--
-- Cómo ejecutar:
--   1. Abre Supabase Dashboard > SQL Editor > New Query.
--   2. Pega TODO el contenido de este archivo y haz clic en "Run".
--   3. Es 100% idempotente y seguro sobre proyectos nuevos o existentes.
-- ============================================================================

begin;

-- 1. Permiso de esquema public solo para roles autenticados y servidor
grant usage on schema public to authenticated, service_role;

-- 2. Purgar políticas RLS previas (incluyendo posibles políticas MVP permisivas USING (true)),
--    aplicar privilegios mínimos (sin TRUNCATE/PUBLIC/anon) y recrear políticas estrictas por cuenta.
do $$
declare
  pol record;
  v_pk_name text;
  v_pk_def text;
  v_fk record;
begin
  -- 2.1 Limpieza dinámica de TODAS las políticas previas en las 5 tablas clínicas
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'patients', 'patient_consultations', 'patient_files', 'uso_ia_mensual')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;

  -- 2.2 public.profiles
  if to_regclass('public.profiles') is not null then
    revoke all on table public.profiles from public, anon, authenticated;
    grant select, insert, update, delete on table public.profiles to authenticated, service_role;
    alter table public.profiles enable row level security;

    create policy "profiles_select_own"
      on public.profiles
      for select
      to authenticated
      using (auth.uid() = id);

    create policy "profiles_insert_own"
      on public.profiles
      for insert
      to authenticated
      with check (auth.uid() = id and role = 'nutritionist' and plan_tier = 'free');

    create policy "profiles_update_own"
      on public.profiles
      for update
      to authenticated
      using (auth.uid() = id)
      with check (auth.uid() = id);

    create policy "profiles_delete_own"
      on public.profiles
      for delete
      to authenticated
      using (auth.uid() = id);
  end if;

  -- 2.3 public.patients
  if to_regclass('public.patients') is not null then
    revoke all on table public.patients from public, anon, authenticated;
    grant select, insert, update, delete on table public.patients to authenticated, service_role;
    alter table public.patients enable row level security;

    -- Promover PK heredada (id) -> PK compuesta (id, user_id) cuando no existan filas sin propietario
    if not exists (select 1 from public.patients where user_id is null) then
      alter table public.patients alter column user_id set not null;

      select conname, pg_get_constraintdef(oid)
        into v_pk_name, v_pk_def
      from pg_constraint
      where conrelid = 'public.patients'::regclass
        and contype = 'p'
      limit 1;

      if v_pk_name is not null and v_pk_def not like '%(id, user_id)%' then
        for v_fk in
          select conrelid::regclass as tbl, conname
          from pg_constraint
          where confrelid = 'public.patients'::regclass
            and contype = 'f'
            and array_length(confkey, 1) = 1
        loop
          execute format('alter table %s drop constraint if exists %I', v_fk.tbl, v_fk.conname);
        end loop;

        execute format('alter table public.patients drop constraint %I', v_pk_name);
        alter table public.patients add primary key (id, user_id);
      end if;
    end if;

    -- Asegurar restricción única compuesta (id, user_id) requerida por upsert(..., { onConflict: 'id,user_id' })
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.patients'::regclass
        and contype in ('p', 'u')
        and pg_get_constraintdef(oid) like '%(id, user_id)%'
    ) then
      alter table public.patients add constraint patients_id_user_id_unique unique (id, user_id);
    end if;

    create policy "patients_select_own"
      on public.patients
      for select
      to authenticated
      using (auth.uid() = user_id);

    create policy "patients_insert_own"
      on public.patients
      for insert
      to authenticated
      with check (auth.uid() = user_id);

    create policy "patients_update_own"
      on public.patients
      for update
      to authenticated
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);

    create policy "patients_delete_own"
      on public.patients
      for delete
      to authenticated
      using (auth.uid() = user_id);
  end if;

  -- 2.4 public.patient_consultations
  if to_regclass('public.patient_consultations') is not null then
    revoke all on table public.patient_consultations from public, anon, authenticated;
    grant select, insert, update, delete on table public.patient_consultations to authenticated, service_role;
    alter table public.patient_consultations enable row level security;

    create policy "consultations_select_own"
      on public.patient_consultations
      for select
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_consultations.patient_id
            and p.user_id = auth.uid()
        )
      );

    create policy "consultations_insert_own"
      on public.patient_consultations
      for insert
      to authenticated
      with check (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_consultations.patient_id
            and p.user_id = auth.uid()
        )
      );

    create policy "consultations_update_own"
      on public.patient_consultations
      for update
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_consultations.patient_id
            and p.user_id = auth.uid()
        )
      )
      with check (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_consultations.patient_id
            and p.user_id = auth.uid()
        )
      );

    create policy "consultations_delete_own"
      on public.patient_consultations
      for delete
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_consultations.patient_id
            and p.user_id = auth.uid()
        )
      );
  end if;

  -- 2.5 public.patient_files
  if to_regclass('public.patient_files') is not null then
    revoke all on table public.patient_files from public, anon, authenticated;
    grant select, insert, update, delete on table public.patient_files to authenticated, service_role;
    alter table public.patient_files enable row level security;

    create policy "patient_files_select_own"
      on public.patient_files
      for select
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_files.patient_id
            and p.user_id = auth.uid()
        )
      );

    create policy "patient_files_insert_own"
      on public.patient_files
      for insert
      to authenticated
      with check (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_files.patient_id
            and p.user_id = auth.uid()
            and p.deleted_at is null
        )
      );

    create policy "patient_files_update_own"
      on public.patient_files
      for update
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_files.patient_id
            and p.user_id = auth.uid()
        )
      )
      with check (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_files.patient_id
            and p.user_id = auth.uid()
        )
      );

    create policy "patient_files_delete_own"
      on public.patient_files
      for delete
      to authenticated
      using (
        auth.uid() = user_id
        and exists (
          select 1 from public.patients p
          where p.id = patient_files.patient_id
            and p.user_id = auth.uid()
        )
      );
  end if;

  -- 2.6 public.uso_ia_mensual (solo SELECT para authenticated; sin TRUNCATE/INSERT/UPDATE/DELETE)
  if to_regclass('public.uso_ia_mensual') is not null then
    revoke all on table public.uso_ia_mensual from public, anon, authenticated;
    grant select on table public.uso_ia_mensual to authenticated;
    grant select, insert, update, delete on table public.uso_ia_mensual to service_role;
    alter table public.uso_ia_mensual enable row level security;

    create policy "uso_ia_select_own"
      on public.uso_ia_mensual
      for select
      to authenticated
      using (auth.uid() = user_id);
  end if;
end $$;

-- 3. Permisos mínimos sobre secuencias en public (revocar PUBLIC/anon primero)
revoke all on all sequences in schema public from public, anon;
grant usage, select on all sequences in schema public to authenticated, service_role;

commit;

-- 4. Recargar caché de esquema de PostgREST para aplicar permisos y políticas de inmediato
notify pgrst, 'reload schema';
