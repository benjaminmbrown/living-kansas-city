import { describe, expect, it } from 'vitest';
import { reason } from '../server/src/core/runtime.ts';

// A calendar failed for days on the server with only "fetch failed" to go on.
describe('why a source failed', () => {
  it('names the code behind a failed fetch', () => expect(reason(new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'UND_ERR_CONNECT_TIMEOUT' }) }))).toBe('fetch failed (UND_ERR_CONNECT_TIMEOUT)'));
  it('leaves other errors as they are, and never repeats an address from the cause', () => {
    expect(reason(new Error('HTTP 503'))).toBe('HTTP 503'); expect(reason('stopped')).toBe('stopped');
    expect(reason(new TypeError('fetch failed', { cause: new Error('connect 203.0.113.9:443') }))).not.toContain('203.0.113.9');
  });
});
