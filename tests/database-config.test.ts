import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  initialize: vi.fn(), options: vi.fn(), lock: vi.fn(), migrate: vi.fn(), destroy: vi.fn(),
  queryRunner: {}
}));
vi.mock("typeorm", () => ({
  DataSource: class {
    constructor(options: unknown) { mocks.options(options); }
    initialize = mocks.initialize;
    transaction = async (work: (manager: unknown) => Promise<void>) => work({
      query: mocks.lock, queryRunner: mocks.queryRunner
    });
    destroy = mocks.destroy;
  },
  MigrationExecutor: class {
    constructor(_source: unknown, runner: unknown) { expect(runner).toBe(mocks.queryRunner); }
    executePendingMigrations = mocks.migrate;
  }
}));
import { DataSource } from "typeorm";
import { getDataSource } from "@/lib/database";

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.hackRadarDataSource = undefined;
  vi.stubEnv("DATABASE_URL", "postgresql://test:test@localhost/audit?sslmode=require");
  vi.stubEnv("DATABASE_SSL", "true");
});
afterEach(() => {
  globalThis.hackRadarDataSource = undefined;
  vi.unstubAllEnvs();
});

describe("database transport and recovery", () => {
  it("enforces certificate verification even when the URL requests sslmode=require", async () => {
    mocks.initialize.mockResolvedValue({});
    await getDataSource();
    expect(mocks.options.mock.calls[0][0]).toMatchObject({ ssl: { rejectUnauthorized: true }, migrationsRun: false });
    expect(new URL(mocks.options.mock.calls[0][0].url).searchParams.get("sslmode")).toBe("verify-full");
  });

  it("retries a failed initialization on the next request", async () => {
    mocks.initialize.mockRejectedValueOnce(new Error("temporary outage")).mockResolvedValueOnce({});
    await expect(getDataSource()).rejects.toThrow("temporary outage");
    await expect(getDataSource()).resolves.toBeInstanceOf(DataSource);
    expect(mocks.initialize).toHaveBeenCalledTimes(2);
  });

  it("locks the shared database before running migrations on the same transaction", async () => {
    await getDataSource();
    expect(mocks.lock).toHaveBeenCalledWith("SELECT pg_advisory_xact_lock(hashtext('hackradar:migrations'))");
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.migrate.mock.invocationCallOrder[0]);
  });

  it("closes the failed connection pool and retries migrations on a later request", async () => {
    mocks.migrate.mockRejectedValueOnce(new Error("migration failure")).mockResolvedValueOnce([]);
    await expect(getDataSource()).rejects.toThrow("migration failure");
    expect(mocks.destroy).toHaveBeenCalledOnce();
    await expect(getDataSource()).resolves.toBeInstanceOf(DataSource);
    expect(mocks.migrate).toHaveBeenCalledTimes(2);
  });
});
