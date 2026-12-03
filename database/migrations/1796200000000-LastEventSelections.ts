import type { MigrationInterface, QueryRunner } from "typeorm";

export class LastEventSelections1796200000000 implements MigrationInterface {
  name = "LastEventSelections1796200000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE last_event_selections (
        github_id bigint PRIMARY KEY CHECK (github_id > 0),
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        role text NOT NULL CHECK (role IN ('participant', 'mentor', 'admin', 'judge'))
      );
      CREATE INDEX last_event_selections_event_idx ON last_event_selections (event_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DROP TABLE last_event_selections");
  }
}
