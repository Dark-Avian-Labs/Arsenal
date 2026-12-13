import { describe, expect, it } from 'vitest';

import { isPaymentProvider } from './providers.ts';

describe('isPaymentProvider', () => {
  it('accepts the fixed list and rejects anything else', () => {
    expect(isPaymentProvider('visa')).toBe(true);
    expect(isPaymentProvider('mastercard')).toBe(true);
    expect(isPaymentProvider('other')).toBe(true);
    expect(isPaymentProvider('amex')).toBe(false);
    expect(isPaymentProvider(null)).toBe(false);
  });
});
