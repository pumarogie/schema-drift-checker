# schema-drift-checker

A copy-paste template that detects Postgres schema drift **before** it breaks production.

Three checks:

1. **Missing migrations** — local migrations not yet applied to the target DB.
2. **Unknown migrations** — migrations applied to the target DB that don't exist locally (someone ran SQL directly, or a branch was reverted without rolling back).
3. **Structural drift** — live DB tables/columns/indexes/FKs that don't match the ORM's declared schema.

Works with **Drizzle, Prisma, TypeORM, Sequelize, Kysely**, and a generic `sql-dir` fallback. Provider-agnostic: Neon, Supabase, RDS, Fly, plain Postgres.

Exits `0` clean, `1` on drift, `2` on config/connection errors. Drop into CI.

## Install (copy-paste)

```bash
# from your project root
cp -r /path/to/schema-drift-checker/scripts/schema-drift scripts/
cp /path/to/schema-drift-checker/templates/drift.config.example.ts drift.config.ts
pnpm add -D tsx postgres
```

Then edit `drift.config.ts` to match your adapter + migration path.

Add a script to `package.json`:

```json
"scripts": {
  "db:check-drift": "tsx scripts/schema-drift/index.ts"
}
```

## Configure per ORM

### Drizzle

```ts
export default {
  adapter: 'drizzle',
  migrationsPath: 'src/lib/db/migrations',
  structural: { enabled: false },
} satisfies DriftConfig;
```

### Prisma

```ts
export default {
  adapter: 'prisma',
  migrationsPath: 'prisma/migrations',
  structural: { enabled: false },
} satisfies DriftConfig;
```

### TypeORM / Sequelize / Kysely

```ts
export default {
  adapter: 'typeorm',   // or 'sequelize' | 'kysely'
  migrationsPath: 'src/migrations',
  sqlDir: { trackingTable: 'migrations' }, // override if non-default
} satisfies DriftConfig;
```

### Generic SQL folder

```ts
export default {
  adapter: 'sql-dir',
  migrationsPath: 'db/migrations',
  sqlDir: { trackingTable: 'schema_migrations', trackingColumn: 'version' },
} satisfies DriftConfig;
```

## Structural drift

Off by default — enabling it naively produces noise in projects with Supabase's `auth.*`, Postgres extensions, etc. Turn it on once you've curated `excludeTables` / `includeSchemas`:

```ts
structural: {
  enabled: true,
  includeSchemas: ['public'],
  excludeTables: ['auth.users', 'storage.objects', 'drizzle.__drizzle_migrations'],
}
```

Each adapter's `readExpectedSchema()` currently throws — wire your own glue by importing your schema module and converting to `NormalizedSchema` (see [scripts/schema-drift/adapters/types.ts](scripts/schema-drift/adapters/types.ts)). Migration-set checks (1 & 2) work out of the box with no glue.

## CI

Copy [templates/github-actions.yml](templates/github-actions.yml) to `.github/workflows/schema-drift.yml`. Set `PRODUCTION_DATABASE_URL_UNPOOLED` as a GitHub secret (**read-only credentials**).

## Connection string resolution

Tried in order: `PRODUCTION_DATABASE_URL_UNPOOLED` → `PRODUCTION_DATABASE_URL` → `DATABASE_URL_UNPOOLED` → `DATABASE_URL`. Override via `envVars` in `drift.config.ts`.

SSL required by default for remote hosts; auto-disabled for `localhost` / `127.0.0.1` / `*.local`.

## Exit codes

- `0` — no drift
- `1` — drift detected
- `2` — config error, missing connection string, or unexpected failure

`--strict` also exits `2` when structural check errors.

## CLI flags

- `--json` — machine-readable output for CI parsing
- `--skip=missing,unknown,structural` — skip individual checks
- `--strict` — fail CI on structural errors, not just drift
