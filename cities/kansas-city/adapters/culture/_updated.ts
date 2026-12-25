import { localDate } from '../../../../server/src/core/adapter.ts';

/** "December 24, 2026" from 2026-12-24 or an Overture release such as 2026-12-16.0: the "Last updated" row of a card whose facts are kept in the repo. */
export function updated(day: string): string | undefined {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(day); if (!m) return undefined;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
}
/** The same, from the moment a source last changed its record: the day it was in Kansas City. Undefined when the source gives no usable time. */
export function updatedAt(when: unknown): string | undefined {
  const t = typeof when === 'number' ? when : Date.parse(String(when ?? '')); return Number.isFinite(t) && t > 0 ? updated(localDate(t)) : undefined;
}
