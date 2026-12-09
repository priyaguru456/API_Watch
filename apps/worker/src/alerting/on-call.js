/**
 * On-Call Schedule Resolver
 * Evaluates active overrides and rotation math (DAILY / WEEKLY / CUSTOM).
 */

/**
 * Resolves the currently on-call user for a given schedule at a specific timestamp.
 *
 * @param {object} schedule OnCallSchedule record
 * @param {Array<object>} overrides List of active or scheduled OnCallOverride records
 * @param {Date} [atTime=new Date()] The reference timestamp to evaluate
 * @returns {{ userId: string|null, isOverride: boolean, overrideId?: string, rotationName?: string }}
 */
export function resolveOnCallUser(schedule, overrides = [], atTime = new Date()) {
  if (!schedule) {
    return { userId: null, isOverride: false };
  }

  const targetTime = atTime instanceof Date ? atTime.getTime() : new Date(atTime).getTime();

  // 1. Check for active temporary override
  if (Array.isArray(overrides) && overrides.length > 0) {
    for (const ov of overrides) {
      const start = new Date(ov.startTime).getTime();
      const end = new Date(ov.endTime).getTime();
      if (targetTime >= start && targetTime <= end && ov.userId) {
        return {
          userId: ov.userId,
          isOverride: true,
          overrideId: ov.id,
        };
      }
    }
  }

  // 2. Evaluate rotation schedule
  const rotations = Array.isArray(schedule.rotations) ? schedule.rotations : [];
  if (rotations.length === 0) {
    return { userId: null, isOverride: false };
  }

  // Pick first active rotation or primary rotation
  const rotation = rotations[0];
  const userIds = Array.isArray(rotation.userIds) ? rotation.userIds : [];
  if (userIds.length === 0) {
    return { userId: null, isOverride: false };
  }

  const rotationType = (rotation.type || 'WEEKLY').toUpperCase();
  const startDate = rotation.startDate
    ? new Date(rotation.startDate)
    : new Date(schedule.createdAt || Date.now());
  const startMs = startDate.getTime();

  let periodDurationMs = 7 * 24 * 60 * 60 * 1000; // default 1 week
  if (rotationType === 'DAILY') {
    periodDurationMs = 24 * 60 * 60 * 1000;
  } else if (rotationType === 'CUSTOM' && rotation.periodDays) {
    periodDurationMs = rotation.periodDays * 24 * 60 * 60 * 1000;
  }

  const elapsedMs = Math.max(0, targetTime - startMs);
  const elapsedPeriods = Math.floor(elapsedMs / periodDurationMs);
  const slotIndex = elapsedPeriods % userIds.length;

  return {
    userId: userIds[slotIndex],
    isOverride: false,
    rotationName: rotation.name,
  };
}
