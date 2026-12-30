import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, Check, CheckCheck, Trash2, X } from 'lucide-react';
import { notificationsApi } from '../../services/notifications.api.js';
import { useEventStream } from '../../hooks/useEventStream.js';

export function NotificationCenter() {
  const navigate = useNavigate();
  const { eventFeed } = useEventStream();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all'); // all | unread | mute
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [muteRules, setMuteRules] = useState([]);
  const [muteType, setMuteType] = useState('DEPLOYMENT');
  const [muteMinutes, setMuteMinutes] = useState(60);

  const loadNotifications = async () => {
    try {
      const [notifRes, rulesRes] = await Promise.all([
        notificationsApi.list(false),
        notificationsApi.getMuteRules(),
      ]);
      setNotifications(notifRes.data?.notifications || []);
      setUnreadCount(notifRes.data?.unreadCount || 0);
      setMuteRules(rulesRes.data?.muteRules || []);
    } catch {
      // Ignore if unauthenticated
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  // Live SSE delivery
  useEffect(() => {
    const latest = eventFeed?.[0];
    if (latest && latest.type === 'notification:new' && latest.data) {
      setNotifications((prev) => [latest.data, ...prev]);
      setUnreadCount((c) => c + 1);
    }
  }, [eventFeed]);

  const handleMarkRead = async (n) => {
    if (!n.isRead) {
      await notificationsApi.markRead(n.id).catch(() => {});
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    if (n.link) {
      setOpen(false);
      navigate(n.link);
    }
  };

  const handleMarkAllRead = async () => {
    await notificationsApi.markAllRead().catch(() => {});
    setNotifications((prev) => prev.map((x) => ({ ...x, isRead: true })));
    setUnreadCount(0);
  };

  const handleAddMuteRule = async (e) => {
    e.preventDefault();
    const res = await notificationsApi.createMuteRule({
      type: muteType,
      durationMinutes: Number(muteMinutes) || 60,
    });
    if (res.data?.muteRule) {
      setMuteRules((prev) => [res.data.muteRule, ...prev]);
    }
  };

  const handleDeleteMuteRule = async (id) => {
    await notificationsApi.deleteMuteRule(id);
    setMuteRules((prev) => prev.filter((r) => r.id !== id));
  };

  const displayed = tab === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open notifications"
        className="relative p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="fixed left-64 bottom-16 z-50 w-80 sm:w-96 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 dark:border-stone-800">
            <h2 className="text-xs font-bold text-stone-900 dark:text-stone-100">Notifications</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] text-orange-600 dark:text-orange-400 hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 text-stone-400 hover:text-stone-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex border-b border-stone-200 dark:border-stone-800 text-[11px] font-semibold">
            {['all', 'unread', 'mute'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`flex-1 py-2 capitalize ${
                  tab === t
                    ? 'text-orange-600 dark:text-orange-400 border-b-2 border-orange-600'
                    : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                {t === 'mute' ? 'Mute Rules' : t}
              </button>
            ))}
          </div>

          {tab === 'mute' ? (
            <div className="p-3 space-y-3 max-h-72 overflow-y-auto text-xs">
              <form onSubmit={handleAddMuteRule} className="flex gap-1.5">
                <select
                  value={muteType}
                  onChange={(e) => setMuteType(e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                >
                  <option value="INCIDENT">Incidents</option>
                  <option value="SLO">SLO Alerts</option>
                  <option value="DEPLOYMENT">Deployments</option>
                  <option value="SYSTEM">System</option>
                </select>
                <select
                  value={muteMinutes}
                  onChange={(e) => setMuteMinutes(Number(e.target.value))}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                >
                  <option value={60}>1h</option>
                  <option value={480}>8h</option>
                  <option value={1440}>24h</option>
                </select>
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg bg-orange-600 text-white font-semibold"
                >
                  Mute
                </button>
              </form>

              {muteRules.length === 0 && (
                <p className="text-center text-stone-400 py-4">No active mute rules.</p>
              )}
              {muteRules.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-stone-50 dark:bg-stone-800/60"
                >
                  <span className="flex items-center gap-1.5">
                    <BellOff className="w-3.5 h-3.5 text-stone-400" />
                    <span>
                      {{
                        INCIDENT: 'Incidents',
                        SLO: 'Reliability Alerts',
                        DEPLOYMENT: 'Deployments',
                        SYSTEM: 'System',
                      }[r.type] || 'All'}
                    </span>
                    {r.mutedUntil && (
                      <span className="text-[10px] text-stone-400">
                        until{' '}
                        {new Date(r.mutedUntil).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMuteRule(r.id)}
                    className="text-red-500 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/60">
              {displayed.length === 0 ? (
                <p className="text-xs text-stone-400 text-center py-8">You're all caught up!</p>
              ) : (
                displayed.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkRead(n)}
                    className={`w-full text-left px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/40 flex items-start gap-2.5 ${
                      !n.isRead ? 'bg-orange-50/40 dark:bg-orange-950/20' : ''
                    }`}
                  >
                    <span
                      className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                        n.severity === 'CRITICAL'
                          ? 'bg-red-500'
                          : n.severity === 'WARNING'
                            ? 'bg-amber-500'
                            : 'bg-orange-500'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-stone-500 line-clamp-2">{n.message}</p>
                    </div>
                    {!n.isRead && <Check className="w-3.5 h-3.5 text-stone-400 shrink-0" />}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default NotificationCenter;
