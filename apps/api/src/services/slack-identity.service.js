import { prisma } from '@apiwatch/db';
import { createVaultService } from '@apiwatch/vault';
import { safeFetch } from '@apiwatch/ssrf-guard';
import { matchesPermission } from '../middleware/auth.js';
import { createSafeLinkToken } from './slack-security.service.js';

const ROLE_PERMISSIONS = {
  OWNER: ['*'],
  ADMIN: [
    'monitors:*',
    'services:*',
    'service_groups:*',
    'members:*',
    'roles:*',
    'api_keys:*',
    'audit:*',
    'settings:*',
    'deployments:*',
    'incidents:*',
  ],
  ENGINEER: [
    'monitors:read',
    'monitors:create',
    'monitors:update',
    'monitors:delete',
    'services:read',
    'services:create',
    'services:update',
    'services:delete',
    'service_groups:read',
    'service_groups:create',
    'service_groups:update',
    'service_groups:delete',
    'deployments:read',
    'deployments:write',
    'incidents:read',
    'incidents:create',
    'incidents:update',
    'api_keys:read',
    'api_keys:create',
  ],
  VIEWER: [
    'monitors:read',
    'services:read',
    'service_groups:read',
    'deployments:read',
    'incidents:read',
    'members:read',
    'audit:read',
  ],
};

/**
 * Resolves effective permissions for an organization membership (native role + custom role).
 */
export async function resolveMembershipPermissions({ db = prisma, organizationId, userId }) {
  const membership = await db.membership.findUnique({
    where: {
      organizationId_userId: { organizationId, userId },
    },
    include: { customRole: true },
  });

  if (!membership) return null;

  let permissions = ROLE_PERMISSIONS[membership.role] || [];
  if (membership.customRole && Array.isArray(membership.customRole.permissions)) {
    permissions = Array.from(new Set([...permissions, ...membership.customRole.permissions]));
  }

  return { membership, permissions };
}

/**
 * Checks whether a resolved permission list satisfies a required permission.
 */
export function hasSlackPermission(permissions = [], requiredPermission) {
  return permissions.some((granted) => matchesPermission(granted, requiredPermission));
}

/**
 * Fetches a Slack user's email from Slack's users.info API using the integration's bot token.
 */
async function fetchSlackUserEmail({
  integration,
  vault,
  organizationId,
  slackUserId,
  fetchFn = safeFetch,
}) {
  if (!integration?.encryptedTokens) return null;
  try {
    const vaultSvc = vault || createVaultService({ db: prisma });
    const tokens = JSON.parse(await vaultSvc.decrypt(organizationId, integration.encryptedTokens));
    if (!tokens?.accessToken) return null;

    if (process.env.NODE_ENV === 'test' && fetchFn === safeFetch) {
      return null;
    }

    const res = await fetchFn(
      `https://slack.com/api/users.info?user=${encodeURIComponent(slackUserId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      }
    );
    const json = typeof res.json === 'function' ? await res.json() : res;
    if (json?.ok && json?.user?.profile?.email) {
      return {
        email: String(json.user.profile.email).toLowerCase(),
        isEmailConfirmed: json.user.is_email_confirmed !== false,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a Slack user to an APIWatch user + org membership + RBAC permissions.
 * - First checks SlackUserMapping.
 * - If unmapped, attempts verified-email auto-linking via Slack users.info (if available).
 * - If still unmapped or email is unverified, returns a safe link flow URL.
 */
export async function resolveSlackUserIdentity({
  db = prisma,
  vault = null,
  organizationId,
  slackTeamId,
  slackUserId,
  integration = null,
  fetchFn = safeFetch,
  appBaseUrl = process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173',
}) {
  if (!slackTeamId || !slackUserId || !organizationId) {
    return { mapped: false, reason: 'MISSING_CONTEXT' };
  }

  // 1. Existing verified mapping
  const existing = await db.slackUserMapping.findUnique({
    where: {
      slackTeamId_slackUserId: { slackTeamId, slackUserId },
    },
  });

  if (existing && existing.organizationId === organizationId) {
    const user = await db.user.findUnique({ where: { id: existing.userId } });
    if (user && user.emailVerified !== false) {
      const resolved = await resolveMembershipPermissions({ db, organizationId, userId: user.id });
      if (resolved) {
        return {
          mapped: true,
          user,
          membership: resolved.membership,
          permissions: resolved.permissions,
          mapping: existing,
        };
      }
    }
  }

  // 2. Attempt auto-link via Slack users.info verified email
  const slackProfile = await fetchSlackUserEmail({
    integration,
    vault,
    organizationId,
    slackUserId,
    fetchFn,
  });

  if (slackProfile?.email && slackProfile.isEmailConfirmed) {
    const user = await db.user.findUnique({ where: { email: slackProfile.email } });
    if (user && user.emailVerified === true) {
      const resolved = await resolveMembershipPermissions({ db, organizationId, userId: user.id });
      if (resolved) {
        const mapping = await db.slackUserMapping.upsert({
          where: { slackTeamId_slackUserId: { slackTeamId, slackUserId } },
          create: {
            organizationId,
            slackTeamId,
            slackUserId,
            userId: user.id,
            email: user.email,
            verifiedAt: new Date(),
          },
          update: {
            organizationId,
            userId: user.id,
            email: user.email,
            verifiedAt: new Date(),
          },
        });

        return {
          mapped: true,
          autoLinked: true,
          user,
          membership: resolved.membership,
          permissions: resolved.permissions,
          mapping,
        };
      }
    }
  }

  // 3. Safe link flow for unmapped / unverified users
  const token = createSafeLinkToken({ slackTeamId, slackUserId, organizationId });
  const linkUrl = `${appBaseUrl.replace(/\/+$/, '')}/integrations/slack/link?token=${encodeURIComponent(token)}`;

  return {
    mapped: false,
    reason: 'UNMAPPED_USER',
    linkToken: token,
    linkUrl,
  };
}

/**
 * Links a Slack user to an authenticated APIWatch user (requires verified email & org membership).
 */
export async function linkSlackUserAccount({
  db = prisma,
  organizationId,
  slackTeamId,
  slackUserId,
  userId,
}) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) {
    return { linked: false, reason: 'USER_NOT_FOUND' };
  }
  if (!user.emailVerified) {
    return { linked: false, reason: 'EMAIL_NOT_VERIFIED' };
  }
  const resolved = await resolveMembershipPermissions({ db, organizationId, userId });
  if (!resolved) {
    return { linked: false, reason: 'NOT_ORG_MEMBER' };
  }

  const mapping = await db.slackUserMapping.upsert({
    where: { slackTeamId_slackUserId: { slackTeamId, slackUserId } },
    create: {
      organizationId,
      slackTeamId,
      slackUserId,
      userId: user.id,
      email: user.email,
      verifiedAt: new Date(),
    },
    update: {
      organizationId,
      userId: user.id,
      email: user.email,
      verifiedAt: new Date(),
    },
  });

  return { linked: true, mapping, user };
}
