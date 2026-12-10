-- ============================================================================
-- NutriClínica — Migración Formal: Autenticación, RLS Estricto y Storage Seguro
-- Archivo: supabase/migrations/001_auth_rls_storage.sql
--
-- Cómo ejecutar:
--   1. Abre Supabase Dashboard > SQL Editor > New Query.
--   2. Pega TODO el contenido de este archivo y haz clic en "Run".
--   3. Es idempotente: puede ejecutarse sobre un proyecto nuevo o sobre un MVP
--      existente sin perder registros ni romper tablas previas.
-- ============================================================================

begin;

-- ============================================================================
-- 1. TABLA public.profiles + TRIGGER AUTOMÁTICO handle_new_user
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  license_number text not null default '',
  clinic_name text not null default '',
  specialty text not null default 'Nutrición Clínica',
  role text not null default 'nutritionist' check (role in ('nutritionist', 'admin')),
  plan_tier text not null default 'free' check (plan_tier in ('free', 'pro', 'clinic')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

-- Asegurar columnas si public.profiles ya existía parcialmente
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists license_number text not null default '';
alter table public.profiles add column if not exists clinic_name text not null default '';
alter table public.profiles add column if not exists specialty text not null default 'Nutrición Clínica';
alter table public.profiles add column if not exists role text not null default 'nutritionist';
alter table public.profiles add column if not exists plan_tier text not null default 'free';
alter table public.profiles add column if not exists created_at timestamptz not null default timezone('utc'::text, now());
alter table public.profiles add column if not exists updated_at timestamptz not null default timezone('utc'::text, now());

-- Trigger: impide que un usuario autenticado escale role, plan_tier o suplante email
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    new.role := old.role;
    new.plan_tier := old.plan_tier;
    new.email := old.email;
  end if;
  new.updated_at := timezone('utc'::text, now());
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute procedure public.protect_profile_privileged_fields();

-- Trigger automático: crea el perfil al registrarse en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      ''
    ),
    coalesce(new.email, '')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when coalesce(public.profiles.full_name, '') = '' then excluded.full_name
          else public.profiles.full_name
        end,
        updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill seguro para usuarios que ya existían en auth.users
insert into public.profiles (id, full_name, email)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''),
  coalesce(u.email, '')
from auth.users u
on conflict (id) do nothing;

-- ============================================================================
-- 2. TABLA public.patients (Aislamiento estricto por user_id + Soft Delete)
-- ============================================================================
create table if not exists public.patients (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  full_name text not null default '',
  record_number text not null default '',
  is_example boolean not null default false,
  data jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now()),
  deleted_at timestamptz default null,
  primary key (id, user_id)
);

-- Migración no destructiva si la tabla patients provenía del MVP sin user_id o con PK solo en (id)
do $$
declare
  v_first_user_id uuid;
  v_orphan_count integer;
  v_pk_name text;
  v_pk_def text;
  v_fk record;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'user_id'
  ) then
    -- Se agrega inicialmente nullable para NO perder registros de prueba existentes del MVP
    alter table public.patients add column user_id uuid references auth.users(id) on delete cascade;
  end if;

  alter table public.patients alter column user_id set default auth.uid();

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'full_name'
  ) then
    alter table public.patients add column full_name text not null default '';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'record_number'
  ) then
    alter table public.patients add column record_number text not null default '';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'is_example'
  ) then
    alter table public.patients add column is_example boolean not null default false;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'version'
  ) then
    alter table public.patients add column version integer not null default 1;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'created_at'
  ) then
    alter table public.patients add column created_at timestamptz not null default timezone('utc'::text, now());
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'updated_at'
  ) then
    alter table public.patients add column updated_at timestamptz not null default timezone('utc'::text, now());
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'deleted_at'
  ) then
    alter table public.patients add column deleted_at timestamptz default null;
  end if;

  -- Evitar path traversal en patients.id ante llamadas directas a PostgREST
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.patients'::regclass
      and conname = 'chk_patients_id_safe'
  ) then
    alter table public.patients
      add constraint chk_patients_id_safe
      check (
        length(btrim(id)) > 0
        and position('/' in id) = 0
        and position('\' in id) = 0
        and position('..' in id) = 0
      ) not valid;
  end if;

  -- Estrategia segura para preservar registros de prueba MVP sin user_id:
  -- Si existen filas huérfanas (user_id IS NULL) y ya existe al menos un usuario registrado,
  -- se asignan automáticamente al usuario más antiguo del proyecto (propietario inicial).
  -- Si aún no existe ningún usuario en auth.users, los registros permanecen intactos en BD
  -- (inaccesibles por RLS) hasta que crees tu cuenta y ejecutes el bloque opcional al final.
  select count(*) into v_orphan_count from public.patients where user_id is null;
  if v_orphan_count > 0 then
    select id into v_first_user_id from auth.users order by created_at asc limit 1;
    if v_first_user_id is not null then
      update public.patients
      set user_id = v_first_user_id
      where user_id is null;
    end if;
  end if;

  -- Aplicar NOT NULL y migrar PK heredada (id) -> PK compuesta (id, user_id) cuando no queden huérfanos
  if not exists (select 1 from public.patients where user_id is null) then
    alter table public.patients alter column user_id set not null;

    select conname, pg_get_constraintdef(oid)
      into v_pk_name, v_pk_def
    from pg_constraint
    where conrelid = 'public.patients'::regclass
      and contype = 'p'
    limit 1;

    if v_pk_name is not null and v_pk_def not like '%(id, user_id)%' then
      -- Eliminar FKs heredadas de una sola columna hacia patients(id) antes de reemplazar la PK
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

  -- Asegurar restricción única compuesta (id, user_id) incluso mientras existan filas MVP pendientes
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.patients'::regclass
      and contype in ('p', 'u')
      and pg_get_constraintdef(oid) like '%(id, user_id)%'
  ) then
    alter table public.patients add constraint patients_id_user_id_unique unique (id, user_id);
  end if;
end $$;

create index if not exists idx_patients_user_active
  on public.patients (user_id, updated_at desc)
  where deleted_at is null;

create index if not exists idx_patients_user_name
  on public.patients (user_id, full_name)
  where deleted_at is null;

-- ============================================================================
-- 3. TABLA HIJA: public.patient_consultations (Historial / Snapshots clínicos)
-- ============================================================================
create table if not exists public.patient_consultations (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  consultation_date date not null default current_date,
  weight_kg numeric(6,2),
  imc numeric(5,2),
  vct_kcal numeric(7,1),
  nrs2002_score smallint,
  glim_stage smallint,
  snapshot jsonb not null,
  created_at timestamptz not null default timezone('utc'::text, now()),
  foreign key (patient_id, user_id) references public.patients(id, user_id) on delete cascade
);

-- Migración segura si patient_consultations ya existía sin user_id o sin FK compuesta
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patient_consultations' and column_name = 'user_id'
  ) then
    alter table public.patient_consultations add column user_id uuid references auth.users(id) on delete cascade;
  end if;

  update public.patient_consultations pc
  set user_id = p.user_id
  from public.patients p
  where pc.patient_id = p.id and pc.user_id is null and p.user_id is not null;

  alter table public.patient_consultations alter column user_id set default auth.uid();

  if not exists (select 1 from public.patient_consultations where user_id is null) then
    alter table public.patient_consultations alter column user_id set not null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.patient_consultations'::regclass
      and contype = 'f'
      and confrelid = 'public.patients'::regclass
      and pg_get_constraintdef(oid) like '%(patient_id, user_id)%'
  ) then
    alter table public.patient_consultations
      add constraint patient_consultations_patient_user_fkey
      foreign key (patient_id, user_id) references public.patients(id, user_id) on delete cascade;
  end if;
end $$;

create index if not exists idx_consultations_patient
  on public.patient_consultations (user_id, patient_id, consultation_date desc);

-- ============================================================================
-- 4. TABLA HIJA: public.patient_files (Metadatos de archivos clínicos privados)
-- ============================================================================
create table if not exists public.patient_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  patient_id text not null,
  file_name text not null,
  file_path text not null unique,
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 10485760), -- máx 10 MB
  created_at timestamptz not null default timezone('utc'::text, now()),
  foreign key (patient_id, user_id) references public.patients(id, user_id) on delete cascade,
  -- Garantiza prefijo exacto "{user_id}/{patient_id}/{archivo}" sin comodines LIKE ni traversal ".."
  constraint chk_patient_files_path_prefix
    check (
      starts_with(file_path, user_id::text || '/' || patient_id || '/')
      and position('..' in file_path) = 0
      and array_length(string_to_array(file_path, '/'), 1) = 3
    )
);

-- Actualizar constraint si public.patient_files ya existía con la regla LIKE anterior
do $$
begin
  alter table public.patient_files drop constraint if exists chk_patient_files_path_prefix;
  alter table public.patient_files
    add constraint chk_patient_files_path_prefix
    check (
      starts_with(file_path, user_id::text || '/' || patient_id || '/')
      and position('..' in file_path) = 0
      and array_length(string_to_array(file_path, '/'), 1) = 3
    );
end $$;

create index if not exists idx_patient_files_owner_patient
  on public.patient_files (user_id, patient_id, created_at desc);

-- ============================================================================
-- 5. TABLA public.uso_ia_mensual + RPCs ATÓMICAS (Cuota IA por nutricionista)
-- ============================================================================
create table if not exists public.uso_ia_mensual (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  periodo text not null, -- Formato 'YYYY-MM'
  usos_actuales integer not null default 0,
  limite_mensual integer not null default 20,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint unique_user_periodo unique (user_id, periodo)
);

create or replace function public.verificar_y_consumir_uso_ia(
  p_user_id uuid,
  p_periodo text,
  p_limite_defecto integer default 20
)
returns table (
  permitido boolean,
  usos_actuales integer,
  limite_mensual integer,
  usos_restantes integer,
  mensaje text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_registro public.uso_ia_mensual%rowtype;
begin
  v_user_id := coalesce(auth.uid(), p_user_id);

  if v_user_id is null then
    return query select false, 0, p_limite_defecto, 0, 'Usuario no autenticado.'::text;
    return;
  end if;

  insert into public.uso_ia_mensual (user_id, periodo, usos_actuales, limite_mensual, updated_at)
  values (v_user_id, p_periodo, 0, p_limite_defecto, now())
  on conflict (user_id, periodo) do nothing;

  select * into v_registro
  from public.uso_ia_mensual
  where user_id = v_user_id and periodo = p_periodo
  for update;

  if v_registro.usos_actuales >= v_registro.limite_mensual then
    return query select
      false,
      v_registro.usos_actuales,
      v_registro.limite_mensual,
      0,
      'Has alcanzado tu límite mensual de personalizaciones con IA.'::text;
    return;
  end if;

  update public.uso_ia_mensual
  set usos_actuales = usos_actuales + 1,
      updated_at = now()
  where user_id = v_user_id and periodo = p_periodo
  returning * into v_registro;

  return query select
    true,
    v_registro.usos_actuales,
    v_registro.limite_mensual,
    (v_registro.limite_mensual - v_registro.usos_actuales),
    'Uso registrado exitosamente.'::text;
end;
$$;

create or replace function public.revertir_consumo_uso_ia(
  p_user_id uuid,
  p_periodo text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  v_user_id := coalesce(auth.uid(), p_user_id);
  if v_user_id is not null then
    update public.uso_ia_mensual
    set usos_actuales = greatest(0, usos_actuales - 1),
        updated_at = now()
    where user_id = v_user_id and periodo = p_periodo;
  end if;
end;
$$;

revoke all on function public.verificar_y_consumir_uso_ia(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.verificar_y_consumir_uso_ia(uuid, text, integer) to service_role;

revoke all on function public.revertir_consumo_uso_ia(uuid, text) from public, anon, authenticated;
grant execute on function public.revertir_consumo_uso_ia(uuid, text) to service_role;

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) ESTRICTO EN TODAS LAS TABLAS DE public
--    Primero elimina CUALQUIER política previa (incluyendo USING (true) / anon)
-- ============================================================================
do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'patients', 'patient_consultations', 'patient_files', 'uso_ia_mensual')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- Revocar todos los permisos heredados (incluyendo PUBLIC, anon y TRUNCATE/REFERENCES/TRIGGER)
-- y otorgar únicamente permisos mínimos explícitos a authenticated (controlado por RLS) y service_role
grant usage on schema public to authenticated, service_role;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.patients from public, anon, authenticated;
revoke all on table public.patient_consultations from public, anon, authenticated;
revoke all on table public.patient_files from public, anon, authenticated;
revoke all on table public.uso_ia_mensual from public, anon, authenticated;

grant select, insert, update, delete on table public.profiles to authenticated, service_role;
grant select, insert, update, delete on table public.patients to authenticated, service_role;
grant select, insert, update, delete on table public.patient_consultations to authenticated, service_role;
grant select, insert, update, delete on table public.patient_files to authenticated, service_role;
-- Defensa en profundidad: los usuarios autenticados solo leen su cuota IA (sin TRUNCATE ni escritura)
grant select on table public.uso_ia_mensual to authenticated;
grant select, insert, update, delete on table public.uso_ia_mensual to service_role;

revoke all on all sequences in schema public from public, anon;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Activar RLS en TODAS las tablas
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.patient_consultations enable row level security;
alter table public.patient_files enable row level security;
alter table public.uso_ia_mensual enable row level security;

-- 6.1 Políticas RLS: public.profiles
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

-- 6.2 Políticas RLS: public.patients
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

-- 6.3 Políticas RLS: public.patient_consultations (verifica auth.uid() = user_id y propiedad del paciente)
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

-- 6.4 Políticas RLS: public.patient_files (verifica auth.uid() = user_id y propiedad del paciente)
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

-- 6.5 Políticas RLS: public.uso_ia_mensual (solo lectura del propio usuario; escritura solo via RPC/service_role)
create policy "uso_ia_select_own"
  on public.uso_ia_mensual
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 7. SUPABASE STORAGE: BUCKET PRIVADO 'patient-files' + RLS EN storage.objects
--    Convención de ruta: {user_id}/{patient_id}/{timestamp}_{nombre_limpio}
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'patient-files',
  'patient-files',
  false, -- SIEMPRE PRIVADO (solo accesible mediante createSignedUrl)
  10485760, -- 10 MB
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array[
        'application/pdf',
        'image/jpeg',
        'image/png',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ];

-- Limpiar CUALQUIER política previa (incluyendo permisivas del MVP) sobre storage.objects para este bucket
do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        coalesce(qual, '') ilike '%patient-files%'
        or coalesce(with_check, '') ilike '%patient-files%'
        or policyname ilike 'patient_files_storage_%'
      )
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

-- Leer / firmar URLs solo dentro de la carpeta {auth.uid()}/ del propio usuario
create policy "patient_files_storage_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Subir solo dentro de {auth.uid()}/{patient_id}/ y verificando que patient_id pertenezca a auth.uid()
create policy "patient_files_storage_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'patient-files'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 2
    and exists (
      select 1 from public.patients p
      where p.id = (storage.foldername(name))[2]
        and p.user_id = auth.uid()
        and p.deleted_at is null
    )
  );

-- Actualizar solo objetos propios en {auth.uid()}/{patient_id}/ perteneciente al mismo usuario activo
create policy "patient_files_storage_update_own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'patient-files'
    and (storage.foldername(name))[1] = auth.uid()::text
    and array_length(storage.foldername(name), 1) = 2
    and exists (
      select 1 from public.patients p
      where p.id = (storage.foldername(name))[2]
        and p.user_id = auth.uid()
        and p.deleted_at is null
    )
  );

-- Eliminar solo objetos propios en {auth.uid()}/
create policy "patient_files_storage_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'patient-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;

-- Recargar caché de esquema de PostgREST tras actualizar permisos y políticas RLS
notify pgrst, 'reload schema';

-- ============================================================================
-- BLOQUE OPCIONAL (solo si tenías registros MVP en public.patients ANTES de
-- crear tu primer usuario en auth.users):
-- Una vez te registres en /register, reemplaza 'tu-correo@clinica.com' y ejecuta:
--
--   update public.patients
--   set user_id = (select id from auth.users where email = 'tu-correo@clinica.com' limit 1)
--   where user_id is null;
--
--   update public.patient_consultations pc
--   set user_id = p.user_id
--   from public.patients p
--   where pc.patient_id = p.id and pc.user_id is null;
--
--   alter table public.patients alter column user_id set not null;
--   alter table public.patient_consultations alter column user_id set not null;
--   -- Y vuelve a ejecutar este script completo (es idempotente) para promover la PK a (id, user_id).
-- ============================================================================
