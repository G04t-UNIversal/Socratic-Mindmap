export type TutorMode = "start" | "next" | "focus" | "answer";

export interface TutorInput {
  mode: TutorMode;
  goal: string;
  criteria?: string[];
  criteriaMet?: number[];
  map?: string;
  activeNodeId?: string;
  question?: string;
  answer?: string;
  recent?: string;
}

export interface TutorOutput {
  restatedGoal: string | null;
  criteria: string[] | null;
  verdict: "correct" | "partial" | "incorrect" | null;
  feedback: string | null;
  action: "ask" | "propose_branches" | "add_prerequisite" | "suggest_link" | "wrap_up";
  targetNodeId: string | null;
  newNodes: string[] | null;
  linkToId: string | null;
  question: string | null;
  criteriaMet: number[] | null;
  summary: string | null;
  nextInquiry: string | null;
}

export type TutorResult =
  | { ok: true; data: TutorOutput }
  | { ok: false; status: number; message: string };
