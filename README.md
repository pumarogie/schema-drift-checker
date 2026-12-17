# PostgreSQL migration drift checker

Compare migration files with the history recorded in PostgreSQL. The CLI reports pending local migrations and database entries missing from the checkout. It cannot infer unrecorded SQL changes from migration history.

Adapters cover Drizzle, Prisma, TypeORM, Sequelize, Kysely and directories of SQL files. Structural comparisons accept an explicit schema snapshot or a custom adapter reader.

## Add to a project

Use Node.js 22 or newer. Run these commands from the target project root.

```sh
mkdir -p scripts
cp -R /path/to/schema-drift-checker/scripts/schema-drift scripts/
pnpm add -D tsx postgres
```

Create `drift.config.ts` at the project root using one of the examples below. For a first run against a development database, restrict connection lookup to `envVars: ['DATABASE_URL']` and set that variable in the shell.

```sh
pnpm exec tsx scripts/schema-drift/index.ts --json
```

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
};
```

### Prisma

```ts
export default {
  adapter: 'prisma',
  migrationsPath: 'prisma/migrations',
  structural: { enabled: false },
};
```

### TypeORM / Sequelize / Kysely

```ts
export default {
  adapter: 'typeorm',   // or 'sequelize' | 'kysely'
  migrationsPath: 'src/migrations',
  // Defaults are migrations, SequelizeMeta and kysely_migration respectively.
};
```

### Generic SQL folder

```ts
export default {
  adapter: 'sql-dir',
  migrationsPath: 'db/migrations',
  sqlDir: { trackingTable: 'schema_migrations', trackingColumn: 'name' },
};
```

## Structural drift

Set `structural.expectedSchema` to a [normalized schema](scripts/schema-drift/adapters/types.ts) from a trusted reference. The following example checks a single table with one required column and no indexes or foreign keys.

```ts
structural: {
  enabled: true,
  includeTables: ['public.notes'],
  expectedSchema: { tables: [{
    schema: 'public', name: 'notes',
    columns: [{ name: 'body', dataType: 'text', nullable: false, default: null }],
    indexes: [], foreignKeys: [],
  }] },
}
```

Include the same tables on both sides. Use qualified names for foreign key targets. Run with `--strict` so reader errors fail CI. Automatic ORM schema extraction still requires a custom `readExpectedSchema()`. Index comparison covers column names and uniqueness. Expression and partial indexes need separate review.

## CI

Copy [templates/github-actions.yml](templates/github-actions.yml) to `.github/workflows/schema-drift.yml`. Set `PRODUCTION_DATABASE_URL_UNPOOLED` as a GitHub secret (**read-only credentials**).

## Connection string resolution

The default order is `PRODUCTION_DATABASE_URL_UNPOOLED` → `PRODUCTION_DATABASE_URL` → `DATABASE_URL_UNPOOLED` → `DATABASE_URL`. Override via `envVars` in `drift.config.ts`.

SSL is required by default for remote hosts and auto-disabled for `localhost` / `127.0.0.1` / `*.local`.

## Exit codes

- `0` — no drift
- `1` — drift detected
- `2` — config error, missing connection string, or unexpected failure

`--strict` also exits `2` when structural check errors.

## CLI flags

- `--json` — machine-readable output for CI parsing
- `--skip=missing,unknown,structural` — skip individual checks
- `--strict` — fail CI on structural errors, not just drift
