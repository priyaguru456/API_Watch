import { prisma } from '../packages/db/src/index.js';
import { seedInternalTenant } from '../packages/db/src/seed-internal-tenant.js';

async function main() {
  const result = await seedInternalTenant(prisma);
  console.info(
    JSON.stringify(
      {
        seeded: true,
        organizationSlug: result.organization.slug,
        organizationId: result.organization.id,
        serviceCount: result.services.length,
        workflowId: result.workflow.id,
        statusPageSlug: result.statusPage.slug,
      },
      null,
      2
    )
  );
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('Failed to seed internal tenant:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
