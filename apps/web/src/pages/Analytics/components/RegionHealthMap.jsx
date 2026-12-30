import React, { useState } from 'react';
import { Globe2 } from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import {
  formatLatency,
  formatPercentage,
  formatRegion,
  formatStatus,
} from '../../../utils/formatters.js';

/**
 * Map-style Region Health View.
 * Displays global monitoring regions with geographical layout, active checks,
 * uptime percentages, and response times.
 */
export function RegionHealthMap({ regions = [] }) {
  const [selectedRegion, setSelectedRegion] = useState(null);

  const regionList = Array.isArray(regions) ? regions : [];
  const activeRegion = selectedRegion
    ? regionList.find((r) => r.code === selectedRegion)
    : regionList[0];

  return (
    <div className="p-6 bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Globe2 className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Global Monitoring Regions
            </h3>
            <span
              title="Outages require confirmation from multiple regions before declaring a full service outage."
              className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400"
            >
              Multi-region verified
            </span>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Health across monitoring locations. Issues in a single location mark services as
            degraded instead of triggering a false global outage.
          </p>
        </div>

        <div className="flex items-center space-x-3 text-xs">
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-stone-600 dark:text-stone-300">Healthy</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span className="text-stone-600 dark:text-stone-300">Degraded</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            <span className="text-stone-600 dark:text-stone-300">Down</span>
          </div>
        </div>
      </div>

      {regionList.length === 0 ? (
        <EmptyState
          icon={Globe2}
          title="No regional health data yet"
          description="Regional availability and response times will appear here once checks run across your monitoring regions."
        />
      ) : (
        <>
          <div className="relative w-full h-72 bg-gradient-to-br from-stone-950 via-stone-900 to-orange-950 rounded-xl border border-stone-800 overflow-hidden p-4">
            <div className="absolute inset-0 opacity-15 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]" />

            <div className="relative w-full h-full">
              {regionList.map((reg) => {
                const displayName = reg.name || formatRegion(reg.code);
                const leftPct = Math.min(92, Math.max(8, ((reg.longitude + 180) / 360) * 100));
                const topPct = Math.min(88, Math.max(12, ((90 - reg.latitude) / 180) * 100));

                const isSelected = selectedRegion === reg.code;
                const isDown = reg.status === 'DOWN';
                const isDegraded = reg.status === 'DEGRADED';

                const dotColor = isDown
                  ? 'bg-red-500 text-red-300 ring-red-400/50'
                  : isDegraded
                    ? 'bg-amber-500 text-amber-300 ring-amber-400/50'
                    : 'bg-emerald-500 text-emerald-300 ring-emerald-400/50';

                return (
                  <button
                    key={reg.code}
                    type="button"
                    onClick={() => setSelectedRegion(reg.code)}
                    style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 group focus:outline-none transition-transform ${
                      isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                    }`}
                    title={`${displayName} — ${formatStatus(reg.status)}`}
                  >
                    <div className="relative flex items-center justify-center">
                      <span
                        className={`absolute w-6 h-6 rounded-full animate-ping opacity-75 ${
                          isDown ? 'bg-red-400' : isDegraded ? 'bg-amber-400' : 'bg-emerald-400'
                        }`}
                      />
                      <div
                        className={`w-3.5 h-3.5 rounded-full ring-4 ${dotColor} shadow-lg transition-all`}
                      />
                    </div>
                    <span className="absolute top-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded text-[10px] bg-stone-900/90 text-stone-200 border border-stone-700 pointer-events-none group-hover:block hidden shadow-md">
                      {displayName} ({formatLatency(reg.avgLatencyMs)})
                    </span>
                  </button>
                );
              })}
            </div>

            {activeRegion && (
              <div className="absolute bottom-3 left-3 bg-stone-900/90 backdrop-blur-sm border border-stone-800 rounded-lg p-2.5 text-xs text-stone-200 shadow-xl flex flex-wrap items-center gap-3">
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeRegion.status === 'DOWN'
                      ? 'bg-red-500'
                      : activeRegion.status === 'DEGRADED'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                />
                <span className="font-bold text-white">
                  {activeRegion.name || formatRegion(activeRegion.code)}
                </span>
                <div className="text-stone-400 border-l border-stone-800 pl-3 flex gap-3">
                  <span>
                    Uptime:{' '}
                    <strong className="text-emerald-400">
                      {formatPercentage(activeRegion.availability)}
                    </strong>
                  </span>
                  <span>
                    Response:{' '}
                    <strong className="text-orange-400">
                      {formatLatency(activeRegion.avgLatencyMs)}
                    </strong>
                  </span>
                  <span>
                    Online:{' '}
                    <strong className="text-white">{activeRegion.activeProbes ?? '—'}</strong>
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {regionList.map((r) => {
              const isSelected = selectedRegion === r.code;
              const displayName = r.name || formatRegion(r.code);
              return (
                <div
                  key={r.code}
                  onClick={() => setSelectedRegion(r.code)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-orange-50/50 dark:bg-orange-950/20 border-orange-500 ring-2 ring-orange-500/20'
                      : 'bg-stone-50 dark:bg-stone-800/40 border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                      {displayName}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-full shrink-0 ${
                        r.status === 'DOWN'
                          ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-400'
                          : r.status === 'DEGRADED'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400'
                      }`}
                    >
                      {formatStatus(r.status)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-stone-200/60 dark:border-stone-700/60">
                    <span className="text-stone-500">
                      Response: <strong>{formatLatency(r.avgLatencyMs)}</strong>
                    </span>
                    <span className="text-stone-500">
                      Uptime:{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {formatPercentage(r.availability)}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default RegionHealthMap;
