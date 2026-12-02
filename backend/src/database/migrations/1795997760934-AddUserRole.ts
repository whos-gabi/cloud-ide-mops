import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddUserRole1795997760934 implements MigrationInterface {
  name = 'AddUserRole1795997760934'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Admin panel. Existing accounts become regular users.
    await queryRunner.query(`ALTER TABLE "users" ADD "role" varchar(16) NOT NULL DEFAULT 'user'`)
    await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "CHK_users_role" CHECK ("role" IN ('user', 'admin'))`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "CHK_users_role"`)
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "role"`)
  }
}
