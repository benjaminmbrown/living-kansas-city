/** "December 24, 2026" from 2026-12-24 or an Overture release such as 2026-12-16.0: the "Last updated" row of a card whose facts are kept in the repo. */
export function updated(day: string): string | undefined {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(day); if (!m) return undefined;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
}
