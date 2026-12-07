import { prisma } from '@apiwatch/db';

/**
 * Worker job: scans overdue open/in-progress action items across all organizations
 * and creates reminder notifications for owners (at most once every 24h).
 */
export async function runOverdueActionItemRemindersJob({
  db = prisma,
  now = new Date(),
} = {}) {
  if (!db.postmortemActionItem) return { remindedCount: 0, items: [] };

  const overdueItems = await db.postmortemActionItem.findMany({
    where: {
      status: { in: ['OPEN', 'IN_PROGRESS'] },
      dueDate: { lt: now },
    },
  });

  const oneDayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const reminded = [];

  for (const item of overdueItems) {
    if (item.lastReminderAt && new Date(item.lastReminderAt).getTime() > oneDayAgo) {
      continue;
    }
    if (item.ownerId && db.notification) {
      await db.notification.create({
        data: {
          organizationId: item.organizationId,
          userId: item.ownerId,
          type: 'ACTION_ITEM_OVERDUE',
          title: `Overdue action item: ${item.title}`,
          message: `Action item "${item.title}" was due on ${new Date(item.dueDate).toISOString().slice(0, 10)}.`,
          entityType: 'action_item',
          entityId: item.id,
        },
      });
    }
    const updated = await db.postmortemActionItem.update({
      where: { id: item.id },
      data: { lastReminderAt: now },
    });
    reminded.push(updated);
  }

  return { remindedCount: reminded.length, items: reminded };
}
