import { spawnSync } from 'child_process';
import * as path from 'path';

const BACKEND_ROOT = path.join(__dirname, '../..');

describe('production dependency audit', () => {
  it('reports no moderate, high, or critical production vulnerabilities', () => {
    const result = spawnSync('npm', ['audit', '--omit=dev', '--legacy-peer-deps', '--json'], {
      cwd: BACKEND_ROOT,
      encoding: 'utf8',
    });

    const report = JSON.parse(result.stdout);
    expect(report.metadata?.vulnerabilities).toEqual(expect.objectContaining({
      moderate: expect.any(Number),
      high: expect.any(Number),
      critical: expect.any(Number),
    }));
    const counts = report.metadata.vulnerabilities;

    expect(counts.moderate).toBe(0);
    expect(counts.high).toBe(0);
    expect(counts.critical).toBe(0);
  }, 60000);
});
