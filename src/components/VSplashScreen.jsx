import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  V_VIEWBOX,
  V_GREEN_FULL_D,
  V_GOLD_FULL_D,
  V_GOLD_BIG_VEIN_RIBBON_D,
  V_ANIM_GREEN_SPINE,
  V_ANIM_GREEN_LEAF_SWEEP,
  V_ANIM_GOLD_SPINE,
  V_ANIM_GOLD_SMALL_LEAF_SWEEP,
} from './VLogo.jsx';

const prefersReducedMotion = () => {
  try {
    if (typeof window === 'undefined') return false;
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
};

/**
 * Animación de entrada donde el emblema botánico V se forma orgánicamente
 * desde el vértice inferior (solo el logo, sin texto ni eslogan).
 */
export default function VSplashScreen({ theme = 'light', onFinish }) {
  const [exiting, setExiting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [hidden, setHidden] = useState(() => prefersReducedMotion());
  const finishedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  const skipTimerRef = useRef(null);
  const exitTimerRef = useRef(null);
  const doneTimerRef = useRef(null);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const finishOnce = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setHidden(true);
    if (onFinishRef.current) onFinishRef.current();
  }, []);

  const handleSkip = useCallback(() => {
    if (finishedRef.current || skipTimerRef.current !== null) return;
    window.clearTimeout(exitTimerRef.current);
    window.clearTimeout(doneTimerRef.current);
    exitTimerRef.current = null;
    doneTimerRef.current = null;
    setSkipping(true);
    setExiting(true);
    skipTimerRef.current = window.setTimeout(() => {
      skipTimerRef.current = null;
      finishOnce();
    }, 240);
  }, [finishOnce]);

  useEffect(() => {
    if (hidden) {
      finishOnce();
      return undefined;
    }

    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      setExiting(true);
    }, 1520);

    doneTimerRef.current = window.setTimeout(() => {
      doneTimerRef.current = null;
      finishOnce();
    }, 1980);

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        handleSkip();
        return;
      }
      const target = e.target;
      const isInteractiveTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLButtonElement ||
        Boolean(target?.isContentEditable);
      if (!isInteractiveTarget && (e.key === 'Enter' || e.key === ' ')) {
        if (e.key === ' ') e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(exitTimerRef.current);
      window.clearTimeout(doneTimerRef.current);
      window.clearTimeout(skipTimerRef.current);
      exitTimerRef.current = null;
      doneTimerRef.current = null;
      skipTimerRef.current = null;
      window.removeEventListener('keydown', handleKey);
    };
  }, [hidden, finishOnce, handleSkip]);

  if (hidden) return null;

  const isDark = theme === 'dark';

  const gGradId = `${uid}-sg`;
  const yGradId = `${uid}-sy`;
  const rGradId = `${uid}-sr`;
  const sheenGradId = `${uid}-sh`;
  const gRevealMaskId = `${uid}-grm`;
  const yRevealMaskId = `${uid}-yrm`;
  const fullShapeClipId = `${uid}-fsc`;

  return (
    <div
      className={`v-splash ${exiting ? 'v-splash--exit' : ''} ${skipping ? 'v-splash--skip' : ''}`}
      data-theme-mode={isDark ? 'dark' : 'light'}
      onClick={handleSkip}
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">Iniciando V</span>

      {/* Halo botánico sutil de fondo */}
      <div className="v-splash__glow" aria-hidden="true" />

      <div className="v-splash__stage" aria-hidden="true">
        <svg
          className="v-splash__svg"
          viewBox={V_VIEWBOX}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={gGradId} x1="16" y1="6" x2="132" y2="215" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? '#A3D474' : '#79AD50'} />
              <stop offset="52%" stopColor={isDark ? '#76B25E' : '#5E9549'} />
              <stop offset="100%" stopColor={isDark ? '#4B8850' : '#3A6D3C'} />
            </linearGradient>

            <linearGradient id={yGradId} x1="250" y1="6" x2="136" y2="214" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? '#EFE094' : '#CBB559'} />
              <stop offset="52%" stopColor={isDark ? '#D4BD6A' : '#B09843'} />
              <stop offset="100%" stopColor={isDark ? '#AD9643' : '#87712D'} />
            </linearGradient>

            <linearGradient id={rGradId} x1="230" y1="24" x2="162" y2="126" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? '#F7F3DE' : '#F5F6EC'} stopOpacity="0.96" />
              <stop offset="42%" stopColor={isDark ? '#EEE2A8' : '#EDE1AC'} stopOpacity="0.88" />
              <stop offset="78%" stopColor="#CBB86E" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#B7A252" stopOpacity="0" />
            </linearGradient>

            <linearGradient id={sheenGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="45%" stopColor="#FFFDF5" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#FFF9DF" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            {/* Máscara continua del brazo verde: el tallo sube desde el vértice y luego la hoja fluye unida desde la punta */}
            <mask id={gRevealMaskId}>
              <path
                d={V_ANIM_GREEN_SPINE}
                fill="none"
                stroke="white"
                strokeWidth="44"
                strokeLinecap="round"
                pathLength="100"
                className="v-anim-draw v-anim-draw--green"
              />
              <path
                d={V_ANIM_GREEN_LEAF_SWEEP}
                fill="none"
                stroke="white"
                strokeWidth="84"
                strokeLinecap="round"
                pathLength="100"
                className="v-anim-draw v-anim-draw--green-leaf"
              />
            </mask>

            {/* Máscara continua del brazo dorado: el tallo y hoja mayor suben desde el vértice y luego brota la hoja menor */}
            <mask id={yRevealMaskId}>
              <path
                d={V_ANIM_GOLD_SPINE}
                fill="none"
                stroke="white"
                strokeWidth="86"
                strokeLinecap="round"
                pathLength="100"
                className="v-anim-draw v-anim-draw--gold"
              />
              <path
                d={V_ANIM_GOLD_SMALL_LEAF_SWEEP}
                fill="none"
                stroke="white"
                strokeWidth="56"
                strokeLinecap="round"
                pathLength="100"
                className="v-anim-draw v-anim-draw--gold-small"
              />
            </mask>

            {/* Clip exacto del emblema completo para el destello luminoso diagonal */}
            <clipPath id={fullShapeClipId}>
              <path d={V_GREEN_FULL_D} />
              <path d={V_GOLD_FULL_D} />
            </clipPath>
          </defs>

          {/* 0. Semilla / pulso de luz en el vértice inferior de la V */}
          <circle
            cx="134"
            cy="212"
            r="14"
            fill={isDark ? '#A3D474' : '#74AE54'}
            className="v-anim-vertex"
          />

          {/* 1. Brazo derecho dorado + brote interior revelados de forma continua */}
          <g mask={`url(#${yRevealMaskId})`}>
            <path d={V_GOLD_FULL_D} fill={`url(#${yGradId})`} />
            <path d={V_GOLD_BIG_VEIN_RIBBON_D} fill={`url(#${rGradId})`} className="v-anim-ribbon" />
          </g>

          {/* 2. Brazo izquierdo verde revelado sin costura ni punta bifurcada */}
          <g mask={`url(#${gRevealMaskId})`}>
            <path d={V_GREEN_FULL_D} fill={`url(#${gGradId})`} />
          </g>

          {/* 3. Destello luminoso diagonal al completarse la V */}
          <g clipPath={`url(#${fullShapeClipId})`}>
            <rect
              x="-140"
              y="-40"
              width="95"
              height="320"
              fill={`url(#${sheenGradId})`}
              className="v-anim-sheen"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}
