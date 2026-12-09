import crypto from 'node:crypto';
import { Router } from 'express';
import { prisma } from '@apiwatch/db';
import {
  requestDomainVerificationSchema,
  checkDomainVerificationSchema,
  NotFoundError,
  BadRequestError,
} from '@apiwatch/shared';
import {
  createRequireAuthMiddleware,
  createResolveOrgMiddleware,
  requirePermission,
} from '../middleware/auth.js';
import { verifyDomainOwnership } from '../../../worker/src/security/ownership.js';

export function createDomainVerificationRouter({
  db = prisma,
  dnsResolver = null,
  fetcher = null,
} = {}) {
  const router = Router({ mergeParams: true });
  const requireAuth = createRequireAuthMiddleware({ db });
  const resolveOrg = createResolveOrgMiddleware({ db });

  router.use(requireAuth);
  router.use(resolveOrg);

  // List all domain verifications for tenant organization
  router.get('/', requirePermission('services:read'), async (req, res, next) => {
    try {
      const verifications = await db.domainVerification.findMany({
        where: { organizationId: req.organizationId },
        include: { service: true },
      });

      res.json({
        success: true,
        domains: verifications,
      });
    } catch (err) {
      next(err);
    }
  });

  // Request ownership verification for a domain (DNS TXT or file token)
  router.post('/verify-request', requirePermission('services:create'), async (req, res, next) => {
    try {
      const parsed = requestDomainVerificationSchema.parse(req.body);
      const { domain, serviceId, verificationMethod } = parsed;

      const verificationToken = `apiwatch-verify-${crypto.randomBytes(16).toString('hex')}`;
      const dnsTxtRecord = `_apiwatch-challenge.${domain}`;
      const fileTokenPath = '/.well-known/apiwatch-token.txt';
      const fileTokenContent = verificationToken;

      const existing = await db.domainVerification.findFirst({
        where: {
          organizationId: req.organizationId,
          domain,
        },
      });

      let verification;
      if (existing) {
        verification = await db.domainVerification.update({
          where: { id: existing.id },
          data: {
            serviceId: serviceId || existing.serviceId,
            verificationMethod,
            verificationToken,
            dnsTxtRecord,
            fileTokenPath,
            fileTokenContent,
            status: 'PENDING',
            failureReason: null,
          },
        });
      } else {
        verification = await db.domainVerification.create({
          data: {
            organizationId: req.organizationId,
            domain,
            serviceId: serviceId || null,
            verificationMethod,
            verificationToken,
            dnsTxtRecord,
            fileTokenPath,
            fileTokenContent,
            status: 'PENDING',
          },
        });
      }

      res.status(201).json({
        success: true,
        verification: {
          id: verification.id,
          domain: verification.domain,
          status: verification.status,
          verificationMethod: verification.verificationMethod,
          instructions:
            verificationMethod === 'DNS_TXT'
              ? {
                  type: 'DNS_TXT',
                  recordName: dnsTxtRecord,
                  recordValue: verificationToken,
                  description: `Add a DNS TXT record for ${dnsTxtRecord} with value: ${verificationToken}`,
                }
              : {
                  type: 'FILE_TOKEN',
                  url: `https://${domain}${fileTokenPath}`,
                  content: fileTokenContent,
                  description: `Host a file at https://${domain}${fileTokenPath} containing the verification token`,
                },
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Execute verification check (validates live DNS TXT or HTTP file token)
  router.post('/verify', requirePermission('services:update'), async (req, res, next) => {
    try {
      const parsed = checkDomainVerificationSchema.parse(req.body);
      const { domain } = parsed;

      const verification = await db.domainVerification.findFirst({
        where: {
          organizationId: req.organizationId,
          domain,
        },
      });

      if (!verification) {
        throw new NotFoundError(`No verification request found for domain "${domain}"`);
      }

      const checkResult = await verifyDomainOwnership({
        domain: verification.domain,
        method: verification.verificationMethod,
        expectedToken: verification.verificationToken,
        dnsResolver,
        fetcher,
      });

      if (checkResult.verified) {
        const updated = await db.domainVerification.update({
          where: { id: verification.id },
          data: {
            status: 'VERIFIED',
            verifiedAt: new Date(),
            lastCheckedAt: new Date(),
            failureReason: null,
          },
        });

        return res.json({
          success: true,
          status: 'VERIFIED',
          message: checkResult.message,
          verification: updated,
        });
      }

      // Check failed
      const updated = await db.domainVerification.update({
        where: { id: verification.id },
        data: {
          status: 'FAILED',
          lastCheckedAt: new Date(),
          failureReason: checkResult.message,
        },
      });

      res.status(400).json({
        success: false,
        status: 'FAILED',
        message: checkResult.message,
        verification: updated,
      });
    } catch (err) {
      next(err);
    }
  });

  // Delete / Revoke domain verification
  router.delete('/:id', requirePermission('services:delete'), async (req, res, next) => {
    try {
      const { id } = req.params;
      const verification = await db.domainVerification.findUnique({
        where: { id },
      });

      if (!verification || verification.organizationId !== req.organizationId) {
        throw new NotFoundError('Domain verification not found');
      }

      await db.domainVerification.delete({
        where: { id },
      });

      res.json({
        success: true,
        message: `Domain verification for ${verification.domain} revoked`,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
