import { prisma } from './index.js';
import { seedPlansAndFlags } from './seed-plans.js';

export const DEFAULT_PROBE_REGIONS = [
  {
    code: 'us-east-1',
    name: 'US East (N. Virginia)',
    description: 'North America East Coast',
    latitude: 38.13,
    longitude: -78.45,
    country: 'US',
    city: 'North Virginia',
    isEnabled: true,
  },
  {
    code: 'us-west-2',
    name: 'US West (Oregon)',
    description: 'North America West Coast',
    latitude: 45.84,
    longitude: -119.7,
    country: 'US',
    city: 'Oregon',
    isEnabled: true,
  },
  {
    code: 'eu-west-1',
    name: 'Europe (Ireland)',
    description: 'Western Europe Node',
    latitude: 53.33,
    longitude: -6.25,
    country: 'IE',
    city: 'Dublin',
    isEnabled: true,
  },
  {
    code: 'eu-central-1',
    name: 'Europe (Frankfurt)',
    description: 'Central Europe Node',
    latitude: 50.11,
    longitude: 8.68,
    country: 'DE',
    city: 'Frankfurt',
    isEnabled: true,
  },
  {
    code: 'ap-southeast-1',
    name: 'Asia Pacific (Singapore)',
    description: 'Southeast Asia Hub',
    latitude: 1.35,
    longitude: 103.82,
    country: 'SG',
    city: 'Singapore',
    isEnabled: true,
  },
  {
    code: 'ap-northeast-1',
    name: 'Asia Pacific (Tokyo)',
    description: 'East Asia Hub',
    latitude: 35.68,
    longitude: 139.77,
    country: 'JP',
    city: 'Tokyo',
    isEnabled: true,
  },
  {
    code: 'sa-east-1',
    name: 'South America (São Paulo)',
    description: 'South America Hub',
    latitude: -23.55,
    longitude: -46.63,
    country: 'BR',
    city: 'São Paulo',
    isEnabled: true,
  },
];

/**
 * Ensures a ProbeRegion row exists for the given regionCode via idempotent upsert.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} regionCode
 */
export async function ensureProbeRegion(db, regionCode) {
  if (!db?.probeRegion?.upsert || !regionCode) return null;
  const preset = DEFAULT_PROBE_REGIONS.find((r) => r.code === regionCode);
  const createData = preset || {
    code: regionCode,
    name: regionCode,
    description: `Auto-registered probe region (${regionCode})`,
    latitude: 0,
    longitude: 0,
    isEnabled: true,
  };
  return db.probeRegion.upsert({
    where: { code: regionCode },
    create: createData,
    update: {},
  });
}

/**
 * Upserts all default ProbeRegion rows idempotently.
 *
 * @param {import('@prisma/client').PrismaClient} db
 */
export async function seedProbeRegions(db) {
  if (!db?.probeRegion?.upsert) return;
  for (const region of DEFAULT_PROBE_REGIONS) {
    await db.probeRegion.upsert({
      where: { code: region.code },
      create: region,
      update: {},
    });
  }
}

/**
 * Runs all idempotent database seeds (ProbeRegions, Plans, FeatureFlags).
 *
 * @param {import('@prisma/client').PrismaClient} [client]
 */
export async function runSeed(client = prisma) {
  await seedProbeRegions(client);
  await seedPlansAndFlags(client);
  if (client === prisma && typeof client.$disconnect === 'function') {
    await client.$disconnect();
  }
}
