#!/usr/bin/env node
import { AgentRunner } from './runner.js';

export { AgentRunner };

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectRun) {
  const runner = new AgentRunner();
  console.info(
    `[apiwatch-agent] Reporting host "${runner.hostname}" to ${runner.sender.endpoint} every ${runner.intervalMs}ms`
  );
  runner.start();
  const shutdown = () => {
    runner.stop();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
