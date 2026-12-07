import { logger } from '../logger.js';

export const AUTOMATIONS_QUEUE = 'automations';

/**
 * OutboxRelay polls the transactional domain_outbox_events table and publishes
 * pending domain events to BullMQ (or an in-memory handler in tests).
 */
export class OutboxRelay {
  /**
   * @param {object} options
   * @param {any} options.db PrismaClient or MockPrisma
   * @param {any} [options.queue] BullMQ Queue instance
   * @param {(event: object) => Promise<void>} [options.onPublish] Optional direct callback when no queue is provided
   * @param {number} [options.batchSize]
   * @param {number} [options.pollIntervalMs]
   * @param {number} [options.maxAttempts]
   */
  constructor({
    db,
    queue = null,
    onPublish = null,
    batchSize = 50,
    pollIntervalMs = 2000,
    maxAttempts = 5,
  }) {
    this.db = db;
    this.queue = queue;
    this.onPublish = onPublish;
    this.batchSize = batchSize;
    this.pollIntervalMs = pollIntervalMs;
    this.maxAttempts = maxAttempts;
    this._timer = null;
    this._running = false;
  }

  /**
   * Polls one batch of PENDING outbox events and publishes them.
   * @returns {Promise<{ published: number, failed: number }>}
   */
  async relayOnce() {
    if (!this.db?.domainOutboxEvent) {
      return { published: 0, failed: 0 };
    }

    const pending = await this.db.domainOutboxEvent.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: this.batchSize,
    });

    let published = 0;
    let failed = 0;

    for (const evt of pending) {
      try {
        if (this.queue) {
          await this.queue.add('domain-event', evt, {
            jobId: evt.id,
            removeOnComplete: true,
          });
        } else if (this.onPublish) {
          await this.onPublish(evt);
        }

        await this.db.domainOutboxEvent.update({
          where: { id: evt.id },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date(),
          },
        });
        published += 1;
      } catch (err) {
        failed += 1;
        const nextAttempts = (evt.attempts || 0) + 1;
        const isTerminal = nextAttempts >= this.maxAttempts;
        await this.db.domainOutboxEvent.update({
          where: { id: evt.id },
          data: {
            attempts: nextAttempts,
            lastError: err instanceof Error ? err.message : String(err),
            status: isTerminal ? 'FAILED' : 'PENDING',
          },
        });
        logger.error({ eventId: evt.id, err: err.message }, 'OutboxRelay failed to publish event');
      }
    }

    return { published, failed };
  }

  start() {
    if (this._timer) return;
    this._timer = setInterval(async () => {
      if (this._running) return;
      this._running = true;
      try {
        await this.relayOnce();
      } catch (err) {
        logger.error({ err: err.message }, 'OutboxRelay poll error');
      } finally {
        this._running = false;
      }
    }, this.pollIntervalMs);
    if (this._timer.unref) this._timer.unref();
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

export default OutboxRelay;
