---
name: "NutriClínica — Sistema de Diseño"
source: "Google Stitch MCP (projects/950086730761166924 · NutriClínica Web App)"
description: "Sistema de diseño clínico, limpio y fresco en blanco (#FFFFFF), verde salvia suave (#F0FDF4) y verde bosque (#15803D), optimizado para lectura prolongada y uso táctil en PC y tablet."
---

# NutriClínica — Sistema de Diseño (`DESIGN.md`)

> Extraído del proyecto de Stitch **NutriClínica Web App** (`projects/950086730761166924` · `NutriClínica - Design System`, actualizado el 2026-12-06) y enriquecido con las reglas clínicas de ergonomía visual de NutriClínica.

## 1. Visión General

NutriClínica es una aplicación web de nutrición clínica y planificación dietética pensada para consultas de nutrición clínica general, hospitalaria, pediátrica, geriátrica y control metabólico. La interfaz adopta un estilo **Minimalista y Clínico Moderno** con jerarquía tipográfica clara, tarjetas modulares de esquinas redondeadas (`16px`) y tablas compactas con cifras alineadas (`tabular-nums`). El objetivo es transmitir calma, rigor clínico y frescura sin fatiga visual durante sesiones prolongadas en escritorio o tablet.

---

## 2. Paleta de Colores

La paleta parte de tres colores base de marca: **Blanco** (`#FFFFFF`) como superficie de tarjetas, **Verde Salvia Suave** (`#F0FDF4`) para el fondo de la aplicación, encabezados de tablas y contenedores secundarios, y **Verde Bosque** (`#15803D`) para acciones primarias, estados activos y acentos clínicos.

| Token | Hex | Uso clínico / UI |
| :--- | :--- | :--- |
| `blanco` / `surface` | `#FFFFFF` | Lienzo principal de tarjetas y paneles elevados |
| `verde-salvia` / `surface-container` | `#F0FDF4` | Fondo general de la aplicación, cabeceras de tabla y tarjetas de resumen |
| `surface-container-low` | `#F6FFF2` | Filas alternas suaves (*zebra striping*) y hover sutil en tarjetas interactivas |
| `primary-container` / `surface-container-high` | `#E7F4EB` | Botones secundarios, ítems activos de navegación y píldoras de estado óptimo |
| `on-primary-container` | `#003916` | Texto de alto contraste sobre `primary-container` |
| `verde-bosque` / `primary` / `success` | `#15803D` | Botones primarios, indicadores activos y adecuación normal |
| `on-primary` | `#FFFFFF` | Texto e íconos sobre `primary` |
| `on-surface` | `#131E19` | Texto principal (verde pizarra muy oscuro, evita el contraste agresivo del negro puro) |
| `on-surface-variant` / `secondary` | `#3E4943` | Texto secundario, subtítulos y etiquetas de campo |
| `outline` | `#6E7A73` | Contornos de controles interactivos (checkboxes, focus secundario) |
| `outline-variant` | `#D9E6DD` | Bordes sutiles de tarjetas, divisores y tablas |
| `warning` | `#B45309` | Ámbar clínico para alertas de precaución (en píldoras suaves `bg-amber-50 text-amber-800 border-amber-200`) |
| `error` / `error-container` | `#BA1A1A` / `#FFDAD6` | Coral/rojo suave para alertas clínicas críticas (`bg-rose-50 text-rose-800 border-rose-200` / `#410002`) |

### Modo Oscuro — Oscuro Botánico (Stitch `node_588508800205632623`)

Implementado en `:root[data-theme="dark"]` y `@media (prefers-color-scheme: dark)` (`src/index.css`), con interruptor claro/oscuro persistido en `localStorage` (`nutriclinica_theme`).

| Token | Hex | Uso clínico / UI |
| :--- | :--- | :--- |
| `bg` / `surface-dim` / `surface-container` | `#0F1A14` | Fondo principal botánico oscuro y cabeceras de tabla |
| `surface` | `#15231B` | Tarjetas modulares, barra lateral y paneles elevados |
| `sunken` / `surface-container-low` | `#1B2C22` | Filas alternas suaves (*zebra striping*) y contenedores internos |
| `surface-high` / `surface-container-high` | `#22362B` | Superficies destacadas y pie de tabla |
| `ink` / `on-surface` | `#E6F2EB` | Texto principal |
| `muted` / `on-surface-variant` | `#A8C2B3` | Texto secundario, etiquetas y subtítulos |
| `line` / `outline-variant` | `#2B4235` | Bordes sutiles y divisores |
| `outline` | `#6B8A78` | Contornos interactivos |
| `brand` / `primary` / `success` | `#4CD47D` | Botones primarios, indicadores activos y adecuación normal |
| `brand-ink` / `on-primary` | `#052E16` | Texto e íconos sobre `brand` |
| `brand-soft` / `primary-container` | `#163824` | Ítems activos de navegación, botones secundarios y píldoras óptimas |
| `brand-dark` / `on-primary-container` | `#B8F5CC` | Texto de alto contraste sobre `brand-soft` |
| `ok-border` | `#2E5E42` | Borde sutil para píldoras óptimas (`bg-ok-soft`) |
| `warning` / `warn-soft` / `warn-border` | `#FBBF24` / `#33250B` / `#593E11` | Ámbar clínico para alertas de precaución |
| `crit` / `crit-soft` / `crit-border` | `#F87171` / `#451A1A` / `#7F1D1D` | Alertas clínicas críticas |
| `low` / `low-soft` / `low-border` | `#93C5FD` / `#142544` / `#1E3A6D` | Indicadores informativos / déficit bajo |

---

## 3. Tipografía

| Rol | Familia | Pesos | Uso |
| :--- | :--- | :--- | :--- |
| **Display / Encabezados** | `Red Hat Display` | 600, 700 | Títulos de vista (`24px`–`36px`) y encabezados de módulo (`20px`) |
| **Cuerpo / UI / Etiquetas** | `Commissioner` | 400, 500, 600 | Títulos de tarjeta (`16px`), labels (`12px`–`14px`), textos clínicos (`13px`–`14px`) |
| **Cifras clínicas / Tabular** | `Reddit Mono` | 500, 600 | Cálculos clínicos, kcal, gramos, g/kg, IMC, porcentajes y tablas de intercambios |

### Escala tipográfica (Stitch)
- `display-md`: Red Hat Display · `36px` / `44px` · `700` · `-0.5px` (móvil: `28px` / `36px`)
- `headline-lg`: Red Hat Display · `24px` / `32px` · `600` · `-0.25px`
- `headline-md`: Red Hat Display · `20px` / `28px` · `600`
- `title-md`: Commissioner · `16px` / `24px` · `600`
- `title-sm`: Commissioner · `14px` / `20px` · `600`
- `body-md`: Commissioner · `14px` / `20px` · `400`
- `body-sm`: Commissioner · `13px` / `18px` · `400`
- `label-lg`: Commissioner · `14px` / `20px` · `500`
- `label-md`: Commissioner · `12px` / `16px` · `500`
- `label-sm`: Commissioner · `11px` / `14px` · `500`
- `mono-md`: Reddit Mono · `13px` / `18px` · `500` · `font-variant-numeric: tabular-nums`

---

## 4. Bordes, Elevación y Tarjetas

- **Jerarquía tonal sobre sombras pesadas:** Tarjetas blancas (`bg-white`) descansando sobre el fondo verde salvia suave (`bg-[#F0FDF4]`), delimitadas por un borde fino (`border border-[#D9E6DD]`) y sombra ambiental mínima (`shadow-sm`).
- **Radios de esquina:**
  - Tarjetas y paneles modulares: `16px` (`rounded-2xl` / token `lg` en Stitch).
  - Botones táctiles, inputs, selects y contenedores de tabla: `12px` (`rounded-xl` / token `md` en Stitch).
  - Píldoras de alerta, badges y chips: `9999px` (`rounded-full`).
  - Controles pequeños (checkboxes, mini-tags): `6px` (`rounded-md`).
- **Transiciones:** `120ms ease-out` para hover/active/estados; `220ms cubic-bezier(0.2, 0, 0, 1)` para paneles y colapso del menú lateral.

---

## 5. Reglas de Diseño Clínico y Ergonomía (NutriClínica)

1. **Barra fija superior con los 4 datos clave (*Sticky Summary*):**
   - Contenedor fijo `sticky top-0 z-30` con fondo blanco translúcido (`bg-white/90 backdrop-blur-md`) y borde inferior sutil (`border-b border-[#D9E6DD]`).
   - Muestra en tiempo real los 4 indicadores del paciente activo en formato compacto:
     1. **Peso (Actual / Seco)** (`kg`)
     2. **IMC** (`kg/m²` + estado compacto)
     3. **Calorías Totales (VCT)** (`kcal/día`)
     4. **Proteína** (`g totales` y `g/kg`)
2. **Números alineados (`tabular-nums`):**
   - Todos los resultados de cálculos clínicos, antropometría, macronutrientes, adecuaciones (`%`) y columnas numéricas de la tabla de intercambios aplican `tabular-nums` (`font-variant-numeric: tabular-nums`) y fuente mono/tabular para perfecta alineación vertical.
3. **Alertas en formato "píldora" (*Badges*):**
   - Sustituir banners masivos por píldoras compactas (`rounded-full px-3 py-1 text-xs font-medium inline-flex items-center gap-1.5`) con ícono discreto y colores semánticos suaves:
     - **Esmeralda suave:** rangos normales / meta alcanzada (`bg-[#E7F4EB] text-[#003916] border border-[#BBDFC5]`).
     - **Ámbar suave:** precaución / ajuste sugerido (`bg-amber-50 text-amber-800 border border-amber-200`).
     - **Coral suave:** alertas clínicas críticas como riesgo de realimentación o interacciones fármaco-nutriente (`bg-rose-50 text-rose-800 border border-rose-200`).
4. **Espacio en blanco y respiro táctil:**
   - Separación entre tarjetas: `gap-5` o `gap-6`.
   - Relleno interno de tarjetas: `p-5` o `p-6`.
   - Altura mínima táctil en inputs, selects y botones: `min-h-[42px]` (o `min-h-[44px]` en acciones primarias).
5. **Cero desbordamiento horizontal (100% zoom):**
   - Sin anchos fijos rígidos (`w-[...]`) que ensanchen la vista.
   - Contenedores fluidos (`w-full max-w-7xl mx-auto`), grillas responsivas (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`) y envoltorio `overflow-x-auto` en toda tabla ancha (intercambios, plan de 7 días, comparativos).
