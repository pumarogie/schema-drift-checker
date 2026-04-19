import type { MissingResult } from './checks/missing.ts';
import type { UnknownResult } from './checks/unknown.ts';
import type { StructuralResult } from './checks/structural.ts';

export interface DriftReport {
  host: string;
  adapter: string;
  localCount: number;
  appliedCount: number;
  missing: MissingResult;
  unknown: UnknownResult;
  structural: StructuralResult | null;
  structuralError: string | null;
  remediationCommand: string | null;
}

export function hasDrift(r: DriftReport): boolean {
  return (
    r.missing.migrations.length > 0 ||
    r.unknown.migrations.length > 0 ||
    (r.structural?.diffs.length ?? 0) > 0
  );
}

export function renderHuman(r: DriftReport): string {
  const lines: string[] = [];
  const bar = '='.repeat(60);
  lines.push('');
  lines.push(bar);
  lines.push('  SCHEMA DRIFT CHECK');
  lines.push(bar);
  lines.push(`  Adapter         : ${r.adapter}`);
  lines.push(`  Production host : ${r.host}`);
  lines.push(`  Local migrations: ${r.localCount}`);
  lines.push(`  Applied in prod : ${r.appliedCount}`);
  lines.push(bar);
  lines.push('');

  if (!hasDrift(r) && !r.structuralError) {
    lines.push('[OK]  No schema drift detected.');
    lines.push('');
    return lines.join('\n');
  }

  if (r.missing.migrations.length > 0) {
    lines.push(`[DRIFT] ${r.missing.migrations.length} migration(s) NOT applied to prod:`);
    for (const m of r.missing.migrations) lines.push(`    - ${m.id}`);
    lines.push('');
  }

  if (r.unknown.migrations.length > 0) {
    lines.push(`[DRIFT] ${r.unknown.migrations.length} migration(s) applied in prod but MISSING locally:`);
    for (const m of r.unknown.migrations) lines.push(`    - ${m.id}`);
    lines.push('  (Someone applied a migration directly, or a branch was reverted without rolling back.)');
    lines.push('');
  }

  if (r.structural && r.structural.diffs.length > 0) {
    lines.push(`[DRIFT] ${r.structural.diffs.length} structural difference(s):`);
    for (const d of r.structural.diffs) {
      lines.push(`    - ${formatStructural(d)}`);
    }
    lines.push('');
  }

  if (r.structuralError) {
    lines.push(`[WARN] Structural check skipped: ${r.structuralError}`);
    lines.push('');
  }

  if (r.remediationCommand && r.missing.migrations.length > 0) {
    lines.push(`  Fix missing migrations: ${r.remediationCommand}`);
    lines.push('');
  }

  return lines.join('\n');
}

function formatStructural(d: StructuralResult['diffs'][number]): string {
  switch (d.kind) {
    case 'table-missing': return `table ${d.table} (${d.detail})`;
    case 'column-missing': return `column ${d.table}.${d.column} (${d.detail})`;
    case 'column-changed': return `column ${d.table}.${d.column} ${d.field}: live=${String(d.live)} expected=${String(d.expected)}`;
    case 'index-missing': return `index ${d.table}.${d.index} (${d.detail})`;
    case 'fk-missing': return `foreign key ${d.table}.${d.fk} (${d.detail})`;
  }
}

export function renderJson(r: DriftReport): string {
  return JSON.stringify(
    {
      host: r.host,
      adapter: r.adapter,
      localCount: r.localCount,
      appliedCount: r.appliedCount,
      missing: r.missing.migrations,
      unknown: r.unknown.migrations,
      structural: r.structural?.diffs ?? [],
      structuralError: r.structuralError,
      hasDrift: hasDrift(r),
    },
    null,
    2,
  );
}
