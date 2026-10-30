import { describe, it, expect } from "vitest";
import { applyTutor, type Session } from "./session-store";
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
  restatedGoal: null, criteria: null, verdict: null, feedback: null, action: "ask",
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
});
