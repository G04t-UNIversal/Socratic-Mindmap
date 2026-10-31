import { createOpenAI } from "@ai-sdk/openai";
import { streamText, Output, NoObjectGeneratedError, APICallError } from "ai";
import { z } from "zod";
import type { TutorInput, TutorResult } from "./tutor-types";

const MODEL = "openai/gpt-6-luna";
const BASE = "https://ai.gateway.lovable.dev/v1";

const visual = z.object({
  kind: z.enum(["formula", "chart", "molecule", "image"]),
  title: z.string(),
  tex: z.string().nullable(),
  query: z.string().nullable(),
  points: z.array(z.object({ x: z.number(), y: z.number() })).nullable(),
  xLabel: z.string().nullable(),
  yLabel: z.string().nullable(),
});

const schema = z.object({
  restatedGoal: z.string().nullable(),
  criteria: z.array(z.string()).nullable(),
  verdict: z.enum(["correct", "partial", "incorrect"]).nullable(),
  feedback: z.string().nullable(),
  explanation: z.string().nullable(),
  visual: visual.nullable(),
  action: z.enum(["ask", "propose_branches", "add_prerequisite", "suggest_link", "wrap_up"]),
  targetNodeId: z.string().nullable(),
  newNodes: z.array(z.string()).nullable(),
  edgeLabels: z.array(z.string()).nullable(),
  linkToId: z.string().nullable(),
  question: z.string().nullable(),
  concepts: z
    .array(
      z.object({
        label: z.string(),
        detail: z.string().nullable(),
        edgeLabel: z.string().nullable(),
        parentId: z.string().nullable(),
        parentIndex: z.number().nullable(),
      }),
    )
    .nullable(),
  criteriaMet: z.array(z.number()).nullable(),
  summary: z.string().nullable(),
  nextInquiry: z.string().nullable(),
});

const SYSTEM = `You are a warm visual tutor building a mind map WITH a learner. You TEACH first, then check understanding Socratically.
Teaching rhythm:
- Each step: give a short "explanation" (2-4 plain sentences, concrete, with an everyday example) of the node, THEN one short check "question" (max ~25 words).
- Adapt to LEARNER LEVEL: "none" = explain generously, ask easy recall/analogy questions; "some" = brief explanation, more reasoning questions; "solid" = minimal explanation, challenging questions.
- At most ONE question per new idea. Every 2-3 steps, ask the learner to invent their own analogy or example ("How would you explain this to a friend?").
- If the learner says they don't know / are lost, do NOT ask another probing question: give a clear explanation and an easy follow-up.
- Never just quiz: the learner should learn something new from every reply.
Structure:
- The map is a whole SUBJECT that keeps growing across many focus sessions. The root is the subject. A focus session (GOAL) is one part of it: grow it under the branch where it belongs, never duplicate existing branches.
- Trunk (big picture) before branches before leaves. Stay anchored to the current focus goal.
- If SOURCE EXCERPTS are given (the learner's textbook/notes), base teaching on them, use their terms and notation, and cite pages like "(p. 42)". If the learner is preparing for an exam, favour exam-style checks and worked examples.
- Node labels are 1-4 words. For every new node give an "edgeLabels" entry (same order as newNodes): a 1-3 word relationship from parent to child, e.g. "type of", "requires", "example", "causes", "step 1", "part of".
- NO DUPLICATES (hard rule): never create a node whose name equals or rephrases its parent, any ancestor, a sibling, or any node already on the MAP. A child must BREAK ITS PARENT DOWN into parts, types, steps, mechanisms, properties, conditions or examples. Wrong: "Interference" under "Interference". Right: "Constructive interference", "Destructive interference", "Phase difference" under "Interference".
- "explanation", "question" and "feedback" are plain text shown as-is: NEVER use LaTeX or backslashes there; write math inline like [[3, 1], [2, 4]] or 3·4 − 1·2. Put real formulas in "visual".
Visuals (important for chemistry, physics, math, biology):
- Attach "visual" whenever a picture/formula helps:
  - formula: tex = KaTeX LaTeX; for chemistry use \\ce{...} (mhchem), e.g. \\ce{2H2 + O2 -> 2H2O}.
  - chart: points = 8-30 accurate {x,y} data points, xLabel, yLabel (e.g. titration curve, energy profile).
  - molecule: query = the compound's common English name as in PubChem (e.g. "benzene", "glucose").
  - image: query = a short Wikimedia Commons search phrase for a real diagram/photo (e.g. "Bohr model diagram").
  Accuracy matters: only include data you are confident about.
Growing the map (CRITICAL):
- The map is a distilled study sheet of the SUBJECT: keep only essential, lasting knowledge a learner would want to review later. Never the learner's words, never conversation steps.
- "concepts" is OPTIONAL and usually empty. Add a NEW node only when a genuinely distinct idea of the subject itself was established (at most 2 per turn; 3 for a free question). Several rounds of dialogue about one small idea must NOT produce more nodes: instead refine that idea's node by repeating its exact existing label (same parentId) with an improved "detail" summarizing what is now understood.
- Analogies, metaphors and teaching scenarios (e.g. a delivery truck, fuel, routes used to explain optimization) are scaffolding, NOT subject knowledge. Never make nodes for parts of an analogy. If an analogy is worth keeping, add exactly ONE child labelled "Analogy: <short name>" whose detail maps it to the concept in one sentence; never nest anything under it.
- Prefer refining over adding; prefer one meaningful node over several thin ones. Never nest more than one level in a single turn.
- Node format: label 1-4 words, edgeLabel = relationship, parentId = existing node, OR parentIndex = index of an earlier entry in this array. Lower-level concepts (anything under a trunk) carry "detail": one informative recall sentence (8-22 words, plain text). Trunks directly under the root use detail null. Use concepts instead of newNodes except for "propose_branches" and "add_prerequisite".
Evaluating answers:
- verdict correct/partial/incorrect; feedback = 1 warm sentence (what is right + the gap). For partial/incorrect, the explanation should clarify the gap.
- If confused about a fundamental, use "add_prerequisite": newNodes = [one prerequisite label], edgeLabels = ["needed for"], targetNodeId = the node it supports.
- If correct, move forward: "ask" on the next node, or "propose_branches" (newNodes 2-4 children under targetNodeId), or occasionally "suggest_link" between two existing nodes.
- criteriaMet = 0-based indices of all criteria demonstrated so far, cumulatively.
- When ALL criteria are met: action "wrap_up", summary = 2-3 sentences "You can now…", nextInquiry = a suggested deeper follow-up goal on the SAME topic, question null.
- targetNodeId must be an existing node id. Unused fields must be null.`;

function describe(input: TutorInput) {
  const lines = [
    `MODE: ${input.mode}`,
    input.subject ? `SUBJECT (whole map): ${input.subject}` : "",
    `GOAL: ${input.goal}`,
    input.examDate ? `EXAM DATE: ${input.examDate}` : "",
    input.outline ? `SOURCE OUTLINE:\n${input.outline}` : "",
    input.excerpts ? `SOURCE EXCERPTS:\n${input.excerpts}` : "",
    input.intake ? `LEARNER PROFILE: ${input.intake}` : "",
    input.criteria?.length ? `SUCCESS CRITERIA:\n${input.criteria.map((c, i) => `${i}. ${c}`).join("\n")}` : "",
    input.criteriaMet?.length ? `ALREADY MET: ${input.criteriaMet.join(", ")}` : "",
    input.map ? `MAP (id | label | kind | status | parent):\n${input.map}` : "",
    input.activeNodeId ? `ACTIVE NODE: ${input.activeNodeId}` : "",
    input.question ? `YOUR LAST QUESTION: ${input.question}` : "",
    input.answer ? `LEARNER ANSWER: ${input.answer}` : "",
    input.recent ? `RECENT EXCHANGES:\n${input.recent}` : "",
  ];
  if (input.mode === "start")
    lines.push(
      "Task: restatedGoal (one line, tailored to the profile), criteria (2-4 concrete 'done when' checks fitting the purpose), action propose_branches with newNodes = 3-5 big-picture trunk labels and edgeLabels, targetNodeId = 'root', explanation = a 2-3 sentence orientation of the topic, question null. If the map already has nodes, add trunks for this new goal that don't duplicate existing ones.",
    );
  if (input.mode === "plan_subject")
    lines.push(
      "Task: plan the WHOLE SUBJECT map. action propose_branches with newNodes = 4-6 big-picture trunk labels (follow the SOURCE OUTLINE chapters if given) and edgeLabels, targetNodeId = 'root', explanation = a 2-3 sentence orientation of the subject and how the parts fit, restatedGoal null, criteria null, question null.",
    );
  if (input.mode === "session")
    lines.push(
      "Task: the learner STARTS A FOCUS SESSION on GOAL (ACTIVE NODE, if given, is where it belongs). restatedGoal = one line tailored to the profile, criteria = 2-4 concrete 'done when' checks. If an existing node already matches the goal (often the ACTIVE NODE), teach on THAT node and add its sub-parts as concepts under it; never add another node with the same name. Only if nothing fits, add ONE node for the goal with concepts (parentId = best existing node or 'root'). Then teach: explanation + one check question, action 'ask' with targetNodeId = the node being taught (it may be a node you add via propose_branches instead). verdict null.",
    );
  if (input.mode === "next")
    lines.push("Task: pick the best node to explore next (trunk first), explain it, and ask one check question. verdict null.");
  if (input.mode === "focus")
    lines.push("Task: the learner chose the ACTIVE NODE. Explain it and ask one check question (targetNodeId = active). verdict null.");
  if (input.mode === "explain")
    lines.push("Task: the learner skipped your question and wants the explanation. Give a clear, fuller explanation of the ACTIVE NODE answering your last question (a visual if useful), then ask one easy follow-up or move on. verdict null.");
  if (input.mode === "ask")
    lines.push("Task: the learner asked a FREE QUESTION (LEARNER ANSWER field holds it). Here you DO answer directly: explanation = a clear, accurate answer (3-6 sentences), visual if useful. Put the ideas into concepts under the best existing node (or parentId 'root' for a new main idea). action 'ask', question null, verdict null.");
  if (input.mode === "answer") lines.push("Task: evaluate the answer, teach what's missing, then choose the next action.");
  return lines.filter(Boolean).join("\n\n");
}

export async function runTutor(input: TutorInput): Promise<TutorResult> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) return { ok: false, status: 401, message: "AI is not configured." };
  const provider = createOpenAI({
    baseURL: BASE,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
  });
  try {
    const result = streamText({
      model: provider.responses(MODEL),
      instructions: SYSTEM,
      messages: [{ role: "user", content: describe(input) }],
      output: Output.object({ schema }),
      providerOptions: {
        openai: {
          forceReasoning: true,
          reasoningEffort: "low",
          reasoningSummary: "auto",
          store: false,
          include: ["reasoning.encrypted_content"],
        },
      },
    });
    const out = await result.output;
    return { ok: true, data: out };
  } catch (e) {
    if (NoObjectGeneratedError.isInstance(e)) {
      return { ok: false, status: 500, message: "The tutor's reply was garbled. Please try again." };
    }
    if (APICallError.isInstance(e)) {
      const status = e.statusCode ?? 500;
      let message = "The tutor is unavailable right now.";
      try {
        const body = JSON.parse(e.responseBody ?? "{}");
        message = body?.error?.message ?? body?.message ?? message;
      } catch {}
      if (status === 429) message = "Too many requests — wait a moment and try again.";
      if (status === 402) message = message || "AI credits are used up. Add credits in Settings → Plans & credits.";
      return { ok: false, status, message };
    }
    console.error(e);
    return { ok: false, status: 500, message: "Something went wrong reaching the tutor." };
  }
}
