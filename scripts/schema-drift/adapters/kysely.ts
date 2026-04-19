import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration, NormalizedSchema } from './types.ts';

export function kyselyAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);
  const trackingTable = config.sqlDir?.trackingTable ?? 'kysely_migration';

  return {
    name: 'kysely',

    async listLocal(): Promise<Migration[]> {
      if (!existsSync(migrationsFolder)) {
        throw new Error(`Kysely migrations folder not found at ${migrationsFolder}`);
      }
      const files = readdirSync(migrationsFolder)
        .filter((f) => /\.(ts|js|mjs)$/.test(f))
        .map((f) => f.replace(/\.(ts|js|mjs)$/, ''))
        .toSorted();
      return files.map((name) => ({ id: name, sortKey: name }));
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<{ name: string; timestamp: string }[]>`
          SELECT name, timestamp FROM ${sql(trackingTable)} ORDER BY name
        `;
        return rows.map((r) => ({ id: r.name, sortKey: r.name }));
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '42P01') return [];
        throw err;
      }
    },

    async readExpectedSchema(): Promise<NormalizedSchema> {
      throw new Error(
        'Structural drift for Kysely typically uses kysely-codegen types; not auto-derivable.',
      );
    },
  };
}
