import { describe, expect, it, vi } from 'vitest';

vi.mock('@dark-avian-labs/server-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@dark-avian-labs/server-kit')>()),
  log: vi.fn(),
}));

vi.mock('./manifest.ts', () => ({
  downloadAndParseManifest: vi.fn(async () => {
    throw new Error('HTTP 503');
  }),
}));

import { downloadLocalizedExports } from './pipeline.ts';

describe('downloadLocalizedExports', () => {
  it('turns a failing German manifest into a warning instead of failing the sync', async () => {
    const report = vi.fn();
    const outcome = await downloadLocalizedExports(report);
    expect(outcome.downloaded).toEqual([]);
    expect(outcome.warnings).toEqual([expect.stringContaining('Localized manifest (de) unavailable')]);
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ step: 'download', message: expect.stringContaining('Warning:') }),
    );
    expect(report.mock.calls.every(([status]) => status.error === undefined)).toBe(true);
  });
});
