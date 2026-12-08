import "reflect-metadata";
import { DataSource, MigrationExecutor } from "typeorm";
import { InitialPostgresSchema1730000000000 } from "@/database/migrations/1730000000000-InitialPostgresSchema";
import { ManagedTeamRepositories1795000000000 } from "@/database/migrations/1795000000000-ManagedTeamRepositories";
import { LastEventSelections1796200000000 } from "@/database/migrations/1796200000000-LastEventSelections";
import { GoogleOrganizerAccounts1796300000000 } from "@/database/migrations/1796300000000-GoogleOrganizerAccounts";
import { EventLogo1796400000000 } from "@/database/migrations/1796400000000-EventLogo";

declare global {
  // Reuse connections during Next.js development hot reloads and serverless invocations.
  var hackRadarDataSource: Promise<DataSource> | undefined;
}

export function isDatabaseConfigured(): boolean {
  if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required in production; configure the Vercel PostgreSQL integration.");
  }
  return Boolean(process.env.DATABASE_URL);
}

export function getDataSource(): Promise<DataSource> {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required. Start PostgreSQL and configure .env.local.");
  }

  globalThis.hackRadarDataSource ??= (async () => {
    const databaseUrl = new URL(process.env.DATABASE_URL!);
    // pg connection-string SSL settings override the explicit ssl option.
    // Enforce certificate verification for every TLS-enabled connection.
    if (process.env.DATABASE_SSL !== "false") {
      databaseUrl.searchParams.set("sslmode", "verify-full");
    }
    const source = new DataSource({
      type: "postgres",
      url: databaseUrl.toString(),
      ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: true },
      entities: [],
      migrations: [
        InitialPostgresSchema1730000000000,
        ManagedTeamRepositories1795000000000,
        LastEventSelections1796200000000,
        GoogleOrganizerAccounts1796300000000,
        EventLogo1796400000000
      ],
      migrationsTableName: "typeorm_migrations",
      migrationsRun: false,
      synchronize: false,
      logging: process.env.NODE_ENV === "development" && process.env.DB_LOGGING === "true",
      extra: {
        // Vercel functions should use the pooled Neon connection URL and a small
        // per-instance pool to avoid exhausting the database connection limit.
        max: Number(process.env.DB_POOL_SIZE ?? (process.env.VERCEL ? 1 : 5)),
        idleTimeoutMillis: 30_000
      }
    });
    await source.initialize();
    try {
      await source.transaction(async (manager) => {
        // The transaction lock also works with Neon's transaction-mode connection pool.
        await manager.query("SELECT pg_advisory_xact_lock(hashtext('hackradar:migrations'))");
        await new MigrationExecutor(source, manager.queryRunner).executePendingMigrations();
      });
      return source;
    } catch (error) {
      await source.destroy();
      throw error;
    }
  })().catch((error) => {
    globalThis.hackRadarDataSource = undefined;
    console.error("Database initialization failed", {
      code: error?.code,
      reason: error?.name === "QueryFailedError" ? error.driverError?.message : error?.name
    });
    throw error;
  });

  return globalThis.hackRadarDataSource;
}
