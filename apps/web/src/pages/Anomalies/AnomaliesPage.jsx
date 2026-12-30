import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Zap,
  TrendingUp,
  ThumbsUp,
  ThumbsDown,
  Sliders,
  CheckCircle,
  HelpCircle,
  ShieldAlert,
  BarChart2,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
  ReferenceDot,
} from 'recharts';
import anomalyApi from '../../services/anomaly.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../components/ui/ErrorState.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatDateTime, formatEnumLabel, formatSeverity } from '../../utils/formatters.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function formatHourOfWeek(hourIdx) {
  if (hourIdx == null || !Number.isFinite(Number(hourIdx))) return 'Typical baseline';
  const idx = ((Number(hourIdx) % 168) + 168) % 168;
  const day = WEEKDAYS[Math.floor(idx / 24)];
  const hour = idx % 24;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${day}s around ${h12}:00 ${suffix}`;
}

function formatDeviationType(type) {
  const map = {
    LATENCY_SPIKE: 'Slow response time',
    LATENCY_REGRESSION: 'Slower response time',
    ERROR_SURGE: 'Error spike',
    ERROR_RATE_SPIKE: 'Error spike',
  };
  return map[String(type || '').toUpperCase()] || formatEnumLabel(type, 'Unusual activity');
}

function formatMetricVal(val, metricName) {
  if (val == null) return '—';
  if (metricName === 'latency') return `${val} ms`;
  if (metricName === 'error_rate') return `${val}%`;
  return String(val);
}

export function AnomaliesPage() {
  const queryClient = useQueryClient();
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isBenchmarkModalOpen, setIsBenchmarkModalOpen] = useState(false);

  // Queries
  const {
    data: eventsData,
    isLoading: isEventsLoading,
    isError: isEventsError,
    error: eventsErrObj,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ['anomaly-events'],
    queryFn: () => anomalyApi.listEvents({ limit: 50 }),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['anomaly-settings'],
    queryFn: () => anomalyApi.getSettings(),
  });

  const { data: benchmarkData } = useQuery({
    queryKey: ['anomaly-benchmark'],
    queryFn: () => anomalyApi.getBenchmark(),
    enabled: isBenchmarkModalOpen,
  });

  // Mutations
  const feedbackMutation = useMutation({
    mutationFn: ({ id, feedback }) => anomalyApi.submitFeedback(id, feedback),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['anomaly-events'] });
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (data) => anomalyApi.updateSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['anomaly-settings'] });
      setIsSettingsModalOpen(false);
    },
  });

  const events = eventsData?.data || [];
  const settings = settingsData?.data || {};

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center">
            <Zap className="w-6 h-6 mr-2.5 text-amber-500" />
            Unusual Activity &amp; Slowdowns
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Automatically compares current performance to what&apos;s normal for this day and time,
            filtering out brief blips.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" onClick={() => setIsBenchmarkModalOpen(true)}>
            <BarChart2 className="w-4 h-4 mr-1.5" />
            Accuracy Report
          </Button>
          <Button onClick={() => setIsSettingsModalOpen(true)}>
            <Sliders className="w-4 h-4 mr-1.5" />
            Sensitivity Settings
          </Button>
        </div>
      </div>

      {/* Sensitivity Settings Banner */}
      <div className="p-4 rounded-2xl bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-900/40 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-3">
          <Badge variant="default" className="font-bold">
            {formatEnumLabel(settings.sensitivity || 'medium')} sensitivity
          </Badge>
          <span className="text-stone-600 dark:text-stone-300">
            Flags slowdowns over <strong>+{settings.latencyThresholdPercent || 50}%</strong> that
            persist across <strong>{settings.sustainedPeriods || 2}</strong> consecutive checks.
          </span>
        </div>
        <span className="text-stone-500 text-[11px]">
          Brief one-off spikes are ignored automatically.
        </span>
      </div>

      {/* Main Grid: Events List & Detail Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Events Feed */}
        <div className="lg:col-span-2 space-y-4">
          {isEventsLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-28 w-full rounded-2xl" />
            </div>
          ) : isEventsError ? (
            <ErrorState
              title="Failed to load detected anomalies"
              error={eventsErrObj}
              onRetry={refetchEvents}
            />
          ) : events.length === 0 ? (
            <EmptyState
              icon={CheckCircle}
              title="No Anomalies Detected"
              description="All services are operating within normal hour-of-week baselines. Sustained regressions or error surges will appear here."
              action={
                <Button variant="outline" size="sm" onClick={() => setIsSettingsModalOpen(true)}>
                  <Sliders className="w-4 h-4 mr-1.5" />
                  Adjust Sensitivity
                </Button>
              }
            />
          ) : (
            events.map((ev) => {
              const isSelected = selectedEvent?.id === ev.id;
              const isLatency = ev.metricName === 'latency';

              return (
                <div
                  key={ev.id}
                  onClick={() => setSelectedEvent(ev)}
                  className={`p-5 rounded-2xl border transition-all cursor-pointer bg-white dark:bg-stone-900 ${
                    isSelected
                      ? 'border-orange-600 shadow-md ring-1 ring-orange-600'
                      : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={ev.severity === 'CRITICAL' ? 'destructive' : 'default'}>
                          {formatSeverity(ev.severity)}
                        </Badge>
                        <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm">
                          {formatDeviationType(ev.deviationType)}
                        </h3>
                        <span className="text-[11px] text-stone-400">
                          vs {formatHourOfWeek(ev.hourOfWeek)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-300 mt-2 font-medium">
                        {isLatency
                          ? `Response time jumped from ${ev.baselineValue} ms to ${ev.observedValue} ms (+${ev.percentageChange}%)`
                          : `Changed from ${formatMetricVal(ev.baselineValue, ev.metricName)} → ${formatMetricVal(ev.observedValue, ev.metricName)} (+${ev.percentageChange}%)`}
                      </p>
                      <p className="text-[11px] text-stone-400 mt-1">
                        Lasted {ev.sustainedPeriods} consecutive check
                        {ev.sustainedPeriods === 1 ? '' : 's'}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-lg font-extrabold text-red-500">
                        +{ev.percentageChange}%
                      </span>
                      <p className="text-[10px] text-stone-400">{formatDateTime(ev.detectedAt)}</p>
                    </div>
                  </div>

                  {/* Feedback Controls (Useful or Noise) */}
                  <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800/60 flex items-center justify-between text-xs">
                    <span className="text-stone-500 text-[11px]">Was this detection useful?</span>
                    <div className="flex items-center space-x-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          feedbackMutation.mutate({ id: ev.id, feedback: 'useful' });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center transition-colors ${
                          ev.feedback === 'useful'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
                        }`}
                      >
                        <ThumbsUp className="w-3 h-3 mr-1" />
                        Useful
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          feedbackMutation.mutate({ id: ev.id, feedback: 'noise' });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center transition-colors ${
                          ev.feedback === 'noise'
                            ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
                        }`}
                      >
                        <ThumbsDown className="w-3 h-3 mr-1" />
                        Noise
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Explainability Side Panel */}
        <div className="space-y-4">
          {selectedEvent ? (
            <div className="p-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-stone-900 dark:text-stone-100">
                  Why This Was Flagged
                </h3>
                <Badge variant="outline">{formatHourOfWeek(selectedEvent.hourOfWeek)}</Badge>
              </div>

              {/* Explainability breakdown */}
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-stone-500">Usual Baseline:</span>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">
                    {formatMetricVal(selectedEvent.baselineValue, selectedEvent.metricName)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Observed:</span>
                  <span className="font-semibold text-red-500">
                    {formatMetricVal(selectedEvent.observedValue, selectedEvent.metricName)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Change:</span>
                  <span className="font-bold text-red-500">+{selectedEvent.percentageChange}%</span>
                </div>
              </div>

              {selectedEvent.evidence?.explanation && (
                <div className="p-3 rounded-xl bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200/50 dark:border-orange-900/30 text-xs text-stone-700 dark:text-stone-300">
                  <p className="font-medium">{selectedEvent.evidence.explanation}</p>
                </div>
              )}

              <details className="text-[11px] text-stone-500">
                <summary className="cursor-pointer hover:text-stone-700 dark:hover:text-stone-300">
                  Statistical &amp; verification details
                </summary>
                <div className="mt-2 space-y-1.5 text-[10px]">
                  <p>
                    Z-Score: <strong>{selectedEvent.zScore}</strong> • Sample size:{' '}
                    <strong>{selectedEvent.sampleSize}</strong>
                  </p>
                  {selectedEvent.evidence?.evidenceHash && (
                    <p className="font-mono p-2 rounded-lg bg-stone-100 dark:bg-stone-800 break-all text-stone-600 dark:text-stone-300">
                      {selectedEvent.evidence.evidenceHash}
                    </p>
                  )}
                </div>
              </details>
            </div>
          ) : (
            <div className="p-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center text-stone-400 text-xs">
              Select an event to see how it compares to normal baseline performance.
            </div>
          )}
        </div>
      </div>

      {/* Sensitivity Settings Modal */}
      <Modal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        title="Anomaly Detection Sensitivity Settings"
      >
        <div className="space-y-4">
          <p className="text-xs text-stone-500">
            Configure how aggressively the anomaly detector flags latency regressions and error
            bursts.
          </p>

          <div className="grid grid-cols-3 gap-2">
            {['high', 'medium', 'low'].map((mode) => (
              <button
                key={mode}
                onClick={() => updateSettingsMutation.mutate({ sensitivity: mode })}
                className={`p-3 rounded-xl border text-center transition-all capitalize font-semibold text-xs ${
                  settings.sensitivity === mode
                    ? 'border-orange-600 bg-orange-50 dark:bg-orange-950/40 text-orange-600'
                    : 'border-stone-200 dark:border-stone-700 hover:border-stone-300 text-stone-700 dark:text-stone-300'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="pt-2 text-xs text-stone-500 space-y-1">
            <p>
              • <strong>High:</strong> Catches smaller, faster slowdowns (may send more alerts).
            </p>
            <p>
              • <strong>Medium (Recommended):</strong> Balanced between catching real issues and
              avoiding false alarms.
            </p>
            <p>
              • <strong>Low:</strong> Only alerts on major, lasting slowdowns.
            </p>
          </div>
        </div>
      </Modal>

      {/* Benchmark Report Modal */}
      <Modal
        isOpen={isBenchmarkModalOpen}
        onClose={() => setIsBenchmarkModalOpen(false)}
        title="Detection Accuracy Report"
      >
        <div className="space-y-4 text-xs">
          {benchmarkData?.benchmark ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200">
                  <span className="text-[10px] text-emerald-600 uppercase font-bold">
                    Precision
                  </span>
                  <p className="text-xl font-extrabold text-emerald-600">
                    {benchmarkData.benchmark.precision}%
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200">
                  <span className="text-[10px] text-orange-600 uppercase font-bold">Recall</span>
                  <p className="text-xl font-extrabold text-orange-600">
                    {benchmarkData.benchmark.recall}%
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200">
                  <span className="text-[10px] text-stone-500 uppercase font-bold">
                    False Positives
                  </span>
                  <p className="text-xl font-extrabold text-stone-700 dark:text-stone-200">
                    {benchmarkData.benchmark.falsePositives}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 space-y-1.5 text-stone-600 dark:text-stone-300">
                <p>
                  • <strong>Baseline Response Time:</strong>{' '}
                  {benchmarkData.benchmark.baselineMedian} ms
                </p>
                <p>
                  • <strong>Brief Spikes Ignored:</strong> Single-check blips are filtered out so
                  you only get alerted on real problems.
                </p>
                <p>
                  • <strong>Sustained Slowdowns Caught:</strong> Multi-check slowdowns are flagged
                  automatically.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 text-center text-stone-500">Running precision evaluation...</div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default AnomaliesPage;
