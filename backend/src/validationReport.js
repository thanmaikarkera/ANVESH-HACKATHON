import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RESULTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../validation/results.json');

export function loadValidationResults() {
  if (!fs.existsSync(RESULTS)) return { available: false, message: 'Run `npm run validate` to generate validation results.' };
  return { available: true, ...JSON.parse(fs.readFileSync(RESULTS, 'utf8')) };
}
