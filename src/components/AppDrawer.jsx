import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  User,
  Activity,
  Calculator,
  ClipboardCheck,
  Utensils,
  FileText,
  Plus,
  Search,
  Download,
  Upload,
  CloudOff,
  LogOut,
  CheckCircle2,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import VLogo from './VLogo.jsx';
import { useFormulaInspector } from './FormulaTrace.jsx';

const MODULE_ICONS = {
  paciente: User,
  valoracion: Activity,
  req: Calculator,
  pes: ClipboardCheck,
  plan: Utensils,
  reporte: FileText
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * Cajón lateral izquierdo unificado (Drawer) activado desde el botón hamburguesa (☰).
 * - Incluye: 6 módulos clínicos, buscador/lista de pacientes, copias de seguridad JSON y cuenta/sesión.
 * - Accesible: role="dialog", aria-modal="true", cierre con Esc, botón × y clic fuera,
 *   bloqueo de scroll del body y trampa de foco con restauración al botón disparador.
 */
export default function AppDrawer({
  isOpen,
  onClose,
  triggerRef,
  tabs,
  activeTab,
  onSelectTab,
  patients,
  activePatientId,
  onSelectPatient,
  onAddPatient,
  onExportJson,
  onImportJson,
  onOpenAccount,
  onSignOut,
  isCloudActive,
  saveStatus,
  lastSavedAt,
  accountLabel,
  accountEmail
}) {
  const [search, setSearch] = useState('');
  const formulaCtx = useFormulaInspector();
  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const fileInputRef = useRef(null);
  const shouldRestoreFocusRef = useRef(true);

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    const matches = (val) => typeof val === 'string' && val.toLowerCase().includes(q);
    return patients.filter((pt) =>
      matches(pt?.gen?.nombre) ||
      matches(pt?.gen?.expediente) ||
      matches(pt?.gen?.dx)
    );
  }, [patients, search]);

  useEffect(() => {
    if (!isOpen) return;
    shouldRestoreFocusRef.current = true;
    const triggerEl = triggerRef?.current || null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        shouldRestoreFocusRef.current = true;
        onClose();
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = Array.from(drawerRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
          .filter((el) => el.offsetParent !== null && !el.closest('[aria-hidden="true"]'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!drawerRef.current.contains(document.activeElement)) {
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
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (shouldRestoreFocusRef.current && triggerEl && typeof triggerEl.focus === 'function') {
        window.requestAnimationFrame(() => {
          if (triggerEl.isConnected && !triggerEl.closest('[inert]')) {
            triggerEl.focus();
          }
        });
      }
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  const formatPatientMeta = (pt) => {
    const exp = pt?.gen?.expediente ? String(pt.gen.expediente).trim() : '';
    const edadAnos = pt?.gen?.edad !== '' && pt?.gen?.edad != null ? parseFloat(String(pt.gen.edad).replace(',', '.')) : null;
    const edadMeses = pt?.gen?.edadMeses !== '' && pt?.gen?.edadMeses != null ? parseFloat(String(pt.gen.edadMeses).replace(',', '.')) : null;
    const age = Number.isFinite(edadAnos) && edadAnos > 0
      ? (Number.isFinite(edadMeses) && edadMeses > 0 ? `${edadAnos}a ${edadMeses}m` : `${edadAnos} a`)
      : Number.isFinite(edadMeses) && edadMeses >= 0
        ? `${edadMeses} m`
        : Number.isFinite(edadAnos) && edadAnos === 0
          ? '0 a'
          : '';
    const sex = pt?.gen?.sexo === 'M' ? 'M' : pt?.gen?.sexo === 'F' ? 'F' : '';
    return [exp, age, sex].filter(Boolean).join(' · ') || 'Sin datos';
  };

  const renderSyncHint = () => {
    if (saveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-warn font-medium">
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" /> Guardando...
        </span>
      );
    }
    if (saveStatus === 'syncing_cloud') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-low font-medium">
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" /> Sincronizando...
        </span>
      );
    }
    if (saveStatus === 'error') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-crit font-medium">
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" /> Sin sincronizar
        </span>
      );
    }
    if (isCloudActive) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] text-muted truncate">
          <CheckCircle2 className="w-3 h-3 text-brand shrink-0" aria-hidden="true" />
          <span className="truncate">Cuenta profesional · Nube{lastSavedAt ? ` · ${lastSavedAt}` : ''}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-muted truncate">
        <CloudOff className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className="truncate">Almacenamiento local</span>
      </span>
    );
  };

  const handleModuleClick = (key) => {
    shouldRestoreFocusRef.current = false;
    onSelectTab(key);
  };

  const handlePatientClick = (id) => {
    shouldRestoreFocusRef.current = false;
    onSelectPatient(id);
  };

  const handleAddClick = () => {
    shouldRestoreFocusRef.current = false;
    onAddPatient();
  };

  const handleAccountClick = () => {
    shouldRestoreFocusRef.current = false;
    onClose();
    onOpenAccount();
  };

  const handleSignOutClick = () => {
    shouldRestoreFocusRef.current = false;
    onClose();
    onSignOut();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex no-print"
      role="presentation"
    >
      {/* Fondo semitransparente con blur (clic fuera cierra el menú) */}
      <div
        className="app-drawer-backdrop fixed inset-0"
        aria-hidden="true"
        onClick={() => {
          shouldRestoreFocusRef.current = true;
          onClose();
        }}
      />

      {/* Panel lateral deslizable */}
      <aside
        id="clinical-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="clinical-drawer-title"
        className="app-drawer-panel relative z-10 flex h-full w-80 max-w-[88vw] flex-col bg-surface border-r border-line overflow-hidden"
      >
        {/* Cabecera de marca */}
        <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line bg-surface shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <VLogo size={32} className="h-8 w-auto shrink-0" decorative />
            <h2
              id="clinical-drawer-title"
              className="font-display text-base font-bold text-ink truncate"
            >
              Menú clínico V
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => {
              shouldRestoreFocusRef.current = true;
              onClose();
            }}
            aria-label="Cerrar menú lateral"
            title="Cerrar menú lateral (Esc)"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-muted hover:text-ink hover:bg-surface-high transition-colors shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5">
          {/* 1. Módulos clínicos */}
          <nav aria-label="Módulos clínicos" className="grid gap-1">
            <div className="eyebrow px-2 mb-1">Módulos clínicos</div>
            {tabs.map(([key, label], index) => {
              const Icon = MODULE_ICONS[key] || FileText;
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleModuleClick(key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left text-sm transition-colors touch-manipulation border ${
                    isActive
                      ? 'bg-brand-soft border-brand/30 text-brand-dark font-semibold'
                      : 'bg-transparent border-transparent text-ink hover:bg-sunken font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand' : 'text-muted'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      <span className="num tabular-nums mr-1 opacity-75">{index + 1}</span>
                      {label}
                    </span>
                  </span>
                  {isActive && (
                    <span className="w-2 h-2 rounded-full bg-brand shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Acceso compacto al catálogo global de fórmulas transparentes (fx) */}
          {formulaCtx && (
            <button
              type="button"
              onClick={() => {
                shouldRestoreFocusRef.current = false;
                onClose();
                formulaCtx.openCatalog('all', triggerRef?.current || null);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-ok-border bg-brand-soft/75 hover:bg-brand-soft text-brand-dark text-xs font-semibold flex items-center justify-between gap-2 transition-colors touch-manipulation"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-surface border border-ok-border text-brand-dark shrink-0">fx</span>
                <span className="truncate">Fórmulas, origen y pasos</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] text-brand-dark shrink-0">{formulaCtx.totalCount}</span>
            </button>
          )}

          {/* 2. Pacientes */}
          <section className="pt-4 border-t border-line grid gap-3" aria-label="Lista de pacientes">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="eyebrow">
                Pacientes (<span className="num tabular-nums">{patients.length}</span>)
              </span>
              <button
                type="button"
                onClick={handleAddClick}
                className="btn btn-primary btn-sm min-h-[44px] xl:min-h-[40px] px-3 text-xs font-semibold shrink-0 touch-manipulation"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Nuevo paciente</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                className="inp pl-9 pr-11 min-h-[44px] xl:min-h-[40px] text-base lg:text-sm [&::-webkit-search-cancel-button]:hidden"
                placeholder="Buscar por nombre o Exp..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Buscar paciente por nombre, expediente o diagnóstico"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda de pacientes"
                  className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] xl:min-h-[40px] xl:min-w-[40px] flex items-center justify-center text-muted hover:text-ink touch-manipulation"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <ul className="grid gap-1.5 max-h-60 lg:max-h-[42vh] overflow-y-auto pr-0.5">
              {filteredPatients.map((pt) => {
                const isActive = pt.id === activePatientId;
                return (
                  <li key={pt.id}>
                    <button
                      type="button"
                      onClick={() => handlePatientClick(pt.id)}
                      aria-current={isActive ? 'true' : undefined}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors touch-manipulation ${
                        isActive
                          ? 'bg-brand-soft border-brand text-brand-dark'
                          : 'bg-surface border-line/80 text-ink hover:bg-sunken hover:border-brand/40'
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold truncate">
                          {pt?.gen?.nombre || 'Paciente sin nombre'}
                        </span>
                        <span className="block text-[11px] text-muted truncate tabular-nums mt-0.5">
                          {formatPatientMeta(pt)}
                        </span>
                      </span>
                      {isActive && (
                        <span className="w-2 h-2 rounded-full bg-brand shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
              {filteredPatients.length === 0 && (
                <li className="text-xs text-muted p-3 text-center rounded-xl bg-sunken border border-line grid gap-2">
                  <span>No se encontraron pacientes.</span>
                  {search.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="btn btn-sm min-h-[44px] xl:min-h-[36px] text-xs justify-center touch-manipulation"
                    >
                      Limpiar filtro
                    </button>
                  )}
                </li>
              )}
            </ul>
          </section>

          {/* 3. Copias de seguridad */}
          <section className="pt-4 border-t border-line grid gap-2.5" aria-label="Copias de seguridad">
            <div className="eyebrow px-0.5">Copias de seguridad (JSON)</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn btn-sm min-h-[44px] xl:min-h-[40px] text-xs justify-center px-2.5 whitespace-nowrap touch-manipulation"
                onClick={onExportJson}
                title="Descargar todos los pacientes en un archivo JSON"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Exportar</span>
              </button>
              <button
                type="button"
                className="btn btn-sm min-h-[44px] xl:min-h-[40px] text-xs justify-center px-2.5 whitespace-nowrap touch-manipulation"
                onClick={() => fileInputRef.current?.click()}
                title="Importar pacientes desde un archivo JSON"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Importar</span>
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={onImportJson}
                accept=".json"
                className="hidden"
              />
            </div>
          </section>
        </div>

        {/* Pie fijo: Cuenta profesional / Modo local y cerrar sesión */}
        <footer className="border-t border-line bg-sunken/70 px-3.5 py-3 flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleAccountClick}
            className="min-w-0 flex-1 text-left rounded-xl px-2 py-1.5 min-h-[44px] flex flex-col justify-center hover:bg-surface-high transition-colors touch-manipulation"
            title={isCloudActive ? `Mi cuenta profesional (${accountEmail || accountLabel || 'sesión activa'})` : 'Opciones de acceso / cuenta'}
          >
            <span className="text-xs font-semibold text-ink truncate">
              {accountLabel || (isCloudActive ? 'Cuenta profesional' : 'Modo local')}
            </span>
            {renderSyncHint()}
          </button>

          {isCloudActive && onSignOut && (
            <button
              type="button"
              onClick={handleSignOutClick}
              className="btn btn-sm btn-danger min-h-[44px] xl:min-h-[40px] px-3 text-xs font-semibold shrink-0 touch-manipulation"
              title="Cerrar sesión"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          )}
        </footer>
      </aside>
    </div>
  );
}
