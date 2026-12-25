# Protocolo obligatorio de auditoría integral (Clínica + UI/UX + Backend + Seguridad)

Cada vez que crees o modifiques código en NutriClínica:

1. Implementa los cambios solicitados.
2. Antes de entregar tu respuesta final, invoca en paralelo a los subagentes correspondientes según el área afectada, pasándoles la lista exacta de archivos modificados:
   - `nutricionista-auditor`: si el cambio toca lógica, fórmulas, cálculos, requerimientos, dietocálculo o datos clínicos.
   - `ui-ux-auditor`: si el cambio toca componentes visuales, estilos, tablas, formularios, responsive design, accesibilidad o layout.
   - `backend-auditor`: si el cambio toca base de datos (Supabase), persistencia, autenticación, APIs de servidor (`api/`), Vercel, manejo de errores o exportación de archivos.
   - `security-auditor`: si el cambio toca autenticación, RLS/políticas de Supabase, Storage, secretos/variables de entorno, APIs (`api/`), CORS/cabeceras (`vercel.json`), renderizado HTML/impresión, importación/exportación de archivos, `localStorage` con datos sensibles o dependencias.
3. Si alguno responde **RECHAZADO**, corrige todos los fallos bloqueantes y aplica las mejoras críticas requeridas.
4. Vuelve a invocar al auditor correspondiente para confirmar el veredicto **APROBADO** (máximo 2 rondas de corrección para evitar bucles).
5. Presenta al usuario un resumen claro de los cambios realizados y las observaciones o sugerencias clave de los auditores involucrados.

## Protección de pruebas clínicas
Está estrictamente prohibido modificar o debilitar las aserciones de `tests/clinical-audit.test.js` (o `.ts`) para forzar que pasen las pruebas. Si el hook `Stop` reporta un fallo, debes corregir exclusivamente la lógica de cálculo en `src/`.
