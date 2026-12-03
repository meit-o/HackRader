import { expect, it } from "vitest";
import { DataSource, MigrationExecutor } from "typeorm";
import { InitialPostgresSchema1730000000000 } from "@/database/migrations/1730000000000-InitialPostgresSchema";
import { ManagedTeamRepositories1795000000000 } from "@/database/migrations/1795000000000-ManagedTeamRepositories";
import { LastEventSelections1796200000000 } from "@/database/migrations/1796200000000-LastEventSelections";
import { GoogleOrganizerAccounts1796300000000 } from "@/database/migrations/1796300000000-GoogleOrganizerAccounts";

it("resolves every migration after a production bundler renames its constructor", async () => {
  const source = new DataSource({ type: "postgres" });
  source.migrations.push(
    new InitialPostgresSchema1730000000000(),
    new ManagedTeamRepositories1795000000000(),
    new LastEventSelections1796200000000(),
    new GoogleOrganizerAccounts1796300000000()
  );
  for (const migration of source.migrations) {
    Object.defineProperty(migration, "constructor", { value: { name: "a" } });
  }

  const migrations = await new MigrationExecutor(source).getAllMigrations();
  expect(migrations.map(({ name }) => name)).toEqual([
    "InitialPostgresSchema1730000000000",
    "ManagedTeamRepositories1795000000000",
    "LastEventSelections1796200000000",
    "GoogleOrganizerAccounts1796300000000"
  ]);
});
