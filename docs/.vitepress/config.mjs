import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'APIWatch Documentation',
  description:
    'Multi-tenant API monitoring, reliability, incident management, and observability platform',
  ignoreDeadLinks: true,
  srcExclude: ['**/examples/**'],
  themeConfig: {
    nav: [
      { text: 'Getting Started', link: '/getting-started' },
      { text: 'Architecture', link: '/architecture' },
      { text: 'API Reference', link: '/api-reference' },
      { text: 'Operations', link: '/operations/' },
      { text: 'Feature Matrix', link: '/feature-matrix' },
    ],
    sidebar: [
      {
        text: 'Introduction',
        items: [
          { text: 'Overview', link: '/' },
          { text: 'Getting Started', link: '/getting-started' },
          { text: 'Core Concepts', link: '/concepts' },
          { text: 'Feature Matrix', link: '/feature-matrix' },
        ],
      },
      {
        text: 'Architecture & Performance',
        items: [
          { text: 'System Architecture', link: '/architecture' },
          { text: 'Configuration Reference', link: '/configuration' },
          { text: 'Performance & Capacity', link: '/performance' },
          { text: 'Chaos Game Days', link: '/game-days' },
        ],
      },
      {
        text: 'API & Integrations',
        items: [
          { text: 'API Reference (OpenAPI 3.1)', link: '/api-reference' },
          { text: 'Integration Guides', link: '/integration-guides' },
          { text: 'Integration Matrix', link: '/integration-matrix' },
          { text: 'OpenTelemetry SDK Setup', link: '/opentelemetry-sdk-setup' },
          { text: 'GitOps Sync & Drift', link: '/gitops-sync' },
          { text: 'CI/CD Deployments', link: '/deployments-ci-cd' },
          { text: 'Slack & Teams ChatOps', link: '/slack-and-teams-chatops' },
        ],
      },
      {
        text: 'Security & Compliance',
        items: [
          { text: 'Security Model', link: '/security' },
          { text: 'STRIDE Threat Model', link: '/security/threat-model' },
          { text: 'ASVS L2 & API Top 10', link: '/security/asvs-checklist' },
          { text: 'Authorization Matrix', link: '/security/authorization-matrix' },
          { text: 'Vault & Audit Chains', link: '/vault-and-audit' },
        ],
      },
      {
        text: 'Operations Runbooks',
        items: [
          { text: 'Runbooks Index', link: '/operations/' },
          { text: 'Database Failover', link: '/operations/database-failover' },
          { text: 'Redis Loss Recovery', link: '/operations/redis-loss' },
          { text: 'Worker Down', link: '/operations/worker-down' },
          { text: 'Scheduler Stuck', link: '/operations/scheduler-stuck' },
          { text: 'Queue Backlog', link: '/operations/queue-backlog' },
          { text: 'Notification Outage', link: '/operations/notification-provider-outage' },
          { text: 'Key Rotation', link: '/operations/key-rotation' },
          { text: 'Migrations', link: '/operations/migrations' },
          { text: 'Missing Partition', link: '/operations/missing-partition' },
          { text: 'Suspected SSRF Abuse', link: '/operations/suspected-ssrf-abuse' },
        ],
      },
      {
        text: 'Architecture Decision Records',
        items: [
          { text: 'ADR 0001: Billing Integration', link: '/adr/0001-billing-integration' },
          { text: 'ADR 0001: SAML SSO Integration', link: '/adr/0001-saml-sso-integration' },
        ],
      },
    ],
  },
});
