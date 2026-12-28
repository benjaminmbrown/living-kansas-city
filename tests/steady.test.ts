import { describe, expect, it } from 'vitest';
import { cutOff } from '../web/src/ui/steady.ts';

/** Two Android phones opened the map over and over, seconds apart: it broke, and came back just as heavy. */
describe('a page that was cut off', () => {
  const tab = () => { const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
    return { open(hidden = false) { const on = new Map<string, () => void>(), doc = { hidden, addEventListener: (n: string, f: any) => void on.set(n, f) }, win = { addEventListener: (n: string, f: any) => void on.set(n, f) }; const was = cutOff(() => store, win as any, doc as any); return { was, hear: (n: string) => on.get(n)?.(), doc }; } }; };
  it('is noticed by the next one', () => { const t = tab(); expect(t.open().was).toBe(false); expect(t.open().was).toBe(true); });
  it('is not a page that was reloaded, closed or left', () => { const t = tab(); t.open().hear('pagehide'); expect(t.open().was).toBe(false); });
  it('is not one the phone threw out while it was in the background', () => { const t = tab(), p = t.open(); p.doc.hidden = true; p.hear('visibilitychange'); expect(t.open().was).toBe(false); });
  it('is noticed after coming back from the background', () => { const t = tab(), p = t.open(); p.doc.hidden = true; p.hear('visibilitychange'); p.doc.hidden = false; p.hear('visibilitychange'); expect(t.open().was).toBe(true); });
  it('does no harm where nothing can be kept', () => { expect(cutOff(() => { throw new Error('no'); }, { addEventListener() {} } as any, { hidden: false, addEventListener() {} } as any)).toBe(false); });
});
