import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration, NormalizedSchema } from './types.ts';

export function typeormAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);
  const trackingTable = config.sqlDir?.trackingTable ?? 'migrations';

  return {
    name: 'typeorm',

    async listLocal(): Promise<Migration[]> {
      if (!existsSync(migrationsFolder)) {
        throw new Error(`TypeORM migrations folder not found at ${migrationsFolder}`);
      }
      const files = readdirSync(migrationsFolder).filter((f) => /\.(ts|js)$/.test(f));
      const migrations: Migration[] = [];
      for (const f of files) {
        const match = f.match(/^(\d+)[-_](.+)\.(ts|js)$/);
        if (!match) continue;
        const timestamp = Number(match[1]);
        migrations.push({ id: `${match[2]}${timestamp}`, sortKey: timestamp });
      }
      return migrations.toSorted((a, b) => Number(a.sortKey) - Number(b.sortKey));
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<{ timestamp: string; name: string }[]>`
          SELECT timestamp, name FROM ${sql(trackingTable)} ORDER BY timestamp
        `;
        return rows.map((r) => ({ id: r.name, sortKey: Number(r.timestamp) }));
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '42P01') return [];
        throw err;
      }
    },

    async readExpectedSchema(): Promise<NormalizedSchema> {
      throw new Error(
        'Structural drift for TypeORM requires loading the DataSource. Not yet implemented.',
      );
    },
  };
}
