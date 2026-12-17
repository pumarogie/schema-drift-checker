import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import postgres from 'postgres';

// Use only an empty disposable test database.
if (!process.env.DRIFT_TEST_URL) throw new Error('Set DRIFT_TEST_URL');
const sql = postgres(process.env.DRIFT_TEST_URL);
const cwd = mkdtempSync(join(tmpdir(), 'drift-test-'));
const schema = 'fixture_' + process.pid;
let created = false;
try {
  await sql`create schema ${sql(schema)}`;
  created = true;
  await sql`create table ${sql(schema)}.parent (a int, b int, primary key(a,b))`;
  await sql`create table ${sql(schema)}.child (x int, y int, label text default 'ABC',
    foreign key (x,y) references ${sql(schema)}.parent(a,b))`;
  mkdirSync(join(cwd, 'migrations'));
  const child = {
    schema, name:'child', indexes:[],
    columns: [
      ...['x','y'].map(name => ({name, dataType:'int4', nullable:true, default:null})),
      {name:'label', dataType:'text', nullable:true, default:"'ABC'"},
    ],
    foreignKeys:[{name:'fk', columns:['x','y'], referencedTable:schema+'.parent', referencedColumns:['a','b']}],
  };
  const config = {
    adapter:'sql-dir', migrationsPath:'migrations', envVars:['DRIFT_TEST_URL'],
    sqlDir:{trackingTable:'empty_history_'+process.pid},
    structural:{enabled:true, includeSchemas:[schema], includeTables:['child'], expectedSchema:{tables:[child]}},
  };
  function check(status) {
    writeFileSync(join(cwd,'drift.config.mjs'), 'export default '+JSON.stringify(config));
    const result = spawnSync(resolve('node_modules/.bin/tsx'), [resolve('scripts/schema-drift/index.ts'),'--strict','--json'], {cwd,encoding:'utf8'});
    assert.equal(result.status,status,result.stderr+result.stdout);
    return JSON.parse(result.stdout);
  }
  assert.equal(check(0).hasDrift,false);
  child.columns[2].default = "'abc'";
  assert.equal(check(1).structural[0].field,'default');
  delete config.structural.expectedSchema;
  assert.ok(check(2).structuralError);
  console.log('Composite keys, default case and strict mode passed');
} finally {
  try {
    if (created) await sql`drop schema ${sql(schema)} cascade`;
  } finally {
    await sql.end();
    rmSync(cwd,{recursive:true});
  }
}
