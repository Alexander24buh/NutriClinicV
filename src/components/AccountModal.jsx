import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  User,
  X
} from 'lucide-react';
import {
  getMonthlyAiUsage,
  updateUserProfile,
} from '../lib/supabase.js';
import {
  PROFESSIONAL_PROFILE_LIMITS,
  saveLocalProfessionalProfile
} from '../utils/professionalProfile.js';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

export default function AccountModal({
  isOpen,
  onClose,
  returnFocusRef = null,
  user,
  isCloudActive = false,
  profile,
  localProfile,
  onProfileUpdated,
  onLocalProfileUpdated,
  patientsCount,
  saveStatus,
  lastSavedAt,
  onForceSync,
  onExportJson,
  onImportJson,
  onSignOut,
  onConnectCloud,
}) {
  const [fullName, setFullName] = useState('');
  const [professionalTitle, setProfessionalTitle] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [aiUsage, setAiUsage] = useState(null);
  const [aiUsageError, setAiUsageError] = useState(false);

  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const fileInputRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const isDirtyRef = useRef(false);
  const isMountedRef = useRef(true);
  const activeUserIdRef = useRef(isCloudActive && user?.id ? user.id : null);

  onCloseRef.current = onClose;
  activeUserIdRef.current = isCloudActive && user?.id ? user.id : null;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Ciclo de vida del diálogo: overflow lock, focus trap, restauración de foco y cuota IA.
  // NO depende de `onClose`, `profile` ni `localProfile` para evitar reinicios mientras el usuario edita.
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = (returnFocusRef?.current && returnFocusRef.current.isConnected)
      ? returnFocusRef.current
      : document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    isDirtyRef.current = false;
    setProfileMsg(null);
    setAiUsage(null);
    setAiUsageError(false);

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    let active = true;
    const currentUid = isCloudActive && user?.id ? user.id : null;
    if (currentUid) {
      getMonthlyAiUsage(currentUid).then(res => {
        if (!active || activeUserIdRef.current !== currentUid) return;
        if (res && res.success) {
          setAiUsage(res);
        } else {
          setAiUsageError(true);
        }
      }).catch(() => {
        if (active && activeUserIdRef.current === currentUid) setAiUsageError(true);
      });
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
          .filter(el => el.offsetParent !== null && !el.closest('[aria-hidden="true"]'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      const target = (previousFocusRef.current?.isConnected ? previousFocusRef.current : null) ||
        (returnFocusRef?.current?.isConnected ? returnFocusRef.current : null);
      if (target && typeof target.focus === 'function') {
        window.requestAnimationFrame(() => {
          if (target.isConnected && !target.closest('[inert]')) {
            target.focus();
          }
        });
      }
    };
  }, [isOpen, isCloudActive, user?.id, returnFocusRef]);

  // Hidratación del formulario al abrir o al llegar el perfil desde la nube (solo si el usuario no ha editado)
  useEffect(() => {
    if (!isOpen || isDirtyRef.current) return;
    const hasCloudRow = Boolean(profile?.id);
    setFullName(
      profile?.full_name ||
      (!hasCloudRow ? localProfile?.full_name : '') ||
      user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      ''
    );
    setProfessionalTitle(localProfile?.professional_title || '');
    setLicenseNumber(
      hasCloudRow
        ? (profile?.license_number || '')
        : (profile?.license_number || localProfile?.license_number || '')
    );
    setClinicName(
      hasCloudRow
        ? (profile?.clinic_name || '')
        : (profile?.clinic_name || localProfile?.clinic_name || '')
    );
    setContactInfo(localProfile?.contact_info || '');
  }, [isOpen, profile, localProfile, user?.user_metadata?.full_name, user?.user_metadata?.name]);

  if (!isOpen) return null;

  const markDirty = (setter) => (e) => {
    isDirtyRef.current = true;
    setter(e.target.value);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);

    const targetUid = isCloudActive && user?.id ? user.id : null;
    const payload = {
      full_name: fullName.replace(/[\r\n]+/g, ' ').trim().slice(0, PROFESSIONAL_PROFILE_LIMITS.full_name),
      professional_title: professionalTitle.replace(/[\r\n]+/g, ' ').trim().slice(0, PROFESSIONAL_PROFILE_LIMITS.professional_title),
      license_number: licenseNumber.replace(/[\r\n]+/g, ' ').trim().slice(0, PROFESSIONAL_PROFILE_LIMITS.license_number),
      clinic_name: clinicName.replace(/[\r\n]+/g, ' ').trim().slice(0, PROFESSIONAL_PROFILE_LIMITS.clinic_name),
      contact_info: contactInfo.replace(/[\r\n]+/g, ' ').trim().slice(0, PROFESSIONAL_PROFILE_LIMITS.contact_info),
    };

    const localSave = saveLocalProfessionalProfile(targetUid, payload);
    if (onLocalProfileUpdated) onLocalProfileUpdated(localSave.profile, targetUid);

    if (!targetUid) {
      setSavingProfile(false);
      if (localSave.persisted) {
        isDirtyRef.current = false;
        setProfileMsg({ ok: true, text: 'Perfil profesional guardado en este navegador.' });
      } else {
        setProfileMsg({
          ok: false,
          text: 'No se pudo guardar en este navegador (almacenamiento bloqueado o sin espacio). Los cambios se aplicarán solo durante esta sesión.'
        });
      }
      return;
    }

    const cloudFields = {
      full_name: payload.full_name,
      license_number: payload.license_number,
      clinic_name: payload.clinic_name,
      ...(typeof profile?.specialty === 'string' && profile.specialty.trim()
        ? { specialty: profile.specialty.trim() }
        : {})
    };

    const res = await updateUserProfile(targetUid, cloudFields, user?.email || '');

    // Proteger contra cierre de modal o cambio de cuenta mientras la petición estaba en vuelo
    if (!isMountedRef.current || activeUserIdRef.current !== targetUid) return;

    setSavingProfile(false);

    if (res.success) {
      if (onProfileUpdated) onProfileUpdated(res.profile, targetUid);
      if (localSave.persisted) {
        isDirtyRef.current = false;
        setProfileMsg({ ok: true, text: 'Perfil profesional guardado correctamente.' });
      } else {
        setProfileMsg({
          ok: false,
          text: 'Nombre, registro y clínica guardados en la nube, pero no se pudieron guardar título y contacto en este navegador (almacenamiento bloqueado o sin espacio).'
        });
      }
    } else if (localSave.persisted) {
      setProfileMsg({
        ok: false,
        text: `Guardado en este navegador, pero no se pudo sincronizar con la nube: ${res.error || 'intenta de nuevo más tarde.'}`
      });
    } else {
      setProfileMsg({
        ok: false,
        text: `No se pudo guardar el perfil en la nube (${res.error || 'error de conexión'}) ni en este navegador.`
      });
    }
  };

  const handleSyncClick = async () => {
    if (!onForceSync) return;
    setSyncingNow(true);
    await onForceSync();
    if (isMountedRef.current) setSyncingNow(false);
  };

  const handleSignOutClick = () => {
    if (!onSignOut) return;
    onCloseRef.current?.();
    onSignOut();
  };

  const syncLabel = !isCloudActive
    ? 'Almacenamiento local en este navegador'
    : saveStatus === 'saved_cloud'
      ? `Cuenta profesional · Sincronizado en la nube${lastSavedAt ? ` (${lastSavedAt})` : ''}`
      : saveStatus === 'syncing_cloud'
        ? 'Cuenta profesional · Sincronizando con la nube...'
        : saveStatus === 'saving'
          ? 'Guardando cambios...'
          : saveStatus === 'error'
            ? 'Cuenta profesional · Error de sincronización'
            : `Cuenta profesional · Guardado local${lastSavedAt ? ` (${lastSavedAt})` : ''}`;

  const syncColorClass = !isCloudActive
    ? 'text-ink'
    : saveStatus === 'saved_cloud'
      ? 'text-ok'
      : saveStatus === 'error'
        ? 'text-crit'
        : 'text-ink';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm no-print"
      role="presentation"
      onClick={e => { if (e.target === e.currentTarget) onCloseRef.current?.(); }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        className="card max-w-xl w-full p-0 max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Cabecera fija */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 border-b border-line bg-surface">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-brand-soft border border-ok-border text-brand shrink-0">
              <Settings className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="account-modal-title" className="h3 mb-0 leading-tight">Configuración</h3>
              <div className="text-xs text-muted truncate">
                {isCloudActive ? (user?.email || 'Cuenta profesional') : 'Modo local en este navegador'}
              </div>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-sm min-h-[44px] min-w-[44px] xl:min-h-[38px] xl:min-w-[38px] shrink-0 touch-manipulation"
            onClick={() => onCloseRef.current?.()}
            aria-label="Cerrar configuración"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Cuerpo desplazable */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Sección 1: Perfil profesional */}
          <form className="grid gap-3.5" onSubmit={handleSaveProfile} aria-labelledby="settings-profile-heading">
            <div className="grid gap-0.5">
              <div id="settings-profile-heading" className="eyebrow text-brand flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Perfil profesional</span>
              </div>
              <p className="text-xs text-muted leading-snug">
                Se utiliza automáticamente en el encabezado y la firma del Reporte y las Notas clínicas.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="acc-fullname" className="lbl">Nombre completo</label>
                <input
                  id="acc-fullname"
                  type="text"
                  autoComplete="name"
                  maxLength={PROFESSIONAL_PROFILE_LIMITS.full_name}
                  className="inp bg-sunken border-outline/40 text-base xl:text-sm min-h-[44px] xl:min-h-[40px]"
                  placeholder="Ej. Ana Martínez"
                  value={fullName}
                  onChange={markDirty(setFullName)}
                />
              </div>

              <div>
                <label htmlFor="acc-title" className="lbl">Título profesional</label>
                <input
                  id="acc-title"
                  type="text"
                  maxLength={PROFESSIONAL_PROFILE_LIMITS.professional_title}
                  className="inp bg-sunken border-outline/40 text-base xl:text-sm min-h-[44px] xl:min-h-[40px]"
                  placeholder="Ej. Lic. en Nutrición"
                  value={professionalTitle}
                  onChange={markDirty(setProfessionalTitle)}
                />
              </div>

              <div>
                <label htmlFor="acc-license" className="lbl">Número de registro / JVPN</label>
                <input
                  id="acc-license"
                  type="text"
                  maxLength={PROFESSIONAL_PROFILE_LIMITS.license_number}
                  className="inp bg-sunken border-outline/40 text-base xl:text-sm min-h-[44px] xl:min-h-[40px]"
                  placeholder="Ej. JVPN-1234"
                  value={licenseNumber}
                  onChange={markDirty(setLicenseNumber)}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="acc-clinic" className="lbl">Clínica u hospital</label>
                <input
                  id="acc-clinic"
                  type="text"
                  autoComplete="organization"
                  maxLength={PROFESSIONAL_PROFILE_LIMITS.clinic_name}
                  className="inp bg-sunken border-outline/40 text-base xl:text-sm min-h-[44px] xl:min-h-[40px]"
                  placeholder="Ej. Hospital Nacional / Consulta Privada"
                  value={clinicName}
                  onChange={markDirty(setClinicName)}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="acc-contact" className="lbl">
                  Teléfono o correo de contacto <span className="text-muted font-normal">(opcional)</span>
                </label>
                <input
                  id="acc-contact"
                  type="text"
                  maxLength={PROFESSIONAL_PROFILE_LIMITS.contact_info}
                  className="inp bg-sunken border-outline/40 text-base xl:text-sm min-h-[44px] xl:min-h-[40px]"
                  placeholder="Ej. 7000-0000 · contacto@clinica.sv"
                  value={contactInfo}
                  onChange={markDirty(setContactInfo)}
                />
              </div>
            </div>

            {profileMsg && (
              <div
                role={profileMsg.ok ? 'status' : 'alert'}
                className={`p-2.5 rounded-xl text-xs flex items-start gap-2 ${
                  profileMsg.ok
                    ? 'bg-ok-soft text-brand-dark border border-ok-border'
                    : 'bg-crit-soft text-crit border border-crit-border'
                }`}
              >
                {profileMsg.ok
                  ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-ok" aria-hidden="true" />
                  : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />}
                <span>{profileMsg.text}</span>
              </div>
            )}

            <div className="grid gap-1.5">
              <button
                type="submit"
                className="btn btn-primary min-h-[44px] xl:min-h-[40px] touch-manipulation"
                disabled={savingProfile}
              >
                {savingProfile ? 'Guardando...' : 'Guardar perfil profesional'}
              </button>
              <p className="text-[11px] text-muted leading-snug">
                {isCloudActive
                  ? 'Nombre, registro y clínica se sincronizan con tu cuenta; título y contacto se guardan en este navegador.'
                  : 'Los datos del perfil se guardan localmente en este navegador.'}
              </p>
            </div>
          </form>

          {/* Sección 2: Respaldo de expedientes */}
          <section className="pt-4 border-t border-line grid gap-3.5" aria-labelledby="settings-backup-heading">
            <div className="eyebrow text-brand flex items-center gap-1.5" id="settings-backup-heading">
              {isCloudActive
                ? <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                : <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>Respaldo de expedientes</span>
            </div>

            <div className={`grid gap-2.5 ${isCloudActive ? 'sm:grid-cols-[minmax(0,1fr)_auto]' : ''}`}>
              <div className="p-3 rounded-xl border border-line bg-sunken grid gap-1">
                <div className={`text-xs font-semibold leading-snug ${syncColorClass}`}>
                  {syncLabel}
                </div>
                <div className="text-[11px] text-muted tabular-nums">
                  {patientsCount} paciente(s) registrado(s)
                </div>
                {isCloudActive && (
                  <div className="text-[11px] text-muted flex items-center gap-1.5 pt-1 mt-0.5 border-t border-line/70">
                    <Sparkles className="w-3 h-3 text-brand shrink-0" aria-hidden="true" />
                    <span className="num tabular-nums">
                      Cuota IA mensual: {aiUsage
                        ? `${aiUsage.usos_restantes} / ${aiUsage.limite_mensual} disponibles`
                        : aiUsageError
                          ? 'No disponible'
                          : 'Consultando...'}
                    </span>
                  </div>
                )}
              </div>

              {isCloudActive && onForceSync && (
                <button
                  type="button"
                  className="btn btn-sm min-h-[44px] xl:min-h-[40px] px-3 text-xs self-center whitespace-nowrap touch-manipulation"
                  onClick={handleSyncClick}
                  disabled={syncingNow}
                >
                  <RefreshCw className={`w-4 h-4 shrink-0 ${syncingNow ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{syncingNow ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 items-start">
              <button
                type="button"
                className="btn w-full min-h-[44px] xl:min-h-[40px] justify-center text-sm font-medium touch-manipulation"
                onClick={onExportJson}
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Descargar copia de seguridad</span>
              </button>

              <div className="grid gap-1.5">
                <button
                  type="button"
                  className="btn w-full min-h-[44px] xl:min-h-[40px] justify-center text-sm font-medium touch-manipulation"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Restaurar desde archivo</span>
                </button>
                <p className="text-[11px] text-muted text-center leading-snug px-1">
                  Permite recuperar expedientes desde un archivo de respaldo previo.
                </p>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={onImportJson}
                  accept=".json,application/json"
                  className="hidden"
                />
              </div>
            </div>

            {!isCloudActive && onConnectCloud && (
              <button
                type="button"
                className="btn btn-secondary w-full min-h-[44px] xl:min-h-[40px] text-xs font-semibold justify-center touch-manipulation"
                onClick={onConnectCloud}
              >
                <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Iniciar sesión o conectar cuenta en la nube</span>
              </button>
            )}
          </section>
        </div>

        {/* Pie fijo */}
        <footer className="shrink-0 px-4 sm:px-6 py-3 border-t border-line bg-sunken/50 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="text-[11px] text-muted flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-ok shrink-0" aria-hidden="true" />
            <span>
              {isCloudActive
                ? 'Expedientes privados protegidos en la nube'
                : 'Respaldo manual recomendado en modo local'}
            </span>
          </div>
          {isCloudActive && onSignOut && (
            <button
              type="button"
              className="btn btn-sm btn-danger min-h-[44px] xl:min-h-[38px] w-full sm:w-auto touch-manipulation"
              onClick={handleSignOutClick}
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
