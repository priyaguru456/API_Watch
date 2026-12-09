/**
 * Dependency Map Page
 * Interactive React Flow service dependency topology with Dagre auto-layout,
 * group clustering, health propagation colors + icons, blast radius highlighting,
 * probable origin ranking banner, time-travel slider, and add/import dependency flows.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from '@dagrejs/dagre';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  GitBranch,
  Layers,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { dependenciesApi } from '../../services/dependencies.api.js';
import { Button } from '../../components/ui/Button.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { ROUTES } from '../../constants/routes.js';

const STATUS_STYLES = {
  OPERATIONAL: {
    border: 'border-emerald-500',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/50',
    text: 'text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    Icon: CheckCircle2,
  },
  DEGRADED: {
    border: 'border-amber-500',
    bg: 'bg-amber-50/90 dark:bg-amber-950/50',
    text: 'text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
    Icon: AlertTriangle,
  },
  DOWN: {
    border: 'border-red-500',
    bg: 'bg-red-50/90 dark:bg-red-950/50',
    text: 'text-red-700 dark:text-red-300',
    dot: 'bg-red-500',
    Icon: XCircle,
  },
  PAUSED: {
    border: 'border-slate-400',
    bg: 'bg-slate-100 dark:bg-slate-800/70',
    text: 'text-slate-600 dark:text-slate-400',
    dot: 'bg-slate-400',
    Icon: PauseCircle,
  },
};

function ServiceNode({ data }) {
  const status = data.effectiveStatus || 'OPERATIONAL';
  const style = STATUS_STYLES[status] || STATUS_STYLES.OPERATIONAL;
  const StatusIcon = style.Icon;

  return (
    <div
      className={`min-w-[200px] max-w-[230px] rounded-xl border-2 px-3 py-2.5 shadow-sm transition-all ${style.border} ${style.bg} ${
        data.isDimmed ? 'opacity-30' : 'opacity-100'
      } ${data.isHighlighted ? 'ring-4 ring-indigo-500/50 shadow-lg scale-[1.02]' : ''} ${
        data.isSelected ? 'ring-2 ring-slate-900 dark:ring-white' : ''
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-slate-400 !w-2.5 !h-2.5" />

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <StatusIcon className={`w-4 h-4 shrink-0 ${style.text}`} />
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {data.name}
          </span>
        </div>
        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 shrink-0">
          {data.environment}
        </span>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className={`text-[10px] font-bold uppercase ${style.text}`}>{status}</span>
        {data.propagated && (
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 font-semibold">
            Propagated
          </span>
        )}
        {data.isSpof && (
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-200/80 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200 font-semibold">
            SPOF
          </span>
        )}
        {data.isProbableOrigin && (
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-600 text-white font-bold">
            Probable Origin
          </span>
        )}
      </div>

      {data.openIncidents?.length > 0 && (
        <div className="mt-1.5 text-[10px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
          <Flame className="w-3 h-3" />
          {data.openIncidents.length} active incident(s)
        </div>
      )}

      <Handle type="source" position={Position.Bottom} className="!bg-slate-400 !w-2.5 !h-2.5" />
    </div>
  );
}

function GroupClusterNode({ data }) {
  const StatusIcon = theWorstIcon(data.worstStatus);
  return (
    <div
      className={`min-w-[220px] rounded-2xl border-2 border-dashed px-4 py-3 shadow-md ${theWorstStyle(
        data.worstStatus
      )}`}
    >
      <Handle type="target" position={Position.Top} className="!bg-indigo-500 !w-2.5 !h-2.5" />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StatusIcon className="w-4 h-4" />
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{data.name}</span>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
          {data.serviceCount} services
        </span>
      </div>
      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
        Clustered group · Click to expand
      </p>
      <Handle type="source" position={Position.Bottom} className="!bg-indigo-500 !w-2.5 !h-2.5" />
    </div>
  );
}

function theWorstIcon(status) {
  return (STATUS_STYLES[status] || STATUS_STYLES.OPERATIONAL).Icon;
}

function theWorstStyle(status) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.OPERATIONAL;
  return `${s.border} ${s.bg} ${s.text}`;
}

const nodeTypes = {
  serviceNode: ServiceNode,
  groupCluster: GroupClusterNode,
};

function layoutWithDagre(nodes, edges, direction = 'TB') {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: direction, nodesep: 55, ranksep: 85 });

  nodes.forEach((node) => {
    g.setNode(node.id, { width: 220, height: 92 });
  });
  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  return nodes.map((node) => {
    const pos = g.node(node.id);
    return {
      ...node,
      position: {
        x: pos ? pos.x - 110 : 0,
        y: pos ? pos.y - 46 : 0,
      },
    };
  });
}

export function DependencyMapPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialAt = searchParams.get('at') || '';
  const initialFocus = searchParams.get('focus') || '';

  const [graphData, setGraphData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters & controls
  const [environment, setEnvironment] = useState('');
  const [serviceGroupId, setServiceGroupId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [clusterByGroup, setClusterByGroup] = useState(false);
  const [selectedTimeIso, setSelectedTimeIso] = useState(initialAt);

  // Selection & Blast Radius
  const [selectedNodeId, setSelectedNodeId] = useState(initialFocus || null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [blastRadius, setBlastRadius] = useState(null);
  const [highlightBlast, setHighlightBlast] = useState(Boolean(initialFocus));

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [newDep, setNewDep] = useState({
    fromServiceId: '',
    toServiceId: '',
    type: 'SYNC',
    strength: 'HARD',
  });
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFormat, setImportFormat] = useState('csv');
  const [importText, setImportText] = useState(
    'fromServiceName,toServiceName,type,strength\napi-gateway,auth-service,SYNC,HARD\nauth-service,users-db,DATABASE,HARD'
  );
  const [submitting, setSubmitting] = useState(false);

  const fetchGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (environment) params.environment = environment;
      if (serviceGroupId) params.serviceGroupId = serviceGroupId;
      if (selectedTimeIso) params.at = selectedTimeIso;

      const res = await dependenciesApi.getGraph(params);
      setGraphData(res.data || res);
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to load dependency graph');
    } finally {
      setLoading(false);
    }
  }, [environment, serviceGroupId, selectedTimeIso]);

  useEffect(() => {
    fetchGraph();
  }, [fetchGraph]);

  // Fetch blast radius when a node is selected
  useEffect(() => {
    if (!selectedNodeId) {
      setBlastRadius(null);
      return;
    }
    let cancelled = false;
    dependenciesApi
      .getBlastRadius(selectedNodeId)
      .then((res) => {
        if (!cancelled) setBlastRadius(res.data || res);
      })
      .catch(() => {
        if (!cancelled) setBlastRadius(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedNodeId]);

  const highlightedSet = useMemo(() => {
    const set = new Set();
    if (highlightBlast && selectedNodeId) {
      set.add(selectedNodeId);
      for (const imp of blastRadius?.impacted || []) {
        set.add(imp.serviceId);
      }
    }
    return set;
  }, [highlightBlast, selectedNodeId, blastRadius]);

  const { rfNodes, rfEdges } = useMemo(() => {
    if (!graphData) return { rfNodes: [], rfEdges: [] };

    const rawNodes = graphData.nodes || [];
    const rawEdges = graphData.edges || [];
    const groups = graphData.groups || [];
    const probableOriginId = graphData.analysis?.originRanking?.probableOrigin?.serviceId || null;

    const query = searchTerm.trim().toLowerCase();

    if (clusterByGroup && groups.length > 0) {
      const groupById = new Map(groups.map((g) => [g.id, g]));
      const servicesByCluster = new Map();
      const nodeToCluster = new Map();

      for (const n of rawNodes) {
        const key =
          n.serviceGroupId && groupById.has(n.serviceGroupId) ? `group:${n.serviceGroupId}` : n.id;
        nodeToCluster.set(n.id, key);
        if (!servicesByCluster.has(key)) servicesByCluster.set(key, []);
        servicesByCluster.get(key).push(n);
      }

      const nodes = [];
      for (const [key, members] of servicesByCluster.entries()) {
        if (key.startsWith('group:')) {
          const grpId = key.replace('group:', '');
          const grp = groupById.get(grpId);
          const statuses = members.map((m) => m.effectiveStatus);
          const worstStatus = statuses.includes('DOWN')
            ? 'DOWN'
            : statuses.includes('DEGRADED')
              ? 'DEGRADED'
              : 'OPERATIONAL';

          nodes.push({
            id: key,
            type: 'groupCluster',
            data: {
              name: grp?.name || 'Group',
              serviceCount: members.length,
              worstStatus,
              groupId: grpId,
            },
            position: { x: 0, y: 0 },
          });
        } else {
          const n = members[0];
          nodes.push({
            id: n.id,
            type: 'serviceNode',
            data: {
              ...n,
              isProbableOrigin: n.id === probableOriginId,
              isSelected: n.id === selectedNodeId,
              isHighlighted: highlightedSet.has(n.id),
              isDimmed:
                (query && !n.name.toLowerCase().includes(query)) ||
                (highlightBlast && highlightedSet.size > 0 && !highlightedSet.has(n.id)),
            },
            position: { x: 0, y: 0 },
          });
        }
      }

      const edgeSet = new Set();
      const edges = [];
      for (const e of rawEdges) {
        const s = nodeToCluster.get(e.fromServiceId);
        const t = nodeToCluster.get(e.toServiceId);
        if (!s || !t || s === t) continue;
        const ek = `${s}->${t}`;
        if (edgeSet.has(ek)) continue;
        edgeSet.add(ek);
        edges.push({
          id: ek,
          source: s,
          target: t,
          animated: e.strength === 'HARD',
          style: {
            stroke: e.strength === 'HARD' ? '#ef4444' : '#94a3b8',
            strokeDasharray: e.strength === 'SOFT' ? '5 5' : undefined,
            strokeWidth: 2,
          },
          markerEnd: { type: MarkerType.ArrowClosed },
          label: e.type,
        });
      }

      return { rfNodes: layoutWithDagre(nodes, edges), rfEdges: edges };
    }

    const nodes = rawNodes.map((n) => {
      const matchesSearch =
        !query || n.name.toLowerCase().includes(query) || n.url?.toLowerCase().includes(query);
      const matchesBlast = !highlightBlast || highlightedSet.size === 0 || highlightedSet.has(n.id);
      return {
        id: n.id,
        type: 'serviceNode',
        data: {
          ...n,
          isProbableOrigin: n.id === probableOriginId,
          isSelected: n.id === selectedNodeId,
          isHighlighted: highlightedSet.has(n.id),
          isDimmed: !matchesSearch || !matchesBlast,
        },
        position: { x: 0, y: 0 },
      };
    });

    const edges = rawEdges.map((e) => {
      const isBlastEdge =
        highlightBlast && highlightedSet.has(e.fromServiceId) && highlightedSet.has(e.toServiceId);
      const isHard = e.strength === 'HARD';
      return {
        id: e.id,
        source: e.fromServiceId,
        target: e.toServiceId,
        data: e,
        label: `${e.type} (${e.strength})`,
        animated: isBlastEdge || isHard,
        style: {
          stroke: isBlastEdge ? '#dc2626' : isHard ? '#6366f1' : '#94a3b8',
          strokeDasharray: isHard ? undefined : '5 5',
          strokeWidth: isBlastEdge ? 3 : 1.75,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isBlastEdge ? '#dc2626' : isHard ? '#6366f1' : '#94a3b8',
        },
      };
    });

    return { rfNodes: layoutWithDagre(nodes, edges), rfEdges: edges };
  }, [graphData, clusterByGroup, searchTerm, selectedNodeId, highlightBlast, highlightedSet]);

  const selectedNode = useMemo(() => {
    if (!selectedNodeId || !graphData?.nodes) return null;
    return graphData.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [selectedNodeId, graphData]);

  const timelineEvents = graphData?.timeline || [];
  const probableOrigin = graphData?.analysis?.originRanking?.probableOrigin || null;

  const handleConnect = async (connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    try {
      await dependenciesApi.create({
        fromServiceId: connection.source,
        toServiceId: connection.target,
        type: 'SYNC',
        strength: 'HARD',
        source: 'MANUAL',
      });
      await fetchGraph();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to add dependency');
    }
  };

  const handleCreateDependency = async (e) => {
    e.preventDefault();
    if (!newDep.fromServiceId || !newDep.toServiceId) return;
    setSubmitting(true);
    try {
      await dependenciesApi.create({ ...newDep, source: 'MANUAL' });
      setShowAddModal(false);
      setNewDep({ fromServiceId: '', toServiceId: '', type: 'SYNC', strength: 'HARD' });
      await fetchGraph();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to create dependency');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEdge = async (edgeId) => {
    try {
      await dependenciesApi.delete(edgeId);
      setSelectedEdge(null);
      await fetchGraph();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to delete dependency');
    }
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payloadData = importFormat === 'json' ? JSON.parse(importText) : importText;
      await dependenciesApi.bulkImport({ format: importFormat, data: payloadData });
      setShowImportModal(false);
      await fetchGraph();
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Bulk import failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTimeSliderChange = (idx) => {
    if (idx < 0 || idx >= timelineEvents.length) {
      setSelectedTimeIso('');
      setSearchParams({});
      return;
    }
    const iso = new Date(timelineEvents[idx].recordedAt).toISOString();
    setSelectedTimeIso(iso);
    setSearchParams({ at: iso });
  };

  return (
    <div className="space-y-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-indigo-600" />
            Service Dependency Map & Blast Radius
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Trace health propagation, single points of failure, probable outage origins, and
            time-travel snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowImportModal(true)}>
            <Upload className="w-3.5 h-3.5 mr-1.5" /> Import CSV/JSON
          </Button>
          <Button variant="primary" size="sm" onClick={() => setShowAddModal(true)}>
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Dependency
          </Button>
          <Button variant="ghost" size="sm" onClick={fetchGraph} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Filters & Controls Bar */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search services..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
        </div>

        <select
          value={environment}
          onChange={(e) => setEnvironment(e.target.value)}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="">All Environments</option>
          <option value="prod">prod</option>
          <option value="staging">staging</option>
          <option value="dev">dev</option>
          <option value="test">test</option>
        </select>

        <select
          value={serviceGroupId}
          onChange={(e) => setServiceGroupId(e.target.value)}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
        >
          <option value="">All Service Groups</option>
          {(graphData?.groups || []).map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setClusterByGroup((v) => !v)}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 ${
            clusterByGroup
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Cluster Groups
        </button>

        {selectedNodeId && (
          <button
            type="button"
            onClick={() => setHighlightBlast((v) => !v)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 ${
              highlightBlast
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Highlight Blast Radius
          </button>
        )}
      </div>

      {/* Probable Origin & Cycle Alerts */}
      {probableOrigin && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <div>
              <span className="font-bold text-red-800 dark:text-red-300">
                Probable Origin Detected: {probableOrigin.serviceName}
              </span>
              <span className="text-red-700 dark:text-red-400 ml-2">
                {probableOrigin.reasoning}
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setSelectedNodeId(probableOrigin.serviceId);
              setHighlightBlast(true);
            }}
          >
            Inspect Blast Radius
          </Button>
        </div>
      )}

      {graphData?.analysis?.hasCycles && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {graphData.analysis.cycles.length} dependency cycle(s) detected via strongly connected
            components.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Time Travel Slider */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Clock className="w-4 h-4 text-indigo-500" />
          <span>Time Travel:</span>
          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
            {selectedTimeIso ? new Date(selectedTimeIso).toLocaleString() : 'Live (Now)'}
          </span>
        </div>

        {timelineEvents.length > 0 ? (
          <div className="flex-1 flex items-center gap-3 min-w-[220px]">
            <input
              type="range"
              min={0}
              max={timelineEvents.length}
              value={
                selectedTimeIso
                  ? Math.max(
                      0,
                      timelineEvents.findIndex(
                        (t) => new Date(t.recordedAt).toISOString() === selectedTimeIso
                      )
                    )
                  : timelineEvents.length
              }
              onChange={(e) => {
                const idx = Number(e.target.value);
                if (idx >= timelineEvents.length) handleTimeSliderChange(-1);
                else handleTimeSliderChange(idx);
              }}
              className="flex-1 accent-indigo-600"
            />
            {selectedTimeIso && (
              <Button size="sm" variant="ghost" onClick={() => handleTimeSliderChange(-1)}>
                Return to Live
              </Button>
            )}
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            No historical status transitions recorded yet.
          </span>
        )}
      </div>

      {/* Main Graph + Inspector Split */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 flex-1 min-h-[540px]">
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden relative min-h-[520px]">
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            onNodeClick={(_evt, node) => {
              if (node.type === 'groupCluster') {
                setClusterByGroup(false);
                setServiceGroupId(node.data.groupId);
                return;
              }
              setSelectedEdge(null);
              setSelectedNodeId(node.id);
              setHighlightBlast(true);
            }}
            onEdgeClick={(_evt, edge) => {
              setSelectedNodeId(null);
              setSelectedEdge(edge.data || edge);
            }}
            onConnect={handleConnect}
            fitView
          >
            <Background gap={16} size={1} />
            <Controls />
            <MiniMap />
          </ReactFlow>
        </div>

        {/* Right Inspector Panel */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 overflow-y-auto max-h-[600px]">
          {selectedNode ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {selectedNode.name}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedNode.environment} · {selectedNode.criticality} · Layer{' '}
                    {selectedNode.layer}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Own Status:</span>
                  <span className="font-bold">{selectedNode.ownStatus}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Effective Status:</span>
                  <span className="font-bold">{selectedNode.effectiveStatus}</span>
                </div>
              </div>

              {selectedNode.propagationReason?.causes?.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase text-slate-400">
                    Propagation Reason Chain
                  </p>
                  {selectedNode.propagationReason.causes.map((c, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[11px]"
                    >
                      <span className="font-semibold">{c.serviceName}</span> ({c.strength} {c.type})
                      is <span className="font-bold">{c.dependencyEffectiveStatus}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Open Incidents */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase text-slate-400">
                  Open Incidents ({selectedNode.openIncidents?.length || 0})
                </p>
                {(selectedNode.openIncidents || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No active incidents.</p>
                ) : (
                  selectedNode.openIncidents.map((inc) => (
                    <Link
                      key={inc.id}
                      to={`/incidents/${inc.id}`}
                      className="block p-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs hover:bg-red-100/70"
                    >
                      <div className="font-semibold text-red-700 dark:text-red-300">
                        {inc.title}
                      </div>
                      <div className="text-[10px] text-red-600 dark:text-red-400">
                        {inc.severity} · {inc.status}
                      </div>
                    </Link>
                  ))
                )}
              </div>

              {/* Blast Radius */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase text-slate-400">
                  Blast Radius ({blastRadius?.totalImpacted ?? 0} affected)
                </p>
                {(blastRadius?.impacted || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No upstream dependents affected.</p>
                ) : (
                  <div className="space-y-1.5">
                    {blastRadius.impacted.map((imp) => (
                      <div
                        key={imp.serviceId}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold">{imp.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Depth {imp.depth} · {imp.criticality}
                          </div>
                        </div>
                        <Badge variant={imp.strength === 'HARD' ? 'danger' : 'warning'}>
                          {imp.strength}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to={`/services/${selectedNode.id}`}
                className="block text-center text-xs font-semibold text-indigo-600 hover:underline pt-2"
              >
                View Service Details →
              </Link>
            </div>
          ) : selectedEdge ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Dependency Edge
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedEdge(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs space-y-1.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div>
                  <span className="text-slate-500">Type:</span>{' '}
                  <span className="font-semibold">{selectedEdge.type}</span>
                </div>
                <div>
                  <span className="text-slate-500">Strength:</span>{' '}
                  <span className="font-semibold">{selectedEdge.strength}</span>
                </div>
                <div>
                  <span className="text-slate-500">Source:</span>{' '}
                  <span className="font-semibold">{selectedEdge.source || 'MANUAL'}</span>
                </div>
                <div>
                  <span className="text-slate-500">Confidence:</span>{' '}
                  <span className="font-semibold">{selectedEdge.confidence ?? 1}</span>
                </div>
                {selectedEdge.lastSeenAt && (
                  <div>
                    <span className="text-slate-500">Last Seen:</span>{' '}
                    <span className="font-semibold">
                      {new Date(selectedEdge.lastSeenAt).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
              {selectedEdge.id && (
                <Button
                  variant="danger"
                  size="sm"
                  className="w-full"
                  onClick={() => handleDeleteEdge(selectedEdge.id)}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Remove Dependency
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Graph Summary
              </h3>
              <div className="text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Services:</span>
                  <span className="font-bold">{graphData?.nodes?.length || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dependencies:</span>
                  <span className="font-bold">{graphData?.edges?.length || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SPOFs Detected:</span>
                  <span className="font-bold">{graphData?.analysis?.spofs?.length || 0}</span>
                </div>
              </div>
              {(graphData?.analysis?.spofs || []).length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-semibold uppercase text-purple-600 dark:text-purple-400">
                    Single Points of Failure
                  </p>
                  {graphData.analysis.spofs.map((spof) => (
                    <button
                      key={spof.serviceId}
                      type="button"
                      onClick={() => {
                        setSelectedNodeId(spof.serviceId);
                        setHighlightBlast(true);
                      }}
                      className="w-full text-left p-2 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/50 text-[11px] hover:bg-purple-100"
                    >
                      <div className="font-bold text-purple-900 dark:text-purple-200">
                        {spof.name}
                      </div>
                      <div className="text-purple-700 dark:text-purple-400">{spof.reason}</div>
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-slate-400 pt-2">
                Click any node to inspect blast radius and incidents, click an edge for details, or
                drag from a node handle to add a dependency.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Add Dependency Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDependency}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Add Service Dependency</h3>
              <button type="button" onClick={() => setShowAddModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Dependent Service (From)</label>
                <select
                  required
                  value={newDep.fromServiceId}
                  onChange={(e) => setNewDep({ ...newDep, fromServiceId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">Select service...</option>
                  {(graphData?.nodes || []).map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.environment})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">Depends On (To)</label>
                <select
                  required
                  value={newDep.toServiceId}
                  onChange={(e) => setNewDep({ ...newDep, toServiceId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="">Select target dependency...</option>
                  {(graphData?.nodes || []).map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.environment})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Type</label>
                  <select
                    value={newDep.type}
                    onChange={(e) => setNewDep({ ...newDep, type: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="SYNC">SYNC</option>
                    <option value="ASYNC">ASYNC</option>
                    <option value="DATABASE">DATABASE</option>
                    <option value="EXTERNAL">EXTERNAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Strength</label>
                  <select
                    value={newDep.strength}
                    onChange={(e) => setNewDep({ ...newDep, strength: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="HARD">HARD</option>
                    <option value="SOFT">SOFT</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAddModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting ? 'Saving...' : 'Create Dependency'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleBulkImport}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Bulk Import Dependencies</h3>
              <button type="button" onClick={() => setShowImportModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setImportFormat('csv')}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  importFormat === 'csv'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => setImportFormat('json')}
                className={`px-3 py-1 rounded-lg font-semibold ${
                  importFormat === 'json'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800'
                }`}
              >
                JSON
              </button>
            </div>

            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full p-3 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowImportModal(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                {submitting ? 'Importing...' : 'Import'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
export default DependencyMapPage;
