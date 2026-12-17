import fs from 'node:fs';
import http from 'node:http';

function dockerGetJson(socketPath, path, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path, method: 'GET', timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          return reject(new Error(`Docker API ${path} returned ${res.statusCode}`));
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`Docker API timeout on ${path}`)));
    req.on('error', reject);
    req.end();
  });
}

export function calculateContainerCpuPct(stats) {
  const cpuStats = stats?.cpu_stats;
  const precpuStats = stats?.precpu_stats;
  if (!cpuStats || !precpuStats) return 0;

  const cpuDelta =
    Number(cpuStats.cpu_usage?.total_usage || 0) - Number(precpuStats.cpu_usage?.total_usage || 0);
  const sysDelta =
    Number(cpuStats.system_cpu_usage || 0) - Number(precpuStats.system_cpu_usage || 0);
  const onlineCpus = Number(cpuStats.online_cpus) || cpuStats.cpu_usage?.percpu_usage?.length || 1;

  if (sysDelta > 0 && cpuDelta > 0) {
    return Math.round((cpuDelta / sysDelta) * onlineCpus * 100 * 100) / 100;
  }
  return 0;
}

/**
 * Collects container CPU, memory, restart count, and health status
 * when the Docker socket is mounted read-only (or reachable).
 */
export async function collectDockerMetrics({
  socketPath = '/var/run/docker.sock',
  requestFn = dockerGetJson,
  maxContainers = 50,
} = {}) {
  if (!socketPath) return [];
  if (requestFn === dockerGetJson && !fs.existsSync(socketPath)) {
    return [];
  }

  let containers;
  try {
    containers = await requestFn(socketPath, '/containers/json?all=1');
  } catch {
    return [];
  }

  if (!Array.isArray(containers) || containers.length === 0) return [];

  const metrics = [];
  for (const c of containers.slice(0, maxContainers)) {
    const id = String(c.Id || '').slice(0, 12);
    const rawName = Array.isArray(c.Names) && c.Names[0] ? c.Names[0] : id;
    const name = rawName.replace(/^\//, '');
    const image = String(c.Image || 'unknown');
    const state = String(c.State || 'unknown').toLowerCase();

    let restarts = 0;
    let healthStatus = state === 'running' ? 'running' : state;
    let healthVal = state === 'running' ? 1 : 0;

    try {
      const inspect = await requestFn(socketPath, `/containers/${c.Id}/json`);
      restarts = Number(inspect?.RestartCount || 0);
      const dockerHealth = inspect?.State?.Health?.Status;
      if (dockerHealth) {
        healthStatus = String(dockerHealth).toLowerCase();
        healthVal = healthStatus === 'healthy' ? 1 : 0;
      }
    } catch {
      // ignore inspect error
    }

    const attrs = {
      'container.id': id,
      'container.name': name,
      'container.image': image,
      'container.state': state,
      'container.health.status': healthStatus,
    };

    metrics.push(
      {
        name: 'container.restarts',
        type: 'sum',
        unit: '1',
        isMonotonic: true,
        value: restarts,
        attributes: attrs,
      },
      { name: 'container.health', type: 'gauge', unit: '1', value: healthVal, attributes: attrs }
    );

    if (state === 'running') {
      try {
        const stats = await requestFn(socketPath, `/containers/${c.Id}/stats?stream=false`);
        const cpuPct = calculateContainerCpuPct(stats);
        const memUsage = Number(stats?.memory_stats?.usage || 0);
        const memLimit = Number(stats?.memory_stats?.limit || 0);
        metrics.push(
          {
            name: 'container.cpu.utilization',
            type: 'gauge',
            unit: '%',
            value: cpuPct,
            attributes: attrs,
          },
          {
            name: 'container.memory.usage',
            type: 'gauge',
            unit: 'By',
            value: memUsage,
            attributes: attrs,
          },
          {
            name: 'container.memory.limit',
            type: 'gauge',
            unit: 'By',
            value: memLimit,
            attributes: attrs,
          }
        );
      } catch {
        // ignore stats error
      }
    }
  }

  return metrics;
}
