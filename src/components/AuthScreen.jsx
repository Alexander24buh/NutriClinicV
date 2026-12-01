import React, { useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, Moon, RefreshCw, ShieldCheck, Sun, User
} from 'lucide-react';
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  sendPasswordResetEmail,
  resendConfirmationEmail,
  updateUserPassword,
} from '../lib/supabase.js';

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.68-3.77H1.4v3.09A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.32a7.21 7.21 0 0 1 0-4.64V6.59H1.4a12 12 0 0 0 0 10.82l4-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l4 3.09A7.16 7.16 0 0 1 12 4.75z" />
    </svg>
  );
}

export default function AuthScreen({
  initialMode = 'login',
  isEnvConfigured = true,
  onContinueLocalMode = null,
  onPasswordUpdated = null,
  theme = 'light',
  toggleTheme = null,
}) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register' | 'forgot' | 'recovery' | 'confirm_pending'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const clearAlerts = () => {
    setError('');
    setInfo('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    const res = await signInWithEmail(email, password);
    setBusy(false);
    if (!res.success) {
      setError(res.error || 'No se pudo iniciar sesión.');
      if (res.needsEmailConfirmation) {
        setMode('confirm_pending');
      }
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    clearAlerts();
    if (!fullName.trim()) {
      setError('Ingrese su nombre profesional completo.');
      return;
    }
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    const res = await signUpWithEmail(email, password, fullName);
    setBusy(false);
    if (!res.success) {
      setError(res.error || 'No se pudo crear la cuenta.');
      return;
    }
    if (res.needsEmailConfirmation) {
      setMode('confirm_pending');
      setInfo('Hemos enviado un enlace de confirmación a tu correo. Haz clic en el enlace para activar tu cuenta.');
    }
  };

  const handleResend = async () => {
    clearAlerts();
    setBusy(true);
    const res = await resendConfirmationEmail(email);
    setBusy(false);
    if (res.success) {
      setInfo('Correo de confirmación reenviado. Revisa tu bandeja de entrada o carpeta de spam.');
    } else {
      setError(res.error || 'No se pudo reenviar el correo.');
    }
  };

  const handleGoogle = async () => {
    clearAlerts();
    setGoogleBusy(true);
    const res = await signInWithGoogle();
    if (!res.success) {
      setGoogleBusy(false);
      setError(res.error || 'No se pudo iniciar sesión con Google.');
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    clearAlerts();
    setBusy(true);
    const res = await sendPasswordResetEmail(email);
    setBusy(false);
    if (res.success) {
      setInfo('Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.');
    } else {
      setError(res.error || 'No se pudo enviar el correo de recuperación.');
    }
  };

  const handleRecoveryUpdate = async (e) => {
    e.preventDefault();
    clearAlerts();
    if (password.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    const res = await updateUserPassword(password);
    setBusy(false);
    if (res.success) {
      setInfo('Contraseña actualizada correctamente.');
      if (onPasswordUpdated) onPasswordUpdated();
    } else {
      setError(res.error || 'No se pudo actualizar la contraseña.');
    }
  };

  // Estado previo a activar la nube en el entorno de despliegue
  if (!isEnvConfigured) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center p-4 pt-16 sm:pt-4 relative">
        {toggleTheme && (
          <button
            type="button"
            onClick={toggleTheme}
            className="btn btn-sm min-h-[44px] min-w-[44px] fixed top-4 right-4 z-10"
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-warn" /> : <Moon className="w-4 h-4 text-brand" />}
          </button>
        )}
        <div className="card max-w-lg w-full p-6 grid gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-brand shrink-0" />
            <div>
              <div className="brandname">NutriClínica</div>
              <div className="text-xs text-muted">Plataforma de Nutrición Clínica</div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-warn bg-warn-soft text-xs text-warn leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <strong>Acceso en la nube en preparación:</strong> El servicio de cuentas y sincronización en la nube aún está pendiente de activación por el administrador de la plataforma.
            </div>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Mientras se activa tu espacio en la nube, puedes continuar trabajando normalmente en modo local desde este dispositivo sin perder tus expedientes.
          </p>

          {onContinueLocalMode && (
            <button
              type="button"
              className="btn btn-primary min-h-[44px] w-full"
              onClick={onContinueLocalMode}
            >
              Continuar en modo local temporal
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4 pt-16 sm:pt-4 relative">
      {toggleTheme && (
        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-sm min-h-[44px] min-w-[44px] fixed top-4 right-4 z-10"
          aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-warn" /> : <Moon className="w-4 h-4 text-brand" />}
        </button>
      )}
      <div className="card max-w-md w-full p-6 sm:p-7 grid gap-5">
        {/* Marca */}
        <div className="text-center grid gap-1">
          <div className="brandname text-2xl">NutriClínica</div>
          <h2 className="text-sm font-semibold text-ink">Acceso a mi cuenta</h2>
          <p className="text-xs text-muted leading-relaxed">
            Espacio clínico privado para profesionales de la nutrición · Expedientes protegidos en la nube
          </p>
        </div>

        {/* Alertas */}
        {error && (
          <div className="p-3 rounded-lg border border-crit bg-crit-soft text-xs text-crit leading-relaxed flex items-start gap-2" role="alert">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {info && (
          <div className="p-3 rounded-lg border border-ok bg-ok-soft text-xs text-ok leading-relaxed flex items-start gap-2" role="status">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        {/* MODO: CONFIRMACIÓN DE CORREO PENDIENTE */}
        {mode === 'confirm_pending' && (
          <div className="grid gap-3">
            <div className="p-4 rounded-lg border border-line bg-sunken text-xs text-ink leading-relaxed grid gap-2">
              <div className="font-semibold flex items-center gap-2 text-brand">
                <Mail className="w-4 h-4 shrink-0" />
                Confirma tu correo electrónico
              </div>
              <p className="text-muted">
                Enviamos un enlace de verificación a <strong className="text-ink">{email || 'tu correo'}</strong>. Una vez confirmado, podrás iniciar sesión y sincronizar tus expedientes desde cualquier dispositivo.
              </p>
            </div>
            <button
              type="button"
              className="btn min-h-[44px] w-full"
              disabled={busy || !email}
              onClick={handleResend}
            >
              {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              Reenviar correo de confirmación
            </button>
            <button
              type="button"
              className="btn btn-primary min-h-[44px] w-full"
              onClick={() => { clearAlerts(); setMode('login'); }}
            >
              Volver a Iniciar sesión
            </button>
          </div>
        )}

        {/* MODO: RECUPERACIÓN DE CONTRASEÑA (NUEVA CONTRASEÑA) */}
        {mode === 'recovery' && (
          <form className="grid gap-3.5" onSubmit={handleRecoveryUpdate}>
            <div className="text-sm font-semibold text-ink flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-brand" />
              Establecer nueva contraseña
            </div>
            <div>
              <label htmlFor="auth-new-pass" className="lbl">Nueva contraseña (mín. 8 caracteres)</label>
              <input
                id="auth-new-pass"
                type="password"
                className="inp text-base sm:text-sm min-h-[44px]"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
            <div>
              <label htmlFor="auth-new-pass2" className="lbl">Confirmar contraseña</label>
              <input
                id="auth-new-pass2"
                type="password"
                className="inp text-base sm:text-sm min-h-[44px]"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary min-h-[44px] w-full" disabled={busy}>
              {busy ? 'Actualizando...' : 'Guardar nueva contraseña'}
            </button>
          </form>
        )}

        {/* MODO: OLVIDÉ MI CONTRASEÑA */}
        {mode === 'forgot' && (
          <form className="grid gap-3.5" onSubmit={handleForgot}>
            <div className="text-sm font-semibold text-ink">Recuperar contraseña</div>
            <p className="text-xs text-muted leading-relaxed">
              Ingresa tu correo electrónico y te enviaremos un enlace seguro para restablecer tu acceso.
            </p>
            <div>
              <label htmlFor="auth-forgot-email" className="lbl">Correo electrónico</label>
              <input
                id="auth-forgot-email"
                type="email"
                className="inp text-base sm:text-sm min-h-[44px]"
                placeholder="tu.nombre@clinica.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary min-h-[44px] w-full" disabled={busy || !email}>
              {busy ? 'Enviando...' : 'Enviar enlace de recuperación'}
            </button>
            <button
              type="button"
              className="btn min-h-[44px] w-full"
              onClick={() => { clearAlerts(); setMode('login'); }}
            >
              Volver a Iniciar sesión
            </button>
          </form>
        )}

        {/* MODOS: INICIAR SESIÓN / REGISTRARSE */}
        {(mode === 'login' || mode === 'register') && (
          <>
            {/* Pestañas Login / Registro */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-sunken border border-line" role="group" aria-label="Modo de acceso">
              <button
                type="button"
                aria-pressed={mode === 'login'}
                className={`btn btn-sm min-h-[44px] lg:min-h-[38px] border-0 ${mode === 'login' ? 'btn-primary' : 'bg-transparent'}`}
                onClick={() => { clearAlerts(); setMode('login'); }}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                aria-pressed={mode === 'register'}
                className={`btn btn-sm min-h-[44px] lg:min-h-[38px] border-0 ${mode === 'register' ? 'btn-primary' : 'bg-transparent'}`}
                onClick={() => { clearAlerts(); setMode('register'); }}
              >
                Crear cuenta
              </button>
            </div>

            {/* Botón Google OAuth */}
            <button
              type="button"
              className="btn min-h-[44px] w-full font-medium"
              onClick={handleGoogle}
              disabled={googleBusy || busy}
            >
              {googleBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <GoogleIcon />}
              <span>{mode === 'login' ? 'Continuar con Google' : 'Registrarse con Google'}</span>
            </button>

            <div className="flex items-center gap-3 text-[11px] text-muted">
              <span className="h-px flex-1 bg-line" />
              <span>o con tu correo profesional</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form className="grid gap-3" onSubmit={mode === 'login' ? handleLogin : handleRegister}>
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-fullname" className="lbl">Nombre profesional completo</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-fullname"
                      type="text"
                      className="inp pl-9 text-base sm:text-sm min-h-[44px]"
                      placeholder="Ej. Lic. María González"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      autoComplete="name"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="lbl">Correo electrónico</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    className="inp pl-9 text-base sm:text-sm min-h-[44px]"
                    placeholder="nutricionista@clinica.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="lbl">
                  Contraseña {mode === 'register' ? '(mín. 8 caracteres)' : ''}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    className="inp pl-9 pr-11 text-base lg:text-sm min-h-[44px]"
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-muted hover:text-ink"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-password2" className="lbl">Confirmar contraseña</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-password2"
                      type="password"
                      className="inp pl-9 text-base sm:text-sm min-h-[44px]"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary min-h-[44px] w-full mt-1"
                disabled={busy || googleBusy}
              >
                {busy
                  ? 'Procesando...'
                  : mode === 'login'
                    ? 'Iniciar sesión'
                    : 'Crear cuenta profesional'}
              </button>
            </form>

            {mode === 'login' ? (
              <div className="flex flex-col items-center gap-1 text-center">
                <button
                  type="button"
                  className="text-xs text-brand hover:underline min-h-[44px] px-2"
                  onClick={() => { clearAlerts(); setMode('forgot'); }}
                >
                  ¿Olvidaste tu contraseña?
                </button>
                <div className="text-xs text-muted">
                  ¿Aún no tienes cuenta?{' '}
                  <button
                    type="button"
                    className="text-brand font-semibold hover:underline min-h-[44px] px-1"
                    onClick={() => { clearAlerts(); setMode('register'); }}
                  >
                    Crear cuenta
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center text-xs text-muted">
                ¿Ya tienes una cuenta?{' '}
                <button
                  type="button"
                  className="text-brand font-semibold hover:underline min-h-[44px] px-1"
                  onClick={() => { clearAlerts(); setMode('login'); }}
                >
                  Iniciar sesión
                </button>
              </div>
            )}
          </>
        )}

        <div className="pt-2 border-t border-line text-[11px] text-muted text-center flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-ok shrink-0" />
          <span>Tus pacientes son privados y solo accesibles desde tu cuenta.</span>
        </div>
      </div>
    </div>
  );
}
