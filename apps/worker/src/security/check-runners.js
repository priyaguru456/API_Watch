import tls from 'node:tls';
import net from 'node:net';
import dns from 'node:dns/promises';
import { safeRequest, isPrivateIp } from '@apiwatch/ssrf-guard';
import { extractDomain } from './ownership.js';
import { logger } from '../logger.js';

/**
 * Evaluates SSL Certificate health: expiry (30/14/7/3 days), chain validity, hostname match.
 *
 * @param {object} service
 * @param {object} [options]
 * @param {any} [options.db]
 * @param {any} [options.mockCert] For testing deterministic certificate payloads
 * @returns {Promise<object>}
 */
export async function runSslCheck(service, { db = null, mockCert = null } = {}) {
  const domain = extractDomain(service.url);
  const now = Date.now();
  const startTime = Date.now();

  let cert = mockCert;
  let tlsVersion = mockCert?.tlsVersion || 'TLSv1.3';

  if (!cert) {
    cert = await new Promise((resolve, reject) => {
      const socket = tls.connect(
        {
          host: domain,
          port: 443,
          servername: domain,
          rejectUnauthorized: false, // Inspect certificate metadata even if untrusted
          timeout: (service.timeout || 10) * 1000,
        },
        () => {
          const peerCert = socket.getPeerCertificate(true);
          const protocol = socket.getProtocol();
          const authorized = socket.authorized;
          const authError = socket.authorizationError;
          socket.end();
          resolve({ ...peerCert, authorized, authError, tlsVersion: protocol });
        }
      );

      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error(`TLS connection timeout to ${domain}:443`));
      });

      socket.on('error', (err) => {
        reject(err);
      });
    });
  }

  const responseTimeMs = Date.now() - startTime;
  const validToMs = new Date(cert.valid_to).getTime();
  const validFromMs = new Date(cert.valid_from).getTime();
  const daysUntilExpiry = Math.floor((validToMs - now) / (1000 * 60 * 60 * 24));

  const securityEvents = [];
  let isSuccess = true;
  let errorMessage = null;
  let errorType = null;
  let warning = null;

  // 1. Expiry Warnings (30, 14, 7, 3 days) and Expired status
  if (daysUntilExpiry <= 0) {
    isSuccess = false;
    errorType = 'SSL_CERT_EXPIRED';
    errorMessage = `SSL Certificate for ${domain} has EXPIRED on ${cert.valid_to}`;
    securityEvents.push({
      eventType: 'SSL_CERT_EXPIRED',
      severity: 'CRITICAL',
      title: `SSL Certificate Expired: ${domain}`,
      description: `Certificate expired ${Math.abs(daysUntilExpiry)} days ago on ${cert.valid_to}. Immediate renewal required.`,
      details: { daysUntilExpiry, validTo: cert.valid_to, issuer: cert.issuer, domain },
    });
  } else if (daysUntilExpiry <= 3) {
    warning = 'SSL_CERT_EXPIRING_3_DAYS';
    securityEvents.push({
      eventType: 'SSL_CERT_EXPIRING_3_DAYS',
      severity: 'CRITICAL',
      title: `CRITICAL: SSL Certificate Expires in ${daysUntilExpiry} days (${domain})`,
      description: `Certificate for ${domain} will expire in ${daysUntilExpiry} days on ${cert.valid_to}. Immediate action required.`,
      details: { daysUntilExpiry, validTo: cert.valid_to, issuer: cert.issuer, domain },
    });
  } else if (daysUntilExpiry <= 7) {
    warning = 'SSL_CERT_EXPIRING_7_DAYS';
    securityEvents.push({
      eventType: 'SSL_CERT_EXPIRING_7_DAYS',
      severity: 'HIGH',
      title: `HIGH: SSL Certificate Expires in ${daysUntilExpiry} days (${domain})`,
      description: `Certificate for ${domain} expires in ${daysUntilExpiry} days on ${cert.valid_to}.`,
      details: { daysUntilExpiry, validTo: cert.valid_to, issuer: cert.issuer, domain },
    });
  } else if (daysUntilExpiry <= 14) {
    warning = 'SSL_CERT_EXPIRING_14_DAYS';
    securityEvents.push({
      eventType: 'SSL_CERT_EXPIRING_14_DAYS',
      severity: 'MEDIUM',
      title: `MEDIUM: SSL Certificate Expires in ${daysUntilExpiry} days (${domain})`,
      description: `Certificate for ${domain} expires in ${daysUntilExpiry} days on ${cert.valid_to}. Plan certificate renewal.`,
      details: { daysUntilExpiry, validTo: cert.valid_to, issuer: cert.issuer, domain },
    });
  } else if (daysUntilExpiry <= 30) {
    warning = 'SSL_CERT_EXPIRING_30_DAYS';
    securityEvents.push({
      eventType: 'SSL_CERT_EXPIRING_30_DAYS',
      severity: 'LOW',
      title: `LOW: SSL Certificate Expiry Warning (${daysUntilExpiry} days remaining)`,
      description: `Certificate for ${domain} will expire in ${daysUntilExpiry} days on ${cert.valid_to}.`,
      details: { daysUntilExpiry, validTo: cert.valid_to, issuer: cert.issuer, domain },
    });
  }

  // 2. Chain Validity
  const isChainValid =
    cert.authorized !== false && (cert.authError === undefined || cert.authError === null);
  if (!isChainValid || now < validFromMs) {
    isSuccess = false;
    errorType = errorType || 'SSL_CHAIN_INVALID';
    errorMessage =
      errorMessage ||
      `SSL Certificate chain is invalid: ${cert.authError || 'Certificate not yet valid or untrusted root'}`;
    securityEvents.push({
      eventType: 'SSL_CHAIN_INVALID',
      severity: 'HIGH',
      title: `SSL Certificate Chain Invalid: ${domain}`,
      description: `Certificate validation failed: ${cert.authError || 'Untrusted CA or invalid chain sequence'}.`,
      details: { authError: cert.authError, issuer: cert.issuer, domain },
    });
  }

  // 3. Hostname Match (CN or SAN check)
  const cn = cert.subject?.CN || '';
  const sanList = (cert.subjectaltname || '')
    .split(',')
    .map((s) => s.trim().replace(/^DNS:/, ''))
    .filter(Boolean);

  const hostnameMatches =
    cn.toLowerCase() === domain.toLowerCase() ||
    sanList.some((pattern) => {
      if (pattern.startsWith('*.')) {
        const root = pattern.slice(2).toLowerCase();
        return domain.toLowerCase().endsWith(root);
      }
      return pattern.toLowerCase() === domain.toLowerCase();
    });

  if (!hostnameMatches && (cn || sanList.length > 0)) {
    isSuccess = false;
    errorType = 'SSL_HOSTNAME_MISMATCH';
    errorMessage = `SSL Certificate hostname mismatch: Certificate issued for [${[cn, ...sanList].join(', ')}], does not match [${domain}]`;
    securityEvents.push({
      eventType: 'SSL_HOSTNAME_MISMATCH',
      severity: 'CRITICAL',
      title: `SSL Hostname Mismatch: ${domain}`,
      description: `Certificate does not match hostname ${domain}. SAN: ${sanList.join(', ')}, CN: ${cn}`,
      details: { domain, cn, sanList },
    });
  }

  // Record Security Events in DB if database client provided
  if (db && securityEvents.length > 0 && service.organizationId) {
    for (const evt of securityEvents) {
      await db.securityEvent.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          eventType: evt.eventType,
          severity: evt.severity,
          title: evt.title,
          description: evt.description,
          details: evt.details,
          status: 'OPEN',
        },
      });
    }
  }

  return {
    isSuccess,
    statusCode: isSuccess ? 200 : 526,
    responseTimeMs,
    daysUntilExpiry,
    validTo: cert.valid_to,
    issuer: cert.issuer?.O || cert.issuer?.CN || 'Unknown',
    tlsVersion,
    warning,
    errorType,
    errorMessage,
    securityEvents,
    assertionResults: [
      {
        type: 'ssl_expiry',
        target: domain,
        passed: daysUntilExpiry > 0,
        message: `Certificate has ${daysUntilExpiry} days remaining until expiry`,
      },
      {
        type: 'ssl_chain',
        target: domain,
        passed: isChainValid,
        message: isChainValid ? 'Certificate chain is valid' : `Chain invalid: ${cert.authError}`,
      },
      {
        type: 'ssl_hostname',
        target: domain,
        passed: hostnameMatches,
        message: hostnameMatches ? `Hostname ${domain} matches certificate` : `Hostname mismatch`,
      },
    ],
  };
}

/**
 * Evaluates DNS Resolution check: expected records and propagation consistency.
 */
export async function runDnsCheck(service, { db = null, dnsResolver = null } = {}) {
  const domain = extractDomain(service.url);
  const startTime = Date.now();
  const config = service.checkConfig || {};
  const recordType = config.recordType || 'A';
  const expectedRecords = config.expectedRecords || [];

  let resolvedRecords = [];
  let isSuccess = true;
  let errorMessage = null;
  let errorType = null;
  const securityEvents = [];

  try {
    if (dnsResolver) {
      resolvedRecords = await dnsResolver(domain, recordType);
    } else {
      if (recordType === 'A') resolvedRecords = await dns.resolve4(domain);
      else if (recordType === 'AAAA') resolvedRecords = await dns.resolve6(domain);
      else if (recordType === 'CNAME') resolvedRecords = await dns.resolveCname(domain);
      else if (recordType === 'TXT') resolvedRecords = (await dns.resolveTxt(domain)).flat();
      else if (recordType === 'MX')
        resolvedRecords = (await dns.resolveMx(domain)).map((m) => m.exchange);
    }

    // Validate expected records if configured
    if (expectedRecords.length > 0) {
      const allFound = expectedRecords.every((expected) =>
        resolvedRecords.some((r) => String(r).toLowerCase() === String(expected).toLowerCase())
      );
      if (!allFound) {
        isSuccess = false;
        errorType = 'DNS_RECORD_MISMATCH';
        errorMessage = `DNS resolution mismatch: Expected [${expectedRecords.join(', ')}], resolved [${resolvedRecords.join(', ')}]`;
        securityEvents.push({
          eventType: 'DNS_RECORD_MISMATCH',
          severity: 'HIGH',
          title: `DNS Record Mismatch: ${domain}`,
          description: errorMessage,
          details: { domain, recordType, expectedRecords, resolvedRecords },
        });
      }
    }
  } catch (err) {
    isSuccess = false;
    errorType = 'DNS_RESOLUTION_FAILED';
    errorMessage = `DNS resolution failed for ${domain} (${recordType}): ${err.message}`;
    securityEvents.push({
      eventType: 'DNS_RESOLUTION_FAILED',
      severity: 'HIGH',
      title: `DNS Resolution Failed: ${domain}`,
      description: errorMessage,
      details: { domain, recordType, err: err.message },
    });
  }

  if (db && securityEvents.length > 0 && service.organizationId) {
    for (const evt of securityEvents) {
      await db.securityEvent.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          eventType: evt.eventType,
          severity: evt.severity,
          title: evt.title,
          description: evt.description,
          details: evt.details,
          status: 'OPEN',
        },
      });
    }
  }

  return {
    isSuccess,
    statusCode: isSuccess ? 200 : 503,
    responseTimeMs: Date.now() - startTime,
    resolvedRecords,
    recordType,
    errorType,
    errorMessage,
    securityEvents,
    assertionResults: [
      {
        type: 'dns_records',
        target: domain,
        passed: isSuccess,
        message: isSuccess ? `DNS resolved ${resolvedRecords.length} record(s)` : errorMessage,
      },
    ],
  };
}

/**
 * Evaluates TCP Connect check with SSRF IP safety.
 */
export async function runTcpCheck(service, { db = null, tcpConnector = null } = {}) {
  const domain = extractDomain(service.url);
  const port = service.checkConfig?.port || parseInt(new URL(service.url).port || '80', 10);
  const timeoutMs = service.checkConfig?.timeoutMs || (service.timeout || 10) * 1000;
  const startTime = Date.now();

  let isSuccess = true;
  let errorMessage = null;
  let errorType = null;
  const securityEvents = [];

  try {
    // 1. SSRF Safety check before attempting raw TCP connect
    const ips = await dns.resolve4(domain).catch(() => []);
    if (ips.some((ip) => isPrivateIp(ip))) {
      throw new Error(
        `SSRF Blocked: Destination IP belongs to a private, loopback, or reserved subnet`
      );
    }

    if (tcpConnector) {
      await tcpConnector(domain, port, timeoutMs);
    } else {
      await new Promise((resolve, reject) => {
        const socket = new net.Socket();
        socket.setTimeout(timeoutMs);

        socket.connect(port, domain, () => {
          socket.end();
          resolve();
        });

        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error(`TCP connect timeout to ${domain}:${port}`));
        });

        socket.on('error', (err) => {
          reject(err);
        });
      });
    }
  } catch (err) {
    isSuccess = false;
    errorType = err.message.includes('SSRF') ? 'SSRF_BLOCKED' : 'TCP_CONNECT_FAILURE';
    errorMessage = `TCP connection to ${domain}:${port} failed: ${err.message}`;
    securityEvents.push({
      eventType: 'TCP_CONNECT_FAILURE',
      severity: 'HIGH',
      title: `TCP Connection Failure: ${domain}:${port}`,
      description: errorMessage,
      details: { domain, port, error: err.message },
    });
  }

  if (db && securityEvents.length > 0 && service.organizationId) {
    for (const evt of securityEvents) {
      await db.securityEvent.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          eventType: evt.eventType,
          severity: evt.severity,
          title: evt.title,
          description: evt.description,
          details: evt.details,
          status: 'OPEN',
        },
      });
    }
  }

  return {
    isSuccess,
    statusCode: isSuccess ? 200 : 504,
    responseTimeMs: Date.now() - startTime,
    errorType,
    errorMessage,
    securityEvents,
    assertionResults: [
      {
        type: 'tcp_connect',
        target: `${domain}:${port}`,
        passed: isSuccess,
        message: isSuccess ? `TCP connection established to ${domain}:${port}` : errorMessage,
      },
    ],
  };
}

/**
 * Evaluates Redirect Validation check (HTTP to HTTPS enforcement, chain depth, no loops).
 */
export async function runRedirectCheck(service, { db = null } = {}) {
  const targetUrl = service.url;
  const startTime = Date.now();
  const maxRedirects = service.checkConfig?.maxRedirects || 5;

  let isSuccess = true;
  let errorMessage = null;
  let errorType = null;
  const securityEvents = [];

  try {
    const res = await safeRequest(targetUrl, {
      method: service.method || 'GET',
      maxRedirects,
      timeoutMs: (service.timeout || 15) * 1000,
    });

    const isSecureProtocol =
      res.finalUrl?.startsWith('https://') || targetUrl.startsWith('https://');
    if (!isSecureProtocol) {
      isSuccess = false;
      errorType = 'REDIRECT_INSECURE_PROTOCOL';
      errorMessage = `Redirect did not upgrade to HTTPS (final URL: ${res.finalUrl || targetUrl})`;
      securityEvents.push({
        eventType: 'REDIRECT_INSECURE_PROTOCOL',
        severity: 'MEDIUM',
        title: `Insecure HTTP Redirect: ${targetUrl}`,
        description: errorMessage,
        details: { targetUrl, finalUrl: res.finalUrl },
      });
    }
  } catch (err) {
    isSuccess = false;
    errorType = 'REDIRECT_VALIDATION_FAILURE';
    errorMessage = `Redirect validation failed: ${err.message}`;
    securityEvents.push({
      eventType: 'REDIRECT_VALIDATION_FAILURE',
      severity: 'MEDIUM',
      title: `Redirect Validation Failure: ${targetUrl}`,
      description: errorMessage,
      details: { targetUrl, error: err.message },
    });
  }

  if (db && securityEvents.length > 0 && service.organizationId) {
    for (const evt of securityEvents) {
      await db.securityEvent.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          eventType: evt.eventType,
          severity: evt.severity,
          title: evt.title,
          description: evt.description,
          details: evt.details,
          status: 'OPEN',
        },
      });
    }
  }

  return {
    isSuccess,
    statusCode: isSuccess ? 200 : 310,
    responseTimeMs: Date.now() - startTime,
    errorType,
    errorMessage,
    securityEvents,
    assertionResults: [
      {
        type: 'redirect_validation',
        target: targetUrl,
        passed: isSuccess,
        message: isSuccess ? 'Redirect chain valid and enforces HTTPS' : errorMessage,
      },
    ],
  };
}

/**
 * Evaluates Security Headers (HSTS, CSP, exposed server headers, weak TLS).
 */
export async function runSecurityHeadersCheck(service, { db = null, mockHeaders = null } = {}) {
  const targetUrl = service.url.startsWith('http') ? service.url : `https://${service.url}`;
  const startTime = Date.now();
  const domain = extractDomain(targetUrl);

  let headers = mockHeaders;
  let statusCode = 200;
  let responseTimeMs = 0;
  let tlsVersion = 'TLSv1.3';

  if (!headers) {
    try {
      const res = await safeRequest(targetUrl, {
        method: 'GET',
        timeoutMs: (service.timeout || 15) * 1000,
      });
      headers = res.headers || {};
      statusCode = res.statusCode;
      responseTimeMs = res.timing?.totalMs || 0;
      tlsVersion = res.tlsVersion || 'TLSv1.3';
    } catch (err) {
      headers = {};
      statusCode = 0;
    }
  }

  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }

  const securityEvents = [];
  let isSuccess = true;
  const missingHeaders = [];

  // 1. HSTS check
  const hsts = normalizedHeaders['strict-transport-security'];
  if (!hsts) {
    isSuccess = false;
    missingHeaders.push('Strict-Transport-Security');
    securityEvents.push({
      eventType: 'SECURITY_HEADERS_MISSING',
      severity: 'HIGH',
      title: `Missing HSTS Header: ${domain}`,
      description: `The Strict-Transport-Security header is missing, allowing potential SSL-stripping attacks.`,
      details: { header: 'Strict-Transport-Security', domain },
    });
  }

  // 2. CSP check
  const csp = normalizedHeaders['content-security-policy'];
  if (!csp) {
    isSuccess = false;
    missingHeaders.push('Content-Security-Policy');
    securityEvents.push({
      eventType: 'SECURITY_HEADERS_MISSING',
      severity: 'MEDIUM',
      title: `Missing CSP Header: ${domain}`,
      description: `Content-Security-Policy header is missing, leaving endpoints exposed to cross-site scripting (XSS).`,
      details: { header: 'Content-Security-Policy', domain },
    });
  }

  // 3. Exposed server headers
  const exposed = [];
  if (normalizedHeaders['server']) exposed.push(`Server: ${normalizedHeaders['server']}`);
  if (normalizedHeaders['x-powered-by'])
    exposed.push(`X-Powered-By: ${normalizedHeaders['x-powered-by']}`);
  if (normalizedHeaders['x-aspnet-version'])
    exposed.push(`X-AspNet-Version: ${normalizedHeaders['x-aspnet-version']}`);

  if (exposed.length > 0) {
    isSuccess = false;
    securityEvents.push({
      eventType: 'EXPOSED_SERVER_HEADERS',
      severity: 'LOW',
      title: `Exposed Server Fingerprint Headers: ${domain}`,
      description: `Server banners exposing software versions found: ${exposed.join(', ')}.`,
      details: { exposed, domain },
    });
  }

  // 4. Weak TLS check
  if (tlsVersion === 'TLSv1.0' || tlsVersion === 'TLSv1.1') {
    isSuccess = false;
    securityEvents.push({
      eventType: 'WEAK_TLS_VERSION',
      severity: 'CRITICAL',
      title: `Weak TLS Version In Use: ${tlsVersion} (${domain})`,
      description: `Deprecated TLS protocol ${tlsVersion} detected. TLS 1.2 or TLS 1.3 is required.`,
      details: { tlsVersion, domain },
    });
  }

  if (db && securityEvents.length > 0 && service.organizationId) {
    for (const evt of securityEvents) {
      await db.securityEvent.create({
        data: {
          organizationId: service.organizationId,
          serviceId: service.id,
          eventType: evt.eventType,
          severity: evt.severity,
          title: evt.title,
          description: evt.description,
          details: evt.details,
          status: 'OPEN',
        },
      });
    }
  }

  return {
    isSuccess,
    statusCode,
    responseTimeMs: responseTimeMs || Date.now() - startTime,
    missingHeaders,
    exposedHeaders: exposed,
    tlsVersion,
    securityEvents,
    assertionResults: [
      {
        type: 'security_headers',
        target: domain,
        passed: isSuccess,
        message: isSuccess
          ? 'Security headers HSTS and CSP validated; no exposed server banners'
          : `Security findings: ${missingHeaders.concat(exposed).join('; ')}`,
      },
    ],
  };
}
