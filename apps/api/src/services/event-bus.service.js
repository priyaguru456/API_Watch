import { EventEmitter } from 'node:events';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../config/logger.js';

class EventBusService extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(200);
    this.redisPublisher = null;
    this.redisSubscriber = null;
    this.isRedisSubscribed = false;

    this.initRedis();
  }

  /**
   * Initializes Redis pub/sub if available and not in test environment.
   */
  async initRedis() {
    try {
      const client = getRedisClient();
      if (!client) return;

      // Duplicate subscriber client for listening
      this.redisPublisher = client;
      this.redisSubscriber = client.duplicate();

      this.redisSubscriber.on('error', (err) => {
        logger.debug({ err: err.message }, 'Redis subscriber connection notice');
      });

      // Lazy subscription - will succeed if Redis server is up
      if (this.redisSubscriber.status === 'wait') {
        await this.redisSubscriber.connect().catch(() => {});
      }

      await this.redisSubscriber.psubscribe('apiwatch:events:*', (err) => {
        if (!err) {
          this.isRedisSubscribed = true;
          logger.info('EventBus Redis psubscribe active on apiwatch:events:*');
        }
      });

      this.redisSubscriber.on('pmessage', (_pattern, channel, message) => {
        try {
          const parsed = JSON.parse(message);
          const channelOrgId = channel.replace('apiwatch:events:', '');
          this.emit(`org:${channelOrgId}`, parsed);
          this.emit('broadcast', parsed);
        } catch (e) {
          logger.warn({ err: e.message }, 'Failed to parse Redis event message');
        }
      });
    } catch (err) {
      logger.debug({ err: err.message }, 'Redis Pub/Sub running in local memory mode');
    }
  }

  /**
   * Broadcasts an event to a tenant organization channel.
   * Fans out to local EventEmitter and Redis pub/sub.
   *
   * @param {string} organizationId
   * @param {string} type
   * @param {object} data
   */
  async broadcastEvent(organizationId, type, data = {}) {
    const eventPayload = {
      id: crypto.randomUUID(),
      type,
      organizationId,
      data,
      timestamp: new Date().toISOString(),
    };

    // 1. Emit locally for immediate fan-out to connected SSE streams
    this.emit(`org:${organizationId}`, eventPayload);
    this.emit('broadcast', eventPayload);

    // 2. Publish to Redis if connected
    if (this.redisPublisher && this.redisPublisher.status === 'ready') {
      try {
        await this.redisPublisher.publish(
          `apiwatch:events:${organizationId}`,
          JSON.stringify(eventPayload)
        );
      } catch (err) {
        logger.debug({ err: err.message }, 'Failed to publish event to Redis');
      }
    }

    return eventPayload;
  }

  /**
   * Subscribes a listener to an organization's event stream.
   * Returns an unsubscribe function.
   *
   * @param {string} organizationId
   * @param {(event: any) => void} listener
   * @returns {() => void}
   */
  subscribeOrg(organizationId, listener) {
    const channel = `org:${organizationId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }
}

export const eventBus = new EventBusService();
export default eventBus;
