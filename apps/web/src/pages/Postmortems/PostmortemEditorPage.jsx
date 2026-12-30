import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { detectBlameLanguage } from '../../../../../packages/shared/src/postmortems.js';
import { postmortemsApi } from '../../services/postmortems.api.js';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ROUTES } from '../../constants/routes.js';

export function PostmortemEditorPage() {
  const { postmortemId } = useParams();
  const [pm, setPm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Editable form state
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [impact, setImpact] = useState('');
  const [timeline, setTimeline] = useState([]);
  const [fiveWhys, setFiveWhys] = useState(['', '', '', '', '']);
  const [contributingFactors, setContributingFactors] = useState('');
  const [detectionAnalysis, setDetectionAnalysis] = useState('');
  const [whatWentWell, setWhatWentWell] = useState('');
  const [whatWentPoorly, setWhatWentPoorly] = useState('');
  const [lessons, setLessons] = useState('');

  // Manual timeline event form
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');

  // Action item form
  const [aiTitle, setAiTitle] = useState('');
  const [aiOwnerName, setAiOwnerName] = useState('');
  const [aiTeam, setAiTeam] = useState('platform');
  const [aiPriority, setAiPriority] = useState('HIGH');
  const [aiDueDate, setAiDueDate] = useState('');
  const [aiTicket, setAiTicket] = useState('');

  // Reviewer & Comment forms
  const [reviewerIdInput, setReviewerIdInput] = useState('');
  const [reviewerNameInput, setReviewerNameInput] = useState('');
  const [commentSection, setCommentSection] = useState('general');
  const [commentBody, setCommentBody] = useState('');

  // Public status page form
  const [statusPageId, setStatusPageId] = useState('');
  const [publicTitle, setPublicTitle] = useState('');
  const [publicSummary, setPublicSummary] = useState('');
  const [publicImpact, setPublicImpact] = useState('');
  const [publicEnabled, setPublicEnabled] = useState(false);
  const [publicApproved, setPublicApproved] = useState(false);

  const hydrate = (data) => {
    setPm(data);
    setTitle(data.title || '');
    setSummary(data.summary || '');
    setImpact(data.impact || '');
    setTimeline(Array.isArray(data.timeline) ? data.timeline : []);
    const whys = Array.isArray(data.rootCauseFiveWhys) ? [...data.rootCauseFiveWhys] : [];
    while (whys.length < 5) whys.push('');
    setFiveWhys(whys);
    setContributingFactors((data.contributingFactors || []).join('\n'));
    setDetectionAnalysis(data.detectionAnalysis || '');
    setWhatWentWell((data.whatWentWell || []).join('\n'));
    setWhatWentPoorly((data.whatWentPoorly || []).join('\n'));
    setLessons((data.lessons || []).join('\n'));
    setStatusPageId(data.statusPageId || '');
    setPublicTitle(data.publicTitle || data.title || '');
    setPublicSummary(data.publicSummary || '');
    setPublicImpact(data.publicImpact || '');
    setPublicEnabled(Boolean(data.publicEnabled));
    setPublicApproved(Boolean(data.publicApproved));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await postmortemsApi.getById(postmortemId);
      const data = res.data?.postmortem || res.postmortem;
      if (data) hydrate(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (postmortemId) load();
  }, [postmortemId]);

  const splitLines = (txt) =>
    txt
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await postmortemsApi.update(postmortemId, {
        title,
        summary,
        impact,
        timeline,
        rootCauseFiveWhys: fiveWhys.map((w) => w.trim()).filter(Boolean),
        contributingFactors: splitLines(contributingFactors),
        detectionAnalysis,
        whatWentWell: splitLines(whatWentWell),
        whatWentPoorly: splitLines(whatWentPoorly),
        lessons: splitLines(lessons),
      });
      const updated = res.data?.postmortem || res.postmortem;
      if (updated) hydrate(updated);
      setStatusMsg('Saved');
    } finally {
      setSaving(false);
    }
  };

  const handleReassembleTimeline = async () => {
    const res = await postmortemsApi.assembleTimeline(postmortemId);
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
    setStatusMsg('Timeline re-assembled from real events');
  };

  const handleGenerateAiDraft = async () => {
    const res = await postmortemsApi.generateAiDraft(postmortemId);
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
    setStatusMsg('AI draft generated (marked as draft for review)');
  };

  const handleAddManualTimelineEvent = () => {
    if (!newEventTitle.trim()) return;
    const entry = {
      id: `manual-${Date.now()}`,
      timestamp: new Date().toISOString(),
      source: 'MANUAL',
      eventType: 'NOTE',
      title: newEventTitle.trim(),
      description: newEventDesc.trim(),
      edited: true,
    };
    setTimeline((prev) =>
      [...prev, entry].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    );
    setNewEventTitle('');
    setNewEventDesc('');
  };

  const handleDeleteTimelineEvent = (id) => {
    setTimeline((prev) => prev.filter((e) => e.id !== id));
  };

  const handleRequestReview = async (e) => {
    e.preventDefault();
    if (!reviewerIdInput.trim()) return;
    const res = await postmortemsApi.requestReview(postmortemId, [
      {
        userId: reviewerIdInput.trim(),
        userName: reviewerNameInput.trim() || reviewerIdInput.trim(),
      },
    ]);
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
    setReviewerIdInput('');
    setReviewerNameInput('');
  };

  const handleReviewDecision = async (status) => {
    const res = await postmortemsApi.submitReview(postmortemId, status);
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
  };

  const handlePublish = async () => {
    const res = await postmortemsApi.publish(postmortemId);
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
  };

  const handleSavePublic = async (e) => {
    e.preventDefault();
    if (!statusPageId.trim()) return;
    const res = await postmortemsApi.updatePublic(postmortemId, {
      statusPageId: statusPageId.trim(),
      publicEnabled,
      publicApproved,
      publicTitle,
      publicSummary,
      publicImpact,
      publicTimeline: timeline.map((t) => ({
        timestamp: t.timestamp,
        title: t.title,
        description: t.description || '',
      })),
      publicLessons: splitLines(lessons),
    });
    const updated = res.data?.postmortem || res.postmortem;
    if (updated) hydrate(updated);
    setStatusMsg('Public status page version updated');
  };

  const handleCreateActionItem = async (e) => {
    e.preventDefault();
    if (!aiTitle.trim()) return;
    await postmortemsApi.createActionItem({
      postmortemId,
      serviceId: pm?.serviceId || null,
      title: aiTitle.trim(),
      ownerName: aiOwnerName.trim() || null,
      team: aiTeam,
      priority: aiPriority,
      dueDate: aiDueDate ? new Date(aiDueDate).toISOString() : null,
      externalTicketLink: aiTicket.trim() || null,
    });
    setAiTitle('');
    setAiOwnerName('');
    setAiTicket('');
    await load();
  };

  const handleToggleActionStatus = async (item) => {
    const nextStatus = item.status === 'DONE' ? 'OPEN' : 'DONE';
    await postmortemsApi.updateActionItem(item.id, { status: nextStatus });
    await load();
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    await postmortemsApi.addComment(postmortemId, commentSection, commentBody.trim());
    setCommentBody('');
    await load();
  };

  const handleDownloadExport = async (format) => {
    const res = await postmortemsApi.exportFile(postmortemId, format);
    const blob =
      format === 'pdf'
        ? res.data instanceof Blob
          ? res.data
          : new Blob([res.data], { type: 'application/pdf' })
        : new Blob([typeof res.data === 'string' ? res.data : JSON.stringify(res.data)], {
            type: 'text/markdown',
          });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postmortem-${postmortemId}.${format === 'pdf' ? 'pdf' : 'md'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Live blameless language detection
  const liveBlameWarnings = [
    ...detectBlameLanguage(summary).map((w) => ({ section: 'Summary', ...w })),
    ...detectBlameLanguage(impact).map((w) => ({ section: 'Impact', ...w })),
    ...detectBlameLanguage(detectionAnalysis).map((w) => ({ section: 'Detection Analysis', ...w })),
    ...detectBlameLanguage(whatWentPoorly).map((w) => ({ section: 'What Went Poorly', ...w })),
    ...detectBlameLanguage(fiveWhys.join(' ')).map((w) => ({ section: '5 Whys', ...w })),
  ];

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!pm) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-stone-500">Postmortem not found.</p>
        <Link to={ROUTES.POSTMORTEMS} className="text-xs text-orange-600 hover:underline">
          Back to Postmortems
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Workflow Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div className="space-y-1">
          <Link
            to={ROUTES.POSTMORTEMS}
            className="inline-flex items-center text-xs text-stone-500 hover:text-orange-600"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            All Postmortems
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge
              variant={
                pm.status === 'PUBLISHED'
                  ? 'success'
                  : pm.status === 'IN_REVIEW'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {String(pm.status || '')
                .replaceAll('_', ' ')
                .toLowerCase()
                .replace(/\b\w/g, (c) => c.toUpperCase())}
            </Badge>
            {pm.severity && (
              <Badge variant="danger">
                {{ SEV1: 'Critical', SEV2: 'High', SEV3: 'Medium', SEV4: 'Low' }[pm.severity] ||
                  pm.severity}
              </Badge>
            )}
            <h1 className="text-xl font-bold text-stone-900 dark:text-white">{pm.title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMsg && <span className="text-xs text-emerald-600 font-medium">{statusMsg}</span>}
          <Button size="sm" variant="secondary" onClick={handleGenerateAiDraft}>
            <Sparkles className="h-3.5 w-3.5 mr-1" />
            Generate AI Draft
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleDownloadExport('markdown')}>
            <Download className="h-3.5 w-3.5 mr-1" />
            Markdown
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleDownloadExport('pdf')}>
            <Download className="h-3.5 w-3.5 mr-1" />
            PDF
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving}>
            <Save className="h-3.5 w-3.5 mr-1" />
            {saving ? 'Saving...' : 'Save'}
          </Button>
          {pm.status === 'IN_REVIEW' && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleReviewDecision('APPROVED')}
              >
                <UserCheck className="h-3.5 w-3.5 mr-1" />
                Approve
              </Button>
              <Button size="sm" onClick={handlePublish}>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Publish
              </Button>
            </>
          )}
        </div>
      </div>

      {/* AI Draft Banner */}
      {pm.aiDrafted && (
        <div className="rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30 p-4 space-y-2">
          <div className="flex items-center gap-2 text-orange-800 dark:text-orange-200 text-xs font-bold">
            <Sparkles className="h-4 w-4" />
            {pm.aiDraftNotice || 'AI-Generated Draft — Human Review Required'}
          </div>
          {Array.isArray(pm.aiEvidenceRefs) && pm.aiEvidenceRefs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {pm.aiEvidenceRefs.map((ref, idx) => (
                <span
                  key={ref.id}
                  className="text-[11px] px-2 py-0.5 rounded bg-white dark:bg-stone-900 border border-orange-200 dark:border-orange-800 text-stone-700 dark:text-stone-300"
                >
                  [{idx + 1}]{' '}
                  {String(ref.kind || 'Reference')
                    .replaceAll('_', ' ')
                    .toLowerCase()
                    .replace(/\b\w/g, (c) => c.toUpperCase())}
                  : {ref.summary}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Blameless Language Guidance */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-orange-500" />
            Blameless Language Guide
          </h2>
          <span className="text-[11px] text-stone-500">
            {liveBlameWarnings.length === 0
              ? 'No blaming phrases detected'
              : `${liveBlameWarnings.length} suggestion(s)`}
          </span>
        </div>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Assume everyone acted with the best information available at the time. Focus on systemic
          guardrails, observability gaps, and process improvements.
        </p>
        {liveBlameWarnings.length > 0 && (
          <div className="space-y-1 pt-1">
            {liveBlameWarnings.map((w, i) => (
              <div
                key={i}
                className="text-xs bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-1.5 text-amber-900 dark:text-amber-200"
              >
                <strong>{w.section}:</strong> Consider replacing &ldquo;{w.match}&rdquo; with{' '}
                <em>&ldquo;{w.suggestion}&rdquo;</em> — {w.reason}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Editor Column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Title, Summary, Impact */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                Postmortem Title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                Summary
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                Impact
              </label>
              <textarea
                rows={3}
                value={impact}
                onChange={(e) => setImpact(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Editable Timeline */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-stone-900 dark:text-white">
                Timeline ({timeline.length} events)
              </h2>
              <Button size="sm" variant="secondary" onClick={handleReassembleTimeline}>
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Re-assemble from Incident
              </Button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {timeline.map((ev, idx) => (
                <div
                  key={ev.id || idx}
                  className="flex items-start justify-between gap-3 p-2.5 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                >
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px] text-stone-500">
                      <span className="font-mono">{new Date(ev.timestamp).toLocaleString()}</span>
                      <Badge variant="neutral">{ev.source}</Badge>
                    </div>
                    <input
                      value={ev.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTimeline((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, title: val, edited: true } : item
                          )
                        );
                      }}
                      className="w-full bg-transparent text-xs font-semibold text-stone-900 dark:text-white focus:outline-none"
                    />
                    {ev.description && <p className="text-xs text-stone-500">{ev.description}</p>}
                  </div>
                  <button
                    onClick={() => handleDeleteTimelineEvent(ev.id)}
                    className="text-stone-400 hover:text-red-500 p-1"
                    title="Remove event"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <input
                placeholder="Manual event title..."
                value={newEventTitle}
                onChange={(e) => setNewEventTitle(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Description (optional)"
                value={newEventDesc}
                onChange={(e) => setNewEventDesc(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <Button size="sm" variant="secondary" onClick={handleAddManualTimelineEvent}>
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Event
              </Button>
            </div>
          </div>

          {/* 5 Whys & Contributing Factors & Detection */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
            <h2 className="text-sm font-bold text-stone-900 dark:text-white">
              Root Cause (5 Whys) & Analysis
            </h2>
            <div className="space-y-2">
              {fiveWhys.map((why, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-stone-500 w-14 shrink-0">
                    Why {idx + 1}:
                  </span>
                  <input
                    value={why}
                    onChange={(e) => {
                      const next = [...fiveWhys];
                      next[idx] = e.target.value;
                      setFiveWhys(next);
                    }}
                    placeholder={`Why ${idx + 1}...`}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                Contributing Factors (one per line)
              </label>
              <textarea
                rows={3}
                value={contributingFactors}
                onChange={(e) => setContributingFactors(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1">
                Detection Analysis
              </label>
              <textarea
                rows={2}
                value={detectionAnalysis}
                onChange={(e) => setDetectionAnalysis(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* What went well / poorly / lessons */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-600 mb-1">
                What Went Well (one per line)
              </label>
              <textarea
                rows={4}
                value={whatWentWell}
                onChange={(e) => setWhatWentWell(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-amber-600 mb-1">
                What Went Poorly (one per line)
              </label>
              <textarea
                rows={4}
                value={whatWentPoorly}
                onChange={(e) => setWhatWentPoorly(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-orange-600 mb-1">
                Lessons Learned (one per line)
              </label>
              <textarea
                rows={4}
                value={lessons}
                onChange={(e) => setLessons(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          {/* Action Items */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
            <h2 className="text-sm font-bold text-stone-900 dark:text-white">
              Action Items ({pm.actionItems?.length || 0})
            </h2>
            <div className="space-y-2">
              {(pm.actionItems || []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-950"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={item.status === 'DONE'}
                      onChange={() => handleToggleActionStatus(item)}
                      className="rounded"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold ${
                          item.status === 'DONE'
                            ? 'line-through text-stone-400'
                            : 'text-stone-900 dark:text-white'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {item.ownerName || 'Unassigned'} • Team: {item.team} •{' '}
                        {item.dueDate
                          ? `Due ${new Date(item.dueDate).toLocaleDateString()}`
                          : 'No due date'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={
                        item.priority === 'CRITICAL'
                          ? 'danger'
                          : item.priority === 'HIGH'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {String(item.priority || '')
                        .toLowerCase()
                        .replace(/\b\w/g, (c) => c.toUpperCase())}
                    </Badge>
                    {item.externalTicketLink && (
                      <a
                        href={item.externalTicketLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-orange-500 hover:text-orange-600"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={handleCreateActionItem}
              className="grid grid-cols-1 sm:grid-cols-6 gap-2 pt-2 border-t border-stone-100 dark:border-stone-800"
            >
              <input
                placeholder="Action item title..."
                value={aiTitle}
                onChange={(e) => setAiTitle(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Owner"
                value={aiOwnerName}
                onChange={(e) => setAiOwnerName(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Team"
                value={aiTeam}
                onChange={(e) => setAiTeam(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <select
                value={aiPriority}
                onChange={(e) => setAiPriority(e.target.value)}
                className="rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1.5 text-xs"
              >
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
              <Button size="sm" type="submit">
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add
              </Button>
              <input
                type="date"
                value={aiDueDate}
                onChange={(e) => setAiDueDate(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="External ticket URL (optional)"
                value={aiTicket}
                onChange={(e) => setAiTicket(e.target.value)}
                className="sm:col-span-4 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
            </form>
          </div>
        </div>

        {/* Right Sidebar: Reviewers, Comments, Public Status Page */}
        <div className="space-y-6">
          {/* Reviewers */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-orange-500" />
              Reviewers
            </h2>
            <div className="space-y-1.5">
              {(pm.reviewers || []).map((r) => (
                <div key={r.id} className="flex items-center justify-between text-xs">
                  <span>{r.userName || 'Reviewer'}</span>
                  <Badge
                    variant={
                      r.status === 'APPROVED'
                        ? 'success'
                        : r.status === 'CHANGES_REQUESTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {String(r.status || '')
                      .replaceAll('_', ' ')
                      .toLowerCase()
                      .replace(/\b\w/g, (c) => c.toUpperCase())}
                  </Badge>
                </div>
              ))}
            </div>
            <form
              onSubmit={handleRequestReview}
              className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800"
            >
              <input
                placeholder="Reviewer User ID"
                value={reviewerIdInput}
                onChange={(e) => setReviewerIdInput(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Reviewer Name"
                value={reviewerNameInput}
                onChange={(e) => setReviewerNameInput(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <Button size="sm" type="submit" className="w-full">
                Request Review
              </Button>
            </form>
          </div>

          {/* Comments */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-orange-500" />
              Review Comments ({pm.comments?.length || 0})
            </h2>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {(pm.comments || []).map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-lg bg-stone-50 dark:bg-stone-950 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{c.authorName || 'Reviewer'}</span>
                    <Badge variant="neutral">
                      {{
                        general: 'General',
                        summary: 'Summary',
                        timeline: 'Timeline',
                        rootCause: '5 Whys / Root Cause',
                        lessons: 'Lessons',
                      }[c.section] || c.section}
                    </Badge>
                  </div>
                  <p className="text-stone-600 dark:text-stone-300">{c.body}</p>
                </div>
              ))}
            </div>
            <form
              onSubmit={handleAddComment}
              className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800"
            >
              <select
                value={commentSection}
                onChange={(e) => setCommentSection(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2 py-1.5 text-xs"
              >
                <option value="general">General</option>
                <option value="summary">Summary</option>
                <option value="timeline">Timeline</option>
                <option value="rootCause">5 Whys / Root Cause</option>
                <option value="lessons">Lessons</option>
              </select>
              <div className="flex gap-2">
                <input
                  placeholder="Add review comment..."
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  className="flex-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
                />
                <Button size="sm" type="submit">
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </div>
            </form>
          </div>

          {/* Public Status Page Sanitized Version */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
            <h2 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-orange-500" />
              Public Status Page Version
            </h2>
            <p className="text-[11px] text-stone-500">
              Only sanitized, manually approved content is shown on the public status page.
            </p>
            <form onSubmit={handleSavePublic} className="space-y-2">
              <input
                placeholder="Status Page ID"
                value={statusPageId}
                onChange={(e) => setStatusPageId(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <input
                placeholder="Public Title"
                value={publicTitle}
                onChange={(e) => setPublicTitle(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <textarea
                rows={3}
                placeholder="Sanitized public summary..."
                value={publicSummary}
                onChange={(e) => setPublicSummary(e.target.value)}
                className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={publicEnabled}
                  onChange={(e) => setPublicEnabled(e.target.checked)}
                />
                Enable on Status Page
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={publicApproved}
                  onChange={(e) => setPublicApproved(e.target.checked)}
                />
                Manually Approved for Public View
              </label>
              <Button size="sm" type="submit" className="w-full">
                Save Public Version
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default PostmortemEditorPage;
