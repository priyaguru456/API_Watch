import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

export const acceptedEvents = new Counter('apiwatch_ingest_accepted_events');

export const options = {
  stages: [
    { duration: '10s', target: 20 },
    { duration: '20s', target: 40 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<400'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:5001';
const INGEST_PATH = __ENV.INGEST_PATH || '/v1/logs';
const INGEST_KEY = __ENV.INGEST_KEY || '';

function buildLogsPayload() {
  const nowNano = `${Date.now()}000000`;
  const logRecords = [];
  for (let i = 0; i < 10; i++) {
    logRecords.push({
      timeUnixNano: nowNano,
      severityNumber: 9,
      severityText: 'INFO',
      body: { stringValue: `k6 load log record #${i} processed checkout request` },
      attributes: [
        { key: 'http.method', value: { stringValue: 'POST' } },
        { key: 'http.status_code', value: { intValue: '200' } },
      ],
    });
  }
  return JSON.stringify({
    resourceLogs: [
      {
        resource: {
          attributes: [{ key: 'service.name', value: { stringValue: 'checkout-api' } }],
        },
        scopeLogs: [{ logRecords }],
      },
    ],
  });
}

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    'X-API-Key': INGEST_KEY,
  };

  const res = http.post(`${BASE_URL}${INGEST_PATH}`, buildLogsPayload(), { headers });
  const ok = check(res, { 'ingest logs 200': (r) => r.status === 200 });
  if (ok) {
    acceptedEvents.add(10);
  }
  sleep(0.05);
}
