import React, { useState, useEffect } from 'react';
import {
  Code,
  Download,
  FolderPlus,
  History,
  Layers,
  Play,
  Plus,
  Send,
  Trash2,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  Database,
  ArrowUpRight,
  Server,
  Sparkles,
} from 'lucide-react';
import { studioApi } from '../../services/studio.api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input } from '../../components/ui/Input.jsx';
import {
  formatBytes,
  formatEnvironment,
  formatLatency,
  getFriendlyErrorMessage,
} from '../../utils/formatters.js';

const AUTH_TYPE_LABELS = {
  none: 'None',
  bearer: 'Bearer Token',
  basic: 'Basic Auth',
  apiKey: 'API Key',
};

export function StudioPage() {
  const toast = useToast();
  // Collections & Requests Tree State
  const [collections, setCollections] = useState([]);
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [environments, setEnvironments] = useState([]);
  const [selectedEnvId, setSelectedEnvId] = useState('');
  const [historyItems, setHistoryItems] = useState([]);
  const [activeSidebarTab, setActiveSidebarTab] = useState('collections'); // collections | history

  // Current Active Request Builder State
  const [reqName, setReqName] = useState('New Request');
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('https://httpbin.org/get');
  const [activeReqTab, setActiveReqTab] = useState('params'); // params | headers | body | auth | assertions
  const [params, setParams] = useState([{ key: '', value: '', enabled: true }]);
  const [headers, setHeaders] = useState([
    { key: 'Accept', value: 'application/json', enabled: true },
  ]);
  const [bodyType, setBodyType] = useState('json'); // none | json | form | raw
  const [body, setBody] = useState('{\n  "test": true\n}');
  const [auth, setAuth] = useState({
    type: 'none',
    token: '',
    key: '',
    username: '',
    password: '',
  });
  const [assertions, setAssertions] = useState([{ type: 'status_code', expected: 200 }]);

  // Execution & Response State
  const [isSending, setIsSending] = useState(false);
  const [response, setResponse] = useState(null);
  const [requestError, setRequestError] = useState(null);
  const [activeRespTab, setActiveRespTab] = useState('body'); // body | headers | assertions
  const [showNewColModal, setShowNewColModal] = useState(false);
  const [newColName, setNewColName] = useState('My API Collection');

  // Import / Export & Promote Modals
  const [showImportModal, setShowImportModal] = useState(false);
  const [importType, setImportType] = useState('postman'); // postman | openapi
  const [importPayload, setImportPayload] = useState('');
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteName, setPromoteName] = useState('');
  const [promoteInterval, setPromoteInterval] = useState(60);
  const [promoteEnvironment, setPromoteEnvironment] = useState('prod');
  const [promoteCriticality, setPromoteCriticality] = useState('MEDIUM');
  const [promoteSuccessMsg, setPromoteSuccessMsg] = useState(null);

  // Load Collections, Environments, and History
  const loadData = async () => {
    try {
      const [colRes, envRes, histRes] = await Promise.all([
        studioApi.getCollections(),
        studioApi.getEnvironments(),
        studioApi.getHistory(),
      ]);
      setCollections(colRes.collections || []);
      setEnvironments(envRes.environments || []);
      setHistoryItems(histRes.history || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Execute Request (server-side with rate limits and safe network guards)
  const handleSend = async () => {
    setIsSending(true);
    setResponse(null);
    setRequestError(null);

    try {
      const payload = {
        method,
        url,
        params: params.filter((p) => p.key),
        headers: headers.filter((h) => h.key),
        body: bodyType === 'none' ? null : body,
        bodyType,
        auth,
        assertions,
        environmentId: selectedEnvId || undefined,
        requestId: selectedRequestId || undefined,
        saveToHistory: true,
      };

      const res = await studioApi.executeRequest(payload);
      setResponse(res);

      // Refresh history
      const hist = await studioApi.getHistory();
      setHistoryItems(hist.history || []);
    } catch (err) {
      setRequestError(
        getFriendlyErrorMessage(err, "Couldn't reach this URL. Check the address and try again.")
      );
    } finally {
      setIsSending(false);
    }
  };

  // Import Handler (Postman or OpenAPI)
  const handleImport = async () => {
    if (!importPayload.trim()) return;
    let parsed;
    try {
      parsed = JSON.parse(importPayload);
    } catch {
      toast.error('Please paste valid JSON before importing.');
      return;
    }
    try {
      if (importType === 'postman') {
        await studioApi.importPostman(parsed);
      } else {
        await studioApi.importOpenApi(parsed);
      }
      setShowImportModal(false);
      setImportPayload('');
      loadData();
      toast.success('Collection imported successfully.');
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't import this collection."));
    }
  };

  // Export Collection
  const handleExport = async (colId) => {
    try {
      const exported = await studioApi.exportCollection(colId);
      const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${exported.info?.name || 'collection'}.postman_collection.json`;
      a.click();
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't export this collection."));
    }
  };

  // Promote to Monitor (converts saved studio request into active service in two clicks)
  const handlePromoteToMonitor = async () => {
    try {
      const payload = {
        requestId: selectedRequestId || undefined,
        name: promoteName || reqName,
        url,
        method,
        headers: headers.filter((h) => h.key),
        query: params.filter((p) => p.key),
        body: bodyType === 'none' ? null : body,
        auth,
        assertions,
        interval: parseInt(promoteInterval, 10),
        environment: promoteEnvironment,
        criticality: promoteCriticality,
      };

      const res = await studioApi.promoteToMonitor(payload);
      setPromoteSuccessMsg(`Converted to monitor: "${res.service?.name}".`);
      setTimeout(() => {
        setShowPromoteModal(false);
        setPromoteSuccessMsg(null);
      }, 1800);
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Couldn't create monitor from this request."));
    }
  };

  // Select Request from tree
  const selectRequest = (req) => {
    setSelectedRequestId(req.id);
    setReqName(req.name);
    setMethod(req.method);
    setUrl(req.url);
    setParams(
      Array.isArray(req.params) && req.params.length > 0
        ? req.params
        : [{ key: '', value: '', enabled: true }]
    );
    setHeaders(
      Array.isArray(req.headers) && req.headers.length > 0
        ? req.headers
        : [{ key: '', value: '', enabled: true }]
    );
    setBody(typeof req.body === 'object' ? JSON.stringify(req.body, null, 2) : req.body || '');
    setBodyType(req.bodyType || 'none');
    setAuth(req.auth || { type: 'none' });
    setAssertions(
      Array.isArray(req.assertions) ? req.assertions : [{ type: 'status_code', expected: 200 }]
    );
    setResponse(null);
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden bg-stone-50 dark:bg-stone-950 text-stone-800 dark:text-stone-100">
      {/* Left Sidebar: Collections & History */}
      <div className="w-72 border-r border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col shrink-0">
        <div className="p-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Code className="h-5 w-5 text-orange-600" />
            <span className="font-bold text-sm tracking-tight">API Studio</span>
          </div>

          <div className="flex items-center space-x-1">
            <button
              onClick={() => setShowImportModal(true)}
              className="p-1 hover:bg-stone-100 dark:hover:bg-stone-800 rounded text-stone-600 dark:text-stone-400"
              title="Import Postman or OpenAPI Collection"
            >
              <Upload className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                setNewColName('My API Collection');
                setShowNewColModal(true);
              }}
              className="p-1 hover:bg-stone-100 dark:hover:bg-stone-800 rounded text-stone-600 dark:text-stone-400"
              title="Create Collection"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Environment Selector */}
        <div className="px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 flex items-center justify-between text-xs">
          <span className="text-[11px] font-semibold text-stone-500">Environment:</span>
          <select
            value={selectedEnvId}
            onChange={(e) => setSelectedEnvId(e.target.value)}
            className="flex-1 ml-2 text-xs py-1 px-2 rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
          >
            <option value="">No Environment (Global)</option>
            {environments.map((env) => (
              <option key={env.id} value={env.id}>
                {env.name}
              </option>
            ))}
          </select>
        </div>

        {/* Sidebar Tabs */}
        <div className="flex border-b border-stone-200 dark:border-stone-800 text-xs font-semibold">
          <button
            onClick={() => setActiveSidebarTab('collections')}
            className={`flex-1 py-2 text-center border-b-2 transition ${
              activeSidebarTab === 'collections'
                ? 'border-orange-600 text-orange-600'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            Collections
          </button>
          <button
            onClick={() => setActiveSidebarTab('history')}
            className={`flex-1 py-2 text-center border-b-2 transition ${
              activeSidebarTab === 'history'
                ? 'border-orange-600 text-orange-600'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            History
          </button>
        </div>

        {/* Sidebar Content */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {activeSidebarTab === 'collections' ? (
            collections.length === 0 ? (
              <div className="text-center p-6 text-xs text-stone-400">
                No collections yet. Import Postman or create one above.
              </div>
            ) : (
              collections.map((col) => (
                <div key={col.id} className="mb-2">
                  <div className="flex items-center justify-between px-2 py-1 text-xs font-bold text-stone-700 dark:text-stone-300 group">
                    <span className="truncate">{col.name}</span>
                    <button
                      onClick={() => handleExport(col.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 hover:text-orange-600"
                      title="Export Collection (Postman v2.1)"
                    >
                      <Download className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="pl-2 space-y-0.5">
                    {col.requests?.map((req) => (
                      <button
                        key={req.id}
                        onClick={() => selectRequest(req)}
                        className={`w-full flex items-center space-x-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${
                          selectedRequestId === req.id
                            ? 'bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 font-semibold'
                            : 'hover:bg-stone-100 dark:hover:bg-stone-800/50 text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        <span
                          className={`text-[10px] font-bold px-1 rounded ${
                            req.method === 'GET'
                              ? 'bg-blue-100 text-blue-700'
                              : req.method === 'POST'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {req.method}
                        </span>
                        <span className="truncate flex-1">{req.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )
          ) : (
            historyItems.map((h) => (
              <div
                key={h.id}
                onClick={() => {
                  setMethod(h.method);
                  setUrl(h.url);
                }}
                className="p-2 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg cursor-pointer text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[10px] text-orange-600">{h.method}</span>
                  <span className="text-[10px] font-mono text-stone-400">
                    {h.statusCode
                      ? `${h.statusCode} · ${formatLatency(h.responseTimeMs)}`
                      : 'Failed'}
                  </span>
                </div>
                <div className="text-[11px] truncate text-stone-600 dark:text-stone-300 font-mono">
                  {h.url}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Studio Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Request Bar */}
        <div className="p-4 bg-white dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex flex-col space-y-3">
          <div className="flex items-center justify-between">
            <input
              type="text"
              value={reqName}
              onChange={(e) => setReqName(e.target.value)}
              className="font-bold text-sm bg-transparent border-b border-transparent hover:border-stone-300 focus:border-orange-500 outline-hidden px-1"
            />

            {/* TWO-CLICK PROMOTE TO MONITOR BUTTON */}
            <button
              onClick={() => {
                setPromoteName(reqName);
                setShowPromoteModal(true);
              }}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold shadow-xs transition"
              title="Convert this request into a continuous monitoring service in two clicks"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Promote to Monitor</span>
            </button>
          </div>

          <div className="flex items-center space-x-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="px-3 py-2 font-bold text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 text-orange-600 dark:text-orange-400"
            >
              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.com/v1/users (supports {{variables}})"
              className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
            />

            <button
              onClick={handleSend}
              disabled={isSending}
              className="flex items-center space-x-2 px-5 py-2 bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs rounded-xl shadow-xs transition"
            >
              <Send className={`h-3.5 w-3.5 ${isSending ? 'animate-spin' : ''}`} />
              <span>{isSending ? 'Sending...' : 'Send'}</span>
            </button>
          </div>

          {/* Request Sub-Tabs */}
          <div className="flex border-b border-stone-100 dark:border-stone-800 text-xs font-medium space-x-4 pt-1">
            {['params', 'headers', 'body', 'auth', 'assertions'].map((t) => (
              <button
                key={t}
                onClick={() => setActiveReqTab(t)}
                className={`pb-1 capitalize border-b-2 transition ${
                  activeReqTab === t
                    ? 'border-orange-600 text-orange-600 font-bold'
                    : 'border-transparent text-stone-500 hover:text-stone-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Request Sub-Tab Configuration View */}
        <div className="h-44 p-4 border-b border-stone-200 dark:border-stone-800 overflow-y-auto bg-stone-50/50 dark:bg-stone-950/30">
          {activeReqTab === 'params' && (
            <div className="space-y-2">
              {params.map((p, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={p.key}
                    placeholder="Key"
                    onChange={(e) => {
                      const c = [...params];
                      c[idx].key = e.target.value;
                      setParams(c);
                    }}
                    className="w-1/3 px-2 py-1 text-xs rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    value={p.value}
                    placeholder="Value (supports {{var}})"
                    onChange={(e) => {
                      const c = [...params];
                      c[idx].value = e.target.value;
                      setParams(c);
                    }}
                    className="flex-1 px-2 py-1 text-xs rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                  <button
                    onClick={() => setParams(params.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700 px-1"
                  >
                    &times;
                  </button>
                </div>
              ))}
              <button
                onClick={() => setParams([...params, { key: '', value: '', enabled: true }])}
                className="text-[11px] text-orange-600 font-semibold hover:underline"
              >
                + Add Parameter
              </button>
            </div>
          )}

          {activeReqTab === 'headers' && (
            <div className="space-y-2">
              {headers.map((h, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={h.key}
                    placeholder="Header Key"
                    onChange={(e) => {
                      const c = [...headers];
                      c[idx].key = e.target.value;
                      setHeaders(c);
                    }}
                    className="w-1/3 px-2 py-1 text-xs rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                  <input
                    type="text"
                    value={h.value}
                    placeholder="Header Value"
                    onChange={(e) => {
                      const c = [...headers];
                      c[idx].value = e.target.value;
                      setHeaders(c);
                    }}
                    className="flex-1 px-2 py-1 text-xs rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                  <button
                    onClick={() => setHeaders(headers.filter((_, i) => i !== idx))}
                    className="text-rose-500 hover:text-rose-700 px-1"
                  >
                    &times;
                  </button>
                </div>
              ))}
              <button
                onClick={() => setHeaders([...headers, { key: '', value: '', enabled: true }])}
                className="text-[11px] text-orange-600 font-semibold hover:underline"
              >
                + Add Header
              </button>
            </div>
          )}

          {activeReqTab === 'body' && (
            <textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full font-mono text-xs p-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
              placeholder="JSON body with {{variables}}"
            />
          )}

          {activeReqTab === 'auth' && (
            <div className="space-y-3">
              <div className="flex gap-4">
                {['none', 'bearer', 'basic', 'apiKey'].map((t) => (
                  <label
                    key={t}
                    className="flex items-center space-x-1.5 text-xs font-medium cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="authType"
                      checked={auth.type === t}
                      onChange={() => setAuth({ ...auth, type: t })}
                    />
                    <span>{AUTH_TYPE_LABELS[t] || t}</span>
                  </label>
                ))}
              </div>

              {auth.type === 'bearer' && (
                <input
                  type="text"
                  value={auth.token}
                  onChange={(e) => setAuth({ ...auth, token: e.target.value })}
                  placeholder="Bearer Token (supports {{token}})"
                  className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                />
              )}
            </div>
          )}

          {activeReqTab === 'assertions' && (
            <div className="space-y-2">
              {assertions.map((a, idx) => (
                <div key={idx} className="flex gap-2 items-center text-xs">
                  <span>Status Code Equals:</span>
                  <input
                    type="number"
                    value={a.expected}
                    onChange={(e) => {
                      const c = [...assertions];
                      c[idx].expected = parseInt(e.target.value, 10);
                      setAssertions(c);
                    }}
                    className="w-20 px-2 py-1 rounded border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Response Viewer Pane */}
        <div className="flex-1 flex flex-col bg-white dark:bg-stone-900 overflow-hidden">
          {/* Response Status Bar */}
          <div className="px-4 py-2 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs bg-stone-50/50 dark:bg-stone-950/20">
            <div className="flex items-center space-x-3">
              <span className="font-semibold text-stone-500">Response</span>
              {response && (
                <>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                      response.statusCode >= 200 && response.statusCode < 300
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                    }`}
                  >
                    {response.statusCode} {response.statusText}
                  </span>
                  <span className="text-stone-400 font-mono text-[11px] flex items-center space-x-1">
                    <Clock className="h-3 w-3" />
                    <span>{formatLatency(response.responseTimeMs)}</span>
                  </span>
                  {response.responseSizeBytes != null && (
                    <span className="text-stone-400 font-mono text-[11px]">
                      {formatBytes(response.responseSizeBytes)}
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Response Sub-Tabs */}
            <div className="flex space-x-3 font-medium">
              {['body', 'headers', 'assertions'].map((t) => (
                <button
                  key={t}
                  onClick={() => setActiveRespTab(t)}
                  className={`capitalize transition ${
                    activeRespTab === t
                      ? 'text-orange-600 font-bold'
                      : 'text-stone-400 hover:text-stone-700'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Response Content View */}
          <div className="flex-1 p-4 overflow-auto font-mono text-xs">
            {requestError ? (
              <div
                role="alert"
                className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-sans text-xs"
              >
                {requestError}
              </div>
            ) : !response ? (
              <div className="text-center p-12 text-stone-400 font-sans">
                Enter a URL above and click Send to test your API.
              </div>
            ) : activeRespTab === 'body' ? (
              <pre className="text-stone-800 dark:text-stone-200 whitespace-pre-wrap">
                {response.body}
              </pre>
            ) : activeRespTab === 'headers' ? (
              <div className="space-y-1">
                {Object.entries(response.headers || {}).map(([k, v]) => (
                  <div key={k} className="flex">
                    <span className="font-bold text-stone-500 w-48 truncate">{k}:</span>
                    <span className="text-stone-700 dark:text-stone-300 flex-1 break-all">{v}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {response.assertionResults?.map((ar, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded-lg border flex items-center space-x-2 ${
                      ar.passed
                        ? 'border-emerald-200 bg-emerald-50/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-rose-200 bg-rose-50/40 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {ar.passed ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    <span>
                      {ar.message || (ar.passed ? 'Assertion passed' : 'Assertion failed')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* IMPORT MODAL */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
              Import Collection
            </h3>

            <div className="flex gap-4 text-xs font-semibold">
              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importType"
                  checked={importType === 'postman'}
                  onChange={() => setImportType('postman')}
                />
                <span>Postman Collection (v2.0 / v2.1 JSON)</span>
              </label>
              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importType"
                  checked={importType === 'openapi'}
                  onChange={() => setImportType('openapi')}
                />
                <span>OpenAPI 3.0 / 3.1 Spec</span>
              </label>
            </div>

            <textarea
              rows={8}
              value={importPayload}
              onChange={(e) => setImportPayload(e.target.value)}
              placeholder="Paste JSON collection or spec here..."
              className="w-full font-mono text-xs p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
            />

            <div className="flex justify-end space-x-2">
              <button
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleImport}
                className="px-4 py-2 text-xs font-semibold bg-orange-600 text-white rounded-xl hover:bg-orange-700"
              >
                Import Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TWO-CLICK PROMOTE TO MONITOR MODAL */}
      {showPromoteModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center space-x-2">
              <Sparkles className="h-5 w-5 text-amber-600" />
              <h3 className="font-bold text-base text-stone-900 dark:text-stone-100">
                Promote Request to Monitor
              </h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Convert this API Studio request into a continuously monitored service in two clicks.
            </p>

            {promoteSuccessMsg ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold flex items-center space-x-2">
                <CheckCircle2 className="h-5 w-5" />
                <span>{promoteSuccessMsg}</span>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      Service Name
                    </label>
                    <input
                      type="text"
                      value={promoteName}
                      onChange={(e) => setPromoteName(e.target.value)}
                      className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Environment
                      </label>
                      <select
                        value={promoteEnvironment}
                        onChange={(e) => setPromoteEnvironment(e.target.value)}
                        className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                      >
                        {['dev', 'test', 'staging', 'prod', 'preview'].map((env) => (
                          <option key={env} value={env}>
                            {formatEnvironment(env)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Check every
                      </label>
                      <select
                        value={promoteInterval}
                        onChange={(e) => setPromoteInterval(Number(e.target.value))}
                        className="w-full mt-1 px-3 py-2 text-xs rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                      >
                        <option value={30}>30 seconds</option>
                        <option value={60}>1 minute</option>
                        <option value={300}>5 minutes</option>
                        <option value={900}>15 minutes</option>
                        <option value={3600}>1 hour</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    onClick={() => setShowPromoteModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handlePromoteToMonitor}
                    className="px-5 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-xs"
                  >
                    Promote to Monitor
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Collection Modal */}
      <Modal
        isOpen={showNewColModal}
        onClose={() => setShowNewColModal(false)}
        title="New Collection"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newColName.trim()) return;
            try {
              await studioApi.createCollection({ name: newColName.trim() });
              setShowNewColModal(false);
              loadData();
            } catch (err) {
              toast.error(getFriendlyErrorMessage(err, "Couldn't create collection."));
            }
          }}
          className="space-y-4"
        >
          <Input
            label="Collection Name"
            value={newColName}
            onChange={(e) => setNewColName(e.target.value)}
            placeholder="e.g. Payment APIs"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewColModal(false)}
              className="px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-orange-600 text-white rounded-xl hover:bg-orange-700"
            >
              Create
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default StudioPage;
