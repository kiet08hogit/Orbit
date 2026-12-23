import { spawnSync } from 'child_process';
import * as path from 'path';

const BACKEND_ROOT = path.join(__dirname, '../..');

describe('production dependency audit', () => {
  it('reports no moderate, high, or critical production vulnerabilities', () => {
    const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
      cwd: BACKEND_ROOT,
      encoding: 'utf8',
    });

    expect(result.error).toBeUndefined();
    const report = JSON.parse(result.stdout);
    const counts = report.metadata?.vulnerabilities;
    expect(counts).toEqual(expect.any(Object));

    expect(counts.moderate).toBe(0);
    expect(counts.high).toBe(0);
    expect(counts.critical).toBe(0);
  }, 60000);
});
