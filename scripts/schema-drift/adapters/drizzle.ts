import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Sql } from 'postgres';
import type { Adapter, DriftConfig, Migration, NormalizedSchema } from './types.ts';

export function drizzleAdapter(config: DriftConfig): Adapter {
  const migrationsFolder = resolve(config.migrationsPath);

  return {
    name: 'drizzle',

    async listLocal(): Promise<Migration[]> {
      const journalPath = join(migrationsFolder, 'meta/_journal.json');
      if (!existsSync(journalPath)) {
        throw new Error(`Drizzle migration journal not found at ${journalPath}`);
      }
      const journal = JSON.parse(readFileSync(journalPath, 'utf-8')) as {
        entries: { idx: number; tag: string; when: number }[];
      };
      return journal.entries.map((e) => {
        const sqlPath = join(migrationsFolder, `${e.tag}.sql`);
        if (!existsSync(sqlPath)) {
          throw new Error(
            `Drizzle journal references missing migration file: ${sqlPath}`,
          );
        }
        return { id: e.tag, sortKey: e.when };
      });
    },

    async listApplied(sql: Sql): Promise<Migration[]> {
      try {
        const rows = await sql<{ created_at: string; hash: string }[]>`
          SELECT created_at, hash
          FROM drizzle.__drizzle_migrations
          ORDER BY created_at
        `;
        return rows.map((r) => ({
          id: r.hash.slice(0, 12),
          sortKey: Number(r.created_at),
        }));
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === '42P01') return [];
        throw err;
      }
    },

    async readExpectedSchema(): Promise<NormalizedSchema> {
      throw new Error(
        'Structural drift for Drizzle requires importing your schema module. ' +
          'See README § "Structural drift: Drizzle setup" for the 2-line glue file.',
      );
    },
  };
}
