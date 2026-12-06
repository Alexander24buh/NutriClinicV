import React, { useState } from 'react';
import {
  Pill as PillIcon, Plus, Edit2, Trash2, AlertTriangle, ShieldAlert,
  Sparkles, Check, Clock, ChevronDown, ChevronUp, Info, HeartHandshake, AlertCircle
} from 'lucide-react';
import {
  MED_CATEGORIES, MEAL_RELATIONS, COMMON_DRUGS_CATALOG,
  formatMedListToReadableText
} from '../data/drugFoodInteractions.js';

const MEAL_OPTIONS = [
  { k: 'des', label: 'Desayuno', short: 'Des' },
  { k: 'c1', label: 'Merienda AM', short: 'M-AM' },
  { k: 'alm', label: 'Almuerzo', short: 'Alm' },
  { k: 'c2', label: 'Merienda PM', short: 'M-PM' },
  { k: 'cen', label: 'Cena', short: 'Cen' }
];

export default function MedicationsSection({ p, c, set, upd }) {
  const medList = Array.isArray(p.gen?.medList) ? p.gen.medList : [];
  const medAlerts = (c && c.medAlerts) || { byType: { coordinacion: [], cruce_patologia: [], sinergia: [] }, totalAlerts: 0, disclaimer: '' };

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [activeFilter, setActiveFilter] = useState('todos'); // 'todos' | 'coordinacion' | 'cruce' | 'sinergia'
  const [showNotes, setShowNotes] = useState(false);

  // Form State
  const initialForm = {
    nombre: '',
    categoria: 'Antihipertensivo',
    dosisFrecuencia: '',
    relacionComidas: 'con_comidas',
    tiemposComida: [],
    observacion: ''
  };
  const [form, setForm] = useState(initialForm);

  // Abrir formulario para agregar
  const handleOpenAdd = () => {
    setForm(initialForm);
    setEditingId(null);
    setIsFormOpen(true);
  };

  // Abrir formulario para editar
  const handleEdit = (item) => {
    setForm({
      nombre: item.nombre || '',
      categoria: item.categoria || 'Otro',
      dosisFrecuencia: item.dosisFrecuencia || '',
      relacionComidas: item.relacionComidas || 'con_comidas',
      tiemposComida: Array.isArray(item.tiemposComida) ? item.tiemposComida : [],
      observacion: item.observacion || ''
    });
    setEditingId(item.id);
    setIsFormOpen(true);
  };

  // Guardar medicamento
  const handleSave = (e) => {
    e.preventDefault();
    if (!form.nombre.trim()) return;

    const newItem = {
      id: editingId || ('med-' + Math.random().toString(36).slice(2, 9)),
      nombre: form.nombre.trim(),
      categoria: form.categoria,
      dosisFrecuencia: form.dosisFrecuencia.trim(),
      relacionComidas: form.relacionComidas,
      tiemposComida: form.tiemposComida,
      observacion: form.observacion.trim()
    };

    let updatedList;
    if (editingId) {
      updatedList = medList.map(m => m.id === editingId ? newItem : m);
    } else {
      updatedList = [...medList, newItem];
    }

    upd(prev => {
      let next = { ...prev };
      if (!next.gen) next.gen = {};
      next.gen.medList = updatedList;
      // Sincronizar un resumen legible en gen.meds para compatibilidad
      next.gen.meds = formatMedListToReadableText(updatedList);
      return next;
    });

    setIsFormOpen(false);
    setEditingId(null);
    setForm(initialForm);
  };

  // Eliminar medicamento (confirmado)
  const handleDelete = (id) => {
    const updatedList = medList.filter(m => m.id !== id);
    upd(prev => {
      let next = { ...prev };
      if (!next.gen) next.gen = {};
      next.gen.medList = updatedList;
      next.gen.meds = formatMedListToReadableText(updatedList);
      return next;
    });
    setConfirmDeleteId(null);
  };

  // Pre-llenar desde el catálogo rápido
  const handleSelectPreset = (preset) => {
    setForm({
      nombre: preset.nombre,
      categoria: preset.categoria,
      dosisFrecuencia: preset.dosisFrecuencia,
      relacionComidas: preset.relacionComidas,
      tiemposComida: preset.tiemposDefault || [],
      observacion: preset.observacion || ''
    });
  };

  // Toggle tiempo de comida
  const toggleMealTime = (k) => {
    setForm(prev => {
      const exists = prev.tiemposComida.includes(k);
      return {
        ...prev,
        tiemposComida: exists
          ? prev.tiemposComida.filter(x => x !== k)
          : [...prev.tiemposComida, k]
      };
    });
  };

  const cruceList = medAlerts.byType?.cruce_patologia || [];
  const coordList = medAlerts.byType?.coordinacion || [];
  const sinergiaList = medAlerts.byType?.sinergia || [];

  return (
    <section className="card p-5 sm:p-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5 pb-4 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-brand-soft text-brand shrink-0">
            <PillIcon className="w-5 h-5 text-brand" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="h2 mb-0">Medicamentos y Suplementos</h2>
              <span className="pill ok num tabular-nums">
                {medList.length} {medList.length === 1 ? 'fármaco' : 'fármacos'}
              </span>
              {medAlerts.totalAlerts > 0 && (
                <span className={`pill ${cruceList.length > 0 ? 'crit' : 'warn'} num tabular-nums`}>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {medAlerts.totalAlerts} {medAlerts.totalAlerts === 1 ? 'alerta' : 'alertas'}
                </span>
              )}
            </div>
            <p className="text-xs text-muted mt-1">
              Monitoreo estructurado de fármacos, horarios de comidas, sinergias y cruces con la dieta RIISS
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-primary btn-sm min-h-[42px] flex items-center gap-1.5"
            onClick={handleOpenAdd}
          >
            <Plus className="w-4 h-4" /> Agregar medicamento
          </button>
        </div>
      </div>

      {/* Formulario Modal / Colapsible para Agregar o Editar */}
      {isFormOpen && (
        <form onSubmit={handleSave} className="mb-6 p-5 rounded-2xl bg-sunken border border-line grid gap-4 animate-fadeIn">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <span className="text-sm font-semibold text-brand">
              {editingId ? 'Editar Medicamento / Suplemento' : 'Nuevo Medicamento / Suplemento'}
            </span>
            <button
              type="button"
              className="btn btn-sm min-h-[42px] text-xs"
              onClick={() => { setIsFormOpen(false); setEditingId(null); }}
            >
              Cerrar
            </button>
          </div>

          {/* Sugerencias Rápidas de Fármacos Clínicos Habituales */}
          {!editingId && (
            <div>
              <div className="eyebrow mb-2">Sugerencias rápidas de fármacos habituales (clic para autocompletar)</div>
              <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2.5 bg-surface rounded-xl border border-line">
                {COMMON_DRUGS_CATALOG.map((catItem) => (
                  <button
                    key={catItem.nombre}
                    type="button"
                    className="chipbtn text-xs"
                    onClick={() => handleSelectPreset(catItem)}
                  >
                    + {catItem.nombre}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="lbl">Nombre del fármaco o suplemento *</label>
              <input
                type="text"
                required
                className="inp text-sm"
                placeholder="Ej. Carbonato de calcio, Amlodipino, Metformina"
                value={form.nombre}
                onChange={e => setForm({ ...form, nombre: e.target.value })}
              />
            </div>

            <div>
              <label className="lbl">Categoría farmacológica</label>
              <select
                className="inp text-sm"
                value={form.categoria}
                onChange={e => setForm({ ...form, categoria: e.target.value })}
              >
                {MED_CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="lbl">Dosis y frecuencia</label>
              <input
                type="text"
                className="inp text-sm"
                placeholder="Ej. 500 mg cada 8 h con las comidas"
                value={form.dosisFrecuencia}
                onChange={e => setForm({ ...form, dosisFrecuencia: e.target.value })}
              />
            </div>

            <div>
              <label className="lbl">Relación con las comidas</label>
              <select
                className="inp text-sm"
                value={form.relacionComidas}
                onChange={e => setForm({ ...form, relacionComidas: e.target.value })}
              >
                {MEAL_RELATIONS.map(r => (
                  <option key={r.k} value={r.k}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Tiempos de Comida Programados */}
          <div>
            <label className="lbl mb-2">Tiempos de comida asociados (coordinación horaria)</label>
            <div className="flex flex-wrap gap-2">
              {MEAL_OPTIONS.map(mo => {
                const active = form.tiemposComida.includes(mo.k);
                return (
                  <button
                    key={mo.k}
                    type="button"
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-brand text-brand-ink border-brand shadow-sm'
                        : 'bg-surface hover:bg-brand-soft border-line text-ink'
                    }`}
                    onClick={() => toggleMealTime(mo.k)}
                  >
                    {active ? '✓ ' : ''}{mo.label}
                  </button>
                );
              })}
            </div>
            <p className="hint">
              Seleccione en qué tiempos de comida se debe tomar este medicamento para sincronizarlo con el menú del paciente.
            </p>
          </div>

          <div>
            <label className="lbl">Observaciones o cuidados clínicos adicionales</label>
            <input
              type="text"
              className="inp text-sm"
              placeholder="Ej. Tomar con el primer bocado; no tomar con leche o té"
              value={form.observacion}
              onChange={e => setForm({ ...form, observacion: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-line">
            <button
              type="button"
              className="btn btn-sm min-h-[42px]"
              onClick={() => { setIsFormOpen(false); setEditingId(null); }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm min-h-[42px] flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" /> {editingId ? 'Guardar cambios' : 'Agregar fármaco'}
            </button>
          </div>
        </form>
      )}

      {/* Lista de Medicamentos Activos */}
      <div className="mb-6">
        {medList.length === 0 ? (
          <div className="p-6 rounded-2xl bg-sunken border border-line text-center">
            <PillIcon className="w-8 h-8 text-muted mx-auto mb-2 opacity-60" />
            <p className="text-sm font-semibold text-ink">No hay medicamentos o suplementos agregados aún</p>
            <p className="text-xs text-muted max-w-md mx-auto mt-1 mb-4">
              Agregue los medicamentos que toma el paciente para activar la verificación automática de sinergias, precauciones con la dieta RIISS y horarios con las comidas.
            </p>
            <button
              type="button"
              className="btn btn-sm btn-primary min-h-[42px] inline-flex items-center gap-1.5"
              onClick={handleOpenAdd}
            >
              <Plus className="w-4 h-4" /> Agregar primer medicamento
            </button>
          </div>
        ) : (
          <div className="grid gap-3">
            {medList.map((m) => {
              const relObj = MEAL_RELATIONS.find(r => r.k === m.relacionComidas);
              const mealPills = (m.tiemposComida || []).map(tk => {
                const opt = MEAL_OPTIONS.find(o => o.k === tk);
                return opt ? opt.short : tk;
              });

              return (
                <div
                  key={m.id}
                  className="p-4 rounded-xl border border-line bg-surface hover:border-brand/50 transition-colors flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-ink">{m.nombre}</span>
                      <span className="pill na">{m.categoria}</span>
                      {relObj && (
                        <span className={`pill ${
                          m.relacionComidas === 'con_comidas'
                            ? 'ok'
                            : m.relacionComidas === 'en_ayunas'
                            ? 'warn'
                            : 'na'
                        }`}>
                          {relObj.label.split('(')[0]}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-muted">
                      {m.dosisFrecuencia && (
                        <span><strong className="text-ink">Dosis:</strong> {m.dosisFrecuencia}</span>
                      )}
                      {mealPills.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-brand font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Tiempos: {mealPills.join(', ')}</span>
                        </span>
                      )}
                    </div>

                    {m.observacion && (
                      <p className="text-xs text-muted mt-2 bg-sunken px-3 py-1 rounded-lg border border-line inline-block">
                        {m.observacion}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {confirmDeleteId === m.id ? (
                      <div className="flex items-center gap-2" role="group" aria-label={`Confirmar eliminación de ${m.nombre}`}>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger min-h-[42px] px-3 text-xs font-semibold"
                          onClick={() => handleDelete(m.id)}
                        >
                          ¿Eliminar?
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm min-h-[42px] px-3 text-xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm min-h-[42px] min-w-[42px] px-2.5 text-muted hover:text-brand"
                          title="Editar medicamento"
                          aria-label={`Editar ${m.nombre}`}
                          onClick={() => { setConfirmDeleteId(null); handleEdit(m); }}
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger min-h-[42px] min-w-[42px] px-2.5"
                          title="Eliminar medicamento"
                          aria-label={`Eliminar ${m.nombre}`}
                          onClick={() => setConfirmDeleteId(m.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECCIÓN DE ALERTAS Y SINERGIAS FÁRMACO–ALIMENTO (Formato Píldora Limpio) */}
      <div className="mt-5 pt-5 border-t border-line">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand shrink-0" />
            <h3 className="h3 mb-0">Alertas y Sinergias Fármaco–Alimento</h3>
          </div>

          {/* Filtros rápidos en píldoras */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              className={`min-h-[42px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                activeFilter === 'todos' ? 'bg-brand text-brand-ink border-brand font-semibold' : 'bg-surface border-line text-muted hover:text-ink'
              }`}
              onClick={() => setActiveFilter('todos')}
            >
              Todos (<span className="num tabular-nums">{medAlerts.totalAlerts}</span>)
            </button>
            <button
              type="button"
              className={`min-h-[42px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                activeFilter === 'coordinacion' ? 'bg-warn-soft text-warn border-warn-border font-semibold' : 'bg-surface border-line text-muted hover:text-ink'
              }`}
              onClick={() => setActiveFilter('coordinacion')}
            >
              Coordinación (<span className="num tabular-nums">{coordList.length}</span>)
            </button>
            <button
              type="button"
              className={`min-h-[42px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                activeFilter === 'cruce' ? 'bg-crit-soft text-crit border-crit-border font-semibold' : 'bg-surface border-line text-muted hover:text-ink'
              }`}
              onClick={() => setActiveFilter('cruce')}
            >
              Cruces RIISS (<span className="num tabular-nums">{cruceList.length}</span>)
            </button>
            <button
              type="button"
              className={`min-h-[42px] px-3.5 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                activeFilter === 'sinergia' ? 'bg-ok-soft text-brand-dark border-ok-border font-semibold' : 'bg-surface border-line text-muted hover:text-ink'
              }`}
              onClick={() => setActiveFilter('sinergia')}
            >
              Sinergias (<span className="num tabular-nums">{sinergiaList.length}</span>)
            </button>
          </div>
        </div>

        {medAlerts.totalAlerts === 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill ok">
              <Check className="w-3.5 h-3.5 shrink-0" /> Sin interacciones críticas
            </span>
            <span className="text-xs text-muted">
              No se detectaron interferencias farmacológicas con los datos ingresados actualmente.
            </span>
          </div>
        ) : (
          <div className="grid gap-3">
            {/* 1. Cruces con Patología o Dieta RIISS (Píldora coral suave) */}
            {(activeFilter === 'todos' || activeFilter === 'cruce') && cruceList.map(alert => (
              <div
                key={alert.id}
                className="p-4 rounded-xl border border-line bg-surface space-y-2 text-xs text-ink"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="pill crit">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    {alert.titulo}
                  </span>
                  <span className="pill na">{alert.med}</span>
                </div>
                <p className="text-muted leading-relaxed">{alert.mensaje}</p>
                <div className="text-ink font-medium">
                  <span className="text-crit">Acción clínica:</span> {alert.accion}
                </div>
              </div>
            ))}

            {/* 2. Coordinación con Comidas y Horarios (Píldora ámbar suave) */}
            {(activeFilter === 'todos' || activeFilter === 'coordinacion') && coordList.map(alert => (
              <div
                key={alert.id}
                className="p-4 rounded-xl border border-line bg-surface space-y-2 text-xs text-ink"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="pill warn">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {alert.titulo}
                  </span>
                  <span className="pill na">{alert.med}</span>
                </div>
                <p className="text-muted leading-relaxed">{alert.mensaje}</p>
                <div className="text-ink font-medium">
                  <span className="text-warn">Recomendación dietética:</span> {alert.accion}
                </div>
              </div>
            ))}

            {/* 3. Sinergia y Apoyo Nutricional (Píldora esmeralda suave) */}
            {(activeFilter === 'todos' || activeFilter === 'sinergia') && sinergiaList.map(alert => (
              <div
                key={alert.id}
                className="p-4 rounded-xl border border-line bg-surface space-y-2 text-xs text-ink"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="pill ok">
                    <HeartHandshake className="w-3.5 h-3.5 shrink-0" />
                    {alert.titulo}
                  </span>
                  <span className="pill na">{alert.med}</span>
                </div>
                <p className="text-muted leading-relaxed">{alert.mensaje}</p>
                <div className="text-ink font-medium">
                  <span className="text-ok">Sinergia con alimentos:</span> {alert.accion}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Aviso de Prudencia Clínica */}
        <div className="mt-4 p-3 rounded-xl bg-sunken border border-line text-xs text-muted flex items-start gap-2">
          <Info className="w-4 h-4 text-muted shrink-0 mt-0.5" />
          <p className="leading-relaxed">{medAlerts.disclaimer}</p>
        </div>
      </div>

      {/* Notas adicionales de medicamentos (Retrocompatibilidad con texto libre) */}
      <div className="mt-4 pt-3">
        <button
          type="button"
          className="text-xs font-medium text-brand hover:underline inline-flex items-center gap-1 min-h-[42px]"
          onClick={() => setShowNotes(!showNotes)}
        >
          {showNotes ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showNotes ? 'Ocultar texto libre / notas generales de medicamentos' : 'Ver / editar texto libre o notas clínicas de medicamentos'}</span>
        </button>

        {showNotes && (
          <div className="mt-2 pt-3 border-t border-line">
            <textarea
              className="inp text-xs"
              rows={2}
              placeholder="Texto libre de medicamentos y suplementos..."
              value={p.gen?.meds || ''}
              onChange={e => set('gen.meds', e.target.value)}
            />
          </div>
        )}
      </div>
    </section>
  );
}
