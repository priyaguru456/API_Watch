import React, { useState } from 'react';
import {
  Globe2,
  ShieldCheck,
  Activity,
  Wifi,
  WifiOff,
  AlertTriangle,
  CheckCircle,
  Server,
} from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';

/**
 * Map-style Region Health View.
 * Displays global probe regions with geographical layout, active probes,
 * availability percentages, latencies, and quorum degradation rules.
 */
export function RegionHealthMap({ regions = [], summary = null }) {
  const [selectedRegion, setSelectedRegion] = useState(null);

  const regionList =
    regions.length > 0
      ? regions
      : [
          {
            code: 'us-east-1',
            name: 'US East (N. Virginia)',
            latitude: 38.13,
            longitude: -78.45,
            country: 'US',
            status: 'HEALTHY',
            availability: 99.98,
            avgLatencyMs: 42.1,
            p95Ms: 78,
            activeProbes: 3,
            totalProbes: 3,
          },
          {
            code: 'us-west-2',
            name: 'US West (Oregon)',
            latitude: 45.84,
            longitude: -119.7,
            country: 'US',
            status: 'HEALTHY',
            availability: 99.95,
            avgLatencyMs: 68.4,
            p95Ms: 110,
            activeProbes: 2,
            totalProbes: 2,
          },
          {
            code: 'eu-west-1',
            name: 'Europe (Ireland)',
            latitude: 53.33,
            longitude: -6.25,
            country: 'IE',
            status: 'HEALTHY',
            availability: 99.92,
            avgLatencyMs: 88.0,
            p95Ms: 135,
            activeProbes: 2,
            totalProbes: 2,
          },
          {
            code: 'eu-central-1',
            name: 'Europe (Frankfurt)',
            latitude: 50.11,
            longitude: 8.68,
            country: 'DE',
            status: 'HEALTHY',
            availability: 99.89,
            avgLatencyMs: 94.2,
            p95Ms: 142,
            activeProbes: 2,
            totalProbes: 2,
          },
          {
            code: 'ap-southeast-1',
            name: 'Asia Pacific (Singapore)',
            latitude: 1.35,
            longitude: 103.82,
            country: 'SG',
            status: 'HEALTHY',
            availability: 99.85,
            avgLatencyMs: 175.5,
            p95Ms: 220,
            activeProbes: 2,
            totalProbes: 2,
          },
          {
            code: 'ap-northeast-1',
            name: 'Asia Pacific (Tokyo)',
            latitude: 35.68,
            longitude: 139.77,
            country: 'JP',
            status: 'HEALTHY',
            availability: 99.88,
            avgLatencyMs: 162.0,
            p95Ms: 205,
            activeProbes: 2,
            totalProbes: 2,
          },
          {
            code: 'sa-east-1',
            name: 'South America (São Paulo)',
            latitude: -23.55,
            longitude: -46.63,
            country: 'BR',
            status: 'HEALTHY',
            availability: 99.7,
            avgLatencyMs: 145.8,
            p95Ms: 195,
            activeProbes: 1,
            totalProbes: 1,
          },
        ];

  const activeRegion = selectedRegion
    ? regionList.find((r) => r.code === selectedRegion)
    : regionList[0];

  return (
    <div className="p-6 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
      {/* Header & Quorum Rule Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Globe2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Global Probe Region Health Map
            </h3>
            <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400">
              Quorum Enforced
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Real-time status across multi-region probe workers. Outages in a single region degrade
            health without falsely declaring global DOWN.
          </p>
        </div>

        <div className="flex items-center space-x-3 text-xs">
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-slate-600 dark:text-slate-300">Healthy</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span className="text-slate-600 dark:text-slate-300">Degraded</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            <span className="text-slate-600 dark:text-slate-300">Down</span>
          </div>
        </div>
      </div>

      {/* Map Projection Layout */}
      <div className="relative w-full h-72 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 rounded-xl border border-slate-800 overflow-hidden p-4">
        {/* Decorative Grid Lines */}
        <div className="absolute inset-0 opacity-15 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]" />

        {/* Global Coordinates Plot (Normalized onto 100% W x 100% H) */}
        <div className="relative w-full h-full">
          {regionList.map((reg) => {
            // Map longitude (-180..180) to X (5%..95%)
            const leftPct = Math.min(92, Math.max(8, ((reg.longitude + 180) / 360) * 100));
            // Map latitude (90..-90) to Y (10%..90%)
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
                onClick={() => setSelectedRegion(reg.code)}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 group focus:outline-none transition-transform ${
                  isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                }`}
                title={`${reg.name} (${reg.code}) - ${reg.status}`}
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
                <span className="absolute top-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-900/90 text-slate-200 border border-slate-700 pointer-events-none group-hover:block hidden shadow-md">
                  {reg.code} ({reg.avgLatencyMs}ms)
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Region Quick Overlay */}
        {activeRegion && (
          <div className="absolute bottom-3 left-3 bg-slate-900/90 backdrop-blur-sm border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 shadow-xl flex items-center space-x-3">
            <span
              className={`w-2 h-2 rounded-full ${
                activeRegion.status === 'DOWN'
                  ? 'bg-red-500'
                  : activeRegion.status === 'DEGRADED'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
            />
            <div>
              <span className="font-bold text-white">{activeRegion.name}</span>
              <span className="text-slate-400 ml-1.5 font-mono">({activeRegion.code})</span>
            </div>
            <div className="text-slate-400 border-l border-slate-800 pl-3 flex space-x-3">
              <span>
                SLA: <strong className="text-emerald-400">{activeRegion.availability}%</strong>
              </span>
              <span>
                Latency: <strong className="text-indigo-400">{activeRegion.avgLatencyMs}ms</strong>
              </span>
              <span>
                Probes:{' '}
                <strong className="text-white">{activeRegion.activeProbes || 1} online</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Regional Nodes Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {regionList.map((r) => {
          const isSelected = selectedRegion === r.code;
          return (
            <div
              key={r.code}
              onClick={() => setSelectedRegion(r.code)}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-500 ring-2 ring-indigo-500/20'
                  : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  {r.code}
                </span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${
                    r.status === 'DOWN'
                      ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-400'
                      : r.status === 'DEGRADED'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mb-2">{r.name}</p>
              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                <span className="text-slate-500">
                  Latency: <strong>{r.avgLatencyMs}ms</strong>
                </span>
                <span className="text-slate-500">
                  SLA:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {r.availability}%
                  </strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
export default RegionHealthMap;
