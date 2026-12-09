import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function getConfigFilePath(env = process.env) {
  if (env.APIWATCH_CONFIG_PATH) {
    return env.APIWATCH_CONFIG_PATH;
  }
  return path.join(os.homedir(), '.apiwatch', 'config.json');
}

export function loadCliConfig(env = process.env) {
  const filePath = getConfigFilePath(env);
  let fileConfig = {};
  if (fs.existsSync(filePath)) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      fileConfig = {};
    }
  }
  return {
    apiKey: env.APIWATCH_API_KEY || fileConfig.apiKey || null,
    apiUrl: (env.APIWATCH_URL || fileConfig.apiUrl || 'http://localhost:3001/v1').replace(
      /\/+$/,
      ''
    ),
    configPath: filePath,
  };
}

export function saveCliConfig({ apiKey, apiUrl }, env = process.env) {
  const filePath = getConfigFilePath(env);
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const existing = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : {};
  const next = {
    ...existing,
    ...(apiKey ? { apiKey } : {}),
    ...(apiUrl ? { apiUrl: apiUrl.replace(/\/+$/, '') } : {}),
  };
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), { mode: 0o600 });
  return filePath;
}
