import type { MigrationInterface, QueryRunner } from "typeorm";

export class GoogleOrganizerAccounts1796300000000 implements MigrationInterface {
  name = "GoogleOrganizerAccounts1796300000000";

  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE google_organizer_accounts (
        google_subject text PRIMARY KEY,
        principal_login text NOT NULL UNIQUE,
        github_id bigint UNIQUE CHECK (github_id > 0),
        github_login text
      );
      ALTER TABLE last_event_selections DROP CONSTRAINT last_event_selections_github_id_check;
      ALTER TABLE last_event_selections ALTER COLUMN github_id TYPE text USING 'github:' || github_id;
      ALTER TABLE last_event_selections RENAME COLUMN github_id TO account_key;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DELETE FROM last_event_selections WHERE account_key LIKE 'google:%';
      ALTER TABLE last_event_selections RENAME COLUMN account_key TO github_id;
      ALTER TABLE last_event_selections ALTER COLUMN github_id TYPE bigint USING substring(github_id FROM 8)::bigint;
      ALTER TABLE last_event_selections ADD CHECK (github_id > 0);
      DROP TABLE google_organizer_accounts;
    `);
  }
}
