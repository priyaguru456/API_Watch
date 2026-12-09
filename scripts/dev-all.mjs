import { spawn } from 'node:child_process';
import readline from 'node:readline';

const SERVICES = [
  { name: 'api', script: 'dev:api', color: '\x1b[36m' },
  { name: 'worker', script: 'dev:worker', color: '\x1b[33m' },
  { name: 'web', script: 'dev:web', color: '\x1b[35m' },
  { name: 'ingest', script: 'dev:ingest', color: '\x1b[32m' },
  { name: 'status', script: 'dev:status', color: '\x1b[34m' },
];

const RESET = '\x1b[0m';
const useColor = process.stdout.isTTY;
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = [];
let shuttingDown = false;

function pipeWithPrefix(stream, prefix, color, target) {
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const tag = useColor ? `${color}[${prefix}]${RESET}` : `[${prefix}]`;
    target.write(`${tag} ${line}\n`);
  });
}

function shutdown(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`\n[dev:all] Received ${signal}, stopping all services...`);
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const svc of SERVICES) {
  const child = spawn(npmBin, ['run', svc.script], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: process.env,
  });

  pipeWithPrefix(child.stdout, svc.name, svc.color, process.stdout);
  pipeWithPrefix(child.stderr, svc.name, svc.color, process.stderr);

  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[${svc.name}] exited with code ${code}`);
    }
  });

  children.push(child);
}
