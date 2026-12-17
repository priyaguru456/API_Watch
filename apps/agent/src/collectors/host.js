import fs from 'node:fs';
import os from 'node:os';

function readProcFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

export function takeCpuSnapshot() {
  const cpus = os.cpus();
  let user = 0;
  let nice = 0;
  let sys = 0;
  let idle = 0;
  let irq = 0;
  for (const cpu of cpus) {
    user += cpu.times.user;
    nice += cpu.times.nice;
    sys += cpu.times.sys;
    idle += cpu.times.idle;
    irq += cpu.times.irq;
  }
  const total = user + nice + sys + idle + irq;
  return { user: user + nice, sys, idle, irq, total, cores: cpus.length };
}

export function collectCpuMetrics(prevSnapshot = null) {
  const current = takeCpuSnapshot();
  if (!prevSnapshot) {
    return {
      snapshot: current,
      metrics: [{ name: 'system.cpu.utilization', type: 'gauge', unit: '%', value: 0 }],
    };
  }

  const totalDelta = Math.max(1, current.total - prevSnapshot.total);
  const idleDelta = Math.max(0, current.idle - prevSnapshot.idle);
  const userDelta = Math.max(0, current.user - prevSnapshot.user);
  const sysDelta = Math.max(0, current.sys - prevSnapshot.sys);

  const utilization = Math.min(100, Math.max(0, ((totalDelta - idleDelta) / totalDelta) * 100));
  const userPct = Math.min(100, (userDelta / totalDelta) * 100);
  const sysPct = Math.min(100, (sysDelta / totalDelta) * 100);

  return {
    snapshot: current,
    metrics: [
      {
        name: 'system.cpu.utilization',
        type: 'gauge',
        unit: '%',
        value: Math.round(utilization * 100) / 100,
      },
      {
        name: 'system.cpu.user',
        type: 'gauge',
        unit: '%',
        value: Math.round(userPct * 100) / 100,
      },
      {
        name: 'system.cpu.system',
        type: 'gauge',
        unit: '%',
        value: Math.round(sysPct * 100) / 100,
      },
    ],
  };
}

export function collectLoadMetrics() {
  const [l1, l5, l15] = os.loadavg();
  return [
    { name: 'system.load.1m', type: 'gauge', unit: '1', value: Math.round(l1 * 100) / 100 },
    { name: 'system.load.5m', type: 'gauge', unit: '1', value: Math.round(l5 * 100) / 100 },
    { name: 'system.load.15m', type: 'gauge', unit: '1', value: Math.round(l15 * 100) / 100 },
  ];
}

export function collectMemoryAndSwapMetrics(procPrefix = '/proc') {
  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const memUtil = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;

  let swapTotalBytes = 0;
  let swapFreeBytes = 0;
  const meminfo = readProcFile(`${procPrefix}/meminfo`);
  if (meminfo) {
    const totalMatch = meminfo.match(/^SwapTotal:\s+(\d+)\s+kB/m);
    const freeMatch = meminfo.match(/^SwapFree:\s+(\d+)\s+kB/m);
    if (totalMatch) swapTotalBytes = Number(totalMatch[1]) * 1024;
    if (freeMatch) swapFreeBytes = Number(freeMatch[1]) * 1024;
  }
  const swapUsedBytes = Math.max(0, swapTotalBytes - swapFreeBytes);
  const swapUtil = swapTotalBytes > 0 ? (swapUsedBytes / swapTotalBytes) * 100 : 0;

  return [
    { name: 'system.memory.usage', type: 'gauge', unit: 'By', value: usedBytes },
    {
      name: 'system.memory.utilization',
      type: 'gauge',
      unit: '%',
      value: Math.round(memUtil * 100) / 100,
    },
    { name: 'system.swap.usage', type: 'gauge', unit: 'By', value: swapUsedBytes },
    {
      name: 'system.swap.utilization',
      type: 'gauge',
      unit: '%',
      value: Math.round(swapUtil * 100) / 100,
    },
  ];
}

export function collectDiskMetrics(procPrefix = '/proc') {
  const metrics = [];
  try {
    if (typeof fs.statfsSync === 'function') {
      const targetPath = process.platform === 'win32' ? process.cwd().slice(0, 3) : '/';
      const stat = fs.statfsSync(targetPath);
      const total = Number(stat.blocks) * Number(stat.bsize);
      const free = Number(stat.bfree) * Number(stat.bsize);
      const used = Math.max(0, total - free);
      const util = total > 0 ? (used / total) * 100 : 0;
      metrics.push(
        {
          name: 'system.disk.utilization',
          type: 'gauge',
          unit: '%',
          value: Math.round(util * 100) / 100,
          attributes: { mount: targetPath },
        },
        {
          name: 'system.disk.used',
          type: 'gauge',
          unit: 'By',
          value: used,
          attributes: { mount: targetPath },
        }
      );
    }
  } catch {
    // ignore statfs errors
  }

  const diskstats = readProcFile(`${procPrefix}/diskstats`);
  if (diskstats) {
    let readSectors = 0;
    let writeSectors = 0;
    for (const line of diskstats.split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 10) continue;
      const dev = parts[2];
      if (!/^(sd[a-z]+|nvme\d+n\d+|vd[a-z]+|xvd[a-z]+)$/.test(dev)) continue;
      readSectors += Number(parts[5] || 0);
      writeSectors += Number(parts[9] || 0);
    }
    metrics.push(
      {
        name: 'system.disk.io.read_bytes',
        type: 'sum',
        unit: 'By',
        isMonotonic: true,
        value: readSectors * 512,
      },
      {
        name: 'system.disk.io.write_bytes',
        type: 'sum',
        unit: 'By',
        isMonotonic: true,
        value: writeSectors * 512,
      }
    );
  }

  return metrics;
}

export function collectNetworkMetrics(procPrefix = '/proc') {
  const netDev = readProcFile(`${procPrefix}/net/dev`);
  if (netDev) {
    let rxBytes = 0;
    let txBytes = 0;
    let rxPackets = 0;
    let txPackets = 0;
    for (const line of netDev.split('\n').slice(2)) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const iface = line.slice(0, colonIdx).trim();
      if (iface === 'lo') continue;
      const cols = line
        .slice(colonIdx + 1)
        .trim()
        .split(/\s+/);
      if (cols.length < 10) continue;
      rxBytes += Number(cols[0] || 0);
      rxPackets += Number(cols[1] || 0);
      txBytes += Number(cols[8] || 0);
      txPackets += Number(cols[9] || 0);
    }
    return [
      {
        name: 'system.network.io.rx_bytes',
        type: 'sum',
        unit: 'By',
        isMonotonic: true,
        value: rxBytes,
      },
      {
        name: 'system.network.io.tx_bytes',
        type: 'sum',
        unit: 'By',
        isMonotonic: true,
        value: txBytes,
      },
      {
        name: 'system.network.io.rx_packets',
        type: 'sum',
        unit: '{packet}',
        isMonotonic: true,
        value: rxPackets,
      },
      {
        name: 'system.network.io.tx_packets',
        type: 'sum',
        unit: '{packet}',
        isMonotonic: true,
        value: txPackets,
      },
    ];
  }

  const ifaces = os.networkInterfaces();
  const activeCount = Object.values(ifaces)
    .flat()
    .filter((i) => i && !i.internal).length;
  return [
    { name: 'system.network.interfaces.active', type: 'gauge', unit: '1', value: activeCount },
  ];
}

export function collectProcessMetrics(procPrefix = '/proc') {
  let total = 0;
  try {
    const entries = fs.readdirSync(procPrefix);
    for (const e of entries) {
      if (/^\d+$/.test(e)) total++;
    }
  } catch {
    total = os.cpus().length;
  }
  return [{ name: 'system.process.count', type: 'gauge', unit: '1', value: total }];
}

export function getHostResourceAttributes({
  hostname = os.hostname(),
  serviceName = 'apiwatch-agent',
  environment = 'prod',
  agentVersion = '1.0.0',
} = {}) {
  return {
    'host.name': hostname,
    'service.name': serviceName,
    'deployment.environment': environment,
    'os.type': os.platform(),
    'host.arch': os.arch(),
    'host.cpu.cores': os.cpus().length,
    'host.memory.bytes': os.totalmem(),
    'agent.version': agentVersion,
  };
}
