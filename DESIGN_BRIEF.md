# V (NutriClínica) — Design Brief para Google Stitch

> Contexto completo de UI/UX y sistema visual de la aplicación real **V** (nutrición clínica y planificación dietética), listo para rediseñar la navegación hacia un **menú hamburguesa (`☰`) lateral** y simplificar la interfaz sin perder ninguna función clínica.

---

## 1. Objetivo del Rediseño

- **Producto:** **V** — aplicación web clínica de nutrición y planificación dietética en español (consulta general, hospitalaria, pediátrica, gestacional y control metabólico).
- **Dispositivos objetivo:** Celular (`< 640 px`), Tablet (`640–1024 px`) y Escritorio (`≥ 1280 px`).
- **Dirección de navegación deseada:**
  - Sustituir la barra de pestañas horizontales + barra lateral fija de pacientes por un **drawer/menú lateral desplegable mediante botón hamburguesa (`☰`)** (y en escritorio, opcionalmente colapsable a barra delgada de íconos).
  - Unificar en ese menú lateral la navegación de los **6 módulos clínicos**, el **selector/lista de pacientes**, la **copia de seguridad** (Exportar/Importar JSON) y las acciones de **cuenta / sesión**, liberando el máximo ancho útil para formularios y tablas.
  - Reducir la altura total de la cabecera fija (actualmente se apilan hasta 3–4 barras) para dar más espacio vertical al área de trabajo clínica.
- **Tono visual:** Minimalista, clínico moderno, calmado, legible en sesiones prolongadas y cómodo para uso táctil (áreas interactivas de `44 px` mínimo en móvil y tablet).

---

## 2. Sistema Visual Exacto (Modo Claro y Modo Oscuro Botánico)

### 2.1 Tipografías
| Rol | Familia | Pesos | Uso |
| :--- | :--- | :--- | :--- |
| **Display / Encabezados** | `Red Hat Display` | 600, 700 | Títulos de vista (`h2`, `h3`) y encabezados de reporte |
| **Cuerpo / UI / Etiquetas** | `Commissioner` | 400, 500, 600, 700 | Texto general (`14 px` base), etiquetas, botones y navegación |
| **Cifras clínicas / Tabular** | `Reddit Mono` | 400, 500, 600 | Datos numéricos alineados con `font-variant-numeric: tabular-nums` |

### 2.2 Paleta Exacta — Modo Claro (por defecto)
| Token | Hex | Uso |
| :--- | :--- | :--- |
| `bg` | `#F0FDF4` | Fondo general de la aplicación (verde salvia suave) y cabeceras de tabla |
| `surface` | `#FFFFFF` | Tarjetas modulares, barra superior, paneles y modales |
| `sunken` | `#F6FFF2` | Filas alternas suaves (*zebra*), contenedores internos y tarjetas secundarias |
| `surface-high` | `#E7F4EB` | Pie de tabla, hover de botones secundarios y superficies elevadas |
| `ink` | `#131E19` | Texto principal (verde pizarra muy oscuro) |
| `muted` | `#3E4943` | Texto secundario, etiquetas, subtítulos y unidades |
| `line` | `#D9E6DD` | Bordes sutiles de tarjetas, inputs y divisores |
| `outline` | `#6E7A73` | Bordes en hover y controles interactivos |
| `brand` | `#15803D` | Acción primaria, estado activo, foco e indicadores principales |
| `brand-ink` | `#FFFFFF` | Texto e íconos sobre `brand` |
| `brand-soft` | `#E7F4EB` | Fondo de botones secundarios, ítem activo y chips seleccionados |
| `brand-dark` | `#003916` | Texto de alto contraste sobre `brand-soft` / `ok-soft` |
| `ok` / `ok-soft` / `ok-border` | `#15803D` / `#E7F4EB` / `#BBDFC5` | Estado normal / sincronizado / meta alcanzada |
| `warn` / `warn-soft` / `warn-border` | `#B45309` / `#FEF3C7` / `#FDE68A` | Precaución / pendiente / guardando |
| `crit` / `crit-soft` / `crit-border` | `#BA1A1A` / `#FFF1F2` / `#FECDD3` | Alerta clínica crítica / acción destructiva |
| `low` / `low-soft` / `low-border` | `#1D4ED8` / `#EFF6FF` / `#BFDBFE` | Indicador informativo / valor bajo |
| Macros (`m1` / `m2` / `m3`) | `#15803D` / `#0F766E` / `#D97706` | Barra y series de macronutrientes (Proteína / Carbohidratos / Lípidos) |

### 2.3 Paleta Exacta — Modo Oscuro (`Oscuro Botánico`)
| Token | Hex | Uso |
| :--- | :--- | :--- |
| `bg` | `#0F1A14` | Fondo general botánico oscuro y cabeceras de tabla |
| `surface` | `#15231B` | Tarjetas modulares, barra superior, paneles y modales |
| `sunken` | `#1B2C22` | Filas alternas suaves (*zebra*), contenedores internos y tarjetas secundarias |
| `surface-high` | `#22362B` | Pie de tabla y superficies elevadas |
| `ink` | `#E6F2EB` | Texto principal |
| `muted` | `#A8C2B3` | Texto secundario, etiquetas, subtítulos y unidades |
| `line` | `#2B4235` | Bordes sutiles de tarjetas, inputs y divisores |
| `outline` | `#6B8A78` | Bordes en hover y controles interactivos |
| `brand` | `#4CD47D` | Acción primaria, estado activo, foco e indicadores principales |
| `brand-ink` | `#052E16` | Texto e íconos sobre `brand` |
| `brand-soft` | `#163824` | Fondo de botones secundarios, ítem activo y chips seleccionados |
| `brand-dark` | `#B8F5CC` | Texto de alto contraste sobre `brand-soft` / `ok-soft` |
| `ok` / `ok-soft` / `ok-border` | `#4CD47D` / `#163824` / `#2E5E42` | Estado normal / sincronizado / meta alcanzada |
| `warn` / `warn-soft` / `warn-border` | `#FBBF24` / `#33250B` / `#593E11` | Precaución / pendiente / guardando |
| `crit` / `crit-soft` / `crit-border` | `#F87171` / `#451A1A` / `#7F1D1D` | Alerta clínica crítica / acción destructiva |
| `low` / `low-soft` / `low-border` | `#93C5FD` / `#142544` / `#1E3A6D` | Indicador informativo / valor bajo |
| Macros (`m1` / `m2` / `m3`) | `#4CD47D` / `#2DD4BF` / `#FBBF24` | Barra y series de macronutrientes |

- **Acentos del emblema SVG `V`:**
  - Claro: hoja verde `#79AD50 → #5E9549 → #3A6D3C`, rama dorada `#CBB559 → #B09843 → #87712D`, nervadura `#F5F6EC → #EDE1AC → #CBB86E`.
  - Oscuro: hoja verde `#A3D474 → #76B25E → #4B8850`, rama dorada `#EFE094 → #D4BD6A → #AD9643`, nervadura `#F7F3DE → #EEE2A8 → #D4C37A`.

### 2.4 Tarjetas, Bordes, Controles y Elevación
- **Tarjetas (`.card`):** fondo `surface`, borde `1px solid line`, radio `16px`, sombra ambiental mínima (`0 1px 2px rgba(19, 30, 25, 0.04)` en claro; `0 1px 3px rgba(0, 0, 0, 0.28)` en oscuro).
- **Inputs (`.inp`) y botones (`.btn`):** radio `12px`, altura mínima `42px` en escritorio y `44px` en móvil; variantes de botón: base, primaria (`brand`), secundaria (`brand-soft`) y peligro (`crit-soft`).
- **Selectores segmentados (`.seg`):** grupo horizontal de botones unidos con radio `12px` y borde `1px solid line`.
- **Píldoras / alertas (`.pill`, `.alert-pill`):** radio `9999px` (*full*), borde semántico `1px`, texto `12px` medio (`ok`, `warn`, `crit`, `low`, `na`).
- **Chips de acción rápida (`.chipbtn`):** radio `9999px`, fondo `sunken`, borde `line` (actualmente `38px` de alto; conviene subirlos a `44px` en móvil).
- **Tablas (`.table-responsive` + `.tbl`):** contenedor con scroll horizontal interno, radio `12px`, borde `1px solid line`, encabezado sticky en `bg`, filas pares en `sunken`, hover en `brand-soft`, columna sticky izquierda con sombra sutil y pie en `surface-high`.
- **Transiciones:** `120ms ease-out` para cambios de estado; `220ms` para paneles/layout.
- **Impresión:** al imprimir, la UI vuelve automáticamente a paleta clara sin barras ni sombras.

---

## 3. Controles Actuales en Barra Superior, Franja de Métricas y Panel Lateral

### 3.1 Barra superior (`Header`) — fija en diseño actual (no sticky)
- **Izquierda:**
  - Botón `Ocultar pacientes` / `Pacientes` (solo escritorio `≥ xl`).
  - Logo SVG **`V`** (`40px` alto) + título accesible oculto.
  - Badge de estado de guardado (`SaveStatusBadge`: `Guardando...`, `Nube · HH:MM` o `Local · HH:MM`).
  - Línea resumen de paciente activo (solo escritorio `≥ xl`: nombre · edad · sexo · etiqueta *ejemplo*).
- **Derecha:**
  - Botón `Expandir` / `Ancho normal` (solo `≥ md`, alterna `max-w-7xl` ↔ `max-w-screen-2xl`).
  - Botón primario `Generar nota` (abre modal de nota clínica editable en `.docx`).
  - Botón de cuenta profesional (avatar con iniciales + nombre en `≥ md`, o ícono de modo local).
  - Botón `Salir` (solo si hay sesión activa y pantalla `≥ sm`).
  - Botón interruptor de tema claro/oscuro (ícono Sol/Luna).
- **Fila inferior dentro del mismo `Header`:**
  - Pestañas horizontales con scroll en móvil: `1 Paciente`, `2 Valoración ABCD`, `3 Requerimientos`, `4 Diagnóstico PES`, `5 Plan y seguimiento`, `6 Reporte`.

### 3.2 Franja fija de métricas clínicas (`StickyPatientSummary` — `sticky top-0 z-30`)
Fondo translúcido (`surface` al 90 % + `backdrop-blur-md`) con borde inferior `line`:
- **Identidad del paciente activo** (visible en todos los tamaños): punto verde `brand`, nombre, expediente (`Exp: ...`), edad efectiva (años o meses en lactantes) y sexo (`Masc` / `Fem`).
- **4 tarjetas KPI compactas** en grilla `2×2` (móvil) / `4×1` (tablet y escritorio), cifras con `tabular-nums`:
  1. **Peso (Act / Seco):** `kg` actual y peso seco estimado.
  2. **IMC:** `kg/m²`, badge semántico de clasificación y opcional `seco`.
  3. **Calorías (VCT):** `kcal` totales y `kcal/kg` (`≥ md`).
  4. **Proteína:** `g` totales y `g/kg`.

### 3.3 Panel lateral de pacientes (`Sidebar`)
- **Escritorio (`≥ xl`):** columna izquierda fija y sticky (`16.5rem`), ocultable desde el `Header`.
- **Móvil y tablet (`< xl`):** barra horizontal compacta colapsable (`N pacientes · Exp: ...` + botón `Cambiar paciente ▾`) que despliega el mismo panel debajo de la franja de métricas.
- **Contenido del panel:**
  - Cabecera `Pacientes (N)` + píldora `Nube` / `Local`.
  - Buscador por nombre, expediente o diagnóstico.
  - Botón primario `Nuevo paciente`.
  - Lista desplazable de tarjetas de paciente (nombre, expediente, edad, sexo; estado activo resaltado en `brand-soft`).
  - Bloque **Copia de seguridad:** botones `Exportar` e `Importar` (JSON).
  - Bloque **Sesión activa** (nombre + correo) + botón `Mi cuenta y nube` / `Modo local` + botón `Cerrar sesión`.

---

## 4. Los 6 Módulos Reales de la Aplicación

### Módulo 1 — Paciente
- **Propósito:** Registro de identificación clínica/hospitalaria, antecedentes, medicamentos, condición obstétrica, documentos adjuntos y gestión del expediente.
- **Bloques y campos principales (layout 8 / 4 columnas en escritorio):**
  - *Columna principal (8 col):*
    - **Datos generales:** Nombre completo, Edad (años / meses), Sexo, Fecha de consulta, No. de expediente, Servicio/Unidad hospitalaria, No. Cama, DEIH, Día Evol., Responsable de la nota, **Diagnóstico médico** (con botón de asistencia *Ordenar y limpiar diagnósticos* + deshacer), Motivo de consulta, Antecedentes personales y familiares.
    - **Medicamentos y Suplementos:** lista estructurada con sugerencias rápidas y tarjeta de **Alertas y Sinergias Fármaco–Alimento**.
    - **Condición Obstétrica / Embarazo** (condicional sexo femenino): checkbox de embarazo, semanas gestacionales y peso pregestacional.
  - *Columna lateral (4 col):*
    - Tarjetas contextuales de **Modelo Activo** (Gestación / Pediatría / alerta si falta sexo).
    - **Documentos clínicos adjuntos** (gestión de archivos del paciente).
    - **Gestión del expediente:** botón destructivo `Eliminar paciente` con confirmación en línea.

### Módulo 2 — Valoración ABCD
- **Propósito:** Evaluación integral en 4 sub-módulos con selector segmentado superior (`A Antropometría`, `B Bioquímica`, `C Clínica`, `D Dietética`).
- **A · Antropometría:**
  - **Gráficas interactivas** (curvas de crecimiento pediátricas o curva gestacional y calibrador visual de IMC).
  - **Peso y talla:** peso actual, talla/longitud recumbente, peso habitual, campos pediátricos (perímetro cefálico, técnica de medición) y periodo de cambio de peso.
  - **Calculadora de peso seco** (con pestañas internas para edema/ascitis/amputación).
  - **Circunferencias** (cintura, cadera, brazo) y **Pliegues cutáneos** (tricipital, bicipital, subescapular, suprailíaco).
  - Columna derecha (4 col): tarjeta destacada de **IMC** con badge + lista vertical de **Indicadores antropométricos** (peso seco, cambio %, peso ideal, rango saludable, peso ajustado, cintura, ICC, CMB, AMB, AMBc, % grasa).
- **B · Bioquímica:**
  - Cabecera con botón **Escanear laboratorios** (cámara / imagen / PDF), **Fecha de exámenes**, **Buscador e ingreso rápido** y **filtros por panel bioquímico**.
  - Tablas/entradas de parámetros de química sanguínea + sección de **Hemograma (Biometría Hemática)**.
  - Tarjetas resumen: **TFG estimada**, **Calcio corregido**, **RTL**, **Anemia (orientativa)** y **Hallazgos alterados**.
- **C · Clínica:**
  - Alerta condicional de **riesgo de síndrome de realimentación** (tarjeta con píldoras semánticas).
  - Dos tarjetas de checkboxes en paralelo: **Síntomas digestivos** y **Patologías coexistentes**.
  - **Exploración física enfocada en nutrición:** pérdida muscular, grasa subcutánea, edema, ascitis, fuerza de prensión, hidratación, piel/cabello/uñas, cavidad oral y otros hallazgos.
  - Tarjetas de tamizaje clínico: **NRS-2002**, **MNA**, **GLIM** y resumen de **Tamizaje de desnutrición**.
- **D · Dietética:**
  - **Recordatorio de 24 horas** por tiempos de comida (hora + alimentos/preparación/cantidad).
  - **Adecuación de la ingesta** (ingesta habitual, energía y proteína estimadas + métricas de % adecuación).
  - **Hábitos** (apetito, agua, alcohol, tabaco, suplementos, alergias/intolerancias, actividad física).
  - **Frecuencia de consumo habitual** (tarjetas en móvil / tabla en tablet y escritorio) + notas dietéticas.

### Módulo 3 — Requerimientos
- **Propósito:** Estimación energética, hídrica y distribución de macronutrientes diarios.
- **Bloques y campos principales (layout 8 / 4 columnas):**
  - *Columna principal (8 col):*
    - Tarjetas contextuales condicionales: **Prescripción Gestación**, **Prescripción Pediátrica**, alerta de **Síndrome de Realimentación** y panel de control **RIISS** (con selector de base de cálculo y botón *Sincronizar macros*).
    - **Gasto energético:** selector de fórmula, peso de cálculo, energía por kilo, factores de actividad, estrés y ETA, ajuste por objetivo y líquidos.
    - **Distribución de macronutrientes:** selector segmentado (`%` vs `g/kg`), presets rápidos, filas para Proteínas, Carbohidratos y Lípidos y botón de ajuste por diferencia.
  - *Columna lateral (4 col):*
    - Tarjeta destacada de **Valor calórico total (VCT)**.
    - Tarjeta de **Macronutrientes diarios** con barra visual proporcional de 3 colores (`m1`, `m2`, `m3`) y cifras tabulares.

### Módulo 4 — Diagnóstico PES
- **Propósito:** Redacción estructurada y gestión de diagnósticos nutricionales (Problema, Etiología, Signos y síntomas).
- **Bloques y campos principales (layout 7 / 5 columnas):**
  - *Izquierda (7 col):* selector agrupado de **Problema (P)** (+ opción personalizada), **Etiología (E)** con chips de sugerencias rápidas, **Signos y síntomas (S)** con chips generados desde la valoración del paciente y botones `Agregar al diagnóstico` / `Limpiar`.
  - *Derecha (5 col):* tarjeta de **Vista previa del enunciado PES** (`sunken`) y lista numerada de **Diagnósticos del paciente** con acciones `Editar diagnóstico` y `Quitar`.

### Módulo 5 — Plan y seguimiento
- **Propósito:** Prescripción de dieta hospitalaria/clínica, cálculo de intercambios, menú práctico, recomendaciones educativas y evolución ponderal.
- **Bloques principales (flujo vertical de ancho completo):**
  1. **Diagnóstico y Prescripción de Dieta (RISS)** con modal de manual de referencia.
  2. **1. Cálculo de Intercambios de Alimentos** (tabla compacta editable, cuadro de cuadre progresivo y total general).
  3. **2. Distribución por Tiempos de Comida** (matriz por grupo y tiempo de comida).
  4. **3. Menú Salvadoreño** (selector de nivel de costo, sugerencias, modal para *Intercambiar platillo*, guía de intercambios/tamaños y modal de personalización).
  5. **Objetivos del plan** (campo de metas y plazos).
  6. **Recomendaciones Específicas por Paciente** (guías clínicas y educativas por patología).
  7. **Seguimiento:** próxima cita, indicadores a monitorear, formulario rápido (`Fecha`, `Peso`, `Observaciones`, `Registrar`), tabla/tarjetas de controles registrados y gráfica tipo *sparkline* de **Peso (kg) por control**.

### Módulo 6 — Reporte
- **Propósito:** Vista previa lista para impresión/PDF y exportación clínica.
- **Barra de acciones superior:** `Generar nota nutricional (.docx)` (primaria), `Descargar PDF Clínico`, `Imprimir reporte`, `Copiar como texto` y aviso de estado.
- **Documento estructurado tipo ficha (`.paper`):**
  - Encabezado con emblema `V` y título *Valoración y plan nutricional*.
  - Secciones: *Identificación*, *A. Antropometría*, *B. Bioquímica* (incluye Hemograma), *C. Clínica y Seguridad* (Tamizaje, NRS-2002, GLIM, MNA), *D. Dietética*, *Diagnóstico nutricional (PES)*, *Diagnóstico y Clasificación de Dieta según RISS*, *Requerimientos*, *Plan nutricional* (tabla de 7 columnas), *Recomendaciones* y *Evolución del peso*.

---

## 5. Duplicaciones y Sobrecarga Visual Actual (Qué Simplificar en Stitch)

1. **Identidad del paciente repetida hasta 4 veces:** aparece en el `Header` (`≥ xl`), en `StickyPatientSummary`, en el banner discreto cuando el sidebar se oculta (`!sidebarVisible`) y parcialmente en la barra móvil de `Cambiar paciente ▾` (`Exp:`). → **Mantenerla en un solo lugar fijo compacto** (y en el encabezado del menú lateral cuando se abra).
2. **Estado de sincronización (`Nube` / `Local`) duplicado:** vive como `SaveStatusBadge` en el `Header` y nuevamente como píldora en la cabecera del `Sidebar`. → **Dejar un único indicador discreto** (p. ej. icono + tooltip/estado en la barra superior o dentro del drawer).
3. **Cuenta profesional y cierre de sesión duplicados (2–3 lugares):** botón de cuenta en `Header` + tarjeta `"Sesión activa"` y botón `"Mi cuenta y nube"` en `Sidebar`; botón `"Salir"` en `Header` + `"Cerrar sesión"` en `Sidebar`. → **Consolidar cuenta, perfil y cerrar sesión dentro del menú lateral (`☰`) o en un único popover de avatar.**
4. **Exceso de cromo de navegación y controles de espacio:** hoy conviven `Header` + fila de 6 pestañas horizontales + `StickyPatientSummary` + `Sidebar` fija (en escritorio) o barra colapsable de pacientes (en móvil). Esto generó 3 botones extra solo para ganar ancho (`Ocultar pacientes`, `Expandir` y `Mostrar lista de pacientes`). → **Reemplazar por una sola barra superior limpia (`☰` + logo `V` + acción principal + tema) + franja compacta de 4 KPIs + menú lateral `☰` con los 6 módulos, selector de pacientes, respaldos y cuenta.**
5. **Acción primaria `"Generar nota"` duplicada:** botón primario visible siempre en `Header` y repetido como botón primario dentro de `6 Reporte`. → **Definir jerarquía clara** (mantener acceso rápido compacto en cabecera o solo en `6 Reporte`, evitando dos botones primarios compitiendo en la misma vista).
6. **Apilamiento vertical extenso en `5 Plan y seguimiento` y `2 Valoración ABCD → B. Bioquímica`:**
   - En `Plan y seguimiento` se apilan 7 bloques largos en una sola página; dividir con sub-navegación limpia o pestañas internas (`Intercambios`, `Tiempos`, `Menú`, `Objetivos y Recs`, `Seguimiento`).
   - En `Bioquímica`, agrupar de forma más ordenada el escáner, fecha, buscador rápido y chips de panel para que no saturen la vista antes de los datos.
7. **Deuda visual menor a pulir en el rediseño:**
   - En `Gráficas` (Módulo 2A): suavizar/adaptar los polígonos pastel de las curvas gestacionales en modo oscuro y corregir el contraste de texto blanco sobre el segmento amarillo (`#eab308`) del calibrador de IMC.
   - En móvil (`< 640 px`): asegurar altura táctil de `44 px` en chips (`.chipbtn`) y vista de tarjetas apiladas para la tabla de 7 columnas del *Plan nutricional* en `6 Reporte`.
