import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  ShieldAlert,
  ExternalLink,
  FileText,
  GitCommit,
  MessageSquare,
  Send,
  CheckCircle2,
  AlertTriangle,
  Database,
  Lock,
} from 'lucide-react';
import { Badge } from '../ui/Badge.jsx';
import { Button } from '../ui/Button.jsx';
import { aiApi } from '../../services/ai.api.js';

export function IncidentCopilotPanel({ incidentId }) {
  const [activeTab, setActiveTab] = useState('explain');
  const [evidenceData, setEvidenceData] = useState(null);
  const [investigation, setInvestigation] = useState(null);
  const [whatChanged, setWhatChanged] = useState(null);
  const [postmortemText, setPostmortemText] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState(null);
  const [settings, setSettings] = useState({ aiOptIn: false, dataUseNotice: '' });
  const [loading, setLoading] = useState(false);

  const [chatHistory, setChatHistory] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [approvals, setApprovals] = useState([]);

  useEffect(() => {
    let mounted = true;
    async function loadInitial() {
      try {
        const [evRes, setRes, actRes] = await Promise.all([
          aiApi.getEvidence(incidentId),
          aiApi.getSettings().catch(() => null),
          aiApi.listActions(incidentId).catch(() => null),
        ]);
        if (!mounted) return;
        setEvidenceData(evRes.data || evRes);
        if (setRes?.data?.settings || setRes?.settings) {
          setSettings(setRes.data?.settings || setRes.settings);
        }
        if (actRes?.data?.actions || actRes?.actions) {
          setApprovals(actRes.data?.actions || actRes.actions);
        }
      } catch (_err) {
        // Plain evidence view remains resilient
      }
    }
    if (incidentId) loadInitial();
    return () => {
      mounted = false;
    };
  }, [incidentId]);

  const evidencePack = evidenceData?.evidencePack || investigation?.evidencePack;
  const byId = evidencePack?.byId || {};
  const similarIncidents = evidenceData?.similarIncidents || investigation?.similarIncidents || [];

  const handleToggleOptIn = async () => {
    try {
      const res = await aiApi.updateSettings({ aiOptIn: !settings.aiOptIn });
      const updated = res.data?.settings || res.settings;
      if (updated) setSettings(updated);
    } catch (err) {
      console.error('[IncidentCopilotPanel] Failed to toggle AI opt-in:', err);
      setFallbackNotice(err?.message || 'Failed to update AI opt-in setting.');
    }
  };

  const handleRunMode = async (mode) => {
    setActiveTab(mode);
    setLoading(true);
    setFallbackNotice(null);
    try {
      const res = await aiApi.investigate(incidentId, mode);
      const data = res.data || res;
      if (data.evidencePack) {
        setEvidenceData((prev) => ({
          ...prev,
          evidencePack: data.evidencePack,
          similarIncidents: data.similarIncidents || prev?.similarIncidents,
        }));
      }
      if (data.fallback) {
        setFallbackNotice(data.fallbackMessage || 'AI unavailable. Showing plain evidence view.');
        return;
      }
      if (mode === 'explain') setInvestigation(data.result);
      else if (mode === 'what_changed') setWhatChanged(data.result);
      else if (mode === 'postmortem' && data.result) {
        const pm = data.result;
        const lines = [
          `# ${pm.title}`,
          '',
          `> ${pm.disclaimer || 'Draft for human editing.'}`,
          '',
          '## Executive Summary',
          pm.executiveSummary,
          '',
          '## Impact',
          pm.impactSummary,
          '',
          '## Timeline',
          ...(pm.timeline || []).map(
            (t) => `- **${t.timestamp}** — ${t.event} [${(t.evidenceRefs || []).join(', ')}]`
          ),
          '',
          '## Contributing Factors',
          ...(pm.contributingFactors || []).map(
            (f) => `- ${f.factor} [${(f.evidenceRefs || []).join(', ')}]`
          ),
          '',
          '## Action Items',
          ...(pm.actionItems || []).map(
            (a) => `- [${a.priority}] ${a.action} (Owner: ${a.ownerRole})`
          ),
        ];
        setPostmortemText(lines.join('\n'));
      }
    } catch (_err) {
      setFallbackNotice('AI investigation request failed. Showing plain evidence view.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const msg = chatInput.trim();
    setChatInput('');
    setChatLoading(true);
    const nextHistory = [...chatHistory, { role: 'user', content: msg }];
    setChatHistory(nextHistory);
    try {
      const res = await aiApi.chat(incidentId, msg, chatHistory);
      const data = res.data || res;
      setChatHistory([
        ...nextHistory,
        {
          role: 'assistant',
          content: data.reply || 'No response.',
          toolCalls: data.toolCalls || [],
        },
      ]);
    } catch (_err) {
      setChatHistory([
        ...nextHistory,
        { role: 'assistant', content: 'Copilot unavailable. Use the evidence pack below.' },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleRequestApproval = async (step) => {
    const lower = step.action.toLowerCase();
    const actionType = lower.includes('rollback')
      ? 'rollback'
      : lower.includes('scale')
        ? 'scale'
        : 'restart';
    try {
      const res = await aiApi.requestActionApproval(incidentId, {
        actionType,
        actionText: step.action,
        rationale: step.rationale,
        risk: step.risk || 'HIGH',
      });
      const created = res.data?.action || res.action;
      if (created) setApprovals((prev) => [created, ...prev]);
    } catch (err) {
      console.error('[IncidentCopilotPanel] Failed to request action approval:', err);
      setFallbackNotice(err?.message || 'Failed to request action approval.');
    }
  };

  const handleDecision = async (approvalId, decision) => {
    try {
      const res = await aiApi.approveAction(approvalId, decision);
      const updated = res.data?.action || res.action;
      if (updated) {
        setApprovals((prev) => prev.map((a) => (a.id === approvalId ? updated : a)));
      }
    } catch (err) {
      console.error('[IncidentCopilotPanel] Failed to submit approval decision:', err);
      setFallbackNotice(err?.message || 'Failed to submit approval decision.');
    }
  };

  const renderEvidenceCitations = (refs = []) => (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {refs.map((refId) => {
        const item = byId[refId];
        if (!item) return null;
        return (
          <Link
            key={refId}
            to={item.source?.url || `#evidence-${refId}`}
            title={item.title}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 border border-orange-200 dark:border-orange-800 hover:bg-orange-100"
          >
            <span>{refId}</span>
            <span className="font-sans font-normal truncate max-w-[140px]">
              {item.source?.label || item.type}
            </span>
            <ExternalLink className="w-2.5 h-2.5" />
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-orange-500" />
          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            AI Investigation Copilot
          </h3>
          <Badge variant="warning">Suggestions Only — Not Confirmed Root Cause</Badge>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleOptIn}
            className="text-xs px-2.5 py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800"
          >
            {settings.aiOptIn ? 'AI Enabled (Opted In)' : 'AI Disabled — Click to Opt In'}
          </button>
        </div>
      </div>

      {/* Visible Data-Use Notice */}
      <div className="flex items-start gap-2 p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-600 dark:text-stone-300">
        <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-stone-500" />
        <span>{settings.dataUseNotice || evidenceData?.dataUseNotice}</span>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={activeTab === 'explain' ? 'primary' : 'secondary'}
          onClick={() => handleRunMode('explain')}
          disabled={loading}
        >
          Explain this incident
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'what_changed' ? 'primary' : 'secondary'}
          onClick={() => handleRunMode('what_changed')}
          disabled={loading}
        >
          <GitCommit className="w-3.5 h-3.5 mr-1" /> What changed?
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'postmortem' ? 'primary' : 'secondary'}
          onClick={() => handleRunMode('postmortem')}
          disabled={loading}
        >
          <FileText className="w-3.5 h-3.5 mr-1" /> Postmortem Draft
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'chat' ? 'primary' : 'secondary'}
          onClick={() => setActiveTab('chat')}
        >
          <MessageSquare className="w-3.5 h-3.5 mr-1" /> Copilot Chat
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'evidence' ? 'primary' : 'secondary'}
          onClick={() => setActiveTab('evidence')}
        >
          <Database className="w-3.5 h-3.5 mr-1" /> Evidence Pack (
          {evidencePack?.items?.length || 0})
        </Button>
      </div>

      {fallbackNotice && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* Explain Tab */}
      {activeTab === 'explain' && investigation && (
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-xs space-y-1">
            <p className="font-semibold text-stone-800 dark:text-stone-100">Suggested Summary</p>
            <p className="text-stone-600 dark:text-stone-300">{investigation.summary}</p>
            {investigation.impact && (
              <p className="text-stone-500 dark:text-stone-400 pt-1">
                Impact: {investigation.impact}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Cited Hypotheses (Suggestions)
            </h4>
            {(investigation.hypotheses || []).map((hyp, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {hyp.title}
                  </span>
                  <Badge
                    variant={
                      hyp.confidence === 'HIGH'
                        ? 'danger'
                        : hyp.confidence === 'MEDIUM'
                          ? 'warning'
                          : 'default'
                    }
                  >
                    {hyp.confidence} CONFIDENCE
                  </Badge>
                </div>
                <p className="text-stone-600 dark:text-stone-300">{hyp.reasoning}</p>
                <p className="text-[11px] text-stone-500">To confirm: {hyp.whatWouldConfirm}</p>
                {renderEvidenceCitations(hyp.evidenceRefs)}
              </div>
            ))}
          </div>

          {(investigation.nextSteps || []).length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Recommended Next Steps (Never Auto-Executed)
              </h4>
              {investigation.nextSteps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {step.action}
                    </p>
                    <p className="text-stone-500">{step.rationale}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleRequestApproval(step)}>
                    Request Approval
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* What Changed Tab */}
      {activeTab === 'what_changed' && whatChanged && (
        <div className="space-y-3 text-xs">
          <p className="text-stone-700 dark:text-stone-300">{whatChanged.summary}</p>
          {(whatChanged.changes || []).map((ch, i) => (
            <div key={i} className="p-3 rounded-xl border border-stone-200 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{ch.title}</span>
                <Badge>{ch.category}</Badge>
              </div>
              {renderEvidenceCitations(ch.evidenceRefs)}
            </div>
          ))}
        </div>
      )}

      {/* Postmortem Draft Tab */}
      {activeTab === 'postmortem' && (
        <div className="space-y-2">
          <p className="text-xs text-stone-500">
            Editable postmortem draft generated from the real incident timeline:
          </p>
          <textarea
            rows={12}
            value={postmortemText}
            onChange={(e) => setPostmortemText(e.target.value)}
            placeholder="Click 'Postmortem Draft' above to generate an editable draft from the incident timeline..."
            className="w-full p-3 text-xs font-mono rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
          />
        </div>
      )}

      {/* Copilot Chat Tab */}
      {activeTab === 'chat' && (
        <div className="space-y-3">
          <div className="h-56 overflow-y-auto space-y-2 p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 text-xs">
            {chatHistory.length === 0 ? (
              <p className="text-stone-400 text-center py-8">
                Ask read-only questions about this incident, deployments, logs, or metrics (e.g.
                &quot;p95 of payments last 24 hours versus yesterday&quot;).
              </p>
            ) : (
              chatHistory.map((m, i) => (
                <div
                  key={i}
                  className={`p-2 rounded-lg ${m.role === 'user' ? 'bg-orange-50 dark:bg-orange-950/40 ml-8' : 'bg-white dark:bg-stone-900 mr-8 border border-stone-200 dark:border-stone-800'}`}
                >
                  <p className="font-semibold text-[10px] uppercase text-stone-400 mb-0.5">
                    {m.role === 'user' ? 'You' : 'Copilot'}
                  </p>
                  <p className="whitespace-pre-wrap text-stone-800 dark:text-stone-200">
                    {m.content}
                  </p>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSendChat} className="flex gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask Copilot (read-only)..."
              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800"
            />
            <Button type="submit" size="sm" disabled={chatLoading || !chatInput.trim()}>
              <Send className="w-3.5 h-3.5" />
            </Button>
          </form>
        </div>
      )}

      {/* Plain Evidence Pack & Similar Incidents (Always Available Fallback) */}
      {(activeTab === 'evidence' || !investigation) && evidencePack && (
        <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Supporting Evidence ({evidencePack.items.length} items)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {evidencePack.items.map((item) => (
              <div
                key={item.id}
                id={`evidence-${item.id}`}
                className="p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-orange-600 dark:text-orange-400">
                    {String(item.type || 'Evidence')
                      .replaceAll('_', ' ')
                      .toLowerCase()
                      .replace(/\b\w/g, (c) => c.toUpperCase())}
                  </span>
                  <Link
                    to={item.source?.url || '#'}
                    className="text-[11px] text-orange-600 hover:underline inline-flex items-center gap-1"
                  >
                    Source <ExternalLink className="w-2.5 h-2.5" />
                  </Link>
                </div>
                <p className="font-medium text-stone-800 dark:text-stone-200">{item.title}</p>
              </div>
            ))}
          </div>
          {similarIncidents.length > 0 && (
            <div className="pt-2">
              <h5 className="text-xs font-semibold text-stone-500 mb-1">Similar Past Incidents</h5>
              <div className="flex flex-wrap gap-2">
                {similarIncidents.map((sim) => (
                  <Link
                    key={sim.id}
                    to={`/incidents/${sim.id}`}
                    className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs hover:underline"
                  >
                    {sim.title} ({Math.round((sim.similarityScore || 0) * 100)}% match)
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pending / Recorded Action Approvals */}
      {approvals.length > 0 && (
        <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" /> Action Approval Audit Log (Execution Disabled)
          </h4>
          {approvals.map((ap) => (
            <div
              key={ap.id}
              className="p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-semibold">{ap.actionType}:</span> {ap.actionText}{' '}
                <Badge>{ap.status}</Badge>
              </div>
              {ap.status === 'PENDING_APPROVAL' && (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleDecision(ap.id, 'APPROVED')}
                  >
                    <CheckCircle2 className="w-3 h-3 mr-1" /> Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleDecision(ap.id, 'REJECTED')}
                  >
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default IncidentCopilotPanel;
