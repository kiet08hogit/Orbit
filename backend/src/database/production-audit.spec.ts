import { spawnSync } from 'child_process';
import * as path from 'path';

const BACKEND_ROOT = path.join(__dirname, '../..');

describe('production dependency audit', () => {
  it('reports no moderate, high, or critical production vulnerabilities', () => {
    const result = spawnSync('npm', ['audit', '--omit=dev', '--legacy-peer-deps', '--json'], {
      cwd: BACKEND_ROOT,
      encoding: 'utf8',
    });

    const report = JSON.parse(result.stdout || '{}');
    const counts = report.metadata?.vulnerabilities ?? {};

    expect(counts.moderate ?? 0).toBe(0);
    expect(counts.high ?? 0).toBe(0);
    expect(counts.critical ?? 0).toBe(0);
  }, 60000);
});
