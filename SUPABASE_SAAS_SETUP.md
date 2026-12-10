# Guía de Despliegue SaaS Multiusuario (Supabase + Google OAuth + Vercel)

Esta guía te permite activar las cuentas multiusuario, el inicio de sesión con **Correo (con confirmación)** y **Google OAuth**, el aislamiento estricto de pacientes por nutricionista (RLS) y la sincronización automática en la nube.

---

## Paso 1: Crear el proyecto en Supabase (Gratis)

1. Ingresa a [https://supabase.com](https://supabase.com) e inicia sesión (puedes usar GitHub o Google).
2. Haz clic en **New Project**.
3. Asigna nombre (`nutriclinica`), contraseña segura de PostgreSQL y selecciona una región cercana (ej. `US East` o `South America`).
4. Espera ~1–2 minutos a que el proyecto quede activo.

---

## Paso 2: Ejecutar la migración SQL y políticas RLS

1. En tu panel de Supabase, ve al menú izquierdo **SQL Editor → New Query**.
2. Abre el archivo **`supabase/migrations/001_auth_rls_storage.sql`** *(migración completa recomendada: incluye `patient_files` y el bucket privado `patient-files` en Storage)* y copia **todo** su contenido.
3. Pégalo en el editor SQL de Supabase y presiona **Run**.
4. Verifica que responda `Success. No rows returned`.
   - Esto crea las tablas `profiles`, `patients`, `patient_consultations`, `patient_files` y `uso_ia_mensual`, con permisos mínimos `GRANT` explícitos para `authenticated`, bloqueo total a `PUBLIC`/`anon`, **Row Level Security (RLS)** habilitado en todas y triggers automáticos.
   - Si ya tenías un proyecto previo creado y aparece `permission denied for table patients` (`42501`), ejecuta el parche idempotente **`supabase/migrations/002_fix_table_grants_and_rls.sql`** en el **SQL Editor**.

---

## Paso 3: Configurar Confirmación por Correo y URLs de Redirección

1. Ve a **Authentication → URL Configuration**:
   - **Site URL:** coloca la URL de producción de tu app en Vercel (ej. `https://tu-app.vercel.app`).
   - **Redirect URLs:** agrega:
     - `https://tu-app.vercel.app`
     - `https://tu-app.vercel.app/**`
     - `http://localhost:5173` (para pruebas locales)
2. Ve a **Authentication → Providers → Email**:
   - Asegúrate de que **Enable Email provider** y **Confirm email** estén **ACTIVADOS**.

---

## Paso 4: Activar Autenticación con Google (Google OAuth)

1. Ve a [Google Cloud Console](https://console.cloud.google.com/) → crea o selecciona un proyecto.
2. Ve a **APIs & Services → OAuth consent screen**:
   - Tipo: **External** → completa nombre de app (`NutriClínica`) y tu correo de soporte → Guarda.
3. Ve a **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Tipo de aplicación: **Web application**.
   - **Authorized JavaScript origins:**
     - `https://tu-app.vercel.app`
     - `http://localhost:5173`
   - **Authorized redirect URIs:**
     - Copia la **Callback URL** que te muestra Supabase en **Authentication → Providers → Google** (formato: `https://<TU-PROJECT-REF>.supabase.co/auth/v1/callback`).
4. Copia el **Client ID** y el **Client Secret** generados por Google.
5. En Supabase → **Authentication → Providers → Google**:
   - Activa **Enable Sign in with Google**.
   - Pega el **Client ID** y el **Client Secret** y guarda.

---

## Paso 5: Configurar Variables de Entorno en Vercel

1. En Supabase, ve a **Project Settings → API** y obtén:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon public key**
   - **service_role secret key** *(PRIVADA — solo para servidor)*
2. En **Vercel → tu proyecto → Settings → Environment Variables**, agrega exactamente estas **4 variables**:

| Variable | Alcance | Dónde se usa |
|---|---|---|
| `VITE_SUPABASE_URL` | Frontend + Servidor | URL pública del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Frontend + Servidor | Clave pública `anon` (protegida por RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Solo Servidor** | `api/personalizar-menu.js` (cuota IA atómica) |
| `GEMINI_API_KEY` | **Solo Servidor** | `api/personalizar-menu.js` (Google Gemini) |

> **Importante:** Nunca agregues prefijo `VITE_` a `SUPABASE_SERVICE_ROLE_KEY` ni a `GEMINI_API_KEY`.

3. En Vercel, haz clic en **Deployments → Redeploy** para que la aplicación tome las nuevas variables.

---

## Paso 6: Verificación Multi-Cuenta (Prueba de Aislamiento)

1. Abre la app en Vercel, registra **Cuenta A** (correo + confirmación o Google) y crea el paciente `"Prueba A"`.
2. Cierra sesión desde **Mi cuenta → Cerrar sesión**.
3. Inicia sesión con **Cuenta B** (en el mismo navegador o en incógnito):
   - **Resultado esperado:** Cuenta B NO ve `"Prueba A"`, inicia limpia y sus propios pacientes se sincronizan de forma privada.
4. Vuelve a iniciar sesión en **Cuenta A** desde tu celular o PC: `"Prueba A"` aparece sincronizado automáticamente.
