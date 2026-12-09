import dns from 'node:dns/promises';
import { safeRequest } from '@apiwatch/ssrf-guard';
import { DomainNotVerifiedError } from '@apiwatch/shared';
import { logger } from '../logger.js';

/**
 * Extracts normalized hostname/domain from a URL string.
 * @param {string} urlString
 * @returns {string}
 */
export function extractDomain(urlString) {
  try {
    const parsed = new URL(urlString.startsWith('http') ? urlString : `https://${urlString}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return urlString.toLowerCase().replace(/:\d+$/, '').split('/')[0];
  }
}

/**
 * Checks whether an organization has verified ownership of the domain for a given service.
 *
 * @param {object} params
 * @param {object} params.service
 * @param {string} params.organizationId
 * @param {any} params.db
 * @returns {Promise<{ isVerified: boolean, verification: object|null }>}
 */
export async function checkServiceOwnership({ service, organizationId, db }) {
  const domain = extractDomain(service.url || service.name);

  // 1. Look up exact domain verification or parent domain verification for this organization
  const verification = await db.domainVerification.findFirst({
    where: {
      organizationId,
      domain,
      status: 'VERIFIED',
    },
  });

  if (verification) {
    return { isVerified: true, verification };
  }

  // 2. Also check wildcard / apex domain if subdomain (e.g. api.example.com -> example.com)
  const parts = domain.split('.');
  if (parts.length > 2) {
    const parentDomain = parts.slice(1).join('.');
    const parentVerification = await db.domainVerification.findFirst({
      where: {
        organizationId,
        domain: parentDomain,
        status: 'VERIFIED',
      },
    });
    if (parentVerification) {
      return { isVerified: true, verification: parentVerification };
    }
  }

  return { isVerified: false, verification: null };
}

/**
 * Enforces that a service's domain has been verified. Throws DomainNotVerifiedError if unverified.
 *
 * @param {object} service
 * @param {object} context
 * @param {any} context.db
 */
export async function assertServiceOwnership(service, { db }) {
  const { isVerified } = await checkServiceOwnership({
    service,
    organizationId: service.organizationId,
    db,
  });

  if (!isVerified) {
    const domain = extractDomain(service.url);
    throw new DomainNotVerifiedError(
      `Service domain "${domain}" is not verified for organization ${service.organizationId}. DNS TXT or file token verification is required.`,
      { domain, serviceId: service.id }
    );
  }
}

/**
 * Performs live DNS TXT or File Token verification for a domain.
 *
 * @param {object} options
 * @param {string} options.domain
 * @param {'DNS_TXT'|'FILE_TOKEN'} options.method
 * @param {string} options.expectedToken
 * @param {any} [options.dnsResolver]
 * @param {any} [options.fetcher]
 * @returns {Promise<{ verified: boolean, message: string }>}
 */
export async function verifyDomainOwnership({
  domain,
  method = 'DNS_TXT',
  expectedToken,
  dnsResolver = null,
  fetcher = null,
}) {
  const cleanDomain = extractDomain(domain);

  if (method === 'DNS_TXT') {
    const challengeHost = `_apiwatch-challenge.${cleanDomain}`;
    try {
      let records = [];
      if (dnsResolver) {
        records = await dnsResolver(challengeHost);
      } else {
        // Query challenge subdomain first, then apex
        try {
          const res = await dns.resolveTxt(challengeHost);
          records = res.flat();
        } catch {
          const res = await dns.resolveTxt(cleanDomain);
          records = res.flat();
        }
      }

      const match = records.some((txt) => {
        const val = String(txt).trim();
        return (
          val === expectedToken ||
          val === `apiwatch-token=${expectedToken}` ||
          val.includes(expectedToken)
        );
      });

      if (match) {
        return { verified: true, message: `DNS TXT challenge verified on ${cleanDomain}` };
      }
      return {
        verified: false,
        message: `DNS TXT challenge record not found or does not match expected token on ${challengeHost}`,
      };
    } catch (err) {
      return {
        verified: false,
        message: `DNS resolution error: ${err.message}`,
      };
    }
  }

  if (method === 'FILE_TOKEN') {
    const tokenUrl = `https://${cleanDomain}/.well-known/apiwatch-token.txt`;
    try {
      let body = '';
      if (fetcher) {
        body = await fetcher(tokenUrl);
      } else {
        const res = await safeRequest(tokenUrl, { timeoutMs: 10000 });
        body = res.body || '';
      }

      if (body.trim() === expectedToken || body.includes(expectedToken)) {
        return { verified: true, message: `File token verified on ${tokenUrl}` };
      }
      return {
        verified: false,
        message: `File token content at ${tokenUrl} did not match expected verification token`,
      };
    } catch (err) {
      return {
        verified: false,
        message: `HTTP token request failed: ${err.message}`,
      };
    }
  }

  return { verified: false, message: `Unknown verification method: ${method}` };
}
