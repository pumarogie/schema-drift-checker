import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration, NormalizedSchema } from './types.ts';

export function prismaAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);

  return {
    name: 'prisma',

    async listLocal(): Promise<Migration[]> {
      if (!existsSync(migrationsFolder)) {
        throw new Error(`Prisma migrations folder not found at ${migrationsFolder}`);
      }
      const entries = readdirSync(migrationsFolder)
        .filter((name) => {
          const full = join(migrationsFolder, name);
          return statSync(full).isDirectory() && existsSync(join(full, 'migration.sql'));
        })
        .toSorted();

      return entries.map((name) => ({ id: name, sortKey: name }));
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<{ migration_name: string; finished_at: Date | null }[]>`
          SELECT migration_name, finished_at
          FROM _prisma_migrations
          WHERE finished_at IS NOT NULL
          ORDER BY migration_name
        `;
        return rows.map((r) => ({ id: r.migration_name, sortKey: r.migration_name }));
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '42P01') return [];
        throw err;
      }
    },

    async readExpectedSchema(): Promise<NormalizedSchema> {
      throw new Error(
        'Structural drift for Prisma requires parsing schema.prisma. Not yet implemented — ' +
          'set structural.enabled = false in drift.config.ts or open an issue.',
      );
    },
  };
}
