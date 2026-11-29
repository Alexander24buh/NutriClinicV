# Protocolo obligatorio de doble auditoría (Clínica + UI/UX)

Cada vez que crees o modifiques código en NutriClínica:

1. Implementa los cambios solicitados.
2. Antes de entregar tu respuesta final, invoca en paralelo a los subagentes `nutricionista-auditor` (si el cambio toca lógica, fórmulas, cálculos o datos clínicos) y `ui-ux-auditor` (si el cambio toca componentes visuales, estilos, tablas, formularios o layout), pasándoles la lista exacta de archivos modificados.
3. Si alguno responde **RECHAZADO**, corrige todos los fallos bloqueantes y aplica las mejoras críticas de adaptabilidad (celular, tablet y PC).
4. Vuelve a invocar al auditor correspondiente para confirmar el veredicto **APROBADO** (máximo 2 rondas de corrección para evitar bucles).
5. Presenta al usuario un resumen claro de los cambios realizados y las observaciones o sugerencias clave de ambos auditores.

## Protección de pruebas clínicas
Está estrictamente prohibido modificar o debilitar las aserciones de `tests/clinical-audit.test.js` (o `.ts`) para forzar que pasen las pruebas. Si el hook `Stop` reporta un fallo, debes corregir exclusivamente la lógica de cálculo en `src/`.
