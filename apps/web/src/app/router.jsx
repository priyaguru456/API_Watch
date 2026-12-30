/**
 * Centralized Application Router
 * Defines route tree, lazy-loads heavy routes (graph, editor, charts),
 * and mounts 403/404 resilience pages.
 */
import { Suspense, lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { ROUTES } from '../constants/routes.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { DashboardLayout } from '../layouts/DashboardLayout.jsx';
import { MarketingLayout } from '../layouts/MarketingLayout.jsx';
import { LoginPage } from '../pages/Auth/LoginPage.jsx';
import { RegisterPage } from '../pages/Auth/RegisterPage.jsx';
import { ForbiddenPage } from '../pages/Errors/ForbiddenPage.jsx';
import { NotFoundPage } from '../pages/Errors/NotFoundPage.jsx';
import { ServicesPage } from '../pages/Services/ServicesPage.jsx';
import { IncidentsPage } from '../pages/Incidents/IncidentsPage.jsx';
import { SettingsPage } from '../pages/Settings/SettingsPage.jsx';

// Lazy-loaded heavy routes (landing 3D, graphs, builders, editors, charts, telemetry waterfalls)
const LandingPage = lazy(() => import('../pages/Landing/LandingPage.jsx'));
const DashboardPage = lazy(() => import('../pages/Dashboard/DashboardPage.jsx'));
const SharedDashboardPage = lazy(() => import('../pages/Dashboard/SharedDashboardPage.jsx'));
const ServiceDetailsPage = lazy(() => import('../pages/Services/ServiceDetailsPage.jsx'));
const DependencyMapPage = lazy(() => import('../pages/Dependencies/DependencyMapPage.jsx'));
const WorkflowsPage = lazy(() => import('../pages/Workflows/WorkflowsPage.jsx'));
const WorkflowBuilderPage = lazy(() => import('../pages/Workflows/WorkflowBuilderPage.jsx'));
const BrowserMonitorsPage = lazy(() => import('../pages/BrowserMonitors/BrowserMonitorsPage.jsx'));
const BrowserRunViewerPage = lazy(
  () => import('../pages/BrowserMonitors/BrowserRunViewerPage.jsx')
);
const AutomationsPage = lazy(() => import('../pages/Automations/AutomationsPage.jsx'));
const AutomationBuilderPage = lazy(() => import('../pages/Automations/AutomationBuilderPage.jsx'));
const StudioPage = lazy(() => import('../pages/Studio/StudioPage.jsx'));
const MonitoringPage = lazy(() => import('../pages/Monitoring/MonitoringPage.jsx'));
const IncidentDetailsPage = lazy(() => import('../pages/Incidents/IncidentDetailsPage.jsx'));
const PostmortemsPage = lazy(() => import('../pages/Postmortems/PostmortemsPage.jsx'));
const PostmortemEditorPage = lazy(() => import('../pages/Postmortems/PostmortemEditorPage.jsx'));
const RunbooksPage = lazy(() => import('../pages/Runbooks/RunbooksPage.jsx'));
const InsightsPage = lazy(() => import('../pages/Insights/InsightsPage.jsx'));
const AnalyticsPage = lazy(() => import('../pages/Analytics/AnalyticsPage.jsx'));
const AiUsagePage = lazy(() => import('../pages/Analytics/AiUsagePage.jsx'));
const AlertingPage = lazy(() => import('../pages/Alerting/AlertingPage.jsx'));
const SloPage = lazy(() => import('../pages/Slo/SloPage.jsx'));
const AnomaliesPage = lazy(() => import('../pages/Anomalies/AnomaliesPage.jsx'));
const StatusPagesPage = lazy(() => import('../pages/StatusPages/StatusPagesPage.jsx'));
const StatusPageDetailsPage = lazy(() => import('../pages/StatusPages/StatusPageDetailsPage.jsx'));
const PublicStatusViewPage = lazy(() => import('../pages/StatusPages/PublicStatusViewPage.jsx'));
const DeploymentsPage = lazy(() => import('../pages/Deployments/DeploymentsPage.jsx'));
const DeploymentDetailsPage = lazy(() => import('../pages/Deployments/DeploymentDetailsPage.jsx'));
const LogsExplorerPage = lazy(() => import('../pages/Logs/LogsExplorerPage.jsx'));
const TracesPage = lazy(() => import('../pages/Traces/TracesPage.jsx'));
const TraceWaterfallPage = lazy(() => import('../pages/Traces/TraceWaterfallPage.jsx'));
const InfrastructurePage = lazy(() => import('../pages/Infrastructure/InfrastructurePage.jsx'));
const UsagePage = lazy(() => import('../pages/Usage/UsagePage.jsx'));
const PlatformAdminPage = lazy(() => import('../pages/Admin/PlatformAdminPage.jsx'));

function RouteLoader() {
  return (
    <div className="space-y-4 p-2">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function withSuspense(element) {
  return <Suspense fallback={<RouteLoader />}>{element}</Suspense>;
}

export const routeConfig = [
  {
    element: <MarketingLayout />,
    children: [{ path: ROUTES.HOME, element: withSuspense(<LandingPage />) }],
  },
  {
    element: <AuthLayout />,
    children: [
      { path: ROUTES.LOGIN, element: <LoginPage /> },
      { path: ROUTES.REGISTER, element: <RegisterPage /> },
    ],
  },
  {
    element: <DashboardLayout />,
    children: [
      { path: ROUTES.DASHBOARD, element: withSuspense(<DashboardPage />) },
      { path: ROUTES.SERVICES, element: <ServicesPage /> },
      { path: ROUTES.SERVICE_DETAILS, element: withSuspense(<ServiceDetailsPage />) },
      { path: ROUTES.DEPENDENCIES, element: withSuspense(<DependencyMapPage />) },
      { path: ROUTES.WORKFLOWS, element: withSuspense(<WorkflowsPage />) },
      { path: ROUTES.WORKFLOW_BUILDER, element: withSuspense(<WorkflowBuilderPage />) },
      { path: '/workflows/:workflowId', element: withSuspense(<WorkflowBuilderPage />) },
      { path: ROUTES.BROWSER_MONITORS, element: withSuspense(<BrowserMonitorsPage />) },
      { path: ROUTES.BROWSER_MONITOR_DETAILS, element: withSuspense(<BrowserRunViewerPage />) },
      { path: ROUTES.AUTOMATIONS, element: withSuspense(<AutomationsPage />) },
      { path: ROUTES.AUTOMATION_BUILDER, element: withSuspense(<AutomationBuilderPage />) },
      { path: '/automations/:automationId', element: withSuspense(<AutomationBuilderPage />) },
      { path: ROUTES.STUDIO, element: withSuspense(<StudioPage />) },
      { path: ROUTES.MONITORING, element: withSuspense(<MonitoringPage />) },
      { path: ROUTES.INCIDENTS, element: <IncidentsPage /> },
      { path: ROUTES.INCIDENT_DETAILS, element: withSuspense(<IncidentDetailsPage />) },
      { path: ROUTES.POSTMORTEMS, element: withSuspense(<PostmortemsPage />) },
      { path: ROUTES.POSTMORTEM_DETAILS, element: withSuspense(<PostmortemEditorPage />) },
      { path: ROUTES.RUNBOOKS, element: withSuspense(<RunbooksPage />) },
      { path: ROUTES.INSIGHTS, element: withSuspense(<InsightsPage />) },
      { path: ROUTES.ANALYTICS, element: withSuspense(<AnalyticsPage />) },
      { path: ROUTES.AI_USAGE, element: withSuspense(<AiUsagePage />) },
      { path: ROUTES.ALERTING, element: withSuspense(<AlertingPage />) },
      { path: ROUTES.SLOS, element: withSuspense(<SloPage />) },
      { path: ROUTES.ANOMALIES, element: withSuspense(<AnomaliesPage />) },
      { path: ROUTES.STATUS_PAGES, element: withSuspense(<StatusPagesPage />) },
      { path: ROUTES.STATUS_PAGE_DETAILS, element: withSuspense(<StatusPageDetailsPage />) },
      { path: ROUTES.DEPLOYMENTS, element: withSuspense(<DeploymentsPage />) },
      { path: ROUTES.DEPLOYMENT_DETAILS, element: withSuspense(<DeploymentDetailsPage />) },
      { path: ROUTES.LOGS, element: withSuspense(<LogsExplorerPage />) },
      { path: ROUTES.TRACES, element: withSuspense(<TracesPage />) },
      { path: ROUTES.TRACE_DETAILS, element: withSuspense(<TraceWaterfallPage />) },
      { path: ROUTES.INFRASTRUCTURE, element: withSuspense(<InfrastructurePage />) },
      { path: ROUTES.INFRASTRUCTURE_HOST, element: withSuspense(<InfrastructurePage />) },
      { path: ROUTES.USAGE, element: withSuspense(<UsagePage />) },
      { path: ROUTES.PLATFORM_ADMIN, element: withSuspense(<PlatformAdminPage />) },
      { path: ROUTES.SETTINGS, element: <SettingsPage /> },
      { path: ROUTES.FORBIDDEN, element: <ForbiddenPage /> },
    ],
  },
  {
    path: ROUTES.PUBLIC_STATUS,
    element: withSuspense(<PublicStatusViewPage />),
  },
  {
    path: ROUTES.SHARED_DASHBOARD,
    element: withSuspense(<SharedDashboardPage />),
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
];

export const router = createBrowserRouter(routeConfig);

export default router;
