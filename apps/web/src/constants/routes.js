/**
 * Application Route Paths
 * Centralizes all internal frontend routing paths for consistency.
 */
export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  DASHBOARD: '/dashboard',
  SERVICES: '/services',
  SERVICE_DETAILS: '/services/:serviceId',
  WORKFLOWS: '/workflows',
  WORKFLOW_BUILDER: '/workflows/builder',
  STUDIO: '/studio',
  MONITORING: '/monitoring',
  INCIDENTS: '/incidents',
  INCIDENT_DETAILS: '/incidents/:incidentId',
  ANALYTICS: '/analytics',
  SLOS: '/slos',
  ANOMALIES: '/anomalies',
  SLA_REPORTS: '/sla-reports',
  STATUS_PAGES: '/status-pages',
  STATUS_PAGE_DETAILS: '/status-pages/:statusPageId',
  PUBLIC_STATUS: '/status/:slug',
  ALERTING: '/alerting',
  SETTINGS: '/settings',
};
