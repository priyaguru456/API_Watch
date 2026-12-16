import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 30 },
    { duration: '20s', target: 60 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<200'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:3002';
const STATUS_PREFIX = __ENV.STATUS_PREFIX || '';
const STATUS_SLUG = __ENV.STATUS_SLUG || 'acme-cloud-status';

export default function () {
  // Simulate distinct visitor IPs behind CDN/reverse proxy
  const clientIp = `198.51.${(__VU % 250) + 1}.${(__ITER % 250) + 1}`;
  const headers = {
    'X-Forwarded-For': clientIp,
  };

  const htmlRes = http.get(`${BASE_URL}${STATUS_PREFIX}/${STATUS_SLUG}`, { headers });
  check(htmlRes, { 'status page HTML 200': (r) => r.status === 200 });

  const jsonRes = http.get(`${BASE_URL}${STATUS_PREFIX}/${STATUS_SLUG}/status.json`, { headers });
  check(jsonRes, { 'status page JSON 200': (r) => r.status === 200 });

  sleep(0.05);
}
