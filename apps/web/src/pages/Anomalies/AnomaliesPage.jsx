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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center">
            <Zap className="w-6 h-6 mr-2.5 text-amber-500" />
            Explainable Anomaly & Latency Regression Detector
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Hour-of-week baselines (168h), EWMA smoothing, robust median/MAD Z-scores, and sustained
            deviation filters.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" onClick={() => setIsBenchmarkModalOpen(true)}>
            <BarChart2 className="w-4 h-4 mr-1.5" />
            Precision Benchmark
          </Button>
          <Button onClick={() => setIsSettingsModalOpen(true)}>
            <Sliders className="w-4 h-4 mr-1.5" />
            Sensitivity Settings
          </Button>
        </div>
      </div>

      {/* Sensitivity Settings Banner */}
      <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200/60 dark:border-indigo-900/40 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-3">
          <Badge variant="default" className="uppercase font-bold">
            {settings.sensitivity || 'MEDIUM'} SENSITIVITY
          </Badge>
          <span className="text-slate-600 dark:text-slate-300">
            Z-Score Threshold: <strong>{settings.zScoreThreshold || 3.0}σ</strong> • Latency Spike
            Threshold: <strong>+{settings.latencyThresholdPercent || 50}%</strong> • Sustained
            Window: <strong>{settings.sustainedPeriods || 2} periods</strong>
          </span>
        </div>
        <span className="text-slate-500 text-[11px]">
          Filters transient noise by requiring sustained deviation across consecutive evaluations.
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
                  className={`p-5 rounded-2xl border transition-all cursor-pointer bg-white dark:bg-slate-900 ${
                    isSelected
                      ? 'border-indigo-600 shadow-md ring-1 ring-indigo-600'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Badge variant={ev.severity === 'CRITICAL' ? 'destructive' : 'default'}>
                          {ev.severity}
                        </Badge>
                        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                          {ev.deviationType.replace('_', ' ')}
                        </h3>
                        <span className="text-[11px] text-slate-400">
                          Hour-of-Week: #{ev.hourOfWeek}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 font-medium">
                        {isLatency
                          ? `Latency surged from baseline median of ${ev.baselineValue}ms to ${ev.observedValue}ms (+${ev.percentageChange}%)`
                          : `Metric surge: ${ev.baselineValue} -> ${ev.observedValue} (+${ev.percentageChange}%)`}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Robust Z-Score: <strong>{ev.zScore}</strong> • Sample Size: {ev.sampleSize}{' '}
                        • Sustained: {ev.sustainedPeriods} period(s)
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-lg font-extrabold text-red-500">
                        +{ev.percentageChange}%
                      </span>
                      <p className="text-[10px] text-slate-400">
                        {new Date(ev.detectedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>

                  {/* Feedback Controls (Useful or Noise) */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-xs">
                    <span className="text-slate-500 text-[11px]">Was this detection useful?</span>
                    <div className="flex items-center space-x-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          feedbackMutation.mutate({ id: ev.id, feedback: 'useful' });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center transition-colors ${
                          ev.feedback === 'useful'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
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
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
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
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  Explainability Evidence
                </h3>
                <Badge variant="outline">Hour #{selectedEvent.hourOfWeek}</Badge>
              </div>

              {/* Explainability breakdown */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Baseline Median:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedEvent.baselineValue}ms
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Observed Value:</span>
                  <span className="font-semibold text-red-500">
                    {selectedEvent.observedValue}ms
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Robust Z-Score (MAD):</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    {selectedEvent.zScore}σ
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Percentage Surge:</span>
                  <span className="font-bold text-red-500">+{selectedEvent.percentageChange}%</span>
                </div>
              </div>

              {selectedEvent.evidence?.explanation && (
                <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/50 dark:border-indigo-900/30 text-xs text-slate-700 dark:text-slate-300">
                  <p className="font-medium">{selectedEvent.evidence.explanation}</p>
                </div>
              )}

              {selectedEvent.evidence?.evidenceHash && (
                <div className="pt-2 text-[10px] text-slate-400 space-y-1">
                  <span>Cryptographic Evidence Proof:</span>
                  <p className="font-mono text-[9px] p-2 rounded-lg bg-slate-100 dark:bg-slate-800 break-all text-slate-600 dark:text-slate-300">
                    {selectedEvent.evidence.evidenceHash}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-slate-400 text-xs">
              Select an anomaly event to inspect its full mathematical derivation, robust median/MAD
              Z-scores, and cryptographic evidence.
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
          <p className="text-xs text-slate-500">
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
                    ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 text-slate-700 dark:text-slate-300'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="pt-2 text-xs text-slate-500 space-y-1">
            <p>
              • <strong>High:</strong> 2.5σ Z-score, +35% latency jump, 1 sustained period (for
              critical APIs).
            </p>
            <p>
              • <strong>Medium (Recommended):</strong> 3.0σ Z-score, +50% latency jump, 2 sustained
              periods.
            </p>
            <p>
              • <strong>Low:</strong> 3.8σ Z-score, +100% latency jump, 3 sustained periods
              (noise-resistant).
            </p>
          </div>
        </div>
      </Modal>

      {/* Benchmark Report Modal */}
      <Modal
        isOpen={isBenchmarkModalOpen}
        onClose={() => setIsBenchmarkModalOpen(false)}
        title="Precision & Recall Benchmark on Synthetic Dataset"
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
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200">
                  <span className="text-[10px] text-indigo-600 uppercase font-bold">Recall</span>
                  <p className="text-xl font-extrabold text-indigo-600">
                    {benchmarkData.benchmark.recall}%
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200">
                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                    False Positives
                  </span>
                  <p className="text-xl font-extrabold text-slate-700 dark:text-slate-200">
                    {benchmarkData.benchmark.falsePositives}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 space-y-1.5 text-slate-600 dark:text-slate-300">
                <p>
                  • <strong>Baseline Median:</strong> {benchmarkData.benchmark.baselineMedian}ms
                  (MAD: {benchmarkData.benchmark.baselineMad}ms)
                </p>
                <p>
                  • <strong>Transient Spikes Rejected:</strong> Single-sample spikes (e.g. 850ms)
                  filtered out by sustained period filter.
                </p>
                <p>
                  • <strong>Sustained Regressions Detected:</strong> Sustained latency regressions
                  (e.g. 120ms to 950ms, +691%) reliably detected.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 text-center text-slate-500">Running precision evaluation...</div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default AnomaliesPage;
