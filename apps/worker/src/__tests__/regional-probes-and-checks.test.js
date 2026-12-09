import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMockPrisma } from '@apiwatch/db';
import { generateProbeToken, verifyProbeToken } from '@apiwatch/shared';
import { processServiceCheck } from '../service-processor.js';
import { IncidentEngine } from '../incidents/incident-engine.js';
import { createCheckWorker } from '../worker.js';
import { WorkerHeartbeat } from '../heartbeat.js';
import {
  runSslCheck,
  runDnsCheck,
  runTcpCheck,
  runRedirectCheck,
  runSecurityHeadersCheck,
} from '../security/check-runners.js';
import {
  verifyDomainOwnership,
  assertServiceOwnership,
  checkServiceOwnership,
} from '../security/ownership.js';

class MockRedis {
  constructor() {
    this.store = new Map();
  }
  async set(key, val, ex, ttl) {
    this.store.set(key, val);
    return 'OK';
  }
  async get(key) {
    return this.store.get(key) || null;
  }
  async del(key) {
    this.store.delete(key);
    return 1;
  }
}

class MockQueue {
  constructor() {
    this.jobs = [];
  }
  async add(name, data, opts) {
    const job = { id: opts?.jobId || `job-${this.jobs.length + 1}`, name, data, opts };
    this.jobs.push(job);
    return job;
  }
}

describe('Regional Probes, Quorum Rules & Advanced Security Checks', () => {
  let db;
  let redis;
  let org;
  let certService;
  let secService;

  beforeEach(async () => {
    db = createMockPrisma({ enforceRls: true });
    redis = new MockRedis();
    org = await db.organization.create({
      data: { name: 'Acme Reliability Inc', slug: 'acme-reliability' },
    });
    db.setTenantOrgId(org.id);

    certService = {
      id: 'svc-cert-1',
      organizationId: org.id,
      url: 'https://expiring-service.com',
    };

    secService = {
      id: 'svc-sec-2',
      organizationId: org.id,
      url: 'https://security-test.acme.com',
    };
  });

  // =========================================================================
  // REQUIREMENT 1: Quorum Rules & Region-only Outage
  // "Done when: a region-only outage degrades but does not declare the service down."
  // =========================================================================
  describe('Quorum Rules & Degradation vs Outage', () => {
    it('degrades but DOES NOT declare the service down when a single region fails (quorum not met)', async () => {
      // Service configured with 3 regions, quorumCount = 2, failureThreshold = 3
      const service = await db.service.create({
        data: {
          organizationId: org.id,
          name: 'Global Payment Gateway',
          url: 'https://payment.acme.com/health',
          regions: ['us-east-1', 'eu-west-1', 'ap-southeast-1'],
          criticality: 'HIGH',
          quorumCount: 2, // At least 2 regions must fail to declare service DOWN
          failureThreshold: 3,
          successThreshold: 2,
          status: 'OPERATIONAL',
          consecutiveFailures: 0,
        },
      });

      const incidentEngine = new IncidentEngine({ db });

      // Simulate check failures ONLY from region "us-east-1"
      // Check 1 failure in us-east-1
      const res1 = await incidentEngine.processCheckResult(service, {
        id: 'chk-1',
        serviceId: service.id,
        isSuccess: false,
        region: 'us-east-1',
        errorMessage: 'Connection timeout in us-east-1',
      });
      expect(res1.serviceStatus).toBe('DEGRADED');
      expect(res1.incident).toBeNull(); // No incident opened yet

      // Check 2 failure in us-east-1
      const updatedSvc1 = await db.service.findUnique({ where: { id: service.id } });
      const res2 = await incidentEngine.processCheckResult(updatedSvc1, {
        id: 'chk-2',
        serviceId: service.id,
        isSuccess: false,
        region: 'us-east-1',
        errorMessage: 'Connection timeout in us-east-1',
      });
      expect(res2.serviceStatus).toBe('DEGRADED');

      // Check 3 failure in us-east-1 (consecutiveFailures = 3 >= failureThreshold)
      const updatedSvc2 = await db.service.findUnique({ where: { id: service.id } });
      const res3 = await incidentEngine.processCheckResult(updatedSvc2, {
        id: 'chk-3',
        serviceId: service.id,
        isSuccess: false,
        region: 'us-east-1',
        errorMessage: 'Connection timeout in us-east-1',
      });

      // DONE WHEN CRITERION 1:
      // Single-region outage degrades but DOES NOT declare the service DOWN!
      expect(res3.serviceStatus).toBe('DEGRADED');
      expect(res3.serviceStatus).not.toBe('DOWN');

      const finalService = await db.service.findUnique({ where: { id: service.id } });
      expect(finalService.status).toBe('DEGRADED');
    });

    it('declares the service DOWN and opens an incident when quorum threshold is met (e.g. 2 of 3 regions fail)', async () => {
      const service = await db.service.create({
        data: {
          organizationId: org.id,
          name: 'Multi-Region Auth API',
          url: 'https://auth.acme.com/health',
          regions: ['us-east-1', 'eu-west-1', 'ap-southeast-1'],
          criticality: 'HIGH',
          quorumCount: 2,
          failureThreshold: 3,
          successThreshold: 2,
          status: 'OPERATIONAL',
          consecutiveFailures: 2, // already at 2 consecutive failures
        },
      });

      // Record a recent failure in us-east-1
      await db.checkResult.create({
        data: {
          organizationId: org.id,
          serviceId: service.id,
          statusCode: 504,
          responseTimeMs: 5000,
          isSuccess: false,
          errorMessage: 'Timeout in us-east-1',
          region: 'us-east-1',
          checkedAt: new Date(),
        },
      });

      const incidentEngine = new IncidentEngine({ db });

      // Now a failure arrives from eu-west-1, reaching consecutiveFailures=3 and 2 failing regions!
      const result = await incidentEngine.processCheckResult(service, {
        id: 'chk-eu-1',
        serviceId: service.id,
        isSuccess: false,
        region: 'eu-west-1',
        errorMessage: 'Gateway 502 in eu-west-1',
      });

      // Quorum is satisfied (us-east-1 and eu-west-1 both failing) -> Service is declared DOWN!
      expect(result.serviceStatus).toBe('DOWN');
      expect(result.incident).toBeDefined();
      expect(result.incident.status).toBe('DETECTED');
      expect(result.incident.severity).toBe('SEV2');
    });
  });

  // =========================================================================
  // REQUIREMENT 1: Probe Workers, Heartbeats & Signed Tokens
  // =========================================================================
  describe('Probe Workers, Regional Heartbeat & Signed Token Authentication', () => {
    it('authenticates probe workers using cryptographically signed HMAC tokens', () => {
      const payload = { probeId: 'probe-eu-west-1-01', regionCode: 'eu-west-1' };
      const secret = 'custom-probe-hmac-secret-key-32';

      const token = generateProbeToken(payload, secret);
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3);

      const verified = verifyProbeToken(token, secret);
      expect(verified.probeId).toBe('probe-eu-west-1-01');
      expect(verified.regionCode).toBe('eu-west-1');
      expect(verified.iat).toBeTypeOf('number');

      // Reject invalid signatures
      expect(() => verifyProbeToken(token, 'wrong-secret')).toThrow();
    });

    it('emits periodic probe heartbeats updating Redis and DB probe table', async () => {
      const probeId = 'probe-us-east-1-alpha';
      const heartbeat = new WorkerHeartbeat({
        redis,
        workerId: probeId,
        region: 'us-east-1',
        db,
        intervalMs: 1000,
        ttlSeconds: 60,
      });

      heartbeat.incrementActive();
      await heartbeat.ping();

      // Check Redis key
      const redisVal = await redis.get(`apiwatch:worker:heartbeat:${probeId}`);
      expect(redisVal).toBeDefined();
      const parsed = JSON.parse(redisVal);
      expect(parsed.probeId).toBe(probeId);
      expect(parsed.region).toBe('us-east-1');
      expect(parsed.activeJobs).toBe(1);

      // Check DB probe record
      const dbProbe = await db.probe.findUnique({ where: { id: probeId } });
      expect(dbProbe).toBeDefined();
      expect(dbProbe.regionCode).toBe('us-east-1');
      expect(dbProbe.status).toBe('ONLINE');

      await heartbeat.stop();
      const afterStopProbe = await db.probe.findUnique({ where: { id: probeId } });
      expect(afterStopProbe.status).toBe('OFFLINE');
    });

    it('runs probe worker configured for a specific region queue', async () => {
      const mockQueue = new MockQueue();
      const worker = createCheckWorker({
        db,
        connection: redis,
        region: 'eu-central-1',
        workerId: 'worker-fra-01',
        dlqQueue: mockQueue,
      });

      expect(worker.region).toBe('eu-central-1');
      expect(worker.probeToken).toBeDefined();
      const decoded = verifyProbeToken(worker.probeToken);
      expect(decoded.regionCode).toBe('eu-central-1');

      await worker.close();
    });
  });

  // =========================================================================
  // REQUIREMENT 2: Domain Ownership Verification Enforcement
  // "Done when: ... ownership verification is enforced."
  // =========================================================================
  describe('Domain Ownership Verification Enforcement', () => {
    it('blocks execution with OWNERSHIP_NOT_VERIFIED if service domain has not been verified', async () => {
      const service = await db.service.create({
        data: {
          organizationId: org.id,
          name: 'Unverified External API',
          url: 'https://unverified-target.org/api',
          checkType: 'SSL_CERT', // Security check requires ownership verification
        },
      });

      const job = {
        data: {
          serviceId: service.id,
          organizationId: org.id,
        },
      };

      // DONE WHEN CRITERION 2: Ownership verification is enforced!
      const outcome = await processServiceCheck(job, { db });
      expect(outcome.success).toBe(false);
      expect(outcome.errorType).toBe('OWNERSHIP_NOT_VERIFIED');
      expect(outcome.errorMessage).toContain('is not verified for organization');

      // Check that failure was recorded with OWNERSHIP_NOT_VERIFIED
      const checkResult = await db.checkResult.findFirst({ where: { id: outcome.checkResultId } });
      expect(checkResult.errorType).toBe('OWNERSHIP_NOT_VERIFIED');
    });

    it('verifies ownership via DNS TXT record challenge', async () => {
      const domain = 'acme-test-domain.com';
      const expectedToken = 'apiwatch-verify-token-12345';

      // Mock DNS resolver returning the expected challenge record
      const mockDnsResolver = vi.fn().mockResolvedValue([`apiwatch-token=${expectedToken}`]);

      const result = await verifyDomainOwnership({
        domain,
        method: 'DNS_TXT',
        expectedToken,
        dnsResolver: mockDnsResolver,
      });

      expect(result.verified).toBe(true);
      expect(mockDnsResolver).toHaveBeenCalledWith(`_apiwatch-challenge.${domain}`);
    });

    it('verifies ownership via HTTP file token challenge', async () => {
      const domain = 'acme-file-target.com';
      const expectedToken = 'apiwatch-verify-token-abcdef';

      // Mock fetcher returning the token content
      const mockFetcher = vi.fn().mockResolvedValue(expectedToken);

      const result = await verifyDomainOwnership({
        domain,
        method: 'FILE_TOKEN',
        expectedToken,
        fetcher: mockFetcher,
      });

      expect(result.verified).toBe(true);
      expect(mockFetcher).toHaveBeenCalledWith(`https://${domain}/.well-known/apiwatch-token.txt`);
    });

    it('allows security check execution once domain ownership is verified', async () => {
      const domain = 'verified-api.com';

      // Register verified domain
      await db.domainVerification.create({
        data: {
          organizationId: org.id,
          domain,
          verificationMethod: 'DNS_TXT',
          verificationToken: 'token-xyz',
          status: 'VERIFIED',
          verifiedAt: new Date(),
        },
      });

      const service = await db.service.create({
        data: {
          organizationId: org.id,
          name: 'Verified Microservice',
          url: `https://${domain}/health`,
          checkType: 'SSL_CERT',
        },
      });

      const mockCert = {
        valid_to: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString(), // 60 days
        valid_from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: domain },
        issuer: { O: "Let's Encrypt", CN: 'R3' },
        authorized: true,
      };

      const job = {
        data: {
          serviceId: service.id,
          organizationId: org.id,
          mockCert,
        },
      };

      const outcome = await processServiceCheck(job, { db });
      expect(outcome.success).toBe(true);
      expect(outcome.errorType).toBeNull();
    });
  });

  // =========================================================================
  // REQUIREMENT 2: SSL Certificate Expiry Warnings & Security Events
  // "Done when: an expiring-certificate test target raises the right warning..."
  // =========================================================================
  describe('SSL Certificate Expiry Warnings (30, 14, 7, 3 days) & Chain Checks', () => {
    it('raises CRITICAL warning (SSL_CERT_EXPIRING_3_DAYS) and SecurityEvent when certificate expires in <= 3 days', async () => {
      const now = Date.now();
      const mockCert = {
        valid_to: new Date(now + 2.5 * 24 * 60 * 60 * 1000).toISOString(), // 2.5 days left
        valid_from: new Date(now - 80 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'expiring-service.com' },
        issuer: { O: 'DigiCert Inc' },
        authorized: true,
      };

      // DONE WHEN CRITERION 2: Expiring-certificate raises the right warning!
      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.warning).toBe('SSL_CERT_EXPIRING_3_DAYS');
      expect(outcome.daysUntilExpiry).toBeLessThanOrEqual(3);

      const secEvents = await db.securityEvent.findMany({
        where: { organizationId: certService.organizationId },
      });
      expect(secEvents).toHaveLength(1);
      expect(secEvents[0].eventType).toBe('SSL_CERT_EXPIRING_3_DAYS');
      expect(secEvents[0].severity).toBe('CRITICAL');
      expect(secEvents[0].title).toContain('Expires in 2 days');
    });

    it('raises HIGH warning (SSL_CERT_EXPIRING_7_DAYS) when certificate expires in <= 7 days', async () => {
      const now = Date.now();
      const mockCert = {
        valid_to: new Date(now + 6 * 24 * 60 * 60 * 1000).toISOString(), // 6 days left
        valid_from: new Date(now - 80 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'expiring-service.com' },
        issuer: { O: 'DigiCert Inc' },
        authorized: true,
      };

      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.warning).toBe('SSL_CERT_EXPIRING_7_DAYS');
      expect(outcome.daysUntilExpiry).toBeLessThanOrEqual(7);
      expect(outcome.daysUntilExpiry).toBeGreaterThanOrEqual(5);

      const secEvent = await db.securityEvent.findFirst({
        where: { eventType: 'SSL_CERT_EXPIRING_7_DAYS' },
      });
      expect(secEvent).toBeDefined();
      expect(secEvent.severity).toBe('HIGH');
    });

    it('raises MEDIUM warning (SSL_CERT_EXPIRING_14_DAYS) when certificate expires in <= 14 days', async () => {
      const now = Date.now();
      const mockCert = {
        valid_to: new Date(now + 12 * 24 * 60 * 60 * 1000).toISOString(), // 12 days left
        valid_from: new Date(now - 80 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'expiring-service.com' },
        issuer: { O: "Let's Encrypt" },
        authorized: true,
      };

      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.warning).toBe('SSL_CERT_EXPIRING_14_DAYS');
      expect(outcome.daysUntilExpiry).toBeLessThanOrEqual(14);
      expect(outcome.daysUntilExpiry).toBeGreaterThanOrEqual(11);

      const secEvent = await db.securityEvent.findFirst({
        where: { eventType: 'SSL_CERT_EXPIRING_14_DAYS' },
      });
      expect(secEvent.severity).toBe('MEDIUM');
    });

    it('raises LOW warning (SSL_CERT_EXPIRING_30_DAYS) when certificate expires in <= 30 days', async () => {
      const now = Date.now();
      const mockCert = {
        valid_to: new Date(now + 25 * 24 * 60 * 60 * 1000).toISOString(), // 25 days left
        valid_from: new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'expiring-service.com' },
        issuer: { O: "Let's Encrypt" },
        authorized: true,
      };

      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.warning).toBe('SSL_CERT_EXPIRING_30_DAYS');
      expect(outcome.daysUntilExpiry).toBeLessThanOrEqual(30);
      expect(outcome.daysUntilExpiry).toBeGreaterThanOrEqual(24);
    });

    it('detects hostname mismatch and raises SSL_HOSTNAME_MISMATCH SecurityEvent', async () => {
      const mockCert = {
        valid_to: new Date(Date.now() + 50 * 24 * 60 * 60 * 1000).toISOString(),
        valid_from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'different-domain.com' },
        subjectaltname: 'DNS:different-domain.com, DNS:another.com',
        authorized: true,
      };

      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.isSuccess).toBe(false);
      expect(outcome.errorType).toBe('SSL_HOSTNAME_MISMATCH');

      const secEvent = await db.securityEvent.findFirst({
        where: { eventType: 'SSL_HOSTNAME_MISMATCH' },
      });
      expect(secEvent).toBeDefined();
      expect(secEvent.severity).toBe('CRITICAL');
    });

    it('detects invalid chain and raises SSL_CHAIN_INVALID SecurityEvent', async () => {
      const mockCert = {
        valid_to: new Date(Date.now() + 50 * 24 * 60 * 60 * 1000).toISOString(),
        valid_from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        subject: { CN: 'expiring-service.com' },
        authorized: false,
        authError: 'SELF_SIGNED_CERT_IN_CHAIN',
      };

      const outcome = await runSslCheck(certService, { db, mockCert });
      expect(outcome.isSuccess).toBe(false);
      expect(outcome.errorType).toBe('SSL_CHAIN_INVALID');

      const secEvent = await db.securityEvent.findFirst({
        where: { eventType: 'SSL_CHAIN_INVALID' },
      });
      expect(secEvent).toBeDefined();
      expect(secEvent.severity).toBe('HIGH');
    });
  });

  // =========================================================================
  // REQUIREMENT 2: DNS, TCP, Redirect & Security Header Checks
  // =========================================================================
  describe('DNS, TCP Connect, Redirect & Security Headers Checks', () => {
    it('verifies DNS resolution against expected records and raises event on mismatch', async () => {
      const dnsService = {
        ...secService,
        checkConfig: {
          recordType: 'A',
          expectedRecords: ['198.51.100.1'],
        },
      };

      // Mock DNS resolver returning different IP
      const mockResolver = vi.fn().mockResolvedValue(['203.0.113.99']);

      const outcome = await runDnsCheck(dnsService, { db, dnsResolver: mockResolver });
      expect(outcome.isSuccess).toBe(false);
      expect(outcome.errorType).toBe('DNS_RECORD_MISMATCH');

      const secEvent = await db.securityEvent.findFirst({
        where: { eventType: 'DNS_RECORD_MISMATCH' },
      });
      expect(secEvent).toBeDefined();
    });

    it('executes TCP connect check and measures connect latency', async () => {
      const tcpService = {
        ...secService,
        checkConfig: { port: 443, timeoutMs: 2000 },
      };

      const mockConnector = vi.fn().mockResolvedValue();
      const outcome = await runTcpCheck(tcpService, { db, tcpConnector: mockConnector });

      expect(outcome.isSuccess).toBe(true);
      expect(outcome.errorType).toBeNull();
    });

    it('validates security headers (HSTS, CSP, server banners, weak TLS versions)', async () => {
      // Mock response headers missing HSTS and exposing Server banner
      const mockHeaders = {
        server: 'nginx/1.18.0 (Ubuntu)',
        'x-powered-by': 'Express',
      };

      const outcome = await runSecurityHeadersCheck(secService, { db, mockHeaders });
      expect(outcome.isSuccess).toBe(false);
      expect(outcome.missingHeaders).toContain('Strict-Transport-Security');
      expect(outcome.missingHeaders).toContain('Content-Security-Policy');
      expect(outcome.exposedHeaders.length).toBeGreaterThan(0);

      const secEvents = await db.securityEvent.findMany({
        where: { organizationId: secService.organizationId },
      });
      expect(secEvents.some((e) => e.eventType === 'SECURITY_HEADERS_MISSING')).toBe(true);
      expect(secEvents.some((e) => e.eventType === 'EXPOSED_SERVER_HEADERS')).toBe(true);
    });
  });
});
