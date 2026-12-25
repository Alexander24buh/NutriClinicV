import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Leer payload del hook Stop desde stdin (si existe) para evitar bucles o ejecuciones fuera de turno
let hookInput = {};
try {
  const rawInput = fs.readFileSync(0, 'utf8');
  if (rawInput && rawInput.trim()) {
    hookInput = JSON.parse(rawInput);
  }
} catch {
  // Sin stdin o JSON no disponible: continuar normalmente en pruebas manuales
}

if (
  hookInput.terminationReason === 'USER_CANCELED' ||
  hookInput.fullyIdle === false
) {
  process.exit(0);
}

const rawRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const realRoot = typeof fs.realpathSync.native === 'function' ? fs.realpathSync.native(rawRoot) : rawRoot;
// Vitest 4 en Windows falla con "Cannot read properties of undefined (reading 'config')" si cwd usa unidad en minúscula (c:\)
const repoRoot = /^[a-z]:/.test(realRoot) ? realRoot[0].toUpperCase() + realRoot.slice(1) : realRoot;
const vitestEntry = path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs');

if (!fs.existsSync(vitestEntry)) {
  if (!hookInput.continuationActive) {
    console.log(JSON.stringify({
      decision: 'continue',
      reason: `ERROR DE HOOK CLÍNICO: No se encontró ${vitestEntry}. Ejecuta npm install antes de finalizar.`
    }));
  }
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [vitestEntry, 'run', '--reporter=json', '--pool=forks', '--no-file-parallelism'],
  {
    encoding: 'utf-8',
    shell: false,
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024
  }
);

if (!result.error && result.status === 0) {
  // Todos los tests pasaron exitosamente. Salir silenciosamente con código 0.
  process.exit(0);
}

// Parsear salida JSON (pruebas fallidas o errores de carga de suite) sin enmascarar la causa real
const stdout = typeof result.stdout === 'string' ? result.stdout : '';
const stderr = typeof result.stderr === 'string' ? result.stderr : '';
let parsedFailedTests = [];
let suiteErrors = [];
try {
  const jsonStart = stdout.indexOf('{');
  const jsonEnd = stdout.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd !== -1) {
    const parsed = JSON.parse(stdout.slice(jsonStart, jsonEnd + 1));
    if (Array.isArray(parsed.testResults)) {
      for (const suite of parsed.testResults) {
        if (suite.status === 'failed' && suite.message) {
          const suiteName = path.basename(suite.name || 'suite');
          suiteErrors.push(`${suiteName}: ${String(suite.message).replace(/\s+/g, ' ').slice(0, 180)}`);
        }
        for (const test of suite.assertionResults || []) {
          if (test.status === 'failed') {
            parsedFailedTests.push(test.title || test.fullName);
          }
        }
      }
    }
  }
} catch {
  // Se manejará abajo con el diagnóstico crudo
}

let reason;
if (parsedFailedTests.length > 0) {
  reason = `FALLO EN AUDITORÍA MATEMÁTICA CLÍNICA: Tests fallidos: ${parsedFailedTests.join('; ')}. Corrige la fórmula en el código fuente antes de finalizar. No modifiques los valores esperados del test.`;
} else if (suiteErrors.length > 0) {
  reason = `ERROR DE CARGA EN SUITES VITEST (status=${result.status ?? 'null'}): ${suiteErrors[0]}${stderr ? ` | stderr: ${stderr.trim().replace(/\s+/g, ' ').slice(0, 180)}` : ''}`;
} else if (result.error) {
  reason = `ERROR EJECUTANDO VITEST (status=${result.status ?? 'null'}, signal=${result.signal ?? 'none'}): ${result.error.message}`;
} else {
  const detail = (stderr || stdout).trim().replace(/\s+/g, ' ').slice(0, 300) || `exit status ${result.status ?? 'null'}`;
  reason = `ERROR EJECUTANDO PRUEBAS CLÍNICAS (status=${result.status ?? 'null'}): ${detail}`;
}

// Evitar bucle infinito si el mismo fallo de entorno vuelve a ocurrir tras continuación
if (parsedFailedTests.length === 0 && hookInput.continuationActive) {
  process.exit(0);
}

// Imprimir en stdout una sola línea JSON válida requerida por el hook
console.log(JSON.stringify({
  decision: 'continue',
  reason
}));
process.exit(0);
