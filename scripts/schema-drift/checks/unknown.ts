import type { Migration } from '../adapters/types.ts';

export interface UnknownResult {
  kind: 'unknown';
  migrations: Migration[];
}

export function checkUnknown(local: Migration[], applied: Migration[]): UnknownResult {
  const localKeys = new Set(local.map((m) => String(m.sortKey)));
  const unknown = applied.filter((m) => !localKeys.has(String(m.sortKey)));
  return { kind: 'unknown', migrations: unknown };
}
