import { getActiveMetrics } from '@apiwatch/shared';
import { logger } from '../logger.js';

/**
 * Monthly Range Partition Manager for check_results
 * Handles creating next month's partition and safely dropping expired partitions.
 */
export class PartitionManager {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {string} [options.tableName='check_results']
   */
  constructor({ db, tableName = 'check_results' }) {
    this.db = db;
    this.tableName = tableName;
    this.activePartitions = new Set();
  }

  /**
   * Generates standard partition table name for a given date.
   * e.g. check_results_y2026m11
   *
   * @param {Date} date
   * @returns {string}
   */
  getPartitionNameForDate(date) {
    const d = new Date(date);
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${this.tableName}_y${year}m${month}`;
  }

  /**
   * Computes the [startDate, endDate) boundaries for a month.
   *
   * @param {Date} date
   * @returns {{ startDate: string, endDate: string }}
   */
  getPartitionBoundsForDate(date) {
    const d = new Date(date);
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
    };
  }

  /**
   * Creates a monthly partition table for the given reference date.
   *
   * @param {Date} date
   * @returns {Promise<{ partitionName: string, startDate: string, endDate: string, created: boolean }>}
   */
  async createMonthlyPartition(date) {
    const partitionName = this.getPartitionNameForDate(date);
    const { startDate, endDate } = this.getPartitionBoundsForDate(date);

    try {
      if (
        typeof this.db?.$queryRawUnsafe === 'function' &&
        ['check_results', 'logs', 'spans', 'metrics'].includes(this.tableName)
      ) {
        await this.db.$queryRawUnsafe(
          'SELECT create_monthly_partition($1::text, $2::timestamptz)',
          this.tableName,
          new Date(date).toISOString()
        );
      } else if (typeof this.db?.$executeRawUnsafe === 'function') {
        const sql = `CREATE TABLE IF NOT EXISTS "${partitionName}" PARTITION OF "${this.tableName}"
          FOR VALUES FROM ('${startDate}') TO ('${endDate}');`;
        await this.db.$executeRawUnsafe(sql);
      }
      this.activePartitions.add(partitionName);
      const metrics = getActiveMetrics();
      metrics?.partitionJobRunsTotal.inc({ table: this.tableName, status: 'success' });
      metrics?.partitionJobLastSuccessTimestampSeconds.set(
        { table: this.tableName },
        Math.floor(Date.now() / 1000)
      );
      logger.info({ partitionName, startDate, endDate }, `Partition ensured: ${partitionName}`);
      return { partitionName, startDate, endDate, created: true };
    } catch (err) {
      getActiveMetrics()?.partitionJobRunsTotal.inc({ table: this.tableName, status: 'failure' });
      logger.error({ err, partitionName }, `Failed to create partition ${partitionName}`);
      throw err;
    }
  }

  /**
   * Ensures that partitions exist for the current month and next month.
   *
   * @param {Date} [atTime=new Date()]
   * @returns {Promise<Array<{ partitionName: string, startDate: string, endDate: string }>>}
   */
  async ensurePartitionsExist(atTime = new Date()) {
    const currentDate = new Date(atTime);
    const nextMonthDate = new Date(
      Date.UTC(currentDate.getUTCFullYear(), currentDate.getUTCMonth() + 1, 1)
    );

    const currentPart = await this.createMonthlyPartition(currentDate);
    const nextPart = await this.createMonthlyPartition(nextMonthDate);

    return [currentPart, nextPart];
  }

  /**
   * Drops partitions older than the retention threshold.
   *
   * @param {number} [retentionMonths=3]
   * @param {Date} [atTime=new Date()]
   * @returns {Promise<{ droppedPartitions: string[], count: number }>}
   */
  async dropExpiredPartitions(retentionMonths = 3, atTime = new Date()) {
    const cutoffDate = new Date(
      Date.UTC(atTime.getUTCFullYear(), atTime.getUTCMonth() - retentionMonths, 1)
    );

    const droppedPartitions = [];

    const partPattern = new RegExp(`^${this.tableName}_y(\\d{4})m(\\d{2})$`);
    for (const partName of Array.from(this.activePartitions)) {
      const match = partName.match(partPattern);
      if (match) {
        const year = parseInt(match[1], 10);
        const month = parseInt(match[2], 10) - 1;
        const partDate = new Date(Date.UTC(year, month, 1));

        if (partDate < cutoffDate) {
          if (typeof this.db?.$executeRawUnsafe === 'function') {
            await this.db.$executeRawUnsafe(`DROP TABLE IF EXISTS "${partName}";`);
          }
          this.activePartitions.delete(partName);
          droppedPartitions.push(partName);
          logger.info({ partName, cutoffDate }, `Dropped expired partition: ${partName}`);
        }
      }
    }

    if (
      typeof this.db?.$queryRawUnsafe === 'function' &&
      ['check_results', 'logs', 'spans'].includes(this.tableName)
    ) {
      await this.db.$queryRawUnsafe(
        'SELECT drop_expired_monthly_partitions($1::text, $2::int)',
        this.tableName,
        retentionMonths
      );
    }

    return {
      droppedPartitions,
      count: droppedPartitions.length,
    };
  }
}
