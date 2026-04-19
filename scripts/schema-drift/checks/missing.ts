import type { Migration } from '../adapters/types.ts';

export interface MissingResult {
  kind: 'missing';
  migrations: Migration[];
}

export function checkMissing(local: Migration[], applied: Migration[]): MissingResult {
  const appliedKeys = new Set(applied.map((m) => String(m.sortKey)));
  const missing = local.filter((m) => !appliedKeys.has(String(m.sortKey)));
  return { kind: 'missing', migrations: missing };
}
