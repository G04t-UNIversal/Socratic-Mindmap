import { describe, it, expect } from "vitest";
import { applyTutor, continueWithGoal, endFocus, migrateSession, startFocus, type Session } from "./session-store";
import type { TutorOutput } from "./tutor-types";

const base = (): Session => ({
  id: "s",
  goal: "g",
  restatedGoal: null,
  criteria: ["a", "b"],
  criteriaMet: [],
  createdAt: 0,
  updatedAt: 0,
  counter: 1,
  nodes: [
    { id: "root", label: "g", kind: "root", status: "active", x: 0, y: 0, parentId: null, questions: [] },
    { id: "n1", label: "x", kind: "trunk", status: "active", x: 0, y: -240, parentId: "root", questions: [{ q: "why?", a: "because" }] },
  ],
  edges: [],
  pending: null,
  lastFeedback: null,
  wrap: null,
});
const out = (o: Partial<TutorOutput>): TutorOutput => ({
  restatedGoal: null, criteria: null, verdict: null, feedback: null, explanation: null, visual: null, edgeLabels: null, action: "ask",
  targetNodeId: null, newNodes: null, linkToId: null, question: null, criteriaMet: null,
  summary: null, nextInquiry: null, ...o,
});

describe("applyTutor", () => {
  it("wrap_up ends the session with no pending question", () => {
    const s = applyTutor(base(), out({ action: "wrap_up", summary: "done", question: "more?" }), { mode: "answer", activeNodeId: "n1" });
    expect(s.pending).toBeNull();
    expect(s.wrap?.summary).toBe("done");
  });
  it("incorrect answer marks node for review and asks again", () => {
    const s = applyTutor(base(), out({ verdict: "incorrect", question: "simpler?", targetNodeId: "n1" }), { mode: "answer", activeNodeId: "n1" });
    expect(s.nodes.find((n) => n.id === "n1")?.status).toBe("review");
    expect(s.pending?.nodeId).toBe("n1");
  });
  it("prerequisite creates a backward node holding the question", () => {
    const s = applyTutor(base(), out({ action: "add_prerequisite", newNodes: ["Basics"], targetNodeId: "n1", question: "q" }), { mode: "answer", activeNodeId: "n1" });
    const p = s.nodes.find((n) => n.kind === "prereq");
    expect(p?.label).toBe("Basics");
    expect(s.pending?.nodeId).toBe(p?.id);
  });
  it("start proposals become ghost trunk branches", () => {
    const s = applyTutor(base(), out({ action: "propose_branches", newNodes: ["A", "B"], targetNodeId: "root" }), { mode: "start" });
    expect(s.nodes.filter((n) => n.ghost).length).toBe(2);
  });
  it("new branches carry their relationship label", () => {
    const s = applyTutor(base(), out({ action: "propose_branches", newNodes: ["A"], edgeLabels: ["type of"], targetNodeId: "n1", question: "q" }), { mode: "next" });
    const a = s.nodes.find((n) => n.label === "A")!;
    expect(s.edges.find((e) => e.target === a.id)?.label).toBe("type of");
  });
  it("explanation and visual attach to the node being asked about", () => {
    const v = { kind: "formula" as const, title: "t", tex: "x", query: null, points: null, xLabel: null, yLabel: null };
    const s = applyTutor(base(), out({ explanation: "because", visual: v, targetNodeId: "n1", question: "q" }), { mode: "next" });
    expect(s.nodes.find((n) => n.id === "n1")?.explanation).toBe("because");
    expect(s.pending?.visual?.tex).toBe("x");
  });
  it("finishing a goal keeps the same subject map and records the past session", () => {
    const started = startFocus(base(), "first", 1);
    const done = applyTutor(started, out({ action: "wrap_up", summary: "done" }), { mode: "answer", activeNodeId: "n1" });
    const s = continueWithGoal(done, "deeper");
    expect(s.nodes.length).toBe(2);
    expect(s.goal).toBe("g");
    expect(s.focus?.goal).toBe("deeper");
    expect(s.wrap).toBeNull();
    expect(s.history?.[0]?.summary).toBe("done");
  });
});

describe("v4 subject maps and focus sessions", () => {
  it("starting a focus keeps the subject and clears old criteria", () => {
    const s = startFocus(base(), "Determinants", 5);
    expect(s.goal).toBe("g");
    expect(s.focus?.goal).toBe("Determinants");
    expect(s.criteria).toEqual([]);
  });
  it("ending a focus records the branches grown during it", () => {
    let s = startFocus(base(), "Determinants", 5);
    s = applyTutor(s, out({ action: "ask", concepts: [{ label: "Cofactor", edgeLabel: "method", parentId: "n1", parentIndex: null }] }), { mode: "answer", activeNodeId: "n1" });
    s = endFocus(s, "learned it");
    expect(s.focus).toBeNull();
    expect(s.history?.[0]?.goal).toBe("Determinants");
    expect(s.history?.[0]?.nodeIds).toContain("n2");
    expect(s.history?.[0]?.nodeIds).not.toContain("n1");
  });
  it("old maps migrate: their goal becomes the first session", () => {
    const old = { ...base(), pastGoals: [{ goal: "earlier", summary: "x" }] };
    const s = migrateSession(old);
    expect(s.history?.[0]?.goal).toBe("earlier");
    expect(s.focus?.goal).toBe("g");
  });
});

describe("v3 concepts and free questions", () => {
  it("answer turn adds concept branches (nested) instead of learner words", () => {
    const s = applyTutor(base(), out({
      verdict: "correct", targetNodeId: "n1",
      concepts: [
        { label: "Lewis", edgeLabel: "type of", parentId: "n1", parentIndex: null },
        { label: "electron-pair acceptor", edgeLabel: "defined as", parentId: null, parentIndex: 0 },
      ],
    }), { mode: "answer", activeNodeId: "n1" });
    const lewis = s.nodes.find((n) => n.label === "Lewis");
    expect(lewis?.parentId).toBe("n1");
    expect(s.nodes.find((n) => n.label === "electron-pair acceptor")?.parentId).toBe(lewis?.id);
    expect(s.nodes.some((n) => n.kind === "answer")).toBe(false);
  });
  it("free question keeps the pending tutor question and stores the answer", () => {
    const b = { ...base(), pending: { nodeId: "n1", question: "why?" } };
    const s = applyTutor(b, out({ explanation: "Because X.", concepts: [{ label: "Y", edgeLabel: null, parentId: "root", parentIndex: null }] }), { mode: "ask", activeNodeId: "n1", question: "what is X?" });
    expect(s.pending?.question).toBe("why?");
    expect(s.freeAnswer?.a).toBe("Because X.");
    expect(s.nodes.find((n) => n.label === "Y")?.parentId).toBe("root");
  });
});

describe("v5 no duplicate branches, informative leaves, cards", () => {
  it("a concept named like its parent is never added as its child", () => {
    const b = base();
    b.nodes[1] = { ...b.nodes[1]!, label: "Interference" };
    const s = applyTutor(b, out({ concepts: [{ label: "interference", edgeLabel: "shapes", parentId: "n1", parentIndex: null }] }), { mode: "session", activeNodeId: "n1" });
    expect(s.nodes.filter((n) => n.label.toLowerCase() === "interference").length).toBe(1);
    expect(s.nodes.length).toBe(2);
  });
  it("a concept matching any ancestor (not just the parent) is rejected, its details go under the ancestor", () => {
    const b = base();
    b.nodes[1] = { ...b.nodes[1]!, label: "Interference" };
    const s = applyTutor(b, out({ concepts: [
      { label: "Phase", edgeLabel: null, parentId: "n1", parentIndex: null },
      { label: "Interferences", edgeLabel: null, parentId: null, parentIndex: 0 },
    ] }), { mode: "answer", activeNodeId: "n1" });
    expect(s.nodes.filter((n) => /interference/i.test(n.label)).length).toBe(1);
  });
  it("proposed branches skip labels equal to the target's ancestors", () => {
    const b = base();
    b.nodes[1] = { ...b.nodes[1]!, label: "Interference" };
    const s = applyTutor(b, out({ action: "propose_branches", newNodes: ["Interference", "Phase"], targetNodeId: "n1" }), { mode: "next" });
    expect(s.nodes.map((n) => n.label)).toEqual(["g", "Interference", "Phase"]);
  });
  it("lower-level concepts keep their informative detail sentence", () => {
    const s = applyTutor(base(), out({ concepts: [{ label: "Lewis acid", detail: "Accepts an electron pair, e.g. BF3.", edgeLabel: "type of", parentId: "n1", parentIndex: null }] }), { mode: "answer", activeNodeId: "n1" });
    expect(s.nodes.find((n) => n.label === "Lewis acid")?.detail).toBe("Accepts an electron pair, e.g. BF3.");
  });
  it("every exchange is saved as a card (answer and free question)", () => {
    let s = applyTutor(base(), out({ verdict: "correct", feedback: "Nice.", explanation: "More." }), { mode: "answer", activeNodeId: "n1", question: "why?", answer: "because" });
    s = applyTutor(s, out({ explanation: "X is Y." }), { mode: "ask", activeNodeId: "n1", question: "what is X?" });
    expect(s.cards?.map((c) => c.kind)).toEqual(["answer", "ask"]);
    expect(s.cards?.[0]?.you).toBe("because");
    expect(s.cards?.[1]?.a).toBe("X is Y.");
  });
});

describe("keeping the map essential", () => {
  const c = (label: string, parentIndex: number | null = null, detail: string | null = "d") => ({ label, detail, edgeLabel: null, parentId: "n1", parentIndex });
  it("an answer turn adds at most 2 new nodes", () => {
    const s = applyTutor(base(), out({ concepts: [c("A"), c("B"), c("C"), c("D")] }), { mode: "answer", activeNodeId: "n1" });
    expect(s.nodes.length).toBe(4);
  });
  it("an analogy is one node, refreshed in place, with nothing under it", () => {
    let s = applyTutor(base(), out({ concepts: [c("Analogy: delivery truck"), c("Fuel weight", 0)] }), { mode: "answer", activeNodeId: "n1" });
    s = applyTutor(s, out({ concepts: [c("analogy - route planning", null, "new map")] }), { mode: "answer", activeNodeId: "n1" });
    const kids = s.nodes.filter((n) => n.parentId === "n1");
    expect(kids.map((n) => n.label)).toEqual(["Analogy: route planning"]);
    expect(kids[0]!.detail).toBe("new map");
  });
  it("repeating a concept refines its summary instead of adding a node", () => {
    let s = applyTutor(base(), out({ concepts: [c("Cost", null, "old")] }), { mode: "answer", activeNodeId: "n1" });
    s = applyTutor(s, out({ concepts: [c("Cost", null, "better")] }), { mode: "answer", activeNodeId: "n1" });
    expect(s.nodes.filter((n) => n.label === "Cost").map((n) => n.detail)).toEqual(["better"]);
  });
  it("new sibling cards don't land on top of each other", () => {
    const s = applyTutor(base(), out({ concepts: [c("P"), c("Q"), c("R")] }), { mode: "ask", activeNodeId: "n1" });
    const [a, b2, d] = s.nodes.filter((n) => n.parentId === "n1");
    for (const [p, q] of [[a!, b2!], [a!, d!], [b2!, d!]] as const) expect(Math.abs(p.x - q.x) > 200 || Math.abs(p.y - q.y) > 100).toBe(true);
  });
});
