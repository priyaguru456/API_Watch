import { APIWatchClient } from '../../../packages/client/src/index.js';

const client = new APIWatchClient({
  baseUrl: process.env.APIWATCH_BASE_URL || 'http://localhost:3000/v1',
  apiKey: process.env.APIWATCH_API_KEY || 'ak_live_example',
});

async function run() {
  // Create a service with Idempotency-Key
  const created = await client.createService(
    {
      name: 'Orders API',
      url: 'https://orders.example.com/health',
      environment: 'prod',
      intervalSeconds: 60,
    },
    { idempotencyKey: 'orders-api-v1' }
  );
  console.log('Created:', created.data.id);

  // List services with cursor pagination
  const page = await client.listServices({ limit: 10 });
  console.log('Services count:', page.data.length, 'hasMore:', page.pagination.hasMore);

  // Update and delete service
  await client.updateService(created.data.id, { intervalSeconds: 30 });
  await client.deleteService(created.data.id);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
