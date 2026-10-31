import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Intake, TutorOutput, Visual } from "./tutor-types";

export type NodeKind = "root" | "trunk" | "branch" | "leaf" | "prereq" | "answer";
export type NodeStatus = "unexplored" | "active" | "understood" | "review";

export interface QA {
  q: string;
  a?: string;
  verdict?: "correct" | "partial" | "incorrect" | null;
  feedback?: string | null;
}

export interface MNode {
  id: string;
  label: string;
  kind: NodeKind;
  status: NodeStatus;
  x: number;
  y: number;
  parentId: string | null;
  ghost?: boolean;
  collapsed?: boolean;
  questions: QA[];
  explanation?: string | null;
  visual?: Visual | null;
  /** one informative sentence shown under lower-level concept labels */
  detail?: string | null;
}

/** A saved exchange. Lives on the side shelf; `placed` puts it on the canvas as a note. */
export interface Card {
  id: string;
  kind: "lesson" | "answer" | "explain" | "ask";
  nodeId: string;
  q: string | null;
  you?: string | null;
  a: string;
  verdict?: QA["verdict"];
  visual?: Visual | null;
  createdAt: number;
  placed?: { x: number; y: number } | null;
  folded?: boolean;
}

export interface MEdge {
  id: string;
  source: string;
  target: string;
  kind: "tree" | "prereq" | "link";
  label?: string | null;
}

export interface Session {
  id: string;
  goal: string;
  intake?: Intake | null;
  pastGoals?: { goal: string; summary: string }[];
  restatedGoal: string | null;
  criteria: string[];
  criteriaMet: number[];
  createdAt: number;
  updatedAt: number;
  nodes: MNode[];
  edges: MEdge[];
  counter: number;
  pending: { nodeId: string; question: string; explanation?: string | null; visual?: Visual | null } | null;
  lastFeedback: { verdict: QA["verdict"]; text: string } | null;
  wrap: { summary: string; nextInquiry: string | null } | null;
  freeAnswer?: { q: string; a: string; visual?: Visual | null; nodeId: string } | null;
  /** current focus session inside this subject map */
  focus?: Focus | null;
  history?: { goal: string; summary: string; nodeIds: string[] }[];
  examDate?: string | null;
  sources?: { name: string; pages: number }[];
  /** chapter list / headings of uploaded sources */
  outline?: string | null;
  cards?: Card[];
}

export interface Focus {
  goal: string;
  startedAt: number;
  startCounter: number;
}

export type SubjectExtra = Pick<Session, "intake" | "examDate" | "sources" | "outline">;

interface StoreState {
  sessions: Record<string, Session>;
  create: (id: string, goal: string, extra?: Partial<SubjectExtra>) => void;
  remove: (id: string) => void;
  update: (id: string, fn: (s: Session) => Session) => void;
}

export const useSessions = create<StoreState>()(
  persist(
    (set) => ({
      sessions: {},
      create: (id, goal, extra = {}) =>
        set((st) => ({
          sessions: {
            ...st.sessions,
            [id]: {
              id,
              goal,
              intake: null,
              pastGoals: [],
              history: [],
              focus: null,
              restatedGoal: null,
              criteria: [],
              criteriaMet: [],
              createdAt: Date.now(),
              updatedAt: Date.now(),
              nodes: [],
              edges: [],
              counter: 0,
              pending: null,
              lastFeedback: null,
              wrap: null,
              ...extra,
            },
          },
        })),
      remove: (id) =>
        set((st) => {
          const next = { ...st.sessions };
          delete next[id];
          return { sessions: next };
        }),
      update: (id, fn) =>
        set((st) => {
          const s = st.sessions[id];
          if (!s) return st;
          return { sessions: { ...st.sessions, [id]: { ...fn(s), updatedAt: Date.now() } } };
        }),
    }),
    {
      name: "socratic-mindmap",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      version: 1,
      migrate: (persisted) => {
        const p = (persisted ?? { sessions: {} }) as { sessions: Record<string, Session> };
        const sessions: Record<string, Session> = {};
        for (const [k, v] of Object.entries(p.sessions ?? {})) sessions[k] = migrateSession(v);
        return { ...p, sessions } as unknown as StoreState;
      },
    },
  ),
);

/* ---------- pure helpers ---------- */

const RADIUS: Record<NodeKind, number> = {
  root: 0,
  trunk: 240,
  branch: 190,
  leaf: 160,
  prereq: 170,
  answer: 140,
};
const SPREAD = [0, 1, -1, 2, -2, 3, -3, 4, -4];

export function nextId(s: Session): [string, Session] {
  const n = s.counter + 1;
  return [`n${n}`, { ...s, counter: n }];
}

export function childKind(parent: MNode): NodeKind {
  if (parent.kind === "root") return "trunk";
  if (parent.kind === "trunk") return "branch";
  return "leaf";
}

/** Max NEW nodes one tutor turn may add (existing concepts can still be refined). */
export function conceptCap(mode: string | undefined): number {
  return mode === "plan_subject" ? 6 : mode === "ask" || mode === "session" ? 3 : 2;
}
export const isAnalogy = (label: string) => /^analog(y|ies)\b/i.test(label.trim());
export const normalizeAnalogy = (label: string) => {
  const rest = label.trim().replace(/^analog(y|ies)\s*[:\-–—]?\s*/i, "");
  return rest ? `Analogy: ${rest}` : "Analogy";
};

// approximate card footprint, used to keep new cards from stacking
const FOOT: Record<NodeKind, [number, number]> = {
  root: [300, 110], trunk: [230, 70], branch: [200, 56], leaf: [180, 44], prereq: [200, 56], answer: [230, 50],
};
function footprint(n: { kind: NodeKind; detail?: string | null }): [number, number] {
  const [w, h] = FOOT[n.kind];
  return n.detail && n.kind !== "root" ? [250, h + 60] : [w, h];
}
function collides(s: Session, p: { x: number; y: number }, size: [number, number]): boolean {
  return s.nodes.some((n) => {
    const [w, h] = footprint(n);
    return Math.abs(n.x - p.x) < (w + size[0]) / 2 + 24 && Math.abs(n.y - p.y) < (h + size[1]) / 2 + 20;
  });
}

export function placeChild(s: Session, parent: MNode, kind: NodeKind, detailed = false): { x: number; y: number } {
  const siblings = s.nodes.filter((n) => n.parentId === parent.id);
  const idx = siblings.length;
  if (parent.kind === "root") {
    const angle = -Math.PI / 2 + idx * ((Math.PI * 2) / 5) + (idx >= 5 ? 0.6 : 0);
    const r = RADIUS.trunk + (idx >= 5 ? 90 : 0);
    return { x: parent.x + Math.cos(angle) * r, y: parent.y + Math.sin(angle) * r };
  }
  const root = s.nodes.find((n) => n.kind === "root") ?? parent;
  let base = Math.atan2(parent.y - root.y, parent.x - root.x);
  if (parent.x === root.x && parent.y === root.y) base = 0;
  const size = footprint({ kind, detail: detailed ? "x" : null });
  const baseR = RADIUS[kind] + (detailed ? 110 : 40);
  // search outward around the parent's outward direction for a free spot
  let first: { x: number; y: number } | null = null;
  for (let ring = 0; ring < 6; ring++) {
    const r = baseR + ring * 110;
    const step = Math.min(0.55, (size[1] + 40) / r + 0.12);
    for (let k = 0; k < SPREAD.length; k++) {
      const angle = base + (SPREAD[(idx + k) % SPREAD.length] ?? 0) * step;
      const p = { x: parent.x + Math.cos(angle) * r, y: parent.y + Math.sin(angle) * r };
      first ??= p;
      if (!collides(s, p, size)) return p;
    }
  }
  return first ?? { x: parent.x + baseR, y: parent.y };
}

export function addNode(
  s: Session,
  parentId: string,
  label: string,
  kind?: NodeKind,
  extra: Partial<MNode> = {},
  edgeLabel?: string | null,
): [string, Session] {
  const parent = s.nodes.find((n) => n.id === parentId);
  if (!parent) return ["", s];
  const [id, s1] = nextId(s);
  const k = kind ?? childKind(parent);
  const pos = placeChild(s1, parent, k, !!extra.detail);
  const node: MNode = {
    id,
    label,
    kind: k,
    status: "unexplored",
    parentId,
    questions: [],
    ...pos,
    ...extra,
  };
  return [
    id,
    {
      ...s1,
      nodes: [...s1.nodes, node],
      edges: [...s1.edges, { id: `e-${parentId}-${id}`, source: parentId, target: id, kind: "tree", label: edgeLabel ?? null }],
    },
  ];
}

export function patchNode(s: Session, id: string, patch: Partial<MNode>): Session {
  return { ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

const normLabel = (t: string) => {
  const k = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return k.length > 3 && k.endsWith("s") ? k.slice(0, -1) : k;
};

/**
 * Is `label` already on the map relative to `parentId`?
 * "ancestor" = parent itself or any node above it (the Interference → Interference bug),
 * "sibling" = same parent, "elsewhere" = another branch.
 */
export function findSameConcept(
  s: Session,
  parentId: string,
  label: string,
): { id: string; rel: "ancestor" | "sibling" | "elsewhere" } | null {
  const k = normLabel(label);
  if (!k) return null;
  let cur = s.nodes.find((n) => n.id === parentId);
  for (let guard = 0; cur && guard < 200; guard++) {
    if (normLabel(cur.label) === k) return { id: cur.id, rel: "ancestor" };
    const pid: string | null = cur.parentId;
    cur = pid ? s.nodes.find((n) => n.id === pid) : undefined;
  }
  const hit = s.nodes.find((n) => n.kind !== "answer" && normLabel(n.label) === k);
  if (!hit) return null;
  return { id: hit.id, rel: hit.parentId === parentId ? "sibling" : "elsewhere" };
}

export function addCard(s: Session, card: Omit<Card, "id" | "createdAt">, now = Date.now()): Session {
  if (!card.a?.trim()) return s;
  const cards = s.cards ?? [];
  const max = cards.reduce((m, c) => Math.max(m, Number(c.id.slice(1)) || 0), 0);
  return { ...s, cards: [...cards, { ...card, id: `c${max + 1}`, createdAt: now }] };
}

export function patchCard(s: Session, id: string, patch: Partial<Card>): Session {
  return { ...s, cards: (s.cards ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function removeCard(s: Session, id: string): Session {
  return { ...s, cards: (s.cards ?? []).filter((c) => c.id !== id) };
}

export function descendants(s: Session, id: string): Set<string> {
  const out = new Set<string>();
  const walk = (pid: string) => {
    for (const n of s.nodes) if (n.parentId === pid && !out.has(n.id)) {
      out.add(n.id);
      walk(n.id);
    }
  };
  walk(id);
  return out;
}

export function deleteNode(s: Session, id: string): Session {
  const gone = descendants(s, id);
  gone.add(id);
  return {
    ...s,
    nodes: s.nodes.filter((n) => !gone.has(n.id)),
    edges: s.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
    pending: s.pending && gone.has(s.pending.nodeId) ? null : s.pending,
  };
}

export function hiddenIds(s: Session): Set<string> {
  const hidden = new Set<string>();
  for (const n of s.nodes) if (n.collapsed) descendants(s, n.id).forEach((d) => hidden.add(d));
  return hidden;
}

export function mapSummary(s: Session): string {
  return s.nodes
    .filter((n) => !n.ghost)
    .map((n) => {
      const label = n.kind === "answer" ? `learner said: "${n.label.slice(0, 160)}"` : n.label;
      return `${n.id} | ${label} | ${n.kind} | ${n.status} | ${n.parentId ?? "-"}`;
    })
    .join("\n")
    .concat(
      s.edges
        .filter((e) => e.kind !== "tree")
        .map((e) => `\n${e.kind}: ${e.source} -> ${e.target}`)
        .join(""),
    );
}

export function recentExchanges(s: Session): string {
  const all = s.nodes.flatMap((n) => n.questions.filter((q) => q.a).map((q) => ({ n, q })));
  return all
    .slice(-4)
    .map(({ n, q }) => `[${n.label}] Q: ${q.q} / A: ${q.a} / ${q.verdict ?? ""}`)
    .join("\n");
}

/** Apply a tutor reply to the session. `answerNodeId` is the leaf holding the learner's words. */
export function applyTutor(
  s0: Session,
  out: TutorOutput,
  ctx: {
    mode: string;
    activeNodeId?: string | undefined;
    answerNodeId?: string | undefined;
    question?: string | undefined;
    answer?: string | undefined;
  },
): Session {
  let s = s0;
  const exists = (id: string | null | undefined) => !!id && s.nodes.some((n) => n.id === id);
  const conceptIds = (fallbackParent: string) => {
    const ids: string[] = [];
    const cap = conceptCap(ctx.mode);
    let added = 0;
    for (const c of (out.concepts ?? []).slice(0, 10)) {
      const viaIdx = c.parentIndex != null ? ids[c.parentIndex] : undefined;
      const parent = viaIdx || (exists(c.parentId) ? c.parentId! : fallbackParent);
      let label = c.label.trim();
      if (!label) { ids.push(""); continue; }
      if (isAnalogy(label)) {
        // one analogy per branch: refresh it instead of growing a metaphor tree
        label = normalizeAnalogy(label);
        const prev = s.nodes.find((n) => n.parentId === parent && isAnalogy(n.label));
        if (prev) {
          if (c.detail) s = patchNode(s, prev.id, { label, detail: c.detail });
          ids.push(prev.id);
          continue;
        }
        const pn = s.nodes.find((n) => n.id === parent);
        if (pn && isAnalogy(pn.label)) { ids.push(""); continue; } // never branch out of an analogy
      }
      const same = findSameConcept(s, parent, label);
      if (same) {
        // never a child named like its parent/ancestor/sibling: reuse the existing node
        if (same.rel === "elsewhere") {
          const eid = `l-${parent}-${same.id}`;
          const linked = s.edges.some((e) => (e.source === parent && e.target === same.id) || (e.source === same.id && e.target === parent));
          if (!linked) s = { ...s, edges: [...s.edges, { id: eid, source: parent, target: same.id, kind: "link", label: c.edgeLabel ?? null }] };
        }
        const node = s.nodes.find((n) => n.id === same.id);
        // repeated concept = refined takeaway: update its summary in place
        if (c.detail && node && node.kind !== "root") s = patchNode(s, same.id, { detail: c.detail });
        ids.push(same.id);
        continue;
      }
      if (added >= cap) { ids.push(""); continue; }
      added++;
      const [id, s1] = addNode(s, parent, label, undefined, { detail: c.detail ?? null }, c.edgeLabel);
      s = id ? patchNode(s1, parent, { collapsed: false, ghost: false }) : s1;
      ids.push(id);
    }
    return ids.filter(Boolean);
  };

  if (out.restatedGoal) s = { ...s, restatedGoal: out.restatedGoal };
  if (out.criteria?.length) s = { ...s, criteria: out.criteria.slice(0, 4) };
  if (out.criteriaMet)
    s = {
      ...s,
      criteriaMet: Array.from(new Set([...s.criteriaMet, ...out.criteriaMet])).filter(
        (i) => i >= 0 && i < s.criteria.length,
      ),
    };

  if (ctx.mode === "ask") {
    const fb = exists(ctx.activeNodeId) ? ctx.activeNodeId! : "root";
    const ids = conceptIds(fb);
    const firstParent = ids[0] ? (s.nodes.find((n) => n.id === ids[0])?.parentId ?? fb) : fb;
    const a = out.explanation ?? out.feedback ?? "";
    s = addCard(s, { kind: "ask", nodeId: firstParent, q: ctx.question ?? null, a, visual: out.visual });
    return {
      ...s,
      freeAnswer: { q: ctx.question ?? "", a, visual: out.visual, nodeId: firstParent },
    };
  }

  // evaluation
  if (ctx.mode === "answer" && ctx.activeNodeId) {
    const v = out.verdict ?? "partial";
    const active = s.nodes.find((n) => n.id === ctx.activeNodeId);
    if (active) {
      const qs = [...active.questions];
      const last = qs[qs.length - 1];
      if (last) qs[qs.length - 1] = { ...last, verdict: v, feedback: out.feedback };
      s = patchNode(s, active.id, {
        questions: qs,
        status: v === "correct" ? "understood" : "review",
      });
    }
    if (ctx.answerNodeId)
      s = patchNode(s, ctx.answerNodeId, { status: v === "correct" ? "understood" : "review" });
    s = { ...s, lastFeedback: out.feedback ? { verdict: v, text: out.feedback } : null };
  } else {
    s = { ...s, lastFeedback: null };
  }

  if (ctx.mode === "answer" || ctx.mode === "explain" || ctx.mode === "session" || ctx.mode === "plan_subject")
    conceptIds(ctx.activeNodeId && exists(ctx.activeNodeId) ? ctx.activeNodeId : "root");
  s = { ...s, freeAnswer: null };

  if (ctx.mode === "answer" && ctx.activeNodeId && exists(ctx.activeNodeId)) {
    const a = [out.feedback, out.explanation].filter(Boolean).join(" ");
    s = addCard(s, { kind: "answer", nodeId: ctx.activeNodeId, q: ctx.question ?? null, you: ctx.answer ?? null, a, verdict: out.verdict, visual: out.visual });
  }
  if (ctx.mode === "explain" && ctx.activeNodeId && exists(ctx.activeNodeId))
    s = addCard(s, { kind: "explain", nodeId: ctx.activeNodeId, q: ctx.question ?? null, a: out.explanation ?? "", visual: out.visual });

  const fallback = ctx.activeNodeId && exists(ctx.activeNodeId) ? ctx.activeNodeId : "root";
  const target = exists(out.targetNodeId) ? out.targetNodeId! : fallback;
  let askOn = target;

  switch (out.action) {
    case "propose_branches": {
      const ids: string[] = [];
      for (const [i, raw] of (out.newNodes ?? []).slice(0, 6).entries()) {
        const label = raw.trim();
        const same = label ? findSameConcept(s, target, label) : null;
        if (!label || same) {
          if (same && same.rel !== "ancestor") ids.push(same.id);
          continue;
        }
        const [id, s1] = addNode(s, target, label, undefined, { ghost: ctx.mode === "start" }, out.edgeLabels?.[i]);
        s = s1;
        if (id) ids.push(id);
      }
      askOn = ids[0] ?? target;
      break;
    }
    case "add_prerequisite": {
      const label = out.newNodes?.[0];
      const t = s.nodes.find((n) => n.id === target);
      const same = label ? findSameConcept(s, target, label) : null;
      if (same && same.rel !== "ancestor") askOn = same.id;
      if (label && t && !same) {
        const [id, s1] = nextId(s);
        const root = s1.nodes.find((n) => n.kind === "root") ?? t;
        const ang = Math.atan2(t.y - root.y, t.x - root.x) + Math.PI * 0.7;
        const node: MNode = {
          id,
          label,
          kind: "prereq",
          status: "active",
          parentId: t.id,
          questions: [],
          x: t.x + Math.cos(ang) * 170,
          y: t.y + Math.sin(ang) * 170,
        };
        s = {
          ...s1,
          nodes: [...s1.nodes, node],
          edges: [...s1.edges, { id: `p-${id}-${t.id}`, source: id, target: t.id, kind: "prereq", label: out.edgeLabels?.[0] ?? "needed for" }],
        };
        askOn = id;
      }
      break;
    }
    case "suggest_link": {
      if (exists(out.linkToId) && out.linkToId !== target) {
        const eid = `l-${target}-${out.linkToId}`;
        if (!s.edges.some((e) => e.id === eid))
          s = { ...s, edges: [...s.edges, { id: eid, source: target, target: out.linkToId!, kind: "link" }] };
      }
      break;
    }
    case "wrap_up": {
      if (out.explanation || out.visual) s = patchNode(s, target, { explanation: out.explanation, visual: out.visual });
      s = {
        ...s,
        pending: null,
        criteriaMet: s.criteria.map((_, i) => i),
        wrap: { summary: out.summary ?? "Goal reached.", nextInquiry: out.nextInquiry },
      };
      return s;
    }
  }

  if (out.explanation || out.visual) {
    const on = ctx.mode === "start" || ctx.mode === "plan_subject" ? "root" : askOn;
    const cur = s.nodes.find((x) => x.id === on);
    s = patchNode(s, on, {
      explanation: out.explanation ?? cur?.explanation ?? null,
      visual: out.visual ?? cur?.visual ?? null,
    });
  }
  if ((ctx.mode === "focus" || ctx.mode === "next" || ctx.mode === "session") && out.explanation && exists(askOn))
    s = addCard(s, { kind: "lesson", nodeId: askOn, q: null, a: out.explanation, visual: out.visual });



  if (out.question && ctx.mode !== "start" && ctx.mode !== "plan_subject") {
    const n = s.nodes.find((x) => x.id === askOn);
    s = { ...s, pending: { nodeId: askOn, question: out.question, explanation: out.explanation, visual: out.visual } };
    if (n && n.status === "unexplored") s = patchNode(s, askOn, { status: "active" });
  } else {
    s = { ...s, pending: null };
  }
  return s;
}

/* ---------- focus sessions inside a subject map ---------- */

export function startFocus(s: Session, goal: string, now: number): Session {
  const base = s.focus ? endFocus(s) : s;
  return {
    ...base,
    focus: { goal, startedAt: now, startCounter: base.counter },
    restatedGoal: null,
    criteria: [],
    criteriaMet: [],
    wrap: null,
    pending: null,
    lastFeedback: null,
  };
}

export function endFocus(s: Session, summary?: string): Session {
  if (!s.focus) return { ...s, wrap: null };
  const start = s.focus.startCounter;
  const nodeIds = s.nodes.filter((n) => /^n\d+$/.test(n.id) && Number(n.id.slice(1)) > start).map((n) => n.id);
  const met = s.criteriaMet.length;
  const text = summary ?? s.wrap?.summary ?? (s.criteria.length ? `Covered ${met} of ${s.criteria.length} goals.` : "Session ended.");
  return {
    ...s,
    history: [...(s.history ?? []), { goal: s.restatedGoal ?? s.focus.goal, summary: text, nodeIds }],
    focus: null,
    restatedGoal: null,
    criteria: [],
    criteriaMet: [],
    wrap: null,
    pending: null,
    lastFeedback: null,
  };
}

/** Keep the same subject map and start the next focus session on it. */
export function continueWithGoal(s: Session, goal: string): Session {
  return startFocus(endFocus(s), goal, Date.now());
}

/** Old maps (one goal per map) become subjects whose goal is their first session. */
export function migrateSession(s: Session): Session {
  if (s.history) return s;
  const history = (s.pastGoals ?? []).map((g) => ({ ...g, nodeIds: [] as string[] }));
  if (s.wrap) history.push({ goal: s.restatedGoal ?? s.goal, summary: s.wrap.summary, nodeIds: [] });
  const focus = s.criteria.length && !s.wrap ? { goal: s.restatedGoal ?? s.goal, startedAt: s.createdAt, startCounter: 0 } : null;
  return { ...s, history, focus, wrap: null, ...(s.wrap ? { criteria: [], criteriaMet: [] } : {}) };
}

export function intakeText(i: Intake | null | undefined): string | undefined {
  if (!i) return undefined;
  const lvl = { none: "beginner, knows nothing yet", some: "knows some basics", solid: "already solid, wants depth" }[i.level];
  return `level: ${i.level} (${lvl}); wants: ${i.purpose}${i.focus ? `; focus on: ${i.focus}` : ""}`;
}
