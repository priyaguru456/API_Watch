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
import { LoginPage } from '../pages/Auth/LoginPage.jsx';
import { RegisterPage } from '../pages/Auth/RegisterPage.jsx';
import { DashboardPage } from '../pages/Dashboard/DashboardPage.jsx';
import { IncidentDetailsPage } from '../pages/Incidents/IncidentDetailsPage.jsx';
import { IncidentsPage } from '../pages/Incidents/IncidentsPage.jsx';
import { MonitoringPage } from '../pages/Monitoring/MonitoringPage.jsx';
import { ServiceDetailsPage } from '../pages/Services/ServiceDetailsPage.jsx';
import { ServicesPage } from '../pages/Services/ServicesPage.jsx';
import { SettingsPage } from '../pages/Settings/SettingsPage.jsx';
import { WorkflowsPage } from '../pages/Workflows/WorkflowsPage.jsx';
import { WorkflowBuilderPage } from '../pages/Workflows/WorkflowBuilderPage.jsx';
import { StudioPage } from '../pages/Studio/StudioPage.jsx';
import { SloPage } from '../pages/Slo/SloPage.jsx';
import { AnomaliesPage } from '../pages/Anomalies/AnomaliesPage.jsx';
import { StatusPagesPage } from '../pages/StatusPages/StatusPagesPage.jsx';
import { StatusPageDetailsPage } from '../pages/StatusPages/StatusPageDetailsPage.jsx';
import { PublicStatusViewPage } from '../pages/StatusPages/PublicStatusViewPage.jsx';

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
      { path: ROUTES.WORKFLOWS, element: <WorkflowsPage /> },
      { path: ROUTES.WORKFLOW_BUILDER, element: <WorkflowBuilderPage /> },
      { path: '/workflows/:workflowId', element: <WorkflowBuilderPage /> },
      { path: ROUTES.STUDIO, element: <StudioPage /> },
      { path: ROUTES.MONITORING, element: <MonitoringPage /> },
      { path: ROUTES.INCIDENTS, element: <IncidentsPage /> },
      { path: ROUTES.INCIDENT_DETAILS, element: <IncidentDetailsPage /> },
      { path: ROUTES.ANALYTICS, element: <AnalyticsPage /> },
      { path: ROUTES.ALERTING, element: <AlertingPage /> },
      { path: ROUTES.SLOS, element: <SloPage /> },
      { path: ROUTES.ANOMALIES, element: <AnomaliesPage /> },
      { path: ROUTES.STATUS_PAGES, element: <StatusPagesPage /> },
      { path: ROUTES.STATUS_PAGE_DETAILS, element: <StatusPageDetailsPage /> },
      { path: ROUTES.SETTINGS, element: <SettingsPage /> },
    ],
  },
  {
    path: ROUTES.PUBLIC_STATUS,
    element: <PublicStatusViewPage />,
  },
  {
    path: '*',
    element: <Navigate to={ROUTES.DASHBOARD} replace />,
  },
]);

export default router;
