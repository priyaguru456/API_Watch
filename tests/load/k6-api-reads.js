import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 15 },
    { duration: '20s', target: 35 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://proxy:8080';
const TOKEN = __ENV.ACCESS_TOKEN || '';
const ORG_ID = __ENV.ORG_ID || '';

export default function () {
  const headers = {
    Authorization: `Bearer ${TOKEN}`,
    'Content-Type': 'application/json',
    'X-Forwarded-For': `198.51.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`,
  };

  const healthRes = http.get(`${BASE_URL}/health`, { headers });
  check(healthRes, { 'health 200': (r) => r.status === 200 });

  if (ORG_ID && TOKEN) {
    const servicesRes = http.get(`${BASE_URL}/api/v1/orgs/${ORG_ID}/services?limit=50`, {
      headers,
    });
    check(servicesRes, { 'services 200': (r) => r.status === 200 });

    const incidentsRes = http.get(`${BASE_URL}/api/v1/orgs/${ORG_ID}/incidents?limit=25`, {
      headers,
    });
    check(incidentsRes, { 'incidents 200': (r) => r.status === 200 });

    const slosRes = http.get(`${BASE_URL}/api/v1/orgs/${ORG_ID}/slos`, { headers });
    check(slosRes, { 'slos 200': (r) => r.status === 200 });
  }

  sleep(0.1);
}
