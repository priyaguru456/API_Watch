import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle,
  AlertTriangle,
  XCircle,
  Clock,
  Bell,
  Lock,
  ChevronDown,
  ChevronUp,
  Shield,
  Activity,
  Globe,
} from 'lucide-react';
import statusPageApi from '../../services/status-page.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  formatAnnouncementType,
  formatComponentStatus,
  formatDateTime,
  formatShortDate,
  formatStatus,
} from '../../utils/formatters.js';

export function PublicStatusViewPage() {
  const { slug } = useParams();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Private password gate
  const [isProtected, setIsProtected] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState(null);

  // Subscribe modal
  const [isSubscribeModalOpen, setIsSubscribeModalOpen] = useState(false);
  const [subType, setSubType] = useState('EMAIL');
  const [destination, setDestination] = useState('');
  const [subSuccessMsg, setSubSuccessMsg] = useState(null);
  const [isSubscribing, setIsSubscribing] = useState(false);

  // Hovered day tooltip for 90-day bar
  const [hoveredBar, setHoveredBar] = useState(null); // { compId, day }
  const [publicPostmortems, setPublicPostmortems] = useState([]);

  async function loadStatusPage(pwd = null) {
    setIsLoading(true);
    setError(null);
    setPasswordError(null);
    try {
      const res = await statusPageApi.getPublicStatusPage(slug, pwd);
      if (res.isProtected && !res.systemStatus) {
        setIsProtected(true);
        setData(res);
      } else {
        setIsProtected(false);
        setData(res);
        setFetchedAt(res.updatedAt || res.lastUpdatedAt || new Date().toISOString());
        fetch(`/api/v1/public/status/${encodeURIComponent(slug)}/postmortems`, {
          headers: pwd ? { 'X-Status-Page-Password': pwd } : {},
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.postmortems) setPublicPostmortems(json.postmortems);
          })
          .catch(() => {});
      }
    } catch (err) {
      if (err.status === 401 || err.message?.includes('Password') || err.message?.includes('401')) {
        setIsProtected(true);
        setPasswordError('Password required to view this private status page.');
      } else if (err.status === 404) {
        setError("This status page doesn't exist or may have been moved.");
      } else {
        setError(
          "We're having trouble loading this status page right now. Please try again shortly."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadStatusPage();
  }, [slug]);

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    if (!passwordInput) return;
    loadStatusPage(passwordInput);
  }

  async function handleSubscribe(e) {
    e.preventDefault();
    setIsSubscribing(true);
    setSubSuccessMsg(null);
    try {
      const res = await statusPageApi.subscribePublic(slug, {
        type: subType,
        destination,
      });
      setSubSuccessMsg(res.message || 'Subscribed successfully!');
      setDestination('');
    } catch (err) {
      toast.error(
        err.status === 400
          ? 'Please enter a valid email address or webhook URL.'
          : "Couldn't subscribe you right now. Please try again in a moment."
      );
    } finally {
      setIsSubscribing(false);
    }
  }

  if (isLoading && !data) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-stone-950 flex items-center justify-center text-stone-500">
        <Activity className="w-6 h-6 animate-spin mr-2 text-orange-600" />
        Loading status page...
      </div>
    );
  }

  if (isProtected && !data?.systemStatus) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-stone-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full p-8 rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xl space-y-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
              {data?.title || 'Private Status Page'}
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              This status page is restricted. Please enter the access password to view uptime and
              incidents.
            </p>
          </div>

          {passwordError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 text-xs font-semibold">
              {passwordError}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <Input
              type="password"
              placeholder="Enter access password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              required
            />
            <Button type="submit" className="w-full">
              Unlock Status Page
            </Button>
          </form>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-stone-950 flex items-center justify-center p-4 text-center">
        <div className="space-y-3">
          <XCircle className="w-12 h-12 text-red-500 mx-auto" />
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
            Status Page Not Found
          </h2>
          <p className="text-xs text-stone-500 max-w-sm">
            {error || 'The requested status page does not exist.'}
          </p>
        </div>
      </div>
    );
  }

  const {
    statusPage,
    systemStatus,
    componentGroups,
    ungroupedComponents,
    activeAnnouncements,
    resolvedAnnouncements,
  } = data;
  const branding = statusPage?.branding || {};
  const primaryColor = branding.primaryColor || '#c2410c';

  const isOperational = systemStatus === 'OPERATIONAL';
  const isMajorOutage = systemStatus === 'MAJOR_OUTAGE';
  const isPartialOutage = systemStatus === 'PARTIAL_OUTAGE';

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Brand Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800">
          <div>
            <div className="flex items-center space-x-3">
              {branding.logoUrl ? (
                <img src={branding.logoUrl} alt="Logo" className="h-8 w-auto object-contain" />
              ) : (
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Activity className="w-5 h-5" />
                </div>
              )}
              <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                {statusPage.title}
              </h1>
            </div>
            {statusPage.description && (
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-2">
                {statusPage.description}
              </p>
            )}
          </div>

          <Button variant="outline" size="sm" onClick={() => setIsSubscribeModalOpen(true)}>
            <Bell className="w-3.5 h-3.5 mr-1.5" />
            Subscribe to Updates
          </Button>
        </header>

        {/* Global System Status Banner */}
        <div
          className={`p-5 rounded-2xl border flex items-center justify-between transition-all ${
            isOperational
              ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : isMajorOutage
                ? 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center space-x-3">
            {isOperational ? (
              <CheckCircle className="w-6 h-6 text-emerald-500 shrink-0" />
            ) : isMajorOutage ? (
              <XCircle className="w-6 h-6 text-red-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0" />
            )}
            <div>
              <h2 className="font-extrabold text-base tracking-tight">
                {isOperational
                  ? 'All Systems Operational'
                  : isMajorOutage
                    ? 'Major System Outage'
                    : 'Active System Degradation'}
              </h2>
              <p className="text-xs opacity-80 mt-0.5">
                {isOperational
                  ? 'All monitored services and components are functioning normally.'
                  : 'Our engineering team is actively investigating disruptions.'}
              </p>
            </div>
          </div>

          <span className="text-[11px] opacity-75">
            Updated {formatDateTime(fetchedAt || data?.updatedAt)}
          </span>
        </div>

        {/* Active Incidents / Maintenance Announcements */}
        {activeAnnouncements && activeAnnouncements.length > 0 && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-stone-500">
              Active Disruptions & Announcements
            </h3>
            <div className="space-y-3">
              {activeAnnouncements.map((ann) => {
                const isMaintenance = ann.type === 'MAINTENANCE';
                return (
                  <div
                    key={ann.id}
                    className={`p-5 rounded-2xl border space-y-3 ${
                      isMaintenance
                        ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/10'
                        : 'border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/10'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <Badge variant={isMaintenance ? 'default' : 'destructive'}>
                            {formatAnnouncementType(ann.type)}
                          </Badge>
                          <h4
                            className={`font-bold text-sm ${
                              isMaintenance
                                ? 'text-blue-950 dark:text-blue-200'
                                : 'text-red-950 dark:text-red-200'
                            }`}
                          >
                            {ann.title}
                          </h4>
                        </div>
                        <span
                          className={`text-[11px] mt-1 block ${
                            isMaintenance
                              ? 'text-blue-700/80 dark:text-blue-300'
                              : 'text-red-700/80 dark:text-red-300'
                          }`}
                        >
                          Status: <strong>{formatStatus(ann.status)}</strong> • Started{' '}
                          {formatDateTime(ann.createdAt)}
                        </span>
                      </div>
                    </div>

                    {/* Updates list */}
                    <div
                      className={`pl-4 border-l-2 space-y-2 ${
                        isMaintenance
                          ? 'border-blue-300 dark:border-blue-800'
                          : 'border-red-300 dark:border-red-800'
                      }`}
                    >
                      {(ann.updates || []).map((u) => (
                        <div key={u.id} className="text-xs space-y-0.5">
                          <div
                            className={`flex items-center space-x-2 text-[10px] font-bold ${
                              isMaintenance
                                ? 'text-blue-800 dark:text-blue-300'
                                : 'text-red-800 dark:text-red-300'
                            }`}
                          >
                            <span>{formatStatus(u.status)}</span>
                            <span>• {formatDateTime(u.createdAt)}</span>
                          </div>
                          <p className="text-stone-700 dark:text-stone-300 text-xs">{u.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Component Groups & 90-Day Uptime Bars */}
        <div className="space-y-6">
          <h3 className="text-sm font-bold uppercase tracking-wider text-stone-500">
            Services & 90-Day Uptime
          </h3>

          <div className="space-y-6">
            {/* Render Groups */}
            {(componentGroups || []).map((group) => (
              <div
                key={group.id}
                className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-4"
              >
                <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-stone-500">
                    {group.name}
                  </h4>
                </div>

                <div className="space-y-5">
                  {(group.components || []).map((comp) => (
                    <ComponentUptimeRow
                      key={comp.id}
                      comp={comp}
                      hoveredBar={hoveredBar}
                      setHoveredBar={setHoveredBar}
                    />
                  ))}
                </div>
              </div>
            ))}

            {/* Ungrouped Components */}
            {ungroupedComponents && ungroupedComponents.length > 0 && (
              <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-4">
                <div className="space-y-5">
                  {ungroupedComponents.map((comp) => (
                    <ComponentUptimeRow
                      key={comp.id}
                      comp={comp}
                      hoveredBar={hoveredBar}
                      setHoveredBar={setHoveredBar}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Past Incidents */}
        {resolvedAnnouncements && resolvedAnnouncements.length > 0 && (
          <div className="space-y-4 pt-4 border-t border-stone-200 dark:border-stone-800">
            <h3 className="text-sm font-bold uppercase tracking-wider text-stone-500">
              Past Incidents
            </h3>
            <div className="space-y-3">
              {resolvedAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-2 text-xs"
                >
                  <div className="flex justify-between font-bold text-stone-800 dark:text-stone-200">
                    <span>{ann.title}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {formatStatus(ann.status)}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Resolved {new Date(ann.updatedAt).toLocaleDateString()}
                  </p>
                  {ann.updates?.[0] && (
                    <p className="text-stone-600 dark:text-stone-400 text-xs">
                      {ann.updates[0].message}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Public Incident Reports */}
        {publicPostmortems.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500">
              Incident Reports
            </h2>
            {publicPostmortems.map((pm) => (
              <div
                key={pm.id}
                className="p-5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-stone-900 dark:text-white">{pm.title}</h3>
                  {pm.publishedAt && (
                    <span className="text-xs text-stone-400">
                      {new Date(pm.publishedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300">{pm.summary}</p>
                {pm.impact && (
                  <p className="text-xs text-stone-500">
                    <strong>Impact:</strong> {pm.impact}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <footer className="text-center pt-8 border-t border-stone-200 dark:border-stone-800 text-xs text-stone-400 space-y-1">
          <p>{branding.footerText || `Powered by APIWatch Reliability Platform`}</p>
        </footer>
      </div>

      {/* Subscribe Modal */}
      <Modal
        isOpen={isSubscribeModalOpen}
        onClose={() => {
          setIsSubscribeModalOpen(false);
          setSubSuccessMsg(null);
        }}
        title="Subscribe to Status Updates"
      >
        <div className="space-y-4 text-xs">
          {subSuccessMsg ? (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold text-center">
              {subSuccessMsg}
            </div>
          ) : (
            <form onSubmit={handleSubscribe} className="space-y-4">
              <div className="flex space-x-2 border-b border-stone-200 dark:border-stone-700 pb-2">
                <button
                  type="button"
                  onClick={() => setSubType('EMAIL')}
                  className={`px-3 py-1 font-semibold rounded-lg ${
                    subType === 'EMAIL' ? 'bg-orange-600 text-white' : 'text-stone-500'
                  }`}
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => setSubType('WEBHOOK')}
                  className={`px-3 py-1 font-semibold rounded-lg ${
                    subType === 'WEBHOOK' ? 'bg-orange-600 text-white' : 'text-stone-500'
                  }`}
                >
                  Webhook
                </button>
              </div>

              <Input
                label={subType === 'EMAIL' ? 'Email Address' : 'Webhook URL'}
                type={subType === 'EMAIL' ? 'email' : 'url'}
                placeholder={
                  subType === 'EMAIL' ? 'you@company.com' : 'https://api.example.com/status-webhook'
                }
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                required
              />
              {subType === 'WEBHOOK' && (
                <p className="text-[11px] text-stone-400 -mt-2">
                  We'll send status updates to this URL automatically.
                </p>
              )}

              <Button type="submit" disabled={isSubscribing} className="w-full">
                {isSubscribing ? 'Subscribing...' : 'Subscribe'}
              </Button>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
}

/**
 * Single Component Row with 90-Day Uptime Bars
 */
function ComponentUptimeRow({ comp, hoveredBar, setHoveredBar }) {
  const uptime = comp.uptime || {};
  const days = uptime.days || [];
  const overall =
    uptime.overallUptimePercentage !== undefined ? uptime.overallUptimePercentage : 100.0;
  const isCompHovered = hoveredBar?.compId === comp.id;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <div>
          <span className="font-bold text-stone-800 dark:text-stone-200">{comp.name}</span>
          {comp.description && (
            <span className="text-[11px] text-stone-400 ml-2">({comp.description})</span>
          )}
        </div>
        <div className="flex items-center space-x-3">
          <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
            {overall}% uptime
          </span>
          <Badge
            variant={comp.status === 'OPERATIONAL' ? 'default' : 'destructive'}
            className="text-[10px]"
          >
            {formatComponentStatus(comp.status)}
          </Badge>
        </div>
      </div>

      {/* 90-Day Bars Strip */}
      <div className="relative">
        <div className="flex items-center gap-[2px] h-7 w-full overflow-hidden rounded-md bg-stone-100 dark:bg-stone-800/40 p-1">
          {days.map((day, idx) => {
            const isHovered = isCompHovered && hoveredBar?.day?.date === day.date;
            let barColor = 'bg-emerald-500 hover:bg-emerald-400';
            if (day.status === 'MAJOR_OUTAGE') barColor = 'bg-red-500 hover:bg-red-400';
            else if (day.status === 'PARTIAL_OUTAGE') barColor = 'bg-amber-500 hover:bg-amber-400';
            else if (day.status === 'DEGRADED_PERFORMANCE')
              barColor = 'bg-amber-400 hover:bg-amber-300';

            return (
              <div
                key={day.date || idx}
                onMouseEnter={() => setHoveredBar({ compId: comp.id, day })}
                onMouseLeave={() => setHoveredBar(null)}
                className={`flex-1 h-full rounded-[1px] cursor-pointer transition-all ${barColor} ${
                  isHovered ? 'scale-y-125 z-10' : ''
                }`}
              />
            );
          })}
        </div>

        {/* Hover Tooltip Floating Display */}
        <div className="flex justify-between items-center text-[10px] text-stone-400 mt-1">
          <span>90 days ago</span>
          {isCompHovered && hoveredBar?.day && (
            <span className="font-semibold text-orange-600 dark:text-orange-400">
              {formatShortDate(hoveredBar.day.date)}: {hoveredBar.day.uptimePercentage}% (
              {formatComponentStatus(hoveredBar.day.status)})
            </span>
          )}
          <span>Today</span>
        </div>
      </div>
    </div>
  );
}

export default PublicStatusViewPage;
