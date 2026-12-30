import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Layers,
  Play,
  Plus,
  Save,
  Trash2,
  XCircle,
  Variable,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import { workflowsApi } from '../../services/workflows.api.js';
import { useToast } from '../../context/ToastContext.jsx';

export function WorkflowBuilderPage() {
  const navigate = useNavigate();
  const { workflowId } = useParams();
  const toast = useToast();

  const [name, setName] = useState('New Checkout Flow');
  const [description, setDescription] = useState('E-commerce end-to-end checkout workflow');
  const [interval, setInterval] = useState(300);
  const [regions, setRegions] = useState(['us-east-1']);
  const [workflowVariables, setWorkflowVariables] = useState(
    '{\n  "baseUrl": "https://api.example.com",\n  "userId": "user-123"\n}'
  );

  // Steps state
  const [steps, setSteps] = useState([
    {
      id: 'step-1',
      name: '1. User Login & Token',
      method: 'POST',
      url: '{{baseUrl}}/auth/login',
      headers: [{ key: 'Content-Type', value: 'application/json' }],
      body: '{\n  "username": "testuser",\n  "password": "secretpassword"\n}',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [{ variableName: 'authToken', source: 'body', path: 'token' }],
      conditional: null,
      retries: 1,
      timeoutMs: 5000,
      expanded: true,
    },
    {
      id: 'step-2',
      name: '2. Get Product Catalog',
      method: 'GET',
      url: '{{baseUrl}}/products',
      headers: [{ key: 'Authorization', value: 'Bearer {{authToken}}' }],
      body: '',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [{ variableName: 'productId', source: 'body', path: 'products[0].id' }],
      conditional: null,
      retries: 0,
      timeoutMs: 5000,
      expanded: false,
    },
    {
      id: 'step-3',
      name: '3. Create Cart',
      method: 'POST',
      url: '{{baseUrl}}/cart',
      headers: [{ key: 'Authorization', value: 'Bearer {{authToken}}' }],
      body: '{\n  "userId": "{{userId}}"\n}',
      assertions: [{ type: 'status_code', expected: 201 }],
      extractVariables: [{ variableName: 'cartId', source: 'body', path: 'cart.id' }],
      conditional: null,
      retries: 0,
      timeoutMs: 5000,
      expanded: false,
    },
    {
      id: 'step-4',
      name: '4. Add Item to Cart',
      method: 'POST',
      url: '{{baseUrl}}/cart/{{cartId}}/items',
      headers: [{ key: 'Authorization', value: 'Bearer {{authToken}}' }],
      body: '{\n  "productId": "{{productId}}",\n  "quantity": 1\n}',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [],
      conditional: null,
      retries: 0,
      timeoutMs: 5000,
      expanded: false,
    },
    {
      id: 'step-5',
      name: '5. Process Payment',
      method: 'POST',
      url: '{{baseUrl}}/checkout/payment',
      headers: [{ key: 'Authorization', value: 'Bearer {{authToken}}' }],
      body: '{\n  "cartId": "{{cartId}}",\n  "amount": 99.99\n}',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [{ variableName: 'paymentId', source: 'body', path: 'payment.id' }],
      conditional: null,
      retries: 1,
      timeoutMs: 5000,
      expanded: false,
    },
    {
      id: 'step-6',
      name: '6. Confirm Order',
      method: 'POST',
      url: '{{baseUrl}}/orders/confirm',
      headers: [{ key: 'Authorization', value: 'Bearer {{authToken}}' }],
      body: '{\n  "cartId": "{{cartId}}",\n  "paymentId": "{{paymentId}}"\n}',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [],
      conditional: null,
      retries: 0,
      timeoutMs: 5000,
      expanded: false,
    },
  ]);

  // Live Test Run Execution State
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // Step Management
  const addStep = () => {
    const newIdx = steps.length + 1;
    const newStep = {
      id: `step-${Date.now()}`,
      name: `Step ${newIdx}`,
      method: 'GET',
      url: '{{baseUrl}}/endpoint',
      headers: [],
      body: '',
      assertions: [{ type: 'status_code', expected: 200 }],
      extractVariables: [],
      conditional: null,
      retries: 0,
      timeoutMs: 5000,
      expanded: true,
    };
    setSteps([...steps, newStep]);
  };

  const removeStep = (idx) => {
    if (steps.length <= 1) return;
    setSteps(steps.filter((_, i) => i !== idx));
  };

  const moveStep = (idx, direction) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= steps.length) return;
    const copy = [...steps];
    const temp = copy[idx];
    copy[idx] = copy[targetIdx];
    copy[targetIdx] = temp;
    setSteps(copy);
  };

  const updateStep = (idx, patch) => {
    setSteps(steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const toggleExpand = (idx) => {
    setSteps(steps.map((s, i) => (i === idx ? { ...s, expanded: !s.expanded } : s)));
  };

  // Test Run Workflow
  const handleTestRun = async () => {
    setIsTesting(true);
    setTestResult(null);

    let parsedVars = {};
    try {
      parsedVars = JSON.parse(workflowVariables || '{}');
    } catch {
      toast.error('Invalid initial variables JSON format');
      setIsTesting(false);
      return;
    }

    try {
      const payload = {
        steps: steps.map((s) => ({
          name: s.name,
          method: s.method,
          url: s.url,
          headers: s.headers,
          body: s.body,
          assertions: s.assertions,
          extractVariables: s.extractVariables,
          conditional: s.conditional,
          retries: s.retries,
          timeoutMs: s.timeoutMs,
        })),
        variables: parsedVars,
      };

      const result = await workflowsApi.testRunWorkflow(payload);
      setTestResult(result);
    } catch (err) {
      setTestResult({
        success: false,
        errorMessage: err.message,
      });
    } finally {
      setIsTesting(false);
    }
  };

  // Save Workflow
  const handleSave = async () => {
    setIsSaving(true);
    let parsedVars = {};
    try {
      parsedVars = JSON.parse(workflowVariables || '{}');
    } catch {
      toast.error('Invalid initial variables JSON format');
      setIsSaving(false);
      return;
    }

    try {
      const payload = {
        name,
        description,
        interval: parseInt(interval, 10),
        regions,
        variables: parsedVars,
        steps: steps.map((s) => ({
          name: s.name,
          method: s.method,
          url: s.url,
          headers: s.headers,
          body: s.body,
          assertions: s.assertions,
          extractVariables: s.extractVariables,
          conditional: s.conditional,
          retries: s.retries,
          timeoutMs: s.timeoutMs,
        })),
      };

      if (workflowId) {
        await workflowsApi.updateWorkflow(workflowId, payload);
        toast.success('Workflow updated');
      } else {
        await workflowsApi.createWorkflow(payload);
        toast.success('Workflow created');
      }
      navigate('/workflows');
    } catch (err) {
      toast.error(`Save failed: ${err.message}`, { requestId: err?.requestId });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-stone-800">
        <div>
          <div className="flex items-center space-x-2">
            <Layers className="h-6 w-6 text-orange-600" />
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
              Visual Workflow Builder
            </h1>
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Build, test, and schedule multi-step HTTP workflows with per-step variable extraction &
            assertions.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleTestRun}
            disabled={isTesting}
            className="flex items-center space-x-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs rounded-xl shadow-xs transition"
          >
            <Play className={`h-4 w-4 ${isTesting ? 'animate-spin' : ''}`} />
            <span>{isTesting ? 'Running...' : 'Test Run Flow'}</span>
          </button>

          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center space-x-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white font-medium text-xs rounded-xl shadow-xs transition"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Saving...' : 'Save Workflow'}</span>
          </button>
        </div>
      </div>

      {/* Workflow Metadata & Variables Pane */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 p-5 rounded-2xl shadow-xs">
        <div className="space-y-3">
          <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
            Workflow Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
          />

          <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
            Description
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
          />
        </div>

        <div className="space-y-3">
          <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
            Interval (Seconds)
          </label>
          <input
            type="number"
            value={interval}
            onChange={(e) => setInterval(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
          />

          <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
            Execution Regions
          </label>
          <div className="flex gap-2">
            {['us-east-1', 'eu-west-1', 'ap-southeast-1'].map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() =>
                  setRegions(
                    regions.includes(reg) ? regions.filter((r) => r !== reg) : [...regions, reg]
                  )
                }
                className={`px-2.5 py-1 text-[11px] rounded-lg border font-medium transition ${
                  regions.includes(reg)
                    ? 'bg-orange-50 border-orange-500 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400'
                    : 'bg-stone-50 border-stone-200 text-stone-600 dark:bg-stone-950 dark:border-stone-800'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              Initial Variables
            </label>
            <span className="text-[10px] text-stone-400">JSON</span>
          </div>
          <textarea
            rows={4}
            value={workflowVariables}
            onChange={(e) => setWorkflowVariables(e.target.value)}
            className="w-full font-mono text-[11px] p-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 text-stone-800 dark:text-stone-200"
          />
        </div>
      </div>

      {/* Test Results Banner */}
      {testResult && (
        <div
          className={`p-4 rounded-xl border ${
            testResult.success
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              {testResult.success ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-rose-600" />
              )}
              <span className="font-semibold text-sm">
                {testResult.success
                  ? 'All steps completed successfully!'
                  : `Failed at Step ${testResult.failingStep}: "${testResult.failingStepName}"`}
              </span>
            </div>
            {testResult.run?.totalDurationMs && (
              <span className="text-xs font-mono opacity-80">
                Duration: {testResult.run.totalDurationMs} ms
              </span>
            )}
          </div>
          {testResult.errorMessage && (
            <div className="mt-2 text-xs font-mono bg-white/60 dark:bg-black/30 p-2 rounded-lg">
              {testResult.errorMessage}
            </div>
          )}
        </div>
      )}

      {/* Vertical Step Flow Pipeline */}
      <div className="space-y-4 relative">
        <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          Step Pipeline ({steps.length} Steps)
        </h2>

        {steps.map((step, idx) => {
          const stepResultInfo = testResult?.stepResults?.find((r) => r.stepIndex === idx + 1);

          return (
            <div key={step.id} className="relative flex flex-col items-stretch">
              {/* Vertical connector line */}
              {idx > 0 && (
                <div className="w-0.5 h-6 bg-stone-300 dark:bg-stone-700 self-center -my-1 z-0" />
              )}

              {/* Step Card */}
              <div
                className={`z-10 rounded-2xl border transition-all ${
                  stepResultInfo?.isSuccess === false
                    ? 'border-rose-400 dark:border-rose-700 bg-rose-50/20'
                    : stepResultInfo?.isSuccess === true
                      ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-stone-900'
                      : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900'
                } shadow-xs p-4`}
              >
                {/* Step Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3 flex-1">
                    <span className="flex items-center justify-center w-7 h-7 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-400 font-bold text-xs">
                      {idx + 1}
                    </span>

                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-md ${
                        step.method === 'GET'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                          : step.method === 'POST'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : step.method === 'PUT'
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {step.method}
                    </span>

                    <input
                      type="text"
                      value={step.name}
                      onChange={(e) => updateStep(idx, { name: e.target.value })}
                      className="font-medium text-xs text-stone-800 dark:text-stone-200 bg-transparent border-b border-transparent hover:border-stone-300 focus:border-orange-500 outline-hidden px-1"
                    />

                    <span className="font-mono text-xs text-stone-500 dark:text-stone-400 truncate max-w-md">
                      {step.url}
                    </span>
                  </div>

                  {/* Actions & Result Indicators */}
                  <div className="flex items-center space-x-2">
                    {stepResultInfo && (
                      <span
                        className={`flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          stepResultInfo.isSuccess
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {stepResultInfo.isSuccess ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{stepResultInfo.durationMs}ms</span>
                      </span>
                    )}

                    <button
                      onClick={() => moveStep(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 hover:bg-stone-100 dark:hover:bg-stone-800 rounded disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => moveStep(idx, 1)}
                      disabled={idx === steps.length - 1}
                      className="p-1 hover:bg-stone-100 dark:hover:bg-stone-800 rounded disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => removeStep(idx)}
                      className="p-1 hover:bg-rose-100 text-rose-600 rounded"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => toggleExpand(idx)}
                      className="p-1 hover:bg-stone-100 dark:hover:bg-stone-800 rounded"
                    >
                      {step.expanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Step Configuration */}
                {step.expanded && (
                  <div className="mt-4 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                          Method
                        </label>
                        <select
                          value={step.method}
                          onChange={(e) => updateStep(idx, { method: e.target.value })}
                          className="w-full mt-1 px-2 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                        >
                          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-3">
                        <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                          Target URL (Supports {'{{variable}}'})
                        </label>
                        <input
                          type="text"
                          value={step.url}
                          onChange={(e) => updateStep(idx, { url: e.target.value })}
                          className="w-full mt-1 px-2.5 py-1.5 font-mono text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                        />
                      </div>
                    </div>

                    {/* Step Body & Assertions */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                          Request Body (JSON)
                        </label>
                        <textarea
                          rows={4}
                          value={step.body || ''}
                          onChange={(e) => updateStep(idx, { body: e.target.value })}
                          placeholder="Raw JSON body with {{variables}}"
                          className="w-full mt-1 font-mono text-xs p-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-semibold text-stone-600 dark:text-stone-400">
                            Save values from response
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const extractions = step.extractVariables || [];
                              updateStep(idx, {
                                extractVariables: [
                                  ...extractions,
                                  { variableName: 'newVar', source: 'body', path: 'data.id' },
                                ],
                              });
                            }}
                            className="text-[10px] text-orange-600 hover:underline font-semibold"
                          >
                            + Extract Variable
                          </button>
                        </div>

                        {!step.extractVariables || step.extractVariables.length === 0 ? (
                          <div className="text-[11px] text-stone-400 italic p-2 bg-stone-50 dark:bg-stone-950 rounded-lg">
                            No variables extracted from this step.
                          </div>
                        ) : (
                          step.extractVariables.map((ev, evIdx) => (
                            <div key={evIdx} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={ev.variableName}
                                placeholder="variableName"
                                onChange={(e) => {
                                  const copy = [...step.extractVariables];
                                  copy[evIdx].variableName = e.target.value;
                                  updateStep(idx, { extractVariables: copy });
                                }}
                                className="w-1/3 px-2 py-1 text-xs font-mono rounded border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                              />
                              <input
                                type="text"
                                value={ev.path}
                                placeholder="Field path (e.g. token or data.id)"
                                onChange={(e) => {
                                  const copy = [...step.extractVariables];
                                  copy[evIdx].path = e.target.value;
                                  updateStep(idx, { extractVariables: copy });
                                }}
                                className="flex-1 px-2 py-1 text-xs font-mono rounded border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  updateStep(idx, {
                                    extractVariables: step.extractVariables.filter(
                                      (_, i) => i !== evIdx
                                    ),
                                  });
                                }}
                                className="text-rose-500 hover:text-rose-700"
                              >
                                &times;
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Add Step Button */}
        <div className="pt-2 flex justify-center">
          <button
            onClick={addStep}
            className="flex items-center space-x-1.5 px-4 py-2 border border-dashed border-orange-400 hover:border-orange-600 text-orange-600 dark:text-orange-400 hover:bg-orange-50/50 rounded-xl text-xs font-semibold transition"
          >
            <Plus className="h-4 w-4" />
            <span>Add Next Flow Step</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default WorkflowBuilderPage;
