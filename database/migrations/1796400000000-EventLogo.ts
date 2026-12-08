import type { MigrationInterface, QueryRunner } from "typeorm";

export class EventLogo1796400000000 implements MigrationInterface {
  name = "EventLogo1796400000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE events ADD COLUMN logo_data_url text;`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE events DROP COLUMN logo_data_url;`);
  }
}
