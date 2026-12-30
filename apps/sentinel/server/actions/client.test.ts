import { describe, expect, it, vi } from 'vitest';

import { describeTransportError, fetchJobs } from './client.ts';

describe('describeTransportError', () => {
  it('keeps the undici cause when fetch only says fetch failed', () => {
    const cause = new Error('Connect Timeout Error');
    cause.name = 'ConnectTimeoutError';
    Object.assign(cause, { code: 'UND_ERR_CONNECT_TIMEOUT' });
    const err = new TypeError('fetch failed', { cause });

    expect(describeTransportError(err)).toBe(
      'fetch failed ConnectTimeoutError Connect Timeout Error UND_ERR_CONNECT_TIMEOUT',
    );
  });
});

it('uses individual step timestamps and runner labels, leaving queued work untimed', async () => {
  const started = '2026-02-01T10:00:00Z',
    stopped = '2026-02-01T10:03:00Z';
  const responses = new Map<string, unknown>([
    [
      '/api/v1/repos/org/project/actions/runs/10/jobs',
      [
        { id: 7, name: 'CI', runs_on: ['build-docker'], status: 'success' },
        { id: 8, name: 'Release', runs_on: ['windows-2025'], status: 'waiting' },
      ],
    ],
    [
      '/api/v1/repos/org/project/actions/jobs/7',
      { id: 7, status: 'success', steps: [{ started }, { stopped }, { started: '0001-01-01T00:00:00Z' }] },
    ],
  ]);
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url) => Response.json(responses.get(new URL(String(url)).pathname)));
  try {
    expect(await fetchJobs('org', 'project', 10)).toMatchObject([
      { location: 'Shockwave', start: Date.parse(started), end: Date.parse(stopped) },
      { location: 'Windows', start: null, end: null },
    ]);
  } finally {
    mock.mockRestore();
  }
});
