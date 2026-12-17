import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, XCircle, Shield, RefreshCw } from 'lucide-react';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { deployGateApi } from '../../services/deploy-gate.api.js';

export function SafeToDeployWidget({ services = [] }) {
  const [summary, setSummary] = useState(null);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [environment, setEnvironment] = useState('prod');
  const [checking, setChecking] = useState(false);
  const [quickVerdict, setQuickVerdict] = useState(null);

  const loadSummary = useCallback(async () => {
    try {
      const res = await deployGateApi.getSummary();
      setSummary(res.data?.data || null);
    } catch {
      // Ignore if dashboard loads before auth/org ready
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (!selectedServiceId && services.length > 0) {
      setSelectedServiceId(services[0].id);
    }
  }, [selectedServiceId, services]);

  const handleQuickCheck = async () => {
    if (!selectedServiceId) return;
    setChecking(true);
    try {
      const res = await deployGateApi.evaluate({
        service: selectedServiceId,
        environment,
      });
      setQuickVerdict(res.data?.data || null);
      await loadSummary();
    } catch {
      // Ignore transient error
    } finally {
      setChecking(false);
    }
  };

  const counts = summary?.counts || {
    allow: 0,
    warn: 0,
    block: 0,
    activeOverrides: 0,
  };

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-violet-500" />
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Safe to deploy?
            </h2>
            <p className="text-xs text-slate-500">
              Live deploy gate readiness across your services.
            </p>
          </div>
          <div className="flex items-center gap-1.5 ml-2">
            <Badge variant="success">{counts.allow} Allow</Badge>
            <Badge variant="warning">{counts.warn} Warn</Badge>
            <Badge variant="danger">{counts.block} Block</Badge>
            {counts.activeOverrides > 0 && (
              <Badge variant="info">{counts.activeOverrides} Override(s)</Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Select service for deploy gate check"
            value={selectedServiceId}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {services.length === 0 ? (
              <option value="">No services</option>
            ) : (
              services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))
            )}
          </select>
          <select
            aria-label="Select environment for deploy gate check"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            <option value="prod">prod</option>
            <option value="staging">staging</option>
            <option value="dev">dev</option>
          </select>
          <Button
            size="sm"
            onClick={handleQuickCheck}
            disabled={!selectedServiceId}
            isLoading={checking}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            Check Gate
          </Button>
        </div>
      </div>

      {quickVerdict && (
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {quickVerdict.decision === 'ALLOW' && (
              <Badge variant="success" className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> ALLOW
              </Badge>
            )}
            {quickVerdict.decision === 'WARN' && (
              <Badge variant="warning" className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> WARN
              </Badge>
            )}
            {quickVerdict.decision === 'BLOCK' && (
              <Badge variant="danger" className="inline-flex items-center gap-1">
                <XCircle className="w-3 h-3" /> BLOCK
              </Badge>
            )}
            <span className="font-semibold">
              {quickVerdict.service?.name} ({quickVerdict.environment})
            </span>
            {quickVerdict.reasons?.length > 0 ? (
              <span className="text-slate-500">
                — {quickVerdict.reasons.map((r) => r.code).join(', ')}
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400">— All checks passed</span>
            )}
          </div>
          <Link
            to={`/services/${quickVerdict.service?.id}`}
            className="text-violet-600 dark:text-violet-400 font-semibold hover:underline"
          >
            View Gate & Policy →
          </Link>
        </div>
      )}
    </div>
  );
}

export default SafeToDeployWidget;
