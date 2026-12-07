/**
 * Centralized Application Router
 * Defines route tree and associates layouts with view components.
 */
import { Navigate, createBrowserRouter } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { DashboardLayout } from '../layouts/DashboardLayout.jsx';
import { AlertingPage } from '../pages/Alerting/AlertingPage.jsx';
import { AnalyticsPage } from '../pages/Analytics/AnalyticsPage.jsx';
import { AiUsagePage } from '../pages/Analytics/AiUsagePage.jsx';
import { LoginPage } from '../pages/Auth/LoginPage.jsx';
import { RegisterPage } from '../pages/Auth/RegisterPage.jsx';
import { DashboardPage } from '../pages/Dashboard/DashboardPage.jsx';
import { SharedDashboardPage } from '../pages/Dashboard/SharedDashboardPage.jsx';
import { IncidentDetailsPage } from '../pages/Incidents/IncidentDetailsPage.jsx';
import { IncidentsPage } from '../pages/Incidents/IncidentsPage.jsx';
import { PostmortemsPage } from '../pages/Postmortems/PostmortemsPage.jsx';
import { PostmortemEditorPage } from '../pages/Postmortems/PostmortemEditorPage.jsx';
import { InsightsPage } from '../pages/Insights/InsightsPage.jsx';
import { MonitoringPage } from '../pages/Monitoring/MonitoringPage.jsx';
import { ServiceDetailsPage } from '../pages/Services/ServiceDetailsPage.jsx';
import { ServicesPage } from '../pages/Services/ServicesPage.jsx';
import { DependencyMapPage } from '../pages/Dependencies/DependencyMapPage.jsx';
import { SettingsPage } from '../pages/Settings/SettingsPage.jsx';
import { WorkflowsPage } from '../pages/Workflows/WorkflowsPage.jsx';
import { WorkflowBuilderPage } from '../pages/Workflows/WorkflowBuilderPage.jsx';
import { AutomationsPage } from '../pages/Automations/AutomationsPage.jsx';
import { AutomationBuilderPage } from '../pages/Automations/AutomationBuilderPage.jsx';
import { StudioPage } from '../pages/Studio/StudioPage.jsx';
import { SloPage } from '../pages/Slo/SloPage.jsx';
import { AnomaliesPage } from '../pages/Anomalies/AnomaliesPage.jsx';
import { StatusPagesPage } from '../pages/StatusPages/StatusPagesPage.jsx';
import { StatusPageDetailsPage } from '../pages/StatusPages/StatusPageDetailsPage.jsx';
import { PublicStatusViewPage } from '../pages/StatusPages/PublicStatusViewPage.jsx';
import { DeploymentsPage } from '../pages/Deployments/DeploymentsPage.jsx';
import { DeploymentDetailsPage } from '../pages/Deployments/DeploymentDetailsPage.jsx';
import { LogsExplorerPage } from '../pages/Logs/LogsExplorerPage.jsx';
import { TracesPage } from '../pages/Traces/TracesPage.jsx';
import { TraceWaterfallPage } from '../pages/Traces/TraceWaterfallPage.jsx';
import { UsagePage } from '../pages/Usage/UsagePage.jsx';
import { PlatformAdminPage } from '../pages/Admin/PlatformAdminPage.jsx';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to={ROUTES.DASHBOARD} replace />,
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
      { path: ROUTES.DASHBOARD, element: <DashboardPage /> },
      { path: ROUTES.SERVICES, element: <ServicesPage /> },
      { path: ROUTES.SERVICE_DETAILS, element: <ServiceDetailsPage /> },
      { path: ROUTES.DEPENDENCIES, element: <DependencyMapPage /> },
      { path: ROUTES.WORKFLOWS, element: <WorkflowsPage /> },
      { path: ROUTES.WORKFLOW_BUILDER, element: <WorkflowBuilderPage /> },
      { path: '/workflows/:workflowId', element: <WorkflowBuilderPage /> },
      { path: ROUTES.AUTOMATIONS, element: <AutomationsPage /> },
      { path: ROUTES.AUTOMATION_BUILDER, element: <AutomationBuilderPage /> },
      { path: '/automations/:automationId', element: <AutomationBuilderPage /> },
      { path: ROUTES.STUDIO, element: <StudioPage /> },
      { path: ROUTES.MONITORING, element: <MonitoringPage /> },
      { path: ROUTES.INCIDENTS, element: <IncidentsPage /> },
      { path: ROUTES.INCIDENT_DETAILS, element: <IncidentDetailsPage /> },
      { path: ROUTES.POSTMORTEMS, element: <PostmortemsPage /> },
      { path: ROUTES.POSTMORTEM_DETAILS, element: <PostmortemEditorPage /> },
      { path: ROUTES.INSIGHTS, element: <InsightsPage /> },
      { path: ROUTES.ANALYTICS, element: <AnalyticsPage /> },
      { path: ROUTES.AI_USAGE, element: <AiUsagePage /> },
      { path: ROUTES.ALERTING, element: <AlertingPage /> },
      { path: ROUTES.SLOS, element: <SloPage /> },
      { path: ROUTES.ANOMALIES, element: <AnomaliesPage /> },
      { path: ROUTES.STATUS_PAGES, element: <StatusPagesPage /> },
      { path: ROUTES.STATUS_PAGE_DETAILS, element: <StatusPageDetailsPage /> },
      { path: ROUTES.DEPLOYMENTS, element: <DeploymentsPage /> },
      { path: ROUTES.DEPLOYMENT_DETAILS, element: <DeploymentDetailsPage /> },
      { path: ROUTES.LOGS, element: <LogsExplorerPage /> },
      { path: ROUTES.TRACES, element: <TracesPage /> },
      { path: ROUTES.TRACE_DETAILS, element: <TraceWaterfallPage /> },
      { path: ROUTES.USAGE, element: <UsagePage /> },
      { path: ROUTES.PLATFORM_ADMIN, element: <PlatformAdminPage /> },
      { path: ROUTES.SETTINGS, element: <SettingsPage /> },
    ],
  },
  {
    path: ROUTES.PUBLIC_STATUS,
    element: <PublicStatusViewPage />,
  },
  {
    path: ROUTES.SHARED_DASHBOARD,
    element: <SharedDashboardPage />,
  },
  {
    path: '*',
    element: <Navigate to={ROUTES.DASHBOARD} replace />,
  },
]);

export default router;
