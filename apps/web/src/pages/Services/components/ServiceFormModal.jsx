import { useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Play, Plus, Trash2, X } from 'lucide-react';
import { createServiceSchema, updateServiceSchema } from '@apiwatch/shared/schemas';
import { Button } from '../../../components/ui/Button.jsx';
import { FormError } from '../../../components/ui/FormError.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { servicesApi } from '../../../services/services.api.js';

export function ServiceFormModal({ isOpen, onClose, onSuccess, initialData = null }) {
  const [name, setName] = useState(initialData?.name || '');
  const [url, setUrl] = useState(initialData?.url || 'https://');
  const [method, setMethod] = useState(initialData?.method || 'GET');
  const [environment, setEnvironment] = useState(initialData?.environment || 'prod');
  const [criticality, setCriticality] = useState(initialData?.criticality || 'HIGH');
  const [interval, setInterval] = useState(initialData?.interval || 60);
  const [timeout, setTimeoutVal] = useState(initialData?.timeout || 10);
  const [failureThreshold, setFailureThreshold] = useState(initialData?.failureThreshold || 3);
  const [successThreshold, setSuccessThreshold] = useState(initialData?.successThreshold || 2);
  const [authType, setAuthType] = useState(initialData?.authType || 'none');
  const [credentials, setCredentials] = useState('');
  const [assertions, setAssertions] = useState(
    initialData?.assertions || [
      { type: 'statusCode', operator: 'equals', expected: 200 },
      { type: 'responseTime', operator: 'lessThan', expected: 1000 },
    ]
  );

  // Test Request live probe state
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [formError, setFormError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleTestRequest = async () => {
    setIsTesting(true);
    setTestResult(null);
    setFormError(null);

    try {
      const res = await servicesApi.testRequest({
        url,
        method,
        timeout: Number(timeout),
        authType,
        credentials: credentials || undefined,
        assertions,
      });

      if (res.testResult) {
        setTestResult(res.testResult);
      }
    } catch (err) {
      setTestResult({
        isSuccess: false,
        statusCode: 0,
        errorMessage: err.message || 'Request failed',
        errorType: 'PROBE_ERROR',
        assertionResults: [],
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const rawPayload = {
      name: name.trim(),
      url: url.trim(),
      method,
      environment,
      criticality,
      interval: Number(interval),
      timeout: Number(timeout),
      failureThreshold: Number(failureThreshold),
      successThreshold: Number(successThreshold),
      authType,
      credentials: credentials ? credentials.trim() : undefined,
      assertions,
    };

    const schema = initialData?.id ? updateServiceSchema : createServiceSchema;
    const parsed = schema.safeParse(rawPayload);
    if (!parsed.success) {
      const nextFields = {};
      for (const issue of parsed.error.errors) {
        const key = issue.path[0];
        if (key && !nextFields[key]) nextFields[key] = issue.message;
      }
      setFieldErrors(nextFields);
      setFormError({
        message: parsed.error.errors[0]?.message || 'Please fix the highlighted fields.',
        details: parsed.error.errors.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        })),
      });
      return;
    }

    setIsSaving(true);
    try {
      if (initialData?.id) {
        await servicesApi.update(initialData.id, parsed.data);
      } else {
        await servicesApi.create(parsed.data);
      }

      onSuccess();
    } catch (err) {
      if (Array.isArray(err?.details)) {
        const nextFields = {};
        for (const d of err.details) {
          if (d.field && !nextFields[d.field]) nextFields[d.field] = d.message;
        }
        setFieldErrors(nextFields);
      }
      setFormError(err);
    } finally {
      setIsSaving(false);
    }
  };

  const addAssertion = (type) => {
    if (type === 'statusCode') {
      setAssertions((prev) => [...prev, { type: 'statusCode', operator: 'equals', expected: 200 }]);
    } else if (type === 'responseTime') {
      setAssertions((prev) => [
        ...prev,
        { type: 'responseTime', operator: 'lessThan', expected: 500 },
      ]);
    } else if (type === 'body') {
      setAssertions((prev) => [...prev, { type: 'body', operator: 'contains', expected: 'ok' }]);
    }
  };

  const removeAssertion = (index) => {
    setAssertions((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-stone-900 rounded-2xl shadow-2xl w-full max-w-2xl border border-stone-200 dark:border-stone-800 flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Activity className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              {initialData ? 'Edit Monitored Service' : 'Configure New Service'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-4" noValidate>
          <FormError error={formError} />

          {/* Service Name & Environment */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Input
                id="service-name"
                label="Service Name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Payments Gateway API"
                error={fieldErrors.name}
                disabled={isSaving}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                Environment
              </label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100"
              >
                <option value="prod">Production</option>
                <option value="staging">Staging</option>
                <option value="dev">Development</option>
                <option value="test">Test</option>
              </select>
            </div>
          </div>

          {/* URL & Method */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 font-mono font-bold text-stone-900 dark:text-stone-100"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
                <option value="HEAD">HEAD</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <Input
                id="service-url"
                label="Endpoint URL"
                required
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.example.com/health"
                error={fieldErrors.url}
                disabled={isSaving}
              />
              <p className="text-[10px] text-stone-400 mt-1">
                Public HTTP/HTTPS addresses only (private/internal networks are blocked).
              </p>
            </div>
          </div>

          {/* Interval, Timeout & Criticality */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                Check Interval
              </label>
              <select
                value={interval}
                onChange={(e) => setInterval(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100"
              >
                <option value={10}>Every 10 seconds</option>
                <option value={30}>Every 30 seconds</option>
                <option value={60}>Every 1 minute</option>
                <option value={300}>Every 5 minutes</option>
              </select>
            </div>
            <div>
              <Input
                label="Timeout (seconds)"
                type="number"
                min={1}
                max={60}
                value={timeout}
                onChange={(e) => setTimeoutVal(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                Criticality
              </label>
              <select
                value={criticality}
                onChange={(e) => setCriticality(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100"
              >
                <option value="CRITICAL">Critical (Sev 1)</option>
                <option value="HIGH">High (Sev 2)</option>
                <option value="MEDIUM">Medium (Sev 3)</option>
                <option value="LOW">Low (Sev 4)</option>
              </select>
            </div>
          </div>

          {/* Hysteresis Thresholds */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800">
            <div>
              <Input
                label="Failure Threshold (Open Incident)"
                type="number"
                min={1}
                max={10}
                value={failureThreshold}
                onChange={(e) => setFailureThreshold(e.target.value)}
              />
              <p className="text-[10px] text-stone-400 mt-1">
                Consecutive failures required before alerting
              </p>
            </div>
            <div>
              <Input
                label="Recovery Threshold (Resolve Incident)"
                type="number"
                min={1}
                max={10}
                value={successThreshold}
                onChange={(e) => setSuccessThreshold(e.target.value)}
              />
              <p className="text-[10px] text-stone-400 mt-1">
                Consecutive successes required to mark recovered
              </p>
            </div>
          </div>

          {/* Authentication */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                Authentication
              </label>
              <select
                value={authType}
                onChange={(e) => setAuthType(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100"
              >
                <option value="none">None</option>
                <option value="bearer">Bearer Token</option>
                <option value="apiKey">API Key Header</option>
                <option value="basic">Basic Auth</option>
              </select>
            </div>
            {authType !== 'none' && (
              <div>
                <Input
                  label="API secret or token"
                  type="password"
                  value={credentials}
                  onChange={(e) => setCredentials(e.target.value)}
                  placeholder="Enter secret token..."
                />
                <p className="text-[10px] text-stone-400 mt-1">Stored encrypted in your vault.</p>
              </div>
            )}
          </div>

          {/* Assertions Builder */}
          <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Assertion Rules ({assertions.length})
              </span>
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => addAssertion('statusCode')}
                  className="px-2 py-1 text-[11px] bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded font-medium text-stone-700 dark:text-stone-300"
                >
                  + Status Code
                </button>
                <button
                  type="button"
                  onClick={() => addAssertion('responseTime')}
                  className="px-2 py-1 text-[11px] bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded font-medium text-stone-700 dark:text-stone-300"
                >
                  + Max Latency
                </button>
                <button
                  type="button"
                  onClick={() => addAssertion('body')}
                  className="px-2 py-1 text-[11px] bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded font-medium text-stone-700 dark:text-stone-300"
                >
                  + Body Text
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {assertions.map((rule, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 text-xs"
                >
                  <div className="flex items-center space-x-2">
                    <Badge variant="default">
                      {{
                        statusCode: 'Status code',
                        responseTime: 'Response time',
                        body: 'Response body',
                        header: 'Header',
                      }[rule.type] || rule.type}
                    </Badge>
                    <span className="text-stone-500">
                      {{
                        equals: 'equals',
                        lessThan: 'under',
                        greaterThan: 'over',
                        contains: 'contains',
                      }[rule.operator] ||
                        rule.operator ||
                        'equals'}
                    </span>
                    <span className="font-mono font-semibold">
                      {typeof rule.expected === 'object' ? '—' : String(rule.expected ?? '—')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAssertion(idx)}
                    className="text-stone-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* LIVE TEST-REQUEST PROBE RESULT BANNER */}
          {testResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-2 animate-fadeIn ${
                testResult.isSuccess
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-red-50/80 dark:bg-red-950/30 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span className="flex items-center">
                  {testResult.isSuccess ? (
                    <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 mr-1.5 text-red-600 dark:text-red-400" />
                  )}
                  {testResult.isSuccess ? 'Live Probe Passed' : 'Live Probe Failed'}
                </span>
                <span className="font-mono">
                  {testResult.statusCode ? `HTTP ${testResult.statusCode}` : 'Connection error'} •{' '}
                  {testResult.responseTimeMs} ms
                </span>
              </div>

              {testResult.errorMessage && (
                <p className="text-[11px] text-red-600 dark:text-red-300 font-mono">
                  {testResult.errorMessage}
                </p>
              )}

              {/* Assertion Results Breakdown */}
              {testResult.assertionResults && testResult.assertionResults.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-emerald-200 dark:border-emerald-900">
                  {testResult.assertionResults.map((ar, i) => (
                    <div key={i} className="flex items-center justify-between text-[11px]">
                      <span>
                        Rule {i + 1} (
                        {{
                          statusCode: 'Status code',
                          responseTime: 'Response time',
                          body: 'Response body',
                          header: 'Header',
                        }[ar.type] || ar.type}
                        ): expected{' '}
                        {typeof ar.expected === 'object' ? '—' : String(ar.expected ?? '—')}
                      </span>
                      <span
                        className={
                          ar.passed ? 'text-emerald-600 font-bold' : 'text-red-600 font-bold'
                        }
                      >
                        {ar.passed
                          ? 'Passed'
                          : `Failed (got ${typeof ar.actual === 'object' ? '—' : String(ar.actual ?? '—')})`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Footer Toolbar */}
          <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isTesting || !url}
              onClick={handleTestRequest}
              className="border-orange-300 text-orange-700 dark:border-orange-800 dark:text-orange-300"
            >
              <Play className={`w-3.5 h-3.5 mr-1.5 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Probing Target...' : 'Test Request'}
            </Button>

            <div className="flex items-center space-x-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSaving || !name || !url}
              >
                {isSaving ? 'Saving...' : initialData ? 'Update Service' : 'Create Service'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ServiceFormModal;
