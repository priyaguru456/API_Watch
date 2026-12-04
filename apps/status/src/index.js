import { prisma } from '@apiwatch/db';
import { createStatusApp } from './app.js';

const PORT = Number(process.env.STATUS_PORT || 3002);

const app = createStatusApp({ db: prisma });

app.listen(PORT, () => {
  console.log(`[APIWatch Status] Read-only status app listening on port ${PORT}`);
});
