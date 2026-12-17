import type { Sql } from 'postgres';
import type { Column, ForeignKey, Index, NormalizedSchema, Table } from '../adapters/types.ts';

export interface IntrospectOptions {
  includeSchemas?: string[];
  includeTables?: string[];
  excludeTables?: string[];
}

const DEFAULT_SCHEMAS = ['public'];
const SYSTEM_SCHEMAS = new Set([
  'information_schema',
  'pg_catalog',
  'pg_toast',
  'drizzle',
]);

export async function introspectLive(
  sql: Sql,
  options: IntrospectOptions = {},
): Promise<NormalizedSchema> {
  const schemas = options.includeSchemas ?? DEFAULT_SCHEMAS;

  const tableRows = await sql<{ table_schema: string; table_name: string }[]>`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE table_type = 'BASE TABLE'
      AND table_schema = ANY(${schemas})
      AND table_schema NOT LIKE 'pg_%'
    ORDER BY table_schema, table_name
  `;

  const tables: Table[] = [];

  for (const row of tableRows) {
    if (SYSTEM_SCHEMAS.has(row.table_schema)) continue;
    const qualified = `${row.table_schema}.${row.table_name}`;

    if (options.excludeTables?.includes(qualified)) continue;
    if (options.excludeTables?.includes(row.table_name)) continue;
    if (
      options.includeTables &&
      options.includeTables.length > 0 &&
      !options.includeTables.includes(qualified) &&
      !options.includeTables.includes(row.table_name)
    ) {
      continue;
    }

    const [columns, indexes, foreignKeys] = await Promise.all([
      readColumns(sql, row.table_schema, row.table_name),
      readIndexes(sql, row.table_schema, row.table_name),
      readForeignKeys(sql, row.table_schema, row.table_name),
    ]);

    tables.push({
      schema: row.table_schema,
      name: row.table_name,
      columns,
      indexes,
      foreignKeys,
    });
  }

  return { tables };
}

async function readColumns(sql: Sql, schema: string, table: string): Promise<Column[]> {
  const rows = await sql<{
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: 'YES' | 'NO';
    column_default: string | null;
  }[]>`
    SELECT column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = ${schema} AND table_name = ${table}
    ORDER BY ordinal_position
  `;

  return rows.map((r) => ({
    name: r.column_name,
    dataType: canonicalizeType(r.data_type, r.udt_name),
    nullable: r.is_nullable === 'YES',
    default: normalizeDefault(r.column_default),
  }));
}

async function readIndexes(sql: Sql, schema: string, table: string): Promise<Index[]> {
  const rows = await sql<{ indexname: string; indexdef: string }[]>`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = ${schema} AND tablename = ${table}
    ORDER BY indexname
  `;

  return rows.map((r) => {
    const unique = /CREATE UNIQUE INDEX/i.test(r.indexdef);
    const match = r.indexdef.match(/\(([^)]+)\)/);
    const columns = match && match[1]
      ? match[1].split(',').map((c) => c.trim().replace(/"/g, '').split(' ')[0] ?? '')
      : [];
    return { name: r.indexname, columns, unique };
  });
}

async function readForeignKeys(sql: Sql, schema: string, table: string): Promise<ForeignKey[]> {
  const rows = await sql<{
    constraint_name: string;
    column_name: string;
    foreign_table_schema: string;
    foreign_table_name: string;
    foreign_column_name: string;
    ordinal_position: number;
  }[]>`
    SELECT
      fk.conname AS constraint_name,
      src.attname AS column_name,
      k.ordinal_position,
      target_ns.nspname AS foreign_table_schema,
      target.relname AS foreign_table_name,
      dst.attname AS foreign_column_name
    FROM pg_constraint fk
    JOIN pg_class source ON source.oid = fk.conrelid
    JOIN pg_namespace source_ns ON source_ns.oid = source.relnamespace
    JOIN pg_class target ON target.oid = fk.confrelid
    JOIN pg_namespace target_ns ON target_ns.oid = target.relnamespace
    CROSS JOIN LATERAL unnest(fk.conkey, fk.confkey)
      WITH ORDINALITY AS k(src_num, dst_num, ordinal_position)
    JOIN pg_attribute src ON src.attrelid = fk.conrelid AND src.attnum = k.src_num
    JOIN pg_attribute dst ON dst.attrelid = fk.confrelid AND dst.attnum = k.dst_num
    WHERE fk.contype = 'f'
      AND source_ns.nspname = ${schema}
      AND source.relname = ${table}
    ORDER BY fk.conname, k.ordinal_position
  `;

  const byName = new Map<string, ForeignKey>();
  for (const r of rows) {
    const existing = byName.get(r.constraint_name);
    if (existing) {
      existing.columns.push(r.column_name);
      existing.referencedColumns.push(r.foreign_column_name);
    } else {
      byName.set(r.constraint_name, {
        name: r.constraint_name,
        columns: [r.column_name],
        referencedTable: `${r.foreign_table_schema}.${r.foreign_table_name}`,
        referencedColumns: [r.foreign_column_name],
      });
    }
  }
  return [...byName.values()];
}

function canonicalizeType(dataType: string, udtName: string): string {
  const t = dataType.toLowerCase();
  if (t === 'user-defined') return udtName.toLowerCase();
  if (t === 'array') return `${udtName.replace(/^_/, '').toLowerCase()}[]`;
  const aliases: Record<string, string> = {
    'character varying': 'text',
    'character': 'text',
    'integer': 'int4',
    'bigint': 'int8',
    'smallint': 'int2',
    'double precision': 'float8',
    'real': 'float4',
    'boolean': 'bool',
    'timestamp without time zone': 'timestamp',
    'timestamp with time zone': 'timestamptz',
  };
  return aliases[t] ?? t;
}

function normalizeDefault(value: string | null): string | null {
  if (value == null) return null;
  const stripped = value.replace(/::[\w\s]+$/, '').trim();
  return stripped;
}
