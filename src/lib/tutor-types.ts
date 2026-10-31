export type TutorMode = "start" | "plan_subject" | "session" | "next" | "focus" | "answer" | "explain" | "ask";

export interface Visual {
  kind: "formula" | "chart" | "molecule" | "image";
  title: string;
  /** LaTeX for formula (chemistry via \ce{}) */
  tex: string | null;
  /** molecule name or image search query */
  query: string | null;
  points: { x: number; y: number }[] | null;
  xLabel: string | null;
  yLabel: string | null;
}

export interface Intake {
  level: "none" | "some" | "solid";
  purpose: string;
  focus: string;
}

export interface TutorInput {
  mode: TutorMode;
  goal: string;
  subject?: string | undefined;
  examDate?: string | undefined;
  outline?: string | undefined;
  excerpts?: string | undefined;
  intake?: string | undefined;
  criteria?: string[] | undefined;
  criteriaMet?: number[] | undefined;
  map?: string | undefined;
  activeNodeId?: string | undefined;
  question?: string | undefined;
  answer?: string | undefined;
  recent?: string | undefined;
}

export interface TutorOutput {
  restatedGoal: string | null;
  criteria: string[] | null;
  verdict: "correct" | "partial" | "incorrect" | null;
  feedback: string | null;
  explanation: string | null;
  visual: Visual | null;
  action: "ask" | "propose_branches" | "add_prerequisite" | "suggest_link" | "wrap_up";
  targetNodeId: string | null;
  newNodes: string[] | null;
  edgeLabels: string[] | null;
  linkToId: string | null;
  question: string | null;
  /** concept nodes learned this turn; parentId = existing node, or parentIndex = earlier entry */
  concepts?: Concept[] | null;
  criteriaMet: number[] | null;
  summary: string | null;
  nextInquiry: string | null;
}

export type TutorResult =
  | { ok: true; data: TutorOutput }
  | { ok: false; status: number; message: string };

export interface Concept {
  label: string;
  /** one informative sentence for lower-level concepts (null for big-picture ones) */
  detail?: string | null;
  edgeLabel: string | null;
  parentId: string | null;
  parentIndex: number | null;
}
