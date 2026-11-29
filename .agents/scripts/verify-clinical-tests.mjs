import { spawnSync } from 'child_process';

const isWin = process.platform === 'win32';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

const result = spawnSync(npxCmd, ['vitest', 'run', '--reporter=json'], {
  encoding: 'utf-8',
  shell: true,
  cwd: process.cwd()
});

if (result.status === 0) {
  // Todos los tests pasaron exitosamente. Salir silenciosamente con código 0.
  process.exit(0);
}

// Si hubo fallo, parsear el error para dar un resumen clínico preciso
let summary = 'Una o más pruebas unitarias clínicas no pasaron la validación matemática.';
try {
  const jsonStart = result.stdout.indexOf('{');
  const jsonEnd = result.stdout.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd !== -1) {
    const parsed = JSON.parse(result.stdout.slice(jsonStart, jsonEnd + 1));
    const failedTests = [];
    if (parsed.testResults) {
      for (const suite of parsed.testResults) {
        for (const test of suite.assertionResults || []) {
          if (test.status === 'failed') {
            failedTests.push(test.title || test.fullName);
          }
        }
      }
    }
    if (failedTests.length > 0) {
      summary = `Tests fallidos: ${failedTests.join('; ')}`;
    }
  }
} catch {
  if (result.stderr) {
    summary = result.stderr.trim().slice(0, 200);
  } else if (result.stdout) {
    summary = result.stdout.trim().slice(0, 200);
  }
}

// Imprimir en stdout una sola línea JSON válida requerida por el hook
const hookResponse = {
  decision: "continue",
  reason: `FALLO EN AUDITORÍA MATEMÁTICA CLÍNICA: ${summary}. Corrige la fórmula en el código fuente antes de finalizar. No modifiques los valores esperados del test.`
};

console.log(JSON.stringify(hookResponse));
process.exit(0);
