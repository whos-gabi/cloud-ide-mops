import { type MigrationInterface, type QueryRunner, TableColumn, TableUnique } from 'typeorm'

export class AddProjectShareToken1796000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'projects',
      new TableColumn({
        name: 'shareToken',
        type: 'varchar',
        length: '64',
        isNullable: true,
      }),
    )

    // Unice și nullable în PostgreSQL permite oricâte rânduri cu NULL,
    // dar garantează că niciun token nu se repetă.
    await queryRunner.createUniqueConstraint(
      'projects',
      new TableUnique({
        name: 'UQ_projects_shareToken',
        columnNames: ['shareToken'],
      }),
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropUniqueConstraint('projects', 'UQ_projects_shareToken')
    await queryRunner.dropColumn('projects', 'shareToken')
  }
}