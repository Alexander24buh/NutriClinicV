-- ============================================================================
-- NutriClínica SaaS Multiusuario — Migración Inicial (001_saas_multitenant.sql)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New Query > Run
-- ============================================================================

-- 1. PERFILES PROFESIONALES DE NUTRICIONISTAS (1:1 con auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  license_number text not null default '',
  clinic_name text not null default '',
  specialty text not null default 'Nutrición Clínica',
  role text not null default 'nutritionist' check (role in ('nutritionist', 'admin')),
  plan_tier text not null default 'free' check (plan_tier in ('free', 'pro', 'clinic')),
  created_at timestamptz not null default timezone('utc'::text, now()),
  updated_at timestamptz not null default timezone('utc'::text, now())
);

alter table public.profiles enable row level security;

drop policy if exists "Usuario ve su propio perfil" on public.profiles;
create policy "Usuario ve su propio perfil"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Usuario inserta su propio perfil" on public.profiles;
create policy "Usuario inserta su propio perfil"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id and role = 'nutritionist' and plan_tier = 'free');

drop policy if exists "Usuario actualiza su propio perfil" on public.profiles;
create policy "Usuario actualiza su propio perfil"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Trigger de protección: impide que un usuario escale su propio role, plan_tier o email desde el cliente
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

-- Trigger automático: crea el perfil al registrarse por correo o Google OAuth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      ''
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill idempotente para usuarios que ya existieran en auth.users antes de esta migración
insert into public.profiles (id, email, full_name)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')
from auth.users u
on conflict (id) do nothing;

-- ============================================================================
-- 2. EXPEDIENTES DE PACIENTES (Aislamiento estricto por user_id + Soft Delete)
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

-- Migración segura si la tabla ya existía con esquema previo
do $$
declare
  v_pk_name text;
  v_pk_def text;
  v_fk record;
begin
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
    where table_schema = 'public' and table_name = 'patients' and column_name = 'user_id'
  ) then
    alter table public.patients add column user_id uuid default auth.uid() references auth.users(id) on delete cascade;
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'patients' and column_name = 'deleted_at'
  ) then
    alter table public.patients add column deleted_at timestamptz default null;
  end if;
  -- Promover PK heredada (id) -> PK compuesta (id, user_id) cuando no queden filas sin propietario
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
  -- Asegurar restricción única compuesta (id, user_id) si la tabla provenía del esquema previo con PK solo en (id)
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

alter table public.patients enable row level security;

-- Limpieza de políticas anteriores
drop policy if exists "Acceso público pacientes" on public.patients;
drop policy if exists "Nutricionista solo gestiona sus pacientes" on public.patients;
drop policy if exists "Nutricionista gestiona sus pacientes" on public.patients;
drop policy if exists "patients_select_own" on public.patients;
drop policy if exists "patients_insert_own" on public.patients;
drop policy if exists "patients_update_own" on public.patients;
drop policy if exists "patients_delete_own" on public.patients;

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

-- ============================================================================
-- 3. HISTORIAL DE CONSULTAS / SNAPSHOTS CLÍNICOS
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

create index if not exists idx_consultations_patient
  on public.patient_consultations (user_id, patient_id, consultation_date desc);

alter table public.patient_consultations enable row level security;

drop policy if exists "consultations_own_all" on public.patient_consultations;
create policy "consultations_own_all"
  on public.patient_consultations
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 4. CONTROL DE USO MENSUAL DE IA (Cuota por nutricionista + RPCs atómicas)
-- ============================================================================
create table if not exists public.uso_ia_mensual (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  periodo text not null, -- Formato 'YYYY-MM', ej: '2026-12'
  usos_actuales integer not null default 0,
  limite_mensual integer not null default 20,
  updated_at timestamptz not null default timezone('utc'::text, now()),
  constraint unique_user_periodo unique (user_id, periodo)
);

alter table public.uso_ia_mensual enable row level security;

drop policy if exists "Usuario autenticado solo puede ver sus propios usos de IA" on public.uso_ia_mensual;
drop policy if exists "Usuario autenticado solo puede ver sus usos" on public.uso_ia_mensual;
create policy "Usuario autenticado solo puede ver sus propios usos de IA"
  on public.uso_ia_mensual
  for select
  to authenticated
  using (auth.uid() = user_id);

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

-- Blindaje de permisos mínimos de esquema, tablas y secuencias (sin PUBLIC/anon ni TRUNCATE)
grant usage on schema public to authenticated, service_role;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.patients from public, anon, authenticated;
revoke all on table public.patient_consultations from public, anon, authenticated;
revoke all on table public.uso_ia_mensual from public, anon, authenticated;

grant select, insert, update, delete on table public.profiles to authenticated, service_role;
grant select, insert, update, delete on table public.patients to authenticated, service_role;
grant select, insert, update, delete on table public.patient_consultations to authenticated, service_role;

grant select on table public.uso_ia_mensual to authenticated;
grant select, insert, update, delete on table public.uso_ia_mensual to service_role;

revoke all on all sequences in schema public from public, anon;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Blindaje de permisos RPC: solo el servidor (service_role) puede consumir o revertir cuotas de IA
revoke all on function public.verificar_y_consumir_uso_ia(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.verificar_y_consumir_uso_ia(uuid, text, integer) to service_role;

revoke all on function public.revertir_consumo_uso_ia(uuid, text) from public, anon, authenticated;
grant execute on function public.revertir_consumo_uso_ia(uuid, text) to service_role;

notify pgrst, 'reload schema';
