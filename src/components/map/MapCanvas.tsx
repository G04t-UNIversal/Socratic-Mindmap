import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  applyNodeChanges,
  useReactFlow,
  type Node,
  type Edge,
  type NodeChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Maximize2, Plus, Library, Loader2, ArrowRight, ChevronDown, StickyNote } from "lucide-react";
import { tutorTurn } from "@/lib/tutor.functions";
import { findExcerpts } from "@/lib/sources";
import type { Intake, TutorInput } from "@/lib/tutor-types";
import { AskBar, TutorPanel } from "./TutorPanel";
import {
  useSessions,
  addNode,
  continueWithGoal,
  startFocus,
  endFocus,
  intakeText,
  applyTutor,
  deleteNode,
  hiddenIds,
  mapSummary,
  patchNode,
  recentExchanges,
  patchCard,
  removeCard,
  type NodeKind,
  type Session,
} from "@/lib/session-store";
import { MapCtx, type MapActions } from "./map-context";
import { ConceptNode, OrganicEdge, type ConceptData } from "./nodes";
import { CARD_MIME, NoteNode, TutorBoxNode, type BoxData, type NoteData } from "./canvas-boxes";
import { CardShelf } from "./CardShelf";
import { cn } from "@/lib/utils";

const nodeTypes = { concept: ConceptNode, tutorbox: TutorBoxNode, note: NoteNode };
/** how far right of a node's centre the tutor box starts */
const BOX_OFFSET: Record<NodeKind, number> = { root: 165, trunk: 130, branch: 115, leaf: 105, prereq: 115, answer: 125 };
const edgeTypes = { organic: OrganicEdge };

export function MapCanvas({ sessionId }: { sessionId: string }) {
  return (
    <ReactFlowProvider>
      <Inner sessionId={sessionId} />
    </ReactFlowProvider>
  );
}

function Inner({ sessionId }: { sessionId: string }) {
  const session = useSessions((s) => s.sessions[sessionId]);
  const update = useSessions((s) => s.update);
  const navigate = useNavigate();
  const call = useServerFn(tutorTurn);
  const rf = useReactFlow();
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditing] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const [thinkingOn, setThinkingOn] = useState<string | null>(null);
  const [boxFolded, setBoxFolded] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const started = useRef(false);

  const get = () => useSessions.getState().sessions[sessionId];
  const mut = useCallback((fn: (s: Session) => Session) => update(sessionId, fn), [update, sessionId]);

  const run = useCallback(
    async (input: Omit<TutorInput, "goal" | "intake" | "criteria" | "criteriaMet" | "map" | "recent">, answerNodeId?: string, question?: string) => {
      const s = get();
      if (!s) return;
      setBusy(true);
      setThinkingOn(input.activeNodeId && s.nodes.some((n) => n.id === input.activeNodeId) ? input.activeNodeId : null);
      try {
        const nodeLabel = s.nodes.find((n) => n.id === input.activeNodeId)?.label ?? "";
        const excerpts = s.sources?.length
          ? await findExcerpts(s.id, [s.focus?.goal, nodeLabel, input.question, input.answer].filter(Boolean).join(" "))
          : undefined;
        const res = await call({
          data: {
            ...input,
            subject: s.goal,
            goal: s.focus?.goal ?? `Explore the subject freely: ${s.goal}`,
            examDate: s.examDate ?? undefined,
            outline: input.mode === "plan_subject" ? (s.outline ?? undefined) : undefined,
            excerpts,
            intake: intakeText(s.intake),
            criteria: s.criteria,
            criteriaMet: s.criteriaMet,
            map: mapSummary(s),
            recent: recentExchanges(s),
          },
        });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        mut((cur) => applyTutor(cur, res.data, { mode: input.mode, activeNodeId: input.activeNodeId, answerNodeId, question: question ?? input.question, answer: input.answer }));
      } catch (e) {
        console.error(e);
        toast.error("Couldn't reach the tutor. Try again.");
      } finally {
        setBusy(false);
        setThinkingOn(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [call, mut],
  );

  // start session: plant root + ask AI for trunk
  useEffect(() => {
    if (!session || !session.intake || started.current || session.nodes.length > 0) return;
    started.current = true;
    mut((s) => ({
      ...s,
      nodes: [{ id: "root", label: s.goal, kind: "root", status: "active", x: 0, y: 0, parentId: null, questions: [] }],
    }));
    void run({ mode: "plan_subject" }).then(() => setTimeout(() => rf.fitView({ padding: 0.35, duration: 600 }), 80));
  }, [session, mut, run, rf]);

  const actions: MapActions = useMemo(
    () => ({
      busy,
      selectedId,
      editingId,
      setEditing,
      rename: (id, label) => mut((s) => patchNode(s, id, { label })),
      addChild: (id) => {
        let newId = "";
        mut((s) => {
          const [nid, s1] = addNode(s, id, "New idea");
          newId = nid;
          return patchNode(s1, id, { collapsed: false });
        });
        setTimeout(() => {
          setSelectedId(newId);
          setEditing(newId);
        }, 30);
      },
      toggleCollapse: (id) => mut((s) => patchNode(s, id, { collapsed: !s.nodes.find((n) => n.id === id)?.collapsed })),
      remove: (id) => {
        mut((s) => deleteNode(s, id));
        setSelectedId(null);
      },
      accept: (id) => mut((s) => patchNode(s, id, { ghost: false })),
      askAbout: (id) => {
        mut((s) => ({ ...patchNode(s, id, { ghost: false }), wrap: null }));
        void run({ mode: "focus", activeNodeId: id });
      },
      answer: (text) => {
        const s = get();
        if (!s?.pending) return;
        const { nodeId, question } = s.pending;
        mut((cur) => {
          const n = cur.nodes.find((x) => x.id === nodeId);
          const withQ = patchNode(cur, nodeId, {
            ghost: false,
            questions: [...(n?.questions ?? []), { q: question, a: text }],
          });
          return { ...withQ, pending: null };
        });
        void run({ mode: "answer", activeNodeId: nodeId, question, answer: text });
      },
      explain: () => {
        const s = get();
        if (!s?.pending) return;
        const { nodeId, question } = s.pending;
        mut((cur) => {
          const n = cur.nodes.find((x) => x.id === nodeId);
          return { ...patchNode(cur, nodeId, { ghost: false, questions: [...(n?.questions ?? []), { q: question }] }), pending: null };
        });
        void run({ mode: "explain", activeNodeId: nodeId, question });
      },
      freeAsk: (text) => {
        const s = get();
        const active = selectedId ?? s?.pending?.nodeId ?? "root";
        void run({ mode: "ask", activeNodeId: active, answer: text }, undefined, text);
      },
      resume: () => {
        const s = get();
        if (!s) return;
        mut((cur) => ({ ...cur, freeAnswer: null }));
        if (s.pending) setBoxFolded(false);
        else void run({ mode: "next" });
      },
      closeFree: () => mut((cur) => ({ ...cur, freeAnswer: null })),
      toggleBoxFold: () => setBoxFolded((f) => !f),
      placeCard: (id, pos) =>
        mut((s) => {
          const c = s.cards?.find((x) => x.id === id);
          if (!c) return s;
          if (pos) return patchCard(s, id, { placed: pos, folded: false });
          const n = s.nodes.find((x) => x.id === c.nodeId) ?? s.nodes[0];
          const already = (s.cards ?? []).filter((x) => x.placed && x.nodeId === c.nodeId).length;
          return patchCard(s, id, { placed: { x: (n?.x ?? 0) + 140 + already * 30, y: (n?.y ?? 0) + 90 + already * 40 }, folded: false });
        }),
      unplaceCard: (id) => mut((s) => patchCard(s, id, { placed: null })),
      toggleCardFold: (id) => mut((s) => patchCard(s, id, { folded: !s.cards?.find((c) => c.id === id)?.folded })),
      deleteCard: (id) => mut((s) => removeCard(s, id)),
      dismiss: () =>
        mut((s) => {
          if (!s.pending) return s;
          const n = s.nodes.find((x) => x.id === s.pending!.nodeId);
          return {
            ...patchNode(s, s.pending.nodeId, { questions: [...(n?.questions ?? []), { q: s.pending.question }] }),
            pending: null,
            lastFeedback: null,
          };
        }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, selectedId, editingId, mut, run],
  );

  /* ---- derive React Flow nodes/edges, keep local copy for measurements & drag ---- */
  const derived = useMemo(() => {
    if (!session) return { nodes: [] as Node[], edges: [] as Edge[] };
    const hidden = hiddenIds(session);
    const depth = new Map<string, number>();
    const dOf = (id: string): number => {
      if (depth.has(id)) return depth.get(id)!;
      const n = session.nodes.find((x) => x.id === id);
      const d = !n?.parentId ? 0 : dOf(n.parentId) + 1;
      depth.set(id, d);
      return d;
    };
    const nodes: Node[] = session.nodes
      .filter((n) => !hidden.has(n.id))
      .map((n) => ({
        id: n.id,
        type: "concept",
        position: { x: n.x, y: n.y },
        origin: [0.5, 0.5] as [number, number],
        selected: n.id === selectedId,
        style: { opacity: highlight && !highlight.has(n.id) ? 0.28 : 1 },
        data: {
          node: n,
          childCount: session.nodes.filter((c) => c.parentId === n.id).length,
          depth: dOf(n.id),
          asking: session.pending?.nodeId === n.id,
        } satisfies ConceptData,
      }));
    // tutor box floats next to the concept being taught
    const anchorId = busy ? thinkingOn : (session.freeAnswer?.nodeId ?? session.pending?.nodeId ?? null);
    const anchor = anchorId ? session.nodes.find((n) => n.id === anchorId) : undefined;
    if (anchor) {
      let box: BoxData | null = null;
      if (busy) box = { kind: "thinking", label: anchor.label };
      else if (session.freeAnswer)
        box = { kind: "free", label: anchor.label, q: session.freeAnswer.q, a: session.freeAnswer.a, visual: session.freeAnswer.visual ?? null, folded: boxFolded, hasPending: !!session.pending };
      else if (session.pending)
        box = {
          kind: "ask",
          label: anchor.label,
          question: session.pending.question,
          explanation: session.pending.explanation ?? anchor.explanation ?? null,
          visual: session.pending.visual ?? anchor.visual ?? null,
          feedback: session.lastFeedback,
          folded: boxFolded,
        };
      if (box)
        nodes.push({
          id: "__tutor",
          type: "tutorbox",
          position: { x: anchor.x + BOX_OFFSET[anchor.kind] + (anchor.detail ? 15 : 0), y: anchor.y },
          origin: [0, 0.5],
          draggable: false,
          selectable: false,
          zIndex: 1000,
          data: box,
        });
    }
    const visibleIds = new Set(nodes.map((n) => n.id));
    const noteEdges: Edge[] = [];
    for (const c of session.cards ?? []) {
      if (!c.placed) continue;
      const label = session.nodes.find((n) => n.id === c.nodeId)?.label ?? "";
      nodes.push({ id: `card:${c.id}`, type: "note", position: c.placed, zIndex: 500, selectable: false, data: { card: c, label } satisfies NoteData });
      if (visibleIds.has(c.nodeId))
        noteEdges.push({ id: `ce-${c.id}`, source: c.nodeId, target: `card:${c.id}`, type: "organic", selectable: false, data: { kind: "note", depth: 3, label: null } });
    }
    const edges: Edge[] = session.edges
      .filter((e) => !hidden.has(e.source) && !hidden.has(e.target))
      .map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: "organic",
        selectable: false,
        data: { kind: e.kind, depth: dOf(e.source), label: e.label ?? null },
      }));
    return { nodes, edges: [...edges, ...noteEdges] };
  }, [session, selectedId, highlight, busy, thinkingOn, boxFolded]);

  const [rfNodes, setRfNodes] = useState<Node[]>([]);
  useEffect(() => {
    setRfNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return derived.nodes.map((n) => {
        const old = byId.get(n.id);
        return old?.measured ? { ...n, measured: old.measured } : n;
      });
    });
  }, [derived.nodes]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setRfNodes((nds) => applyNodeChanges(changes.filter((c) => c.type !== "select" && c.type !== "remove"), nds));
  }, []);

  // pan to the active question
  const boxAnchor = session?.freeAnswer?.nodeId ?? session?.pending?.nodeId;
  const boxKey = session?.freeAnswer?.q ?? session?.pending?.question;
  useEffect(() => {
    setBoxFolded(false);
    if (!boxAnchor) return;
    const n = get()?.nodes.find((x) => x.id === boxAnchor);
    if (n) rf.setCenter(n.x + BOX_OFFSET[n.kind] + 160, n.y + 40, { zoom: Math.max(rf.getZoom(), 0.85), duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxAnchor, boxKey]);

  if (!session) {
    return (
      <div className="grid h-screen place-items-center bg-background text-center">
        <div>
          <p className="font-display text-2xl">This map isn't here.</p>
          <Link to="/" className="mt-3 inline-block text-primary underline">
            Start a new one
          </Link>
        </div>
      </div>
    );
  }

  if (!session.intake && session.nodes.length === 0) {
    return <IntakeCard goal={session.goal} onDone={(i) => mut((s) => ({ ...s, intake: i }))} />;
  }

  const ghosts = session.nodes.filter((n) => n.ghost);
  const panelId = selectedId;
  const panelNode = panelId ? (session.nodes.find((n) => n.id === panelId) ?? null) : null;
  const keepGoing = (goal: string) => {
    mut((s) => continueWithGoal(s, goal));
    void run({ mode: "session", activeNodeId: session.pending?.nodeId });
  };
  const startSession = (goal: string, nodeId?: string) => {
    setHighlight(null);
    mut((s) => startFocus(s, goal, Date.now()));
    void run({ mode: "session", activeNodeId: nodeId });
  };
  const canContinue = !busy && !session.pending && !session.wrap && ghosts.length === 0 && !!session.focus;
  const selectedNode = selectedId ? session.nodes.find((n) => n.id === selectedId) : undefined;

  return (
    <MapCtx.Provider value={actions}>
      <div
        className="paper relative h-screen w-full overflow-hidden"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(CARD_MIME)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }
        }}
        onDrop={(e) => {
          const id = e.dataTransfer.getData(CARD_MIME);
          if (!id) return;
          e.preventDefault();
          const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
          actions.placeCard(id, { x: p.x - 125, y: p.y - 20 });
        }}
      >
        <ReactFlow
          nodes={rfNodes}
          edges={derived.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_, n) => n.type === "concept" && setSelectedId(n.id)}
          onPaneClick={() => {
            setSelectedId(null);
            setEditing(null);
          }}
          onNodeDragStop={(_, n) => {
            if (n.type === "note") mut((s) => patchCard(s, n.id.slice(5), { placed: { x: n.position.x, y: n.position.y } }));
            if (n.type !== "concept") return;
            mut((s) => patchNode(s, n.id, { x: n.position.x, y: n.position.y }));
          }}
          minZoom={0.2}
          maxZoom={2}
          fitView
          fitViewOptions={{ padding: 0.35 }}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          deleteKeyCode={null}
        >
          <Background variant={BackgroundVariant.Dots} gap={28} size={1} color="var(--paper-dot)" />
        </ReactFlow>

        {/* Goal bar */}
        <GoalBar
          session={session}
          busy={busy}
          selected={selectedNode && selectedNode.kind !== "root" ? selectedNode : undefined}
          onStart={startSession}
          onEnd={() => mut((s) => endFocus(s))}
          highlight={highlight}
          onHighlight={setHighlight}
        />
        <TutorPanel
          session={session}
          node={panelNode}
          busy={busy}
          onAsk={actions.askAbout}
          onFreeAsk={actions.freeAsk}
          onClose={() => setSelectedId(null)}
        />
        {shelfOpen && (
          <CardShelf
            session={session}
            onClose={() => setShelfOpen(false)}
            onPlace={(id) => actions.placeCard(id)}
            onUnplace={actions.unplaceCard}
            onDelete={actions.deleteCard}
          />
        )}

        {/* Toolbar */}
        <div className="absolute bottom-5 left-5 flex flex-col gap-1.5 rounded-2xl border bg-card/90 p-1.5 shadow-paper backdrop-blur">
          <IconBtn label="Conversation cards" onClick={() => setShelfOpen((o) => !o)}>
            <span className="relative">
              <StickyNote className="h-4 w-4" />
              {(session.cards?.length ?? 0) > 0 && (
                <span className="absolute -right-2.5 -top-2 min-w-4 rounded-full bg-primary px-1 text-[9px] font-bold leading-4 text-primary-foreground">
                  {session.cards!.length}
                </span>
              )}
            </span>
          </IconBtn>
          <IconBtn label="Fit view" onClick={() => rf.fitView({ padding: 0.3, duration: 500 })}>
            <Maximize2 className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="New subject" onClick={() => navigate({ to: "/" })}>
            <Plus className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="All maps" onClick={() => navigate({ to: "/", hash: "maps" })}>
            <Library className="h-4 w-4" />
          </IconBtn>
        </div>

        {/* Legend */}
        <div className={cn("absolute bottom-5 right-5 hidden gap-3 rounded-full border bg-card/80 px-4 py-1.5 text-xs text-muted-foreground backdrop-blur", !panelNode && "md:flex")}>
          <Legend c="bg-muted-foreground/40" t="unexplored" />
          <Legend c="bg-primary" t="in progress" />
          <Legend c="bg-sage" t="understood" />
          <Legend c="bg-amber" t="needs review" />
        </div>

        {/* Center action strip */}
        <div className={cn("absolute inset-x-0 bottom-6 flex justify-center px-4 md:pr-[390px]", panelNode && "max-md:hidden")}>
          {busy && !panelNode && !thinkingOn && (
            <div className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-paper">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              {session.criteria.length === 0 ? "Sketching the big picture…" : "Thinking…"}
            </div>
          )}
          {!busy && ghosts.length > 0 && (
            <div className="flex items-center gap-3 rounded-full border bg-card px-2 py-2 pl-5 text-sm shadow-paper">
              <span className="text-muted-foreground">Edit or remove any branch, then</span>
              <button
                type="button"
                onClick={() => {
                  mut((s) => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, ghost: false })) }));
                  if (session.focus) void run({ mode: "next" });
                }}
                className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 font-medium text-primary-foreground"
              >
                Begin <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
          {!busy && ghosts.length === 0 && !panelNode && session.nodes.length > 1 && !session.wrap && (
            <div className="w-full max-w-md"><AskBar onAsk={actions.freeAsk} onResume={canContinue || session.pending ? actions.resume : undefined} /></div>
          )}
          {session.wrap && !busy && (
            <div className="bubble-in max-w-lg rounded-2xl border-2 border-sage bg-card p-5 shadow-bubble">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sage">Session goal reached</p>
              <p className="mt-1 font-display text-lg leading-snug">{session.wrap.summary}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {session.wrap.nextInquiry && (
                  <button
                    type="button"
                    onClick={() => keepGoing(session.wrap!.nextInquiry!)}
                    className="rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground"
                  >
                    Next session: {session.wrap.nextInquiry}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => mut((s) => endFocus(s))}
                  className="rounded-full border px-4 py-1.5 text-sm"
                >
                  End session, explore freely
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </MapCtx.Provider>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-xl text-foreground/75 hover:bg-secondary hover:text-foreground"
    >
      {children}
    </button>
  );
}

function Legend({ c, t }: { c: string; t: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-2 w-2 rounded-full", c)} />
      {t}
    </span>
  );
}

function GoalBar({
  session,
  busy,
  selected,
  onStart,
  onEnd,
  highlight,
  onHighlight,
}: {
  session: Session;
  busy: boolean;
  selected?: { id: string; label: string } | undefined;
  onStart: (goal: string, nodeId?: string) => void;
  onEnd: () => void;
  highlight: Set<string> | null;
  onHighlight: (s: Set<string> | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [goal, setGoal] = useState("");
  const history = session.history ?? [];
  const submit = (g: string, nodeId?: string) => {
    if (!g.trim()) return;
    onStart(g.trim(), nodeId);
    setGoal("");
    setStarting(false);
  };
  return (
    <div className="pointer-events-none absolute left-4 right-4 top-3 flex justify-center md:right-[400px]">
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border bg-card/90 shadow-paper backdrop-blur">
        <div className="flex items-center gap-2 px-4 py-2">
          <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <span className="shrink-0 font-display text-[15px] font-medium">{session.goal}</span>
            {session.focus && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="truncate text-sm text-primary">{session.restatedGoal ?? session.focus.goal}</span>
                <span className="flex shrink-0 gap-1">
                  {session.criteria.map((_, i) => (
                    <span key={i} className={cn("h-2 w-2 rounded-full", session.criteriaMet.includes(i) ? "bg-sage" : "bg-muted-foreground/30")} />
                  ))}
                </span>
              </>
            )}
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
          </button>
          {session.focus ? (
            <button type="button" onClick={onEnd} disabled={busy} className="shrink-0 rounded-full border px-3 py-1 text-xs hover:border-primary disabled:opacity-40">
              End session
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStarting((v) => !v)}
              disabled={busy || session.nodes.length < 2}
              className="shrink-0 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-40"
            >
              Start a focus session
            </button>
          )}
        </div>
        {starting && !session.focus && (
          <div className="space-y-2 border-t px-4 py-3 text-sm">
            <p className="text-muted-foreground">What do you want to learn in this session?</p>
            {selected && (
              <button type="button" onClick={() => submit(`Understand ${selected.label}`, selected.id)} className="rounded-full border border-dashed border-primary px-3 py-1 text-xs">
                Focus on “{selected.label}”
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(goal, selected?.id);
              }}
              className="flex gap-2"
            >
              <input
                autoFocus
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g. I want to learn determinants"
                className="flex-1 rounded-xl border bg-background px-3 py-1.5 outline-none focus:border-primary"
              />
              <button type="submit" disabled={!goal.trim()} className="rounded-full bg-primary px-3 text-primary-foreground disabled:opacity-40">
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
        {open && (
          <div className="max-h-[50vh] space-y-2 overflow-y-auto border-t px-4 py-3 text-sm">
            {session.focus && session.criteria.length > 0 && (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">This session is done when</p>
                <ul className="space-y-1">
                  {session.criteria.map((c, i) => (
                    <li key={i} className={cn(session.criteriaMet.includes(i) ? "text-foreground" : "text-muted-foreground")}>
                      {session.criteriaMet.includes(i) ? "✓ " : "○ "}
                      {c}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(session.sources?.length ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">Using: {session.sources!.map((x) => `${x.name} (${x.pages} pp.)`).join(", ")}</p>
            )}
            <p className="pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-sage">Past sessions</p>
            {history.length === 0 ? (
              <p className="text-muted-foreground">None yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {history.map((h, i) => {
                  const on = highlight && h.nodeIds.length > 0 && h.nodeIds.every((id) => highlight.has(id));
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => onHighlight(on || !h.nodeIds.length ? null : new Set(["root", ...h.nodeIds]))}
                        className={cn("w-full rounded-lg px-2 py-1 text-left hover:bg-secondary", on && "bg-secondary")}
                      >
                        <span className="font-medium">✓ {h.goal}</span>
                        <span className="block text-xs text-muted-foreground">{h.summary}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const LEVELS: { v: Intake["level"]; t: string }[] = [
  { v: "none", t: "Totally new to it" },
  { v: "some", t: "I know some basics" },
  { v: "solid", t: "Fairly solid, want depth" },
];
const PURPOSES = ["A big-picture overview", "Prepare for an exam", "Solve problems", "Deep understanding"];

function IntakeCard({ goal, onDone }: { goal: string; onDone: (i: Intake) => void }) {
  const [level, setLevel] = useState<Intake["level"] | null>(null);
  const [purpose, setPurpose] = useState<string | null>(null);
  const [focus, setFocus] = useState("");
  const chip = (on: boolean) =>
    cn("rounded-full border px-3.5 py-1.5 text-sm transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary");
  return (
    <div className="paper grid min-h-screen place-items-center px-4 py-10">
      <div className="bubble-in w-full max-w-lg rounded-3xl border bg-card p-6 shadow-paper">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Before we start</p>
        <h1 className="mt-1 font-display text-2xl leading-tight">{goal}</h1>
        <p className="mt-5 text-sm font-medium">How much do you know already?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {LEVELS.map((l) => (
            <button key={l.v} type="button" className={chip(level === l.v)} onClick={() => setLevel(l.v)}>
              {l.t}
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm font-medium">What do you want from this session?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PURPOSES.map((p) => (
            <button key={p} type="button" className={chip(purpose === p)} onClick={() => setPurpose(p)}>
              {p}
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm font-medium">Anything specific to focus on? <span className="text-muted-foreground">(optional)</span></p>
        <input
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="e.g. why reactions release heat"
          className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <button
          type="button"
          disabled={!level || !purpose}
          onClick={() => onDone({ level: level!, purpose: purpose!, focus: focus.trim() })}
          className="mt-6 flex items-center gap-2 rounded-full bg-primary px-5 py-2 font-medium text-primary-foreground disabled:opacity-40"
        >
          Start the map <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
