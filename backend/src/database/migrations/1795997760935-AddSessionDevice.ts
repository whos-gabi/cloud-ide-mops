import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSessionDevice1795997760935 implements MigrationInterface {
  name = 'AddSessionDevice1795997760935'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Admin panel: which browser a session belongs to and when it was last used.
    // Older sessions have no User-Agent; they were last seen at least at login.
    await queryRunner.query(`ALTER TABLE "sessions" ADD "userAgent" varchar(512)`)
    await queryRunner.query(`ALTER TABLE "sessions" ADD "lastSeenAt" timestamptz NOT NULL DEFAULT now()`)
    await queryRunner.query(`UPDATE "sessions" SET "lastSeenAt" = "createdAt"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "lastSeenAt"`)
    await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN "userAgent"`)
  }
}
