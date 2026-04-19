import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { Adapter, DriftConfig } from './adapters/types.ts';
import { drizzleAdapter } from './adapters/drizzle.ts';
import { prismaAdapter } from './adapters/prisma.ts';
import { typeormAdapter } from './adapters/typeorm.ts';
import { sequelizeAdapter } from './adapters/sequelize.ts';
import { kyselyAdapter } from './adapters/kysely.ts';
import { sqlDirAdapter } from './adapters/sql-dir.ts';

export interface LoadedConfig {
  config: DriftConfig;
  adapter: Adapter;
  configPath: string;
}

export async function loadConfig(cwd = process.cwd()): Promise<LoadedConfig> {
  const candidates = ['drift.config.ts', 'drift.config.js', 'drift.config.mjs'];
  const found = candidates.map((f) => resolve(cwd, f)).find(existsSync);
  if (!found) {
    throw new Error(
      `No drift.config.{ts,js,mjs} found in ${cwd}. Copy templates/drift.config.example.ts to your project root.`,
    );
  }

  const mod = await import(pathToFileURL(found).href);
  const config = (mod.default ?? mod.config) as DriftConfig | undefined;
  if (!config) {
    throw new Error(`${found} must export a default DriftConfig object.`);
  }

  const adapter = buildAdapter(config);
  return { config, adapter, configPath: found };
}

function buildAdapter(config: DriftConfig): Adapter {
  switch (config.adapter) {
    case 'drizzle': return drizzleAdapter(config);
    case 'prisma': return prismaAdapter(config);
    case 'typeorm': return typeormAdapter(config);
    case 'sequelize': return sequelizeAdapter(config);
    case 'kysely': return kyselyAdapter(config);
    case 'sql-dir': return sqlDirAdapter(config);
    default: {
      const never: never = config.adapter;
      throw new Error(`Unknown adapter: ${never}`);
    }
  }
}
