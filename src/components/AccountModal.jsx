import React, { useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Cloud, Download, LogOut, RefreshCw, ShieldCheck, Sparkles, User, X
} from 'lucide-react';
import {
  getMonthlyAiUsage,
  updateUserProfile,
} from '../lib/supabase.js';

export default function AccountModal({
  isOpen,
  onClose,
  user,
  profile,
  onProfileUpdated,
  patientsCount,
  saveStatus,
  lastSavedAt,
  onForceSync,
  onExportJson,
  onSignOut,
}) {
  const [fullName, setFullName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [specialty, setSpecialty] = useState('Nutrición Clínica');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [aiUsage, setAiUsage] = useState(null);
  const [aiUsageError, setAiUsageError] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFullName(profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || '');
    setLicenseNumber(profile?.license_number || '');
    setClinicName(profile?.clinic_name || '');
    setSpecialty(profile?.specialty || 'Nutrición Clínica');
    setProfileMsg(null);
    setAiUsage(null);
    setAiUsageError(false);

    let active = true;
    getMonthlyAiUsage().then(res => {
      if (!active) return;
      if (res && res.success) {
        setAiUsage(res);
      } else {
        setAiUsageError(true);
      }
    });

    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, profile, user, onClose]);

  if (!isOpen) return null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!user?.id) return;
    setSavingProfile(true);
    setProfileMsg(null);
    const res = await updateUserProfile(user.id, {
      full_name: fullName,
      license_number: licenseNumber,
      clinic_name: clinicName,
      specialty,
    }, user.email || '');
    setSavingProfile(false);
    if (res.success) {
      if (onProfileUpdated) onProfileUpdated(res.profile);
      setProfileMsg({ ok: true, text: 'Perfil profesional guardado correctamente.' });
    } else {
      setProfileMsg({ ok: false, text: res.error || 'No se pudo guardar el perfil.' });
    }
  };

  const handleSyncClick = async () => {
    if (!onForceSync) return;
    setSyncingNow(true);
    await onForceSync();
    setSyncingNow(false);
  };

  const syncLabel =
    saveStatus === 'saved_cloud' ? `Sincronizado en la nube (${lastSavedAt || 'ahora'})`
      : saveStatus === 'syncing_cloud' ? 'Sincronizando con la nube...'
        : saveStatus === 'error' ? 'Error de sincronización'
          : `Guardado local (${lastSavedAt || 'pendiente de red'})`;

  const syncColorClass =
    saveStatus === 'saved_cloud' ? 'text-ok'
      : saveStatus === 'error' ? 'text-crit'
        : 'text-ink';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card max-w-lg w-full p-5 sm:p-6 max-h-[90vh] overflow-y-auto shadow-2xl grid gap-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2 min-w-0">
            <User className="w-5 h-5 text-brand shrink-0" />
            <div className="min-w-0">
              <h3 id="account-modal-title" className="h3 mb-0">Mi cuenta</h3>
              <div className="text-xs text-muted truncate">{user?.email || 'Sesión activa'}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px]"
            onClick={onClose}
            aria-label="Cerrar gestión de cuenta"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Estado de Sincronización y Cuota de IA */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="p-3 rounded-lg border border-line bg-sunken grid gap-1">
            <div className="eyebrow flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-brand shrink-0" />
              Sincronización
            </div>
            <div className={`text-xs font-medium leading-snug ${syncColorClass}`}>{syncLabel}</div>
            <div className="text-[11px] text-muted">{patientsCount} paciente(s) en tu cuenta</div>
          </div>

          <div className="p-3 rounded-lg border border-line bg-sunken grid gap-1">
            <div className="eyebrow flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
              Cuota IA mensual
            </div>
            <div className="text-xs font-semibold text-ink num">
              {aiUsage
                ? `${aiUsage.usos_restantes} / ${aiUsage.limite_mensual} disponibles`
                : aiUsageError
                  ? 'No disponible'
                  : 'Consultando...'}
            </div>
            <div className="text-[11px] text-muted">Menús salvadoreños con IA</div>
          </div>
        </div>

        {/* Perfil del Nutricionista */}
        <form className="grid gap-3" onSubmit={handleSaveProfile}>
          <div className="eyebrow text-brand">Datos del Profesional (para notas clínicas y PDF)</div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="acc-fullname" className="lbl">Nombre completo</label>
              <input
                id="acc-fullname"
                type="text"
                className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                placeholder="Ej. Lic. Ana Martínez"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="acc-license" className="lbl">Junta de Vigilancia / Cédula</label>
              <input
                id="acc-license"
                type="text"
                className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                placeholder="Ej. JVPM-1234"
                value={licenseNumber}
                onChange={e => setLicenseNumber(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="acc-clinic" className="lbl">Clínica / Hospital</label>
              <input
                id="acc-clinic"
                type="text"
                className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                placeholder="Ej. Consulta Privada"
                value={clinicName}
                onChange={e => setClinicName(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="acc-spec" className="lbl">Especialidad</label>
              <input
                id="acc-spec"
                type="text"
                className="inp text-base lg:text-sm min-h-[44px] lg:min-h-[38px]"
                placeholder="Nutrición Clínica"
                value={specialty}
                onChange={e => setSpecialty(e.target.value)}
              />
            </div>
          </div>

          {profileMsg && (
            <div
              role={profileMsg.ok ? 'status' : 'alert'}
              className={`p-2.5 rounded-lg text-xs flex items-start gap-2 ${profileMsg.ok ? 'bg-ok-soft text-ok border border-ok' : 'bg-crit-soft text-crit border border-crit'}`}
            >
              {profileMsg.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{profileMsg.text}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary min-h-[44px] lg:min-h-[38px]" disabled={savingProfile}>
            {savingProfile ? 'Guardando...' : 'Guardar perfil profesional'}
          </button>
        </form>

        {/* Acciones de cuenta y respaldo */}
        <div className="pt-3 border-t border-line grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            className="btn btn-sm min-h-[44px] lg:min-h-[36px]"
            onClick={handleSyncClick}
            disabled={syncingNow}
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${syncingNow ? 'animate-spin' : ''}`} />
            <span>{syncingNow ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
          </button>

          <button
            type="button"
            className="btn btn-sm min-h-[44px] lg:min-h-[36px]"
            onClick={onExportJson}
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Descargar respaldo JSON</span>
          </button>
        </div>

        <div className="pt-3 border-t border-line flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-[11px] text-muted flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-ok shrink-0" />
            <span>Expedientes privados protegidos en la nube</span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-danger min-h-[44px] lg:min-h-[36px] w-full sm:w-auto"
            onClick={onSignOut}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
}
