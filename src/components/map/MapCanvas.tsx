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
import { Maximize2, Plus, Library, Sparkles, Loader2, ArrowRight, ChevronDown } from "lucide-react";
import { tutorTurn } from "@/lib/tutor.functions";
import type { Intake, TutorInput } from "@/lib/tutor-types";
import { AskBar, TutorPanel } from "./TutorPanel";
import {
  useSessions,
  addNode,
  continueWithGoal,
  intakeText,
  applyTutor,
  deleteNode,
  hiddenIds,
  mapSummary,
  patchNode,
  recentExchanges,
  type Session,
} from "@/lib/session-store";
import { MapCtx, type MapActions } from "./map-context";
import { ConceptNode, OrganicEdge, type ConceptData } from "./nodes";
import { cn } from "@/lib/utils";

const nodeTypes = { concept: ConceptNode };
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
  const started = useRef(false);

  const get = () => useSessions.getState().sessions[sessionId];
  const mut = useCallback((fn: (s: Session) => Session) => update(sessionId, fn), [update, sessionId]);

  const run = useCallback(
    async (input: Omit<TutorInput, "goal" | "intake" | "criteria" | "criteriaMet" | "map" | "recent">, answerNodeId?: string, question?: string) => {
      const s = get();
      if (!s) return;
      setBusy(true);
      try {
        const res = await call({
          data: {
            ...input,
            goal: s.goal,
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
        mut((cur) => applyTutor(cur, res.data, { mode: input.mode, activeNodeId: input.activeNodeId, answerNodeId, question }));
      } catch (e) {
        console.error(e);
        toast.error("Couldn't reach the tutor. Try again.");
      } finally {
        setBusy(false);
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
    void run({ mode: "start" }).then(() => setTimeout(() => rf.fitView({ padding: 0.35, duration: 600 }), 80));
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
        if (s.pending) setSelectedId(s.pending.nodeId);
        else void run({ mode: "next" });
      },
      closeFree: () => mut((cur) => ({ ...cur, freeAnswer: null })),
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
        data: {
          node: n,
          childCount: session.nodes.filter((c) => c.parentId === n.id).length,
          depth: dOf(n.id),
          asking: session.pending?.nodeId === n.id,
        } satisfies ConceptData,
      }));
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
    return { nodes, edges };
  }, [session, selectedId]);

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
  const pendingId = session?.pending?.nodeId;
  useEffect(() => {
    if (!pendingId) return;
    const n = get()?.nodes.find((x) => x.id === pendingId);
    if (n) rf.setCenter(n.x + 120, n.y, { zoom: Math.max(rf.getZoom(), 0.85), duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingId, session?.pending?.question]);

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
  const panelId = session.freeAnswer ? (selectedId ?? session.freeAnswer.nodeId) : (session.pending?.nodeId ?? selectedId);
  const panelNode = panelId ? (session.nodes.find((n) => n.id === panelId) ?? null) : null;
  const keepGoing = (goal: string) => {
    mut((s) => continueWithGoal(s, goal));
    void run({ mode: "start" });
  };
  const canContinue = !busy && !session.pending && !session.wrap && ghosts.length === 0 && session.criteria.length > 0;

  return (
    <MapCtx.Provider value={actions}>
      <div className="paper relative h-screen w-full overflow-hidden">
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
        <GoalBar session={session} />
        <TutorPanel
          session={session}
          node={panelNode}
          busy={busy}
          onAnswer={actions.answer}
          onExplain={actions.explain}
          onAsk={actions.askAbout}
          onFreeAsk={actions.freeAsk}
          onResume={actions.resume}
          onCloseFree={actions.closeFree}
          onClose={() => {
            if (session.pending) actions.dismiss();
            setSelectedId(null);
          }}
        />

        {/* Toolbar */}
        <div className="absolute bottom-5 left-5 flex flex-col gap-1.5 rounded-2xl border bg-card/90 p-1.5 shadow-paper backdrop-blur">
          <IconBtn label="Fit view" onClick={() => rf.fitView({ padding: 0.3, duration: 500 })}>
            <Maximize2 className="h-4 w-4" />
          </IconBtn>
          <IconBtn label="New session" onClick={() => navigate({ to: "/" })}>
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
          {busy && !panelNode && (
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
                  void run({ mode: "next" });
                }}
                className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 font-medium text-primary-foreground"
              >
                Begin <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
          {!busy && ghosts.length === 0 && !panelNode && session.criteria.length > 0 && (
            <div className="w-full max-w-md"><AskBar onAsk={actions.freeAsk} /></div>
          )}
          {false && canContinue && (
            <button
              type="button"
              onClick={() => void run({ mode: "next" })}
              className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-paper hover:border-primary"
            >
              <Sparkles className="h-4 w-4 text-primary" /> Continue with the tutor
            </button>
          )}
          {session.wrap && !busy && (
            <div className="bubble-in max-w-lg rounded-2xl border-2 border-sage bg-card p-5 shadow-bubble">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sage">Goal reached</p>
              <p className="mt-1 font-display text-lg leading-snug">{session.wrap.summary}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {session.wrap.nextInquiry && (
                  <button
                    type="button"
                    onClick={() => keepGoing(session.wrap!.nextInquiry!)}
                    className="rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground"
                  >
                    Keep going: {session.wrap.nextInquiry}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => mut((s) => ({ ...s, wrap: null }))}
                  className="rounded-full border px-4 py-1.5 text-sm"
                >
                  Explore freely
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

function GoalBar({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-none absolute left-4 right-4 top-3 flex justify-center md:right-[400px]">
      <div className="pointer-events-auto max-w-xl rounded-2xl border bg-card/90 shadow-paper backdrop-blur">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-4 py-2 text-left">
          <span className="truncate font-display text-[15px]">{session.restatedGoal ?? session.goal}</span>
          <span className="flex shrink-0 gap-1">
            {session.criteria.map((_, i) => (
              <span key={i} className={cn("h-2 w-2 rounded-full", session.criteriaMet.includes(i) ? "bg-sage" : "bg-muted-foreground/30")} />
            ))}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
        </button>
        {open && (
          <div className="space-y-2 border-t px-4 py-3 text-sm">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">Done when</p>
            <ul className="space-y-1">
              {session.criteria.map((c, i) => (
                <li key={i} className={cn(session.criteriaMet.includes(i) ? "text-foreground" : "text-muted-foreground")}>
                  {session.criteriaMet.includes(i) ? "✓ " : "○ "}
                  {c}
                </li>
              ))}
            </ul>
            {(session.pastGoals?.length ?? 0) > 0 && (
              <>
                <p className="pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-sage">Earlier goals on this map</p>
                <ul className="space-y-1 text-muted-foreground">
                  {session.pastGoals!.map((g, i) => (
                    <li key={i}>✓ {g.goal}</li>
                  ))}
                </ul>
              </>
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
