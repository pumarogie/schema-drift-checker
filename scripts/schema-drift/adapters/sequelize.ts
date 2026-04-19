import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration, NormalizedSchema } from './types.ts';

export function sequelizeAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);
  const trackingTable = config.sqlDir?.trackingTable ?? 'SequelizeMeta';

  return {
    name: 'sequelize',

    async listLocal(): Promise<Migration[]> {
      if (!existsSync(migrationsFolder)) {
        throw new Error(`Sequelize migrations folder not found at ${migrationsFolder}`);
      }
      const files = readdirSync(migrationsFolder)
        .filter((f) => /\.(js|cjs|ts)$/.test(f))
        .toSorted();
      return files.map((f) => ({ id: f, sortKey: f }));
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<{ name: string }[]>`
          SELECT name FROM ${sql(trackingTable)} ORDER BY name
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
        'Structural drift for Sequelize requires loading models. Not yet implemented.',
      );
    },
  };
}
