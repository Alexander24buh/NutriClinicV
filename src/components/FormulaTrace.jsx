import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  X,
  BookOpen,
  Search,
  ChevronLeft,
  ChevronRight,
  List,
  Info,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import {
  FORMULA_GROUPS,
  buildPatientFormulaCatalog,
  buildExchangePlanDerivationsFromPatient,
  buildGrowthChartDerivationFromPatient
} from '../utils/formulaDerivations.js';

const FormulaCtx = createContext(null);

export const useFormulaInspector = () => useContext(FormulaCtx);

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

/**
 * Proveedor global de transparencia matemática (cero cajas negras).
 * Mantiene el catálogo en vivo de todas las fórmulas del paciente activo
 * y controla un único panel lateral/inferior compacto para no desbordar los dashboards.
 */
export function FormulaInspectorProvider({ p, c, onOpenChange, children }) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState('detail'); // 'detail' | 'catalog'
  const [activeId, setActiveId] = useState(null);
  const [overrideItem, setOverrideItem] = useState(null);
  const [groupFilter, setGroupFilter] = useState('all');
  const triggerElRef = useRef(null);
  const patientId = p?.id || '';

  useEffect(() => {
    setOverrideItem(null);
  }, [patientId]);

  useEffect(() => {
    if (typeof onOpenChange === 'function') onOpenChange(isOpen);
  }, [isOpen, onOpenChange]);

  const baseCatalog = useMemo(() => buildPatientFormulaCatalog(p, c), [p, c]);
  const baseExchangeMap = useMemo(() => buildExchangePlanDerivationsFromPatient(p, c), [p, c]);
  const liveCurve = useMemo(() => buildGrowthChartDerivationFromPatient(p, c), [p, c]);

  // No cachear ex_* ni curva_activa en estado mutable: todo se deriva en vivo desde p y c.
  const registerExtra = useCallback(() => {}, []);

  const { byId, orderedItems } = useMemo(() => {
    const mergedMap = {
      ...baseCatalog.byId,
      ...baseExchangeMap,
      ...(liveCurve ? { [liveCurve.id]: liveCurve } : {})
    };
    const seen = new Set();
    const list = [];
    const pushItem = (item) => {
      if (!item || !item.id || seen.has(item.id)) return;
      seen.add(item.id);
      list.push(mergedMap[item.id] || item);
    };
    baseCatalog.items.forEach(pushItem);
    if (liveCurve) pushItem(liveCurve);
    Object.values(baseExchangeMap).forEach(pushItem);
    return { byId: mergedMap, orderedItems: list };
  }, [baseCatalog, baseExchangeMap, liveCurve]);

  const patientSummary = useMemo(() => {
    const g = p?.gen || {};
    const name = g.nombre || 'Paciente sin nombre';
    const exp = g.exp || g.expediente || '';
    const hasYears = g.edad !== '' && g.edad != null;
    const hasMonths = g.edadMeses !== '' && g.edadMeses != null;
    const ageLabel = hasYears && hasMonths
      ? `${g.edad} a ${g.edadMeses} m`
      : hasYears
        ? `${g.edad} a`
        : hasMonths
          ? `${g.edadMeses} m`
          : 'Edad s/d';
    const sexLabel = g.sexo === 'F' ? 'F' : g.sexo === 'M' ? 'M' : 'Sexo s/d';
    return { name, exp, ageLabel, sexLabel };
  }, [p]);

  const openFormula = useCallback((id, customItem = null, triggerEl = null) => {
    if (triggerEl) triggerElRef.current = triggerEl;
    else if (typeof document !== 'undefined') triggerElRef.current = document.activeElement;
    setActiveId(id);
    setOverrideItem(customItem);
    setMode('detail');
    setIsOpen(true);
  }, []);

  const openCatalog = useCallback((initialGroup = 'all', triggerEl = null) => {
    if (triggerEl) triggerElRef.current = triggerEl;
    else if (typeof document !== 'undefined') triggerElRef.current = document.activeElement;
    setGroupFilter(initialGroup || 'all');
    setOverrideItem(null);
    setMode('catalog');
    setIsOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setIsOpen(false);
    setOverrideItem(null);
  }, []);

  const value = useMemo(() => ({
    isOpen,
    mode,
    setMode,
    activeId,
    setActiveId,
    overrideItem,
    setOverrideItem,
    groupFilter,
    setGroupFilter,
    byId,
    orderedItems,
    totalCount: orderedItems.length,
    openFormula,
    openCatalog,
    closeDrawer,
    registerExtra,
    patientSummary,
    triggerElRef
  }), [
    isOpen,
    mode,
    activeId,
    overrideItem,
    groupFilter,
    byId,
    orderedItems,
    openFormula,
    openCatalog,
    closeDrawer,
    registerExtra,
    patientSummary
  ]);

  return (
    <FormulaCtx.Provider value={value}>
      {children}
      <FormulaDrawer />
    </FormulaCtx.Provider>
  );
}

/**
 * Botón inline compacto "fx" — visible pero mínimo espacio visual,
 * con área táctil invisible expandida para comodidad en móvil/tablet.
 */
export function FxBtn({
  id,
  item = null,
  variant = 'fx',
  label,
  title,
  className = ''
}) {
  const ctx = useFormulaInspector();
  if (!ctx) return null;

  const targetItem = item || (id ? ctx.byId[id] : null);
  const resolvedTitle = title || (
    targetItem
      ? `Ver fórmula, origen y proceso: ${targetItem.title}`
      : 'Ver fórmula, origen y proceso paso a paso'
  );

  const handleClick = (e) => {
    e.stopPropagation();
    e.preventDefault();
    ctx.openFormula(id || item?.id, item, e.currentTarget);
  };

  if (variant === 'chip') {
    return (
      <button
        type="button"
        onClick={handleClick}
        title={resolvedTitle}
        aria-label={resolvedTitle}
        className={`no-print relative inline-flex items-center gap-1 rounded-full border border-ok-border bg-brand-soft/85 hover:bg-brand-soft hover:border-brand text-brand-dark px-2.5 min-h-[28px] py-1 text-[11px] font-medium leading-none transition-colors whitespace-nowrap shrink-0 cursor-pointer touch-manipulation after:content-[''] after:absolute after:-inset-x-1 after:-inset-y-2 sm:after:-inset-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
      >
        <span className="font-mono font-bold text-[10.5px] tracking-tight text-brand-dark" aria-hidden="true">fx</span>
        <span>{label || 'Fórmula y origen'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      title={resolvedTitle}
      aria-label={resolvedTitle}
      className={`no-print relative inline-flex items-center justify-center rounded-full border border-ok-border/90 bg-brand-soft/85 hover:bg-brand-soft hover:border-brand text-brand-dark font-mono font-bold text-[10.5px] leading-none h-[22px] min-w-[26px] px-1.5 align-middle transition-colors shrink-0 cursor-pointer touch-manipulation after:content-[''] after:absolute after:-inset-2 sm:after:-inset-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      fx
    </button>
  );
}

/**
 * Tira compacta de una sola línea que deja visible la fórmula y su origen
 * sin inflar la altura de las tarjetas ni desbordar los dashboards.
 */
export function FxLine({ id, item = null, prefix = '', className = '' }) {
  const ctx = useFormulaInspector();
  if (!ctx) return null;
  const target = item || (id ? ctx.byId[id] : null);
  if (!target) return null;

  const text = target.shortEquation || target.equation;
  const handleClick = (e) => {
    e.stopPropagation();
    ctx.openFormula(id || target.id, item, e.currentTarget);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={`Ver origen y pasos de: ${target.title}`}
      className={`no-print w-full min-w-0 min-h-[40px] sm:min-h-[34px] flex items-center justify-between gap-2 rounded-lg border border-line/80 bg-sunken/70 hover:bg-brand-soft/70 hover:border-ok-border px-2.5 py-1.5 text-left transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      <span className="min-w-0 flex items-center gap-1.5 text-[10.5px] leading-snug text-muted">
        <span className="font-mono font-bold text-brand-dark shrink-0">fx</span>
        {prefix && <span className="font-sans font-medium text-ink/90 shrink-0">{prefix}</span>}
        <span className="font-mono truncate tabular-nums">{text}</span>
      </span>
      <span className="text-[10.5px] text-brand-dark font-semibold shrink-0 whitespace-nowrap group-hover:underline">
        ver pasos
      </span>
    </button>
  );
}

/**
 * Panel lateral (escritorio/tablet) / hoja compacta (móvil) con la derivación paso a paso
 * y el catálogo buscable de todas las fórmulas del paciente.
 */
function FormulaDrawer() {
  const ctx = useFormulaInspector();
  const [search, setSearch] = useState('');
  const panelRef = useRef(null);
  const closeBtnRef = useRef(null);

  const isOpen = Boolean(ctx?.isOpen);
  const mode = ctx?.mode || 'detail';
  const activeId = ctx?.activeId;
  const groupFilter = ctx?.groupFilter || 'all';
  const orderedItems = ctx?.orderedItems || [];
  const currentItem = ctx?.overrideItem || (activeId ? ctx?.byId?.[activeId] : null);

  const closeDrawer = ctx?.closeDrawer;
  const triggerElRef = ctx?.triggerElRef;

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const triggerToRestore = triggerElRef?.current || null;

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (closeDrawer) closeDrawer();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(panelRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
          .filter((el) => el.offsetParent !== null && !el.closest('[aria-hidden="true"]'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!panelRef.current.contains(document.activeElement)) {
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

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      window.requestAnimationFrame(() => {
        if (
          triggerToRestore &&
          triggerToRestore.isConnected &&
          !triggerToRestore.closest('[inert]') &&
          typeof triggerToRestore.focus === 'function'
        ) {
          triggerToRestore.focus();
        }
      });
    };
  }, [isOpen, closeDrawer, triggerElRef]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedItems.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.source} ${item.equation} ${item.shortEquation || ''} ${item.sourceDetail || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [orderedItems, groupFilter, search]);

  if (!isOpen || !ctx) return null;

  const currentIdx = currentItem ? orderedItems.findIndex((it) => it.id === currentItem.id) : -1;
  const prevItem = currentIdx > 0 ? orderedItems[currentIdx - 1] : null;
  const nextItem = currentIdx >= 0 && currentIdx < orderedItems.length - 1 ? orderedItems[currentIdx + 1] : null;
  const groupMeta = (gid) => FORMULA_GROUPS.find((g) => g.id === gid);

  const navigateDetail = (item) => {
    if (!item) return;
    ctx.setOverrideItem(null);
    ctx.setActiveId(item.id);
    ctx.setMode('detail');
  };

  const ps = ctx.patientSummary || {};

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch justify-end no-print"
      role="presentation"
    >
      {/* Backdrop */}
      <div
        className="app-drawer-backdrop fixed inset-0 backdrop-blur-[2px] transition-opacity"
        aria-hidden="true"
        onClick={ctx.closeDrawer}
      />

      {/* Drawer / Sheet */}
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fx-drawer-title"
        className="relative z-10 flex flex-col w-full sm:max-w-lg h-[88dvh] sm:h-full max-h-[100dvh] bg-surface rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-line shadow-[var(--drawer-shadow)] overflow-hidden"
      >
        {/* Manija visual móvil */}
        <div className="sm:hidden flex justify-center pt-2 pb-1 bg-sunken/80 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-line" />
        </div>

        {/* Cabecera sticky */}
        <header className="px-4 sm:px-5 py-3 border-b border-line bg-sunken/80 shrink-0 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-dark">
                <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-brand-soft border border-ok-border text-brand-dark">fx</span>
                <span>Trazabilidad de cálculos</span>
              </div>
              <h2 id="fx-drawer-title" className="font-display text-base font-bold text-ink leading-snug mt-1 line-clamp-2">
                {mode === 'catalog'
                  ? `Fórmulas del expediente (${orderedItems.length})`
                  : (currentItem?.title || 'Detalle de fórmula')}
              </h2>
              <div className="text-[11px] text-muted mt-0.5 truncate tabular-nums">
                <strong className="text-ink font-semibold">{ps.name}</strong>
                {ps.exp ? ` · Exp. ${ps.exp}` : ''}
                {` · ${ps.ageLabel} · ${ps.sexLabel}`}
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={ctx.closeDrawer}
              aria-label="Cerrar panel de fórmulas"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl text-muted hover:text-ink hover:bg-surface-high transition-colors shrink-0 touch-manipulation"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Conmutador compacto: Detalle | Catálogo */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-line bg-surface p-0.5 gap-0.5">
              <button
                type="button"
                aria-pressed={mode === 'detail'}
                disabled={!currentItem}
                onClick={() => ctx.setMode('detail')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors min-h-[40px] sm:min-h-[34px] disabled:opacity-40 touch-manipulation ${
                  mode === 'detail'
                    ? 'bg-brand text-brand-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Paso a paso
              </button>
              <button
                type="button"
                aria-pressed={mode === 'catalog'}
                onClick={() => ctx.setMode('catalog')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] touch-manipulation ${
                  mode === 'catalog'
                    ? 'bg-brand text-brand-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <List className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Todas ({orderedItems.length})</span>
              </button>
            </div>
            {mode === 'detail' && currentItem && (
              <span className="pill na text-[10.5px] py-0.5 px-2 max-w-full truncate">
                {groupMeta(currentItem.group)?.label || 'Clínico'}
              </span>
            )}
          </div>
        </header>

        {/* Cuerpo desplazable */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {mode === 'detail' && currentItem ? (
            <>
              {/* Resultado en vivo */}
              <div className="p-3.5 rounded-xl bg-sunken border border-line flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                    Resultado en este paciente
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-ink mt-0.5">
                    {currentItem.result || 'Pendiente de datos'}
                  </div>
                </div>
                {currentItem.flag && (
                  <span className={`pill ${currentItem.flag.level || 'na'}`}>
                    {currentItem.flag.dir && <span aria-hidden="true">{currentItem.flag.dir}</span>}
                    {currentItem.flag.label}
                  </span>
                )}
              </div>

              {/* Origen / Fuente */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <BookOpen className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
                  <span>Origen y referencia</span>
                </div>
                <div className="p-3 rounded-xl bg-brand-soft/45 border border-ok-border/70 text-xs text-ink leading-relaxed">
                  <div className="font-semibold text-brand-dark">{currentItem.source}</div>
                  {currentItem.sourceDetail && (
                    <p className="text-muted mt-1 text-[11.5px] leading-relaxed">{currentItem.sourceDetail}</p>
                  )}
                </div>
              </div>

              {/* Fórmula simbólica */}
              <div className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Fórmula utilizada
                </div>
                <div className="p-3 rounded-xl bg-sunken border border-line font-mono text-xs text-ink leading-relaxed break-words select-all">
                  {currentItem.equation}
                </div>
              </div>

              {/* Proceso paso a paso */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Proceso paso a paso
                </div>

                {currentItem.steps && currentItem.steps.length > 0 ? (
                  <ol className="space-y-2">
                    {currentItem.steps.map((step, idx) => (
                      <li
                        key={idx}
                        className="p-3 rounded-xl bg-surface border border-line flex items-start gap-2.5"
                      >
                        <span className="w-5 h-5 rounded-full bg-brand-soft text-brand-dark border border-ok-border font-mono text-[10.5px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className="text-xs font-semibold text-ink">{step.label}</span>
                            {step.result && (
                              <span className="font-mono tabular-nums text-xs font-semibold text-brand">
                                {step.result}
                              </span>
                            )}
                          </div>
                          {step.expr && (
                            <div className="font-mono tabular-nums text-[11px] text-muted leading-snug break-words">
                              {step.expr}
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="p-3.5 rounded-xl bg-sunken border border-dashed border-line text-xs text-muted flex items-start gap-2">
                    <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{currentItem.missingText || 'Complete los datos requeridos para ver la sustitución numérica paso a paso.'}</span>
                  </div>
                )}
              </div>

              {/* Notas clínicas / auditoría */}
              {currentItem.notes && currentItem.notes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Notas clínicas y criterios
                  </div>
                  <ul className="space-y-1.5">
                    {currentItem.notes.map((n, i) => {
                      const isAuditWarn = n.toLowerCase().includes('discrep') || n.toLowerCase().includes('nota técnica de auditoría');
                      return (
                        <li
                          key={i}
                          className={`p-2.5 rounded-xl border text-[11.5px] leading-relaxed flex items-start gap-2 ${
                            isAuditWarn
                              ? 'bg-warn-soft/70 border-warn-border text-ink'
                              : 'bg-sunken/70 border-line text-muted'
                          }`}
                        >
                          {isAuditWarn ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-warn shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-brand shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                          <span>{n}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          ) : (
            /* MODO CATÁLOGO COMPACTO */
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar fórmula, autor o variable..."
                  aria-label="Buscar fórmula en el catálogo"
                  className="inp pl-9 pr-11 min-h-[44px] lg:min-h-[40px] text-base lg:text-sm [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] lg:min-h-[40px] lg:min-w-[40px] flex items-center justify-center text-muted hover:text-ink"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Filtros por módulo */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => ctx.setGroupFilter('all')}
                  aria-pressed={groupFilter === 'all'}
                  className={`px-3 min-h-[36px] sm:min-h-[30px] rounded-full text-[11px] font-medium border transition-colors touch-manipulation ${
                    groupFilter === 'all'
                      ? 'bg-brand text-brand-ink border-brand'
                      : 'bg-sunken border-line text-muted hover:text-ink'
                  }`}
                >
                  Todas
                </button>
                {FORMULA_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => ctx.setGroupFilter(g.id)}
                    aria-pressed={groupFilter === g.id}
                    className={`px-3 min-h-[36px] sm:min-h-[30px] rounded-full text-[11px] font-medium border transition-colors touch-manipulation ${
                      groupFilter === g.id
                        ? 'bg-brand text-brand-ink border-brand'
                        : 'bg-sunken border-line text-muted hover:text-ink'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              {/* Lista densa de fórmulas */}
              <div className="grid gap-2">
                {filteredCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateDetail(item)}
                    className="w-full text-left p-3 rounded-xl bg-surface hover:bg-sunken border border-line hover:border-brand/50 transition-colors grid gap-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-ink leading-snug min-w-0">{item.title}</span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-brand-dark text-right max-w-full sm:max-w-[52%] break-words">
                        {item.result || '—'}
                      </span>
                    </div>
                    <div className="font-mono text-[10.5px] text-muted truncate">
                      {item.shortEquation || item.equation}
                    </div>
                    <div className="text-[10.5px] text-muted truncate">
                      {item.source}
                    </div>
                  </button>
                ))}
                {filteredCatalog.length === 0 && (
                  <p className="text-xs text-muted text-center py-6">
                    No se encontraron fórmulas para «{search}».
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Pie de navegación */}
        {mode === 'detail' && (prevItem || nextItem) && (
          <footer className="px-4 sm:px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-line bg-sunken/70 shrink-0 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!prevItem}
              onClick={() => navigateDetail(prevItem)}
              className="btn btn-sm min-h-[44px] sm:min-h-[38px] px-3 text-xs disabled:opacity-35"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline truncate max-w-[140px]">{prevItem ? prevItem.title : 'Anterior'}</span>
              <span className="sm:hidden">Anterior</span>
            </button>
            <button
              type="button"
              disabled={!nextItem}
              onClick={() => navigateDetail(nextItem)}
              className="btn btn-sm min-h-[44px] sm:min-h-[38px] px-3 text-xs disabled:opacity-35"
            >
              <span className="hidden sm:inline truncate max-w-[140px]">{nextItem ? nextItem.title : 'Siguiente'}</span>
              <span className="sm:hidden">Siguiente</span>
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </footer>
        )}
      </aside>
    </div>
  );
}
