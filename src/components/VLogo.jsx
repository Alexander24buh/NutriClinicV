import React, { useId } from 'react';

export const V_VIEWBOX = '0 0 260 220';
export const V_ASPECT = 260 / 220;

// Geometría vectorial exacta trazada sobre el emblema botánico V original (sin texto ni eslogan).
// 1. Brazo verde izquierdo completo (tallo + hoja interior + hoja exterior con nervadura en espacio negativo real)
export const V_GREEN_FULL_D =
  'M2.3 3.1 ' +
  'Q3.3 2.4 17.1 3.7 ' +
  'Q30.9 5.1 38.8 7.2 ' +
  'Q46.7 9.3 55.7 13.3 ' +
  'Q64.7 17.3 71.5 22 ' +
  'Q78.3 26.8 84.8 33.3 ' +
  'Q91.3 39.8 95.5 45.5 ' +
  'Q99.7 51.3 103.2 58.3 ' +
  'Q106.7 65.3 109.8 75.2 ' +
  'Q112.9 85.1 118.5 118.5 ' +
  'Q124.1 151.9 129.1 173.9 ' +
  'Q134.1 195.9 136.9 205.1 ' +
  'Q139.7 214.3 139.3 215.1 ' +
  'Q138.9 215.9 131 216 ' +
  'Q123 216 121.2 214.8 ' +
  'Q119.3 213.7 115.1 190.9 ' +
  'Q110.9 168.1 104.9 141.6 ' +
  'Q98.9 115.1 94.3 102.2 ' +
  'Q89.7 89.3 84.2 78.8 ' +
  'Q78.7 68.3 72.5 60 ' +
  'Q66.3 51.8 49.5 34.8 ' +
  'Q65.4 56.2 74.2 72.5 ' +
  'Q81.8 86.5 88.8 111.2 ' +
  'Q93.9 130.1 95 137 ' +
  'Q96 144 95 146.9 ' +
  'L92.3 144.1 ' +
  'Q89.7 141.3 75.2 131.8 ' +
  'Q60.8 122.3 53.5 113.5 ' +
  'Q46.3 104.7 41.2 92.3 ' +
  'Q36.1 79.9 34 68 ' +
  'Q31.9 56.1 28.3 44.2 ' +
  'Q24.7 32.3 18.5 22.5 ' +
  'Q12.3 12.8 1.4 3.8 Z';

// 2. Brazo dorado derecho completo (tallo + hoja interior pequeña con nervadura real + hoja exterior mayor)
// Las tres puntas superiores quedan niveladas en y ≈ 3.4; el vértice inferior cierra a ras detrás del verde.
export const V_GOLD_FULL_D =
  'M247 3.5 ' +
  'Q253 3 258.9 4 ' +
  'L255.6 11.2 ' +
  'Q252.3 18.3 247.5 34.5 ' +
  'Q242.7 50.7 237.2 60.2 ' +
  'Q231.7 69.7 227 74.5 ' +
  'Q222.3 79.3 216.5 83 ' +
  'Q210.7 86.7 196 92 ' +
  'Q181.3 97.3 180.3 98.3 ' +
  'Q179.3 99.3 173.8 113.8 ' +
  'Q168.3 128.3 154.6 170.6 ' +
  'Q140.9 212.9 139.2 215.1 ' +
  'L133.1 190 ' +
  'Q133.1 188.1 146.5 150 ' +
  'Q159.9 111.9 161.9 102.4 ' +
  'Q163.9 92.9 164.5 83 ' +
  'Q165 73 163.5 63.5 ' +
  'Q161.9 54.1 145.6 24.4 ' +
  'Q154.6 42.2 158.7 64.6 ' +
  'L150.7 59.9 ' +
  'Q142.8 55.3 138 49 ' +
  'Q133.3 42.7 131.7 37.3 ' +
  'Q130.1 31.9 130 24.5 ' +
  'Q129.9 17.1 127.4 3.4 ' +
  'L130.5 3.8 ' +
  'Q133.7 4.3 139.2 6.8 ' +
  'Q144.7 9.3 149.7 12.8 ' +
  'Q154.6 16.4 157.7 19.8 ' +
  'Q160.7 23.3 164.3 31.2 ' +
  'Q167.9 39.1 168.5 48 ' +
  'Q169.1 56.9 172.7 71.6 ' +
  'L176 59.9 ' +
  'Q179.3 48.3 181.3 44.3 ' +
  'Q183.3 40.3 188.5 33.5 ' +
  'Q193.8 26.8 200 22 ' +
  'Q206.3 17.3 212.8 13.8 ' +
  'Q219.3 10.3 230.2 7.2 ' +
  'Q241.1 4.1 247 3.5 Z';

// 3. Una sola nervadura/brillo champán continuo que nace suave en el tallo dorado y afina hacia la punta
// (cero cortes ni superposiciones con esquinas duras)
export const V_GOLD_BIG_VEIN_RIBBON_D =
  'M161 126 ' +
  'Q170 98 180.5 78.5 ' +
  'Q192.5 56 207.5 42 ' +
  'Q219 31.2 232 22.5 ' +
  'Q221 33.2 211 44.5 ' +
  'Q197.5 60 187.5 80.5 ' +
  'Q177.5 100.5 166.5 127 Z';

// Trazos guía de la animación de formación progresiva (sin costuras ni puntas separadas)
export const V_ANIM_GREEN_SPINE = 'M130 218 Q112 135 88 62 Q64 24 2 3';
export const V_ANIM_GREEN_LEAF_SWEEP = 'M8 7 Q28 42 42 84 Q60 122 97 148';
export const V_ANIM_GOLD_SPINE = 'M136 218 Q156 144 172 88 Q204 34 259 3';
export const V_ANIM_GOLD_SMALL_LEAF_SWEEP = 'M169 78 Q154 44 127 2';

/**
 * Emblema botánico V (solo el logo, sin texto ni subtítulos).
 * variant: 'color' (default) | 'mono' | 'badge-light' | 'badge-dark'
 */
export default function VLogo({
  size = 40,
  variant = 'color',
  className = '',
  title = 'V',
  decorative = false,
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gGradId = `${uid}-vg`;
  const yGradId = `${uid}-vy`;
  const rGradId = `${uid}-vr`;
  const monoMaskId = `${uid}-mm`;

  const isBadge = variant === 'badge-light' || variant === 'badge-dark';
  const isMono = variant === 'mono' || variant === 'badge-dark';
  const width = isBadge ? size : Math.round(size * V_ASPECT * 10) / 10;
  const height = size;

  const greenFill = isMono
    ? (variant === 'badge-dark' ? '#F3F4EA' : 'currentColor')
    : `url(#${gGradId})`;
  const goldFill = isMono
    ? (variant === 'badge-dark' ? '#F3F4EA' : 'currentColor')
    : `url(#${yGradId})`;

  const innerMark = (
    <>
      <defs>
        {!isMono ? (
          <>
            <linearGradient id={gGradId} x1="16" y1="6" x2="132" y2="215" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--v-green-top, #89BC5E)" />
              <stop offset="52%" stopColor="var(--v-green-mid, #659D50)" />
              <stop offset="100%" stopColor="var(--v-green-bot, #437844)" />
            </linearGradient>
            <linearGradient id={yGradId} x1="250" y1="6" x2="136" y2="214" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--v-gold-top, #DAC976)" />
              <stop offset="52%" stopColor="var(--v-gold-mid, #BFA95B)" />
              <stop offset="100%" stopColor="var(--v-gold-bot, #968139)" />
            </linearGradient>
            <linearGradient id={rGradId} x1="230" y1="24" x2="162" y2="126" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--v-vein-tip, #F7F7EF)" stopOpacity="0.96" />
              <stop offset="42%" stopColor="var(--v-vein-mid, #EFE5B5)" stopOpacity="0.88" />
              <stop offset="78%" stopColor="var(--v-vein-low, #D4C37A)" stopOpacity="0.46" />
              <stop offset="100%" stopColor="var(--v-vein-low, #B7A252)" stopOpacity="0" />
            </linearGradient>
          </>
        ) : (
          <mask id={monoMaskId}>
            <rect x="0" y="0" width="260" height="220" fill="white" />
            <path d={V_GOLD_BIG_VEIN_RIBBON_D} fill="black" />
          </mask>
        )}
      </defs>

      {/* Brazo dorado derecho + hoja interior + hoja mayor derecha */}
      <g mask={isMono ? `url(#${monoMaskId})` : undefined}>
        <path d={V_GOLD_FULL_D} fill={goldFill} />
        {!isMono && <path d={V_GOLD_BIG_VEIN_RIBBON_D} fill={`url(#${rGradId})`} />}
      </g>

      {/* Brazo verde izquierdo + hoja izquierda (superpuesto a ras en el vértice inferior) */}
      <path d={V_GREEN_FULL_D} fill={greenFill} />
    </>
  );

  if (isBadge) {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 260 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        role={decorative ? undefined : 'img'}
        aria-hidden={decorative ? true : undefined}
        aria-label={decorative ? undefined : title}
      >
        <rect
          width="260"
          height="260"
          rx="58"
          fill={variant === 'badge-dark' ? '#304D3B' : '#F2F3E5'}
        />
        <g transform="translate(26, 39) scale(0.8)">
          {innerMark}
        </g>
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={V_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : title}
    >
      {innerMark}
    </svg>
  );
}
