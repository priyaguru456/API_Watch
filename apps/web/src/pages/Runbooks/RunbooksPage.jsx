import { useEffect, useState, useCallback } from 'react';
import { runbooksApi } from '../../services/runbooks.api.js';
import { postmortemsApi } from '../../services/postmortems.api.js';
import { useOrg } from '../../context/OrgContext.jsx';

const STATUS_BADGE = {
  DRAFT: 'bg-stone-700 text-stone-200',
  IN_REVIEW: 'bg-amber-900/60 text-amber-300',
  PUBLISHED: 'bg-emerald-900/60 text-emerald-300',
  ARCHIVED: 'bg-zinc-800 text-zinc-400',
};

export function RunbooksPage() {
  const { activeOrg } = useOrg() || {};
  const userRole = activeOrg?.role || activeOrg?.membership?.role || 'VIEWER';
  const isAdmin = userRole === 'OWNER' || userRole === 'ADMIN';

  const [tab, setTab] = useState('library');
  const [runbooks, setRunbooks] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [postmortems, setPostmortems] = useState([]);
  const [actionsEnabled, setActionsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create / Import / AI Draft modals
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newSigs, setNewSigs] = useState('');
  const [newBody, setNewBody] = useState('## Procedure\n1. Check service health and error logs.');
  const [newStepsJson, setNewStepsJson] = useState(
    JSON.stringify(
      [
        {
          stepKey: 'check-logs',
          title: 'Inspect recent ERROR logs',
          type: 'QUERY',
          config: { source: 'LOGS', query: 'level:ERROR', timeWindowMinutes: 30 },
        },
        {
          stepKey: 'confirm-recovery',
          title: 'Confirm error rate returned to baseline',
          type: 'MANUAL',
          config: {},
        },
      ],
      null,
      2
    )
  );

  const [importMd, setImportMd] = useState('');
  const [showImport, setShowImport] = useState(false);

  const [selectedPmIds, setSelectedPmIds] = useState([]);
  const [aiTitle, setAiTitle] = useState('');

  const [selectedRunbook, setSelectedRunbook] = useState(null);
  const [exportedMd, setExportedMd] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rbRes, tplRes, settingsRes, analyticsRes] = await Promise.all([
        runbooksApi.list(),
        runbooksApi.listTemplates(),
        runbooksApi.getSettings(),
        runbooksApi.getAnalytics(),
      ]);
      setRunbooks(rbRes.data?.runbooks || []);
      setTemplates(tplRes.data?.templates || []);
      setActionsEnabled(Boolean(settingsRes.data?.settings?.runbookActionsEnabled));
      setAnalytics(analyticsRes.data?.analytics || null);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Failed to load runbooks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'ai-draft' && postmortems.length === 0) {
      postmortemsApi
        .list()
        .then((res) => setPostmortems(res.data?.postmortems || []))
        .catch(() => {});
    }
  }, [tab, postmortems.length]);

  async function handleToggleActions() {
    setError('');
    setNotice('');
    try {
      const res = await runbooksApi.updateSettings({ runbookActionsEnabled: !actionsEnabled });
      setActionsEnabled(Boolean(res.data?.settings?.runbookActionsEnabled));
      setNotice(
        `Runbook ACTION steps ${res.data?.settings?.runbookActionsEnabled ? 'enabled' : 'disabled'} for organization.`
      );
    } catch (err) {
      setError(err?.response?.data?.error || 'Only ADMIN or OWNER can change this setting.');
    }
  }

  async function handleCreateRunbook(e) {
    e.preventDefault();
    setError('');
    try {
      const steps = JSON.parse(newStepsJson || '[]');
      await runbooksApi.create({
        title: newTitle,
        description: newDesc || null,
        markdownBody: newBody,
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        errorSignatures: newSigs
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        steps,
      });
      setShowCreate(false);
      setNewTitle('');
      setNewDesc('');
      setNotice('Runbook created as DRAFT.');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.error || err.message || 'Failed to create runbook');
    }
  }

  async function handleUseTemplate(templateKey) {
    setError('');
    try {
      await runbooksApi.createFromTemplate(templateKey, {});
      setTab('library');
      setNotice('Runbook created from template (DRAFT).');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to create from template');
    }
  }

  async function handleImportMarkdown(e) {
    e.preventDefault();
    setError('');
    try {
      await runbooksApi.importMarkdown({ markdown: importMd });
      setShowImport(false);
      setImportMd('');
      setNotice('Imported runbook from Markdown.');
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to import Markdown');
    }
  }

  async function handleDraftFromPostmortems() {
    if (selectedPmIds.length === 0) return;
    setError('');
    try {
      const res = await runbooksApi.draftFromPostmortems({
        postmortemIds: selectedPmIds,
        title: aiTitle || undefined,
      });
      setSelectedPmIds([]);
      setAiTitle('');
      setTab('library');
      setNotice('Created unreviewed AI draft from postmortems. Review before publishing.');
      setSelectedRunbook(res.data?.runbook || null);
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to generate AI draft');
    }
  }

  async function handleSubmitReview(id) {
    await runbooksApi.submitReview(id);
    setNotice('Submitted runbook for review.');
    await loadAll();
  }

  async function handlePublish(id) {
    await runbooksApi.publish(id, { approved: true, reviewNote: 'Reviewed and published' });
    setNotice('Runbook reviewed and published.');
    await loadAll();
  }

  async function handleVerify(id) {
    await runbooksApi.verify(id);
    setNotice('Runbook marked as verified.');
    await loadAll();
  }

  async function handleExport(id) {
    const res = await runbooksApi.exportMarkdown(id);
    setExportedMd(res.data?.markdown || '');
  }

  return (
    <div className="space-y-6 p-6 text-stone-100">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Runbooks</h1>
          <p className="text-sm text-stone-400">
            Guided incident procedures, live checklists, query steps, and recovery analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="rounded border border-stone-700 px-3 py-1.5 text-sm hover:bg-stone-800"
          >
            Import Markdown
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="rounded bg-orange-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-500"
          >
            New Runbook
          </button>
        </div>
      </div>

      {/* Org-level automated action safety toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-stone-800 bg-stone-900/60 p-4">
        <div>
          <div className="text-sm font-medium">
            Automated Action Steps:{' '}
            <span className={actionsEnabled ? 'text-emerald-400' : 'text-amber-400'}>
              {actionsEnabled ? 'Enabled' : 'Disabled (Default)'}
            </span>
          </div>
          <p className="text-xs text-stone-400">
            Automated actions (like webhooks) are turned off by default. An organization admin can
            enable them, and every action still requires manual approval before running.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={handleToggleActions}
            className="rounded border border-stone-700 bg-stone-800 px-3 py-1.5 text-xs font-medium hover:bg-stone-700"
          >
            {actionsEnabled ? 'Disable Actions' : 'Enable Actions (Admin)'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded border border-rose-800 bg-rose-950/60 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded border border-emerald-800 bg-emerald-950/60 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-2 border-b border-stone-800 pb-2">
        {[
          { id: 'library', label: `Library (${runbooks.length})` },
          { id: 'templates', label: `Templates (${templates.length})` },
          { id: 'ai-draft', label: 'Draft from Postmortems (AI)' },
          { id: 'analytics', label: 'Analytics & Stale' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              tab === t.id ? 'bg-orange-600 text-white' : 'text-stone-400 hover:bg-stone-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-sm text-stone-400">Loading runbooks...</div>
      ) : (
        <>
          {tab === 'library' && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                {runbooks.length === 0 ? (
                  <div className="rounded-lg border border-stone-800 p-6 text-sm text-stone-400">
                    No runbooks yet. Create one, start from a template, or draft from past
                    postmortems.
                  </div>
                ) : (
                  runbooks.map((rb) => (
                    <div
                      key={rb.id}
                      className="rounded-lg border border-stone-800 bg-stone-900/50 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-medium text-stone-100">{rb.title}</h3>
                            <span
                              className={`rounded px-2 py-0.5 text-xs ${STATUS_BADGE[rb.status] || ''}`}
                            >
                              {rb.status} v{rb.version}
                            </span>
                            {rb.aiDrafted && !rb.aiReviewed && (
                              <span className="rounded bg-amber-900/60 px-2 py-0.5 text-xs text-amber-200">
                                UNREVIEWED AI DRAFT
                              </span>
                            )}
                          </div>
                          {rb.description && (
                            <p className="mt-1 text-xs text-stone-400">{rb.description}</p>
                          )}
                          <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-stone-400">
                            <span>{(rb.steps || []).length} steps</span>
                            <span>•</span>
                            <span>Used {rb.usageCount || 0}x</span>
                            {(rb.tags || []).map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-stone-800 px-1.5 py-0.5 text-stone-300"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRunbook(rb);
                              setExportedMd('');
                            }}
                            className="rounded border border-stone-700 px-2 py-1 text-xs hover:bg-stone-800"
                          >
                            Inspect
                          </button>
                          {rb.status === 'DRAFT' && (
                            <button
                              type="button"
                              onClick={() => handleSubmitReview(rb.id)}
                              className="rounded border border-amber-700 px-2 py-1 text-xs text-amber-300 hover:bg-amber-950"
                            >
                              Submit Review
                            </button>
                          )}
                          {(rb.status === 'DRAFT' || rb.status === 'IN_REVIEW') && (
                            <button
                              type="button"
                              onClick={() => handlePublish(rb.id)}
                              className="rounded bg-emerald-700 px-2 py-1 text-xs text-white hover:bg-emerald-600"
                            >
                              Publish
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleExport(rb.id)}
                            className="rounded border border-stone-700 px-2 py-1 text-xs hover:bg-stone-800"
                          >
                            Export MD
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {selectedRunbook && (
                <div className="space-y-4 rounded-lg border border-stone-800 bg-stone-900/60 p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">{selectedRunbook.title}</h2>
                    <button
                      type="button"
                      onClick={() => handleVerify(selectedRunbook.id)}
                      className="rounded border border-stone-700 px-2.5 py-1 text-xs hover:bg-stone-800"
                    >
                      Mark Verified
                    </button>
                  </div>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-stone-950 p-3 text-xs text-stone-300">
                    {selectedRunbook.markdownBody || 'No markdown body.'}
                  </pre>
                  <div>
                    <h4 className="mb-2 text-sm font-medium">Structured Steps</h4>
                    <ol className="space-y-2">
                      {(selectedRunbook.steps || []).map((s, idx) => (
                        <li
                          key={s.id || s.stepKey}
                          className="rounded border border-stone-800 bg-stone-950/60 p-2 text-xs"
                        >
                          <span className="font-semibold text-orange-400">
                            {idx + 1}. [{s.type}]
                          </span>{' '}
                          {s.title}
                        </li>
                      ))}
                    </ol>
                  </div>
                  {exportedMd && (
                    <div>
                      <h4 className="mb-1 text-xs font-medium text-stone-400">Exported Markdown</h4>
                      <textarea
                        readOnly
                        value={exportedMd}
                        rows={8}
                        className="w-full rounded border border-stone-800 bg-stone-950 p-2 font-mono text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'templates' && (
            <div className="grid gap-4 md:grid-cols-3">
              {templates.map((tpl) => (
                <div
                  key={tpl.key}
                  className="flex flex-col justify-between rounded-lg border border-stone-800 bg-stone-900/50 p-4"
                >
                  <div>
                    <div className="text-xs text-orange-400">{tpl.templateCategory}</div>
                    <h3 className="mt-1 font-medium">{tpl.title}</h3>
                    <p className="mt-1 text-xs text-stone-400">{tpl.description}</p>
                    <div className="mt-2 text-xs text-stone-500">
                      {tpl.steps?.length || 0} steps
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUseTemplate(tpl.key)}
                    className="mt-4 rounded bg-orange-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-500"
                  >
                    Use Template
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'ai-draft' && (
            <div className="max-w-2xl space-y-4 rounded-lg border border-stone-800 bg-stone-900/50 p-4">
              <div className="rounded border border-amber-800 bg-amber-950/40 p-3 text-xs text-amber-200">
                Drafts generated from past postmortems are always marked{' '}
                <strong>UNREVIEWED AI DRAFT</strong> and never run actions automatically.
              </div>
              <input
                type="text"
                value={aiTitle}
                onChange={(e) => setAiTitle(e.target.value)}
                placeholder="Optional custom runbook title..."
                className="w-full rounded border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
              />
              <div className="space-y-2">
                <div className="text-xs font-medium text-stone-400">Select Past Postmortems</div>
                {postmortems.map((pm) => {
                  const checked = selectedPmIds.includes(pm.id);
                  return (
                    <label
                      key={pm.id}
                      className="flex items-center gap-2 rounded border border-stone-800 p-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedPmIds((prev) =>
                            checked ? prev.filter((id) => id !== pm.id) : [...prev, pm.id]
                          )
                        }
                      />
                      <span>{pm.title}</span>
                      <span className="ml-auto text-xs text-stone-400">{pm.severity || 'N/A'}</span>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={selectedPmIds.length === 0}
                onClick={handleDraftFromPostmortems}
                className="rounded bg-orange-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Generate Unreviewed Draft
              </button>
            </div>
          )}

          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-4">
                  <div className="text-xs text-stone-400">Total Sessions</div>
                  <div className="mt-1 text-2xl font-semibold">
                    {analytics.summary.totalSessions}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-4">
                  <div className="text-xs text-stone-400">Completion Rate</div>
                  <div className="mt-1 text-2xl font-semibold">
                    {analytics.summary.completionRate}%
                  </div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-4">
                  <div className="text-xs text-stone-400">Median MTTR (With Runbook)</div>
                  <div className="mt-1 text-2xl font-semibold">
                    {analytics.recoveryComparison.withRunbook.medianMttrSeconds ?? '—'}s
                  </div>
                  <div className="text-xs text-stone-500">
                    n={analytics.recoveryComparison.withRunbook.incidentCount}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-4">
                  <div className="text-xs text-stone-400">Median MTTR (Without Runbook)</div>
                  <div className="mt-1 text-2xl font-semibold">
                    {analytics.recoveryComparison.withoutRunbook.medianMttrSeconds ?? '—'}s
                  </div>
                  <div className="text-xs text-stone-500">
                    n={analytics.recoveryComparison.withoutRunbook.incidentCount}
                  </div>
                </div>
              </div>
              <p className="text-xs text-stone-400">{analytics.recoveryComparison.note}</p>

              <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-4">
                <h3 className="mb-2 text-sm font-medium">
                  Stale Runbooks ({analytics.staleRunbooks.length})
                </h3>
                {analytics.staleRunbooks.length === 0 ? (
                  <p className="text-xs text-stone-400">All active runbooks are up to date.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {analytics.staleRunbooks.map((s) => (
                      <li key={s.runbookId} className="flex items-center justify-between">
                        <span>
                          {s.title} — <span className="text-amber-300">{s.reason}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleVerify(s.runbookId)}
                          className="rounded border border-stone-700 px-2 py-0.5 hover:bg-stone-800"
                        >
                          Verify
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleCreateRunbook}
            className="w-full max-w-xl space-y-3 rounded-lg border border-stone-700 bg-stone-900 p-5"
          >
            <h2 className="text-lg font-semibold">Create Runbook</h2>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Runbook title"
              className="w-full rounded border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
            />
            <input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description"
              className="w-full rounded border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="rounded border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
              />
              <input
                value={newSigs}
                onChange={(e) => setNewSigs(e.target.value)}
                placeholder="Error signatures (comma-separated)"
                className="rounded border border-stone-700 bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <textarea
              rows={3}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              className="w-full rounded border border-stone-700 bg-stone-950 p-2 text-xs"
            />
            <textarea
              rows={6}
              value={newStepsJson}
              onChange={(e) => setNewStepsJson(e.target.value)}
              className="w-full rounded border border-stone-700 bg-stone-950 p-2 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded border border-stone-700 px-3 py-1.5 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-orange-600 px-3 py-1.5 text-sm text-white"
              >
                Create Draft
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Markdown Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleImportMarkdown}
            className="w-full max-w-xl space-y-3 rounded-lg border border-stone-700 bg-stone-900 p-5"
          >
            <h2 className="text-lg font-semibold">Import Runbook from Markdown</h2>
            <textarea
              required
              rows={10}
              value={importMd}
              onChange={(e) => setImportMd(e.target.value)}
              placeholder="# My Runbook&#10;## Steps&#10;1. [QUERY] **Check error logs**"
              className="w-full rounded border border-stone-700 bg-stone-950 p-2 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded border border-stone-700 px-3 py-1.5 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-orange-600 px-3 py-1.5 text-sm text-white"
              >
                Import
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default RunbooksPage;
