import { parseArgs } from 'node:util';
import { loadConfig } from './config.ts';
import { connect, resolveConnectionString } from './db.ts';
import { checkMissing } from './checks/missing.ts';
import { checkUnknown } from './checks/unknown.ts';
import { checkStructural } from './checks/structural.ts';
import { introspectLive } from './introspect/live.ts';
import { hasDrift, renderHuman, renderJson, type DriftReport } from './report.ts';

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      json: { type: 'boolean', default: false },
      skip: { type: 'string', multiple: true, default: [] },
      strict: { type: 'boolean', default: false },
    },
    strict: true,
  });

  const skip = new Set((values.skip as string[]).flatMap((s) => s.split(',')));

  let loaded;
  try {
    loaded = await loadConfig();
  } catch (err) {
    console.error(`[ERROR] ${(err as Error).message}`);
    return 2;
  }
  const { config, adapter } = loaded;

  const connectionString = resolveConnectionString(config.envVars);
  if (!connectionString) {
    const names = config.envVars?.join(', ') ??
      'PRODUCTION_DATABASE_URL_UNPOOLED / PRODUCTION_DATABASE_URL / DATABASE_URL_UNPOOLED / DATABASE_URL';
    console.error(`[ERROR] No database URL found. Set one of: ${names}`);
    return 2;
  }

  const { sql, host } = connect(connectionString);

  try {
    const [local, applied] = await Promise.all([
      adapter.listLocal(),
      adapter.listApplied(sql),
    ]);

    const missing = skip.has('missing')
      ? { kind: 'missing' as const, migrations: [] }
      : checkMissing(local, applied);
    const unknown = skip.has('unknown')
      ? { kind: 'unknown' as const, migrations: [] }
      : checkUnknown(local, applied);

    let structural: DriftReport['structural'] = null;
    let structuralError: string | null = null;

    if (config.structural?.enabled && !skip.has('structural')) {
      const snapshot = config.structural.expectedSchema;
      const readExpected = snapshot
        ? async () => snapshot
        : adapter.readExpectedSchema?.bind(adapter);
      if (!readExpected) {
        structuralError = `Adapter ${adapter.name} does not support structural drift.`;
      } else {
        try {
          const [live, expected] = await Promise.all([
            introspectLive(sql, {
              includeSchemas: config.structural.includeSchemas,
              includeTables: config.structural.includeTables,
              excludeTables: config.structural.excludeTables,
            }),
            readExpected(),
          ]);
          structural = checkStructural(live, expected);
        } catch (err) {
          structuralError = (err as Error).message;
        }
      }
    }

    const report: DriftReport = {
      host,
      adapter: adapter.name,
      localCount: local.length,
      appliedCount: applied.length,
      missing,
      unknown,
      structural,
      structuralError,
      remediationCommand: config.remediationCommand ?? null,
    };

    if (values.json) {
      console.log(renderJson(report));
    } else {
      console.log(renderHuman(report));
    }

    if (values.strict && structuralError) return 2;
    if (hasDrift(report)) return 1;
    return 0;
  } catch (err) {
    console.error('[ERROR] Unexpected failure during drift check:', err);
    return 2;
  } finally {
    await sql.end();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('[FATAL]', err);
    process.exit(2);
  });
