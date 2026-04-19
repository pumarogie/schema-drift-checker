import type { Column, ForeignKey, Index, NormalizedSchema, Table } from '../adapters/types.ts';

export type StructuralDiff =
  | { kind: 'table-missing'; table: string; detail: 'in live but not in expected' | 'in expected but not in live' }
  | { kind: 'column-missing'; table: string; column: string; detail: 'in live but not in expected' | 'in expected but not in live' }
  | { kind: 'column-changed'; table: string; column: string; field: 'dataType' | 'nullable' | 'default'; live: string | null | boolean; expected: string | null | boolean }
  | { kind: 'index-missing'; table: string; index: string; detail: 'in live but not in expected' | 'in expected but not in live' }
  | { kind: 'fk-missing'; table: string; fk: string; detail: 'in live but not in expected' | 'in expected but not in live' };

export interface StructuralResult {
  kind: 'structural';
  diffs: StructuralDiff[];
}

export function checkStructural(
  live: NormalizedSchema,
  expected: NormalizedSchema,
): StructuralResult {
  const diffs: StructuralDiff[] = [];
  const liveByName = indexTables(live);
  const expectedByName = indexTables(expected);

  for (const [name, liveTable] of liveByName) {
    const expectedTable = expectedByName.get(name);
    if (!expectedTable) {
      diffs.push({ kind: 'table-missing', table: name, detail: 'in live but not in expected' });
      continue;
    }
    diffs.push(...diffTables(name, liveTable, expectedTable));
  }

  for (const name of expectedByName.keys()) {
    if (!liveByName.has(name)) {
      diffs.push({ kind: 'table-missing', table: name, detail: 'in expected but not in live' });
    }
  }

  return { kind: 'structural', diffs };
}

function indexTables(schema: NormalizedSchema): Map<string, Table> {
  const map = new Map<string, Table>();
  for (const t of schema.tables) {
    map.set(tableKey(t), t);
  }
  return map;
}

function tableKey(t: Table): string {
  return t.schema === 'public' ? t.name : `${t.schema}.${t.name}`;
}

function diffTables(name: string, live: Table, expected: Table): StructuralDiff[] {
  const diffs: StructuralDiff[] = [];

  const liveCols = new Map(live.columns.map((c) => [c.name, c]));
  const expectedCols = new Map(expected.columns.map((c) => [c.name, c]));

  for (const [colName, liveCol] of liveCols) {
    const expectedCol = expectedCols.get(colName);
    if (!expectedCol) {
      diffs.push({ kind: 'column-missing', table: name, column: colName, detail: 'in live but not in expected' });
      continue;
    }
    diffs.push(...diffColumn(name, liveCol, expectedCol));
  }
  for (const colName of expectedCols.keys()) {
    if (!liveCols.has(colName)) {
      diffs.push({ kind: 'column-missing', table: name, column: colName, detail: 'in expected but not in live' });
    }
  }

  diffs.push(...diffIndexes(name, live.indexes, expected.indexes));
  diffs.push(...diffForeignKeys(name, live.foreignKeys, expected.foreignKeys));

  return diffs;
}

function diffColumn(table: string, live: Column, expected: Column): StructuralDiff[] {
  const diffs: StructuralDiff[] = [];
  if (live.dataType !== expected.dataType) {
    diffs.push({
      kind: 'column-changed',
      table,
      column: live.name,
      field: 'dataType',
      live: live.dataType,
      expected: expected.dataType,
    });
  }
  if (live.nullable !== expected.nullable) {
    diffs.push({
      kind: 'column-changed',
      table,
      column: live.name,
      field: 'nullable',
      live: live.nullable,
      expected: expected.nullable,
    });
  }
  if ((live.default ?? null) !== (expected.default ?? null)) {
    diffs.push({
      kind: 'column-changed',
      table,
      column: live.name,
      field: 'default',
      live: live.default,
      expected: expected.default,
    });
  }
  return diffs;
}

function diffIndexes(table: string, live: Index[], expected: Index[]): StructuralDiff[] {
  const diffs: StructuralDiff[] = [];
  const liveKeys = new Set(live.map(indexSignature));
  const expectedKeys = new Set(expected.map(indexSignature));
  for (const idx of live) {
    if (!expectedKeys.has(indexSignature(idx))) {
      diffs.push({ kind: 'index-missing', table, index: idx.name, detail: 'in live but not in expected' });
    }
  }
  for (const idx of expected) {
    if (!liveKeys.has(indexSignature(idx))) {
      diffs.push({ kind: 'index-missing', table, index: idx.name, detail: 'in expected but not in live' });
    }
  }
  return diffs;
}

function indexSignature(i: Index): string {
  return `${i.unique ? 'u' : 'n'}:${i.columns.join(',')}`;
}

function diffForeignKeys(table: string, live: ForeignKey[], expected: ForeignKey[]): StructuralDiff[] {
  const diffs: StructuralDiff[] = [];
  const liveKeys = new Set(live.map(fkSignature));
  const expectedKeys = new Set(expected.map(fkSignature));
  for (const fk of live) {
    if (!expectedKeys.has(fkSignature(fk))) {
      diffs.push({ kind: 'fk-missing', table, fk: fk.name, detail: 'in live but not in expected' });
    }
  }
  for (const fk of expected) {
    if (!liveKeys.has(fkSignature(fk))) {
      diffs.push({ kind: 'fk-missing', table, fk: fk.name, detail: 'in expected but not in live' });
    }
  }
  return diffs;
}

function fkSignature(fk: ForeignKey): string {
  return `${fk.columns.join(',')}->${fk.referencedTable}(${fk.referencedColumns.join(',')})`;
}
