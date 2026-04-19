import type { DriftConfig } from '../scripts/schema-drift/adapters/types.ts';

const config: DriftConfig = {
  adapter: 'drizzle',

  migrationsPath: 'src/lib/db/migrations',

  envVars: [
    'PRODUCTION_DATABASE_URL_UNPOOLED',
    'PRODUCTION_DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'DATABASE_URL',
  ],

  structural: {
    enabled: false,
    includeSchemas: ['public'],
    excludeTables: [
      'auth.users',
      'storage.objects',
      'drizzle.__drizzle_migrations',
      '_prisma_migrations',
    ],
  },

  remediationCommand: 'pnpm db:migrate:prod --confirm',
};

export default config;
