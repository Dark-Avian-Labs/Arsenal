import { describe, expect, it } from 'vitest';

import { parseIngestBody } from './ingestSchema.ts';

describe('parseIngestBody', () => {
  it('accepts process, http, and exit samples', () => {
    const parsed = parseIngestBody({
      samples: [
        {
          kind: 'process',
          appId: 'codex',
          cpu: 12.5,
          rssMb: 180,
          elu: 0.42,
          heapTotalMb: 200,
          heapExternalMb: 12,
          uptimeSec: 3600,
          gcP95Ms: 3.2,
        },
        {
          kind: 'http',
          appId: 'codex',
          method: 'GET',
          routePattern: '/api/items/:id',
          statusClass: '2xx',
          count: 3,
          latencyP95Ms: 42,
        },
        { kind: 'exit', appId: 'codex', exitKind: 'graceful', exitCode: 0, signal: 'SIGTERM' },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.samples).toHaveLength(3);
  });

  it('rejects PII-shaped fields and raw paths with query strings', () => {
    expect(parseIngestBody({ samples: [{ kind: 'process', appId: 'x', userId: 'u1' }] }).ok).toBe(false);
    expect(
      parseIngestBody({
        samples: [
          {
            kind: 'http',
            appId: 'codex',
            method: 'GET',
            routePattern: '/api/items?user=1',
            statusClass: '2xx',
            count: 1,
          },
        ],
      }).ok,
    ).toBe(false);
  });

  it('clamps timestamps to the last 10 minutes and pulls future ones back to now', () => {
    const now = 1_700_000_000_000;
    const parsed = parseIngestBody(
      {
        samples: [
          { kind: 'process', appId: 'codex', ts: now + 30_000 },
          { kind: 'process', appId: 'codex', ts: now + 365 * 86_400_000 },
          { kind: 'process', appId: 'codex', ts: now - 86_400_000 },
          { kind: 'exit', appId: 'codex', exitKind: 'crash', ts: 32_503_680_000_000 },
        ],
      },
      now,
    );
    expect(parsed.ok && parsed.value.samples.map((sample) => sample.ts)).toEqual([
      now + 30_000,
      now,
      now - 10 * 60 * 1000,
      now,
    ]);
  });

  it('rejects text fields over 128 characters, empty/oversized sample arrays, and case-variant PII keys', () => {
    expect(parseIngestBody({ samples: [{ kind: 'process', appId: 'codex', status: 'x'.repeat(129) }] }).ok).toBe(false);
    expect(parseIngestBody({ samples: [] }).ok).toBe(false);
    expect(
      parseIngestBody({
        samples: Array.from({ length: 201 }, () => ({ kind: 'process', appId: 'codex', cpu: 1 })),
      }).ok,
    ).toBe(false);
    expect(parseIngestBody({ samples: [{ kind: 'process', appId: 'codex', Email: 'a@b.c' }] }).ok).toBe(false);
    expect(parseIngestBody({ samples: [{ kind: 'process', appId: 'codex', authorization: 'Bearer x' }] }).ok).toBe(
      false,
    );
    expect(parseIngestBody({ samples: [{ kind: 'process', appId: 'codex', UserId: 'u1' }] }).ok).toBe(false);
  });

  it('redacts URLs, query strings, emails, IPs, and Bearer tokens from exit messages and text fields', () => {
    const parsed = parseIngestBody({
      samples: [
        {
          kind: 'exit',
          appId: 'codex',
          exitKind: 'crash',
          message:
            'Failed fetching https://example.com/u?token=abc for alice@example.com from 10.0.0.42 with Bearer secret123',
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const exit = parsed.value.samples[0];
      expect(exit?.kind).toBe('exit');
      if (exit?.kind === 'exit') {
        expect(exit.message).not.toContain('https://example.com');
        expect(exit.message).not.toContain('token=abc');
        expect(exit.message).not.toContain('alice@example.com');
        expect(exit.message).not.toContain('10.0.0.42');
        expect(exit.message).not.toContain('secret123');
      }
    }
  });
});
