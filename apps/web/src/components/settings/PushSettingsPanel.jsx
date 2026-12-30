import { useCallback, useEffect, useState } from 'react';
import { Bell, Info, Moon, Send, Smartphone, Trash2 } from 'lucide-react';
import { pushApi, urlBase64ToUint8Array } from '../../services/push.api.js';
import { useToast } from '../../context/ToastContext.jsx';
import {
  formatDateTime,
  formatSeverityWithCode,
  formatTimezone,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

const ALL_SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];

function getFriendlyDeviceLabel() {
  if (typeof navigator === 'undefined') return 'This browser';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Browser';
  if (/iPad/i.test(ua)) return 'iPad Browser';
  if (/Android/i.test(ua)) return 'Android Browser';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Browser';
  if (/Windows/i.test(ua)) return 'Windows Browser';
  if (/Linux/i.test(ua)) return 'Linux Browser';
  return 'This browser';
}

export function PushSettingsPanel() {
  const toast = useToast();
  const [devices, setDevices] = useState([]);
  const [prefs, setPrefs] = useState({
    enabled: true,
    severities: ['SEV1', 'SEV2'],
    quietHours: {
      enabled: false,
      timezone: 'UTC',
      start: '22:00',
      end: '08:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      bypassSev1: true,
    },
  });
  const [subscribing, setSubscribing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deviceLabel, setDeviceLabel] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [subsRes, prefsRes] = await Promise.all([
        pushApi.listSubscriptions(),
        pushApi.getPreferences(),
      ]);
      setDevices(subsRes.data?.subscriptions || []);
      if (prefsRes.data?.preferences) {
        setPrefs((prev) => ({
          ...prev,
          ...prefsRes.data.preferences,
          quietHours: {
            ...prev.quietHours,
            ...(prefsRes.data.preferences.quietHours || {}),
          },
        }));
      }
    } catch {
      // Ignore initial load errors when unauthenticated or offline
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubscribeDevice = async () => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator)
    ) {
      toast.error('Web Push is not supported in this browser.');
      return;
    }

    setSubscribing(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        toast.error('Notification permission was denied.');
        return;
      }

      const keyRes = await pushApi.getVapidPublicKey();
      const publicKey = keyRes.data?.publicKey;
      if (!publicKey) {
        toast.error(
          "Push notifications aren't configured for this workspace yet. Please contact your administrator."
        );
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = subscription.toJSON();
      await pushApi.registerSubscription({
        endpoint: subJson.endpoint,
        keys: subJson.keys,
        deviceLabel: deviceLabel.trim() || getFriendlyDeviceLabel(),
      });

      setDeviceLabel('');
      toast.success('Device registered for push alerts.');
      await loadData();
    } catch (err) {
      toast.error(
        getFriendlyErrorMessage(err, "Couldn't enable push notifications on this device.")
      );
    } finally {
      setSubscribing(false);
    }
  };

  const handleRevokeDevice = async (id) => {
    try {
      await pushApi.revokeSubscription(id);
      toast.success('Device removed.');
      await loadData();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't remove this device."));
    }
  };

  const handleToggleSeverity = (sev) => {
    const current = Array.isArray(prefs.severities) ? prefs.severities : [];
    const next = current.includes(sev) ? current.filter((s) => s !== sev) : [...current, sev];
    setPrefs((prev) => ({ ...prev, severities: next }));
  };

  const handleSavePreferences = async () => {
    setSaving(true);
    try {
      await pushApi.updatePreferences(prefs);
      toast.success('Push notification preferences saved.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't save notification preferences."));
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    try {
      const res = await pushApi.sendTest();
      const sent = res.data?.sent ?? 0;
      if (sent > 0) {
        toast.success(`Test alert sent to ${sent} device${sent === 1 ? '' : 's'}.`);
      } else {
        toast.error('No active push devices found. Enable notifications on this device first.');
      }
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't send a test notification."));
    }
  };

  return (
    <div
      data-testid="push-settings-panel"
      className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-6 space-y-6 max-w-2xl"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Bell className="w-4 h-4 text-orange-500" />
            Web Push Notifications
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Receive instant incident alerts with one-tap Acknowledge &amp; Open actions.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSendTest}
          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-stone-50 dark:hover:bg-stone-800"
        >
          <Send className="w-3.5 h-3.5" />
          Test Push
        </button>
      </div>

      {/* Register Current Device */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={deviceLabel}
          onChange={(e) => setDeviceLabel(e.target.value)}
          placeholder="Device label (e.g. Work iPhone)"
          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs"
        />
        <button
          type="button"
          disabled={subscribing}
          onClick={handleSubscribeDevice}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <Smartphone className="w-4 h-4" />
          {subscribing ? 'Subscribing...' : 'Enable on This Device'}
        </button>
      </div>

      {/* Registered Devices List */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
          Registered Devices
        </h3>
        {devices.length === 0 ? (
          <p className="text-xs text-stone-500">No push devices registered yet.</p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl">
            {devices.map((dev) => (
              <div key={dev.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {dev.deviceLabel}{' '}
                    {!dev.isActive && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 text-stone-500">
                        Revoked
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-stone-500 truncate">
                    {dev.createdAt ? `Added ${formatDateTime(dev.createdAt)}` : 'Active browser'}
                  </p>
                </div>
                {dev.isActive && (
                  <button
                    type="button"
                    onClick={() => handleRevokeDevice(dev.id)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Severity & Quiet Hours */}
      <div className="space-y-4 pt-2 border-t border-stone-200 dark:border-stone-800 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-stone-700 dark:text-stone-300">
            Enable Push Alerts
          </span>
          <input
            type="checkbox"
            aria-label="Enable push alerts"
            checked={prefs.enabled}
            onChange={(e) => setPrefs((p) => ({ ...p, enabled: e.target.checked }))}
            className="w-4 h-4 accent-orange-600"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block font-semibold text-stone-700 dark:text-stone-300">
            Notify for Severities
          </span>
          <div className="flex flex-wrap gap-2">
            {ALL_SEVERITIES.map((sev) => {
              const active = (prefs.severities || []).includes(sev);
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => handleToggleSeverity(sev)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg font-bold border ${
                    active
                      ? 'bg-orange-600 text-white border-orange-500'
                      : 'bg-stone-50 dark:bg-stone-800 text-stone-500 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  {formatSeverityWithCode(sev)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5" />
              Quiet Hours ({formatTimezone(prefs.quietHours?.timezone || 'UTC')})
            </span>
            <input
              type="checkbox"
              aria-label="Enable quiet hours"
              checked={Boolean(prefs.quietHours?.enabled)}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  quietHours: { ...p.quietHours, enabled: e.target.checked },
                }))
              }
              className="w-4 h-4 accent-orange-600"
            />
          </div>

          {prefs.quietHours?.enabled && (
            <div className="grid grid-cols-2 gap-3 pl-1">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">Start time</label>
                <input
                  type="time"
                  value={prefs.quietHours.start || '22:00'}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      quietHours: { ...p.quietHours, start: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">End time</label>
                <input
                  type="time"
                  value={prefs.quietHours.end || '08:00'}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      quietHours: { ...p.quietHours, end: e.target.value },
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-400">
                <input
                  type="checkbox"
                  checked={prefs.quietHours.bypassSev1 !== false}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      quietHours: { ...p.quietHours, bypassSev1: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 accent-orange-600"
                />
                Critical (SEV1) incidents override quiet hours
              </label>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSavePreferences}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-900 dark:bg-orange-600 hover:bg-stone-800 dark:hover:bg-orange-500 text-white font-semibold"
        >
          {saving ? 'Saving...' : 'Save Push Preferences'}
        </button>
      </div>

      {/* Honest Platform Limits */}
      <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-600 dark:text-stone-300 flex gap-2">
        <Info className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-stone-800 dark:text-stone-100">Platform Limits</p>
          <p>
            iOS/iPadOS requires adding APIWatch to your Home Screen (Share &rarr; Add to Home Screen
            on iOS 16.4+) before Web Push subscriptions are available. Private/Incognito windows
            block push subscriptions. SMS and phone call channels remain <strong>Planned</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}

export default PushSettingsPanel;
