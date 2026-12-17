import type { Sql } from 'postgres';

export interface Migration {
  id: string;
  sortKey: number | string;
}

export interface Column {
  name: string;
  dataType: string;
  nullable: boolean;
  default: string | null;
}

export interface Index {
  name: string;
  columns: string[];
  unique: boolean;
}

export interface ForeignKey {
  name: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
}

export interface Table {
  schema: string;
  name: string;
  columns: Column[];
  indexes: Index[];
  foreignKeys: ForeignKey[];
}

export interface NormalizedSchema {
  tables: Table[];
}

export interface Adapter {
  name: string;
  listLocal(): Promise<Migration[]>;
  listApplied(sql: Sql): Promise<Migration[]>;
  readExpectedSchema?(): Promise<NormalizedSchema>;
}

export interface DriftConfig {
  adapter: 'drizzle' | 'prisma' | 'typeorm' | 'sequelize' | 'kysely' | 'sql-dir';
  migrationsPath: string;
  schema?: string;
  envVars?: string[];
  structural?: {
    enabled: boolean;
    expectedSchema?: NormalizedSchema;
    includeTables?: string[];
    excludeTables?: string[];
    includeSchemas?: string[];
  };
  remediationCommand?: string;
  sqlDir?: {
    trackingTable: string;
    trackingColumn?: string;
  };
}
