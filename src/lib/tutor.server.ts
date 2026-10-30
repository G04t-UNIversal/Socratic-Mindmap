import { createOpenAI } from "@ai-sdk/openai";
import { streamText, Output, NoObjectGeneratedError, APICallError } from "ai";
import { z } from "zod";
import type { TutorInput, TutorResult } from "./tutor-types";

const MODEL = "openai/gpt-6.1-sol";
const BASE = "https://ai.gateway.lovable.dev/v1";

const schema = z.object({
  restatedGoal: z.string().nullable(),
  criteria: z.array(z.string()).nullable(),
  verdict: z.enum(["correct", "partial", "incorrect"]).nullable(),
  feedback: z.string().nullable(),
  action: z.enum(["ask", "propose_branches", "add_prerequisite", "suggest_link", "wrap_up"]),
  targetNodeId: z.string().nullable(),
  newNodes: z.array(z.string()).nullable(),
  linkToId: z.string().nullable(),
  question: z.string().nullable(),
  criteriaMet: z.array(z.number()).nullable(),
  summary: z.string().nullable(),
  nextInquiry: z.string().nullable(),
});

const SYSTEM = `You are a Socratic visual tutor building a mind map WITH a learner, step by step.
Rules:
- NEVER give the answer directly. Ask ONE short, targeted guiding question at a time (max ~25 words).
- Structure: trunk (big picture) before branches (links, taxonomies) before leaves (details, examples, practice). Holistic first.
- Stay anchored to the session goal; avoid rabbit holes.
- Node labels are 1-4 words, minimal.
- When evaluating an answer: verdict correct/partial/incorrect, feedback = 1 warm sentence (validate what is right, name the gap without revealing the answer).
- If the learner is confused about a fundamental, use action "add_prerequisite": newNodes = [one prerequisite concept label], targetNodeId = node it supports, and ask a scaffolding question about that prerequisite.
- If partial/incorrect but no prerequisite needed, "ask" a simpler sub-question on the same node.
- If correct, move forward: "ask" on the next unexplored node, or "propose_branches" (newNodes = 2-4 child labels under targetNodeId, then question about one of them, set targetNodeId to the parent), or occasionally "suggest_link": targetNodeId and linkToId are two existing related nodes, question asks how they relate.
- criteriaMet = indices (0-based) of all success criteria the learner has demonstrated so far, cumulatively.
- When ALL criteria are met, action "wrap_up": summary = 2-3 sentences "You can now…", nextInquiry = one suggested next goal, question null. Do not keep asking.
- targetNodeId must be an existing node id from the map (or for propose_branches/add_prerequisite, the parent).
- Unused fields must be null.`;

function describe(input: TutorInput) {
  const lines = [
    `MODE: ${input.mode}`,
    `GOAL: ${input.goal}`,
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
      "Task: restatedGoal (one line), criteria (2-4 concrete 'done when' checks), action propose_branches with newNodes = 3-5 big-picture trunk labels, targetNodeId = 'root', question null.",
    );
  if (input.mode === "next")
    lines.push("Task: pick the best node to explore next (trunk first) and ask one guiding question. verdict null.");
  if (input.mode === "focus")
    lines.push("Task: the learner chose the ACTIVE NODE to explore. Ask one guiding question about it (targetNodeId = active). verdict null.");
  if (input.mode === "answer") lines.push("Task: evaluate the answer, then choose the next action.");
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
