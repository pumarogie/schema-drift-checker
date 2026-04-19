import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration } from './types.ts';

export function sqlDirAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);
  const trackingTable = config.sqlDir?.trackingTable;
  const trackingColumn = config.sqlDir?.trackingColumn ?? 'name';

  if (!trackingTable) {
    throw new Error(
      'sql-dir adapter requires drift.config.ts → sqlDir.trackingTable (the table your ' +
        'migration runner uses to record applied migrations).',
    );
  }

  return {
    name: 'sql-dir',

    async listLocal(): Promise<Migration[]> {
      if (!existsSync(migrationsFolder)) {
        throw new Error(`Migrations folder not found at ${migrationsFolder}`);
      }
      const files = readdirSync(migrationsFolder)
        .filter((f) => f.endsWith('.sql'))
        .toSorted();
      return files.map((f) => {
        const id = f.replace(/\.sql$/, '');
        return { id, sortKey: id };
      });
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<Record<string, string>[]>`
          SELECT ${sql(trackingColumn)} FROM ${sql(trackingTable)}
          ORDER BY ${sql(trackingColumn)}
        `;
        return rows.map((r) => {
          const val = r[trackingColumn];
          if (val == null) throw new Error(`Row missing column ${trackingColumn}`);
          return { id: val, sortKey: val };
        });
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '42P01') return [];
        throw err;
      }
    },
  };
}
