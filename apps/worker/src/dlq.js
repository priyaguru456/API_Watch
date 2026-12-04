import { logger } from './logger.js';

export const DLQ_QUEUE_NAME = 'service-checks-dlq';

/**
 * DeadLetterQueueManager: Moves exhausted or unrecoverable failed jobs
 * to a dedicated Dead-Letter Queue (DLQ) for alerting, inspection, and diagnosis.
 */
export class DeadLetterQueueManager {
  /**
   * @param {object} options
   * @param {any} options.dlqQueue BullMQ Queue or MockQueue
   */
  constructor({ dlqQueue }) {
    this.dlqQueue = dlqQueue;
  }

  /**
   * Enqueues a failed job to the DLQ.
   * @param {object} params
   * @param {object} params.job BullMQ Job or payload
   * @param {Error|string} params.error Failure reason
   * @param {string} [params.errorType] Classified error type
   */
  async sendToDlq({ job, error, errorType = 'UNKNOWN' }) {
    try {
      const payload = {
        originalJobId: job.id || job.jobId,
        serviceId: job.data?.serviceId,
        organizationId: job.data?.organizationId,
        failedAt: new Date().toISOString(),
        attemptsMade: job.attemptsMade || 1,
        errorType,
        errorMessage: typeof error === 'string' ? error : error?.message || 'Unknown error',
        data: job.data,
      };

      await this.dlqQueue.add('dead-letter', payload, {
        removeOnComplete: 5000,
        removeOnFail: false,
      });

      logger.warn(
        {
          serviceId: job.data?.serviceId,
          jobId: job.id,
          errorType,
        },
        '💀 Job sent to Dead-Letter Queue (DLQ)'
      );
    } catch (err) {
      logger.error({ err }, 'Failed to write job to Dead-Letter Queue');
    }
  }
}
