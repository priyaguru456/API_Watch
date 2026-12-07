import crypto from 'node:crypto';

/**
 * Records a domain event into the transactional outbox table inside an existing
 * database transaction (or Prisma client).
 *
 * @param {any} tx PrismaClient or Prisma TransactionClient
 * @param {object} event
 * @param {string} event.organizationId
 * @param {string} event.eventType
 * @param {string} event.aggregateType
 * @param {string} event.aggregateId
 * @param {object} [event.payload]
 * @param {string} [event.causeChainId]
 * @param {number} [event.causeDepth]
 * @returns {Promise<object>}
 */
export async function recordDomainEvent(tx, event) {
  if (!tx?.domainOutboxEvent) {
    return null;
  }
  const causeChainId = event.causeChainId || crypto.randomUUID();
  const causeDepth = Number.isInteger(event.causeDepth) ? event.causeDepth : 0;

  return tx.domainOutboxEvent.create({
    data: {
      organizationId: event.organizationId,
      eventType: event.eventType,
      aggregateType: event.aggregateType,
      aggregateId: String(event.aggregateId),
      payload: event.payload ?? {},
      causeChainId,
      causeDepth,
      status: 'PENDING',
    },
  });
}

export default { recordDomainEvent };
