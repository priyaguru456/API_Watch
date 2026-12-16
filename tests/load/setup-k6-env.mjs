const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8080';
const EMAIL = process.env.LOAD_EMAIL || `k6-load-${Date.now()}@apiwatch.local`;
const PASSWORD = process.env.LOAD_PASSWORD || 'K6LoadTest!2026';

async function api(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

let regOrgId = null;
let loginRes = await api('POST', '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
if (loginRes.status !== 200) {
  const regRes = await api('POST', '/api/v1/auth/register', {
    email: EMAIL,
    password: PASSWORD,
    name: 'K6 Load Runner',
    organizationName: `K6 Load Test Org ${Date.now()}`,
  });
  if (regRes.status !== 201 && regRes.status !== 200) {
    throw new Error(`Register failed (${regRes.status}): ${JSON.stringify(regRes.json)}`);
  }
  regOrgId = regRes.json?.organization?.id || regRes.json?.data?.organization?.id || null;
  loginRes = await api('POST', '/api/v1/auth/login', { email: EMAIL, password: PASSWORD });
}

const token = loginRes.json?.data?.accessToken || loginRes.json?.accessToken;
if (!token) {
  throw new Error(`No accessToken in login response: ${JSON.stringify(loginRes.json)}`);
}

const meRes = await api('GET', '/api/v1/auth/me', null, token);
const orgs = meRes.json?.data?.organizations || meRes.json?.organizations || [];
const orgId = regOrgId || orgs[0]?.id || meRes.json?.data?.user?.memberships?.[0]?.organizationId;
if (!orgId) {
  throw new Error(`No organization found in /auth/me: ${JSON.stringify(meRes.json)}`);
}

// Ensure at least 10 services exist
const existingSvcs = await api('GET', `/api/v1/orgs/${orgId}/services?limit=20`, null, token);
const svcList = existingSvcs.json?.data?.services || existingSvcs.json?.data || [];
let firstServiceId = svcList[0]?.id;
if (svcList.length < 10) {
  for (let i = svcList.length; i < 10; i++) {
    const created = await api(
      'POST',
      `/api/v1/orgs/${orgId}/services`,
      {
        name: `k6-svc-${i}`,
        url: `https://example.com/health/${i}`,
        method: 'GET',
        interval: 60,
        timeout: 10,
        expectedStatus: 200,
        environment: 'prod',
      },
      token
    );
    if (!firstServiceId && created.json?.data?.id) {
      firstServiceId = created.json.data.id;
    }
  }
}

// Ensure a public status page exists
const statusSlug = 'k6-load-status';
const spRes = await api(
  'POST',
  `/api/v1/orgs/${orgId}/status-pages`,
  {
    title: 'K6 Load Status Page',
    slug: statusSlug,
    description: 'Status page for k6 load testing',
    visibility: 'PUBLIC',
  },
  token
);
if (spRes.status !== 201 && spRes.status !== 200 && spRes.status !== 409) {
  console.warn(`Status page create returned ${spRes.status}: ${JSON.stringify(spRes.json)}`);
}

// Create an ingest API key
const keyRes = await api(
  'POST',
  `/api/v1/orgs/${orgId}/telemetry/keys`,
  {
    name: `k6-ingest-${Date.now()}`,
    environment: 'prod',
    scopes: ['logs:write', 'traces:write', 'metrics:write'],
  },
  token
);
const ingestKey = keyRes.json?.data?.rawKey || keyRes.json?.data?.key || keyRes.json?.rawKey || '';

console.log(
  JSON.stringify({
    BASE_URL,
    ORG_ID: orgId,
    ACCESS_TOKEN: token,
    INGEST_KEY: ingestKey,
    STATUS_SLUG: statusSlug,
  })
);
