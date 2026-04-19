import postgres, { type Sql } from 'postgres';

export interface ResolvedConnection {
  sql: Sql;
  host: string;
  connectionString: string;
}

export function resolveConnectionString(envVars?: string[]): string | null {
  const candidates = envVars && envVars.length > 0
    ? envVars
    : [
        'production_DATABASE_URL_UNPOOLED',
        'PRODUCTION_DATABASE_URL_UNPOOLED',
        'production_DATABASE_URL',
        'PRODUCTION_DATABASE_URL',
        'DATABASE_URL_UNPOOLED',
        'DATABASE_URL',
      ];

  for (const name of candidates) {
    const value = process.env[name];
    if (value) return value;
  }
  return null;
}

export function connect(connectionString: string): ResolvedConnection {
  let host = 'unknown';
  try {
    host = new URL(connectionString).hostname;
  } catch {
    // ignore
  }

  const sql = postgres(connectionString, {
    ssl: shouldUseSsl(host) ? 'require' : false,
    max: 1,
  });

  return { sql, host, connectionString };
}

function shouldUseSsl(host: string): boolean {
  if (!host || host === 'localhost' || host === '127.0.0.1') return false;
  if (host.endsWith('.local')) return false;
  return true;
}
