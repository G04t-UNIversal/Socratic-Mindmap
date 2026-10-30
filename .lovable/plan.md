# Socratic Mindmap — v1 Plan

A visual tutor on an organic canvas. The AI asks questions that help the user build the map one step at a time. It doesn't hand over a finished tree.

## User flow

1. **Goal screen**: the user types their central goal (e.g. "How to calculate a determinant"). The AI restates it in one line and lists 2–4 "done when" criteria. The goal stays pinned at the top of the canvas.
2. **Trunk**: the goal becomes the center node. The AI proposes 3–5 big-picture trunk branches as faint "ghost" nodes. The user can accept, rename or remove each one.
3. **Socratic loop** on the active branch:
   - A small temporary question bubble floats next to the branch.
   - The user answers in a text box attached to the bubble.
   - The answer becomes a small leaf on that branch, in the user's own words.
   - The AI evaluates the answer:
     - Correct: the leaf turns green with a short affirmation, and the AI moves forward (next branch or deeper).
     - Partial or wrong: the leaf turns amber. The AI asks a scaffolding sub-question, which may branch *backward* to a prerequisite concept node.
   - The bubble folds into a tiny dot once resolved, and can be reopened to see the question history.
   - At times the AI suggests a dashed cross-link between related nodes ("How does X relate to Y?").
4. **Wrap-up**: once all criteria are met, the AI shows a short summary card ("You can now…"), stops asking questions, and suggests a next inquiry. The user stays in control.

## Canvas

- Free pan and zoom. Nodes can be dragged anywhere, and soft physics untangles them gently.
- Curved, tapered branch lines with no boxes. Trunk nodes are bolder, branch nodes are medium and leaves are small pills.
- On any node: add a child, edit, collapse or expand, delete, or "Ask about this" (starts Socratic focus there).
- Status shown by color only: unexplored, in progress, understood, needs review.
- Toolbar: Fit view, New session, Session list.

## Look: Warm paper

- Cream canvas (#f5f0e6) with a subtle paper grain, ink lines (#2b2a26), terracotta accent (#c9653b) for active/questions and sage (#7a8b5c) for understood.
- Serif display font (e.g. Fraunces) with a humanist sans for body text (e.g. Karla).

## Scope for v1

- Sessions are saved only in this browser, with a list of past maps.
- Text answers only (voice comes later).
- Uses Lovable AI, so no API keys are needed.

## Technical details

- Canvas: `@xyflow/react` with custom node/edge types (bezier tapered edges) and `d3-force` for light relaxation. Rendered client-only.
- State: a Zustand store holding the session (goal, criteria, nodes, edges, active node, bubble history, status), persisted to localStorage.
- AI: one `createServerFn` "tutor turn" that calls the Lovable AI Gateway (Responses API, `openai/gpt-6-astra`, streamed, strict JSON schema). Input is the goal, criteria, a compact map summary, the active node and the latest answer. Output is a structured action: `propose_branches | ask | evaluate{verdict, feedback, next} | add_prerequisite | suggest_link | wrap_up`, plus `criteriaMet[]`.
- The client turns these actions into canvas changes. The system prompt enforces the rules: never give direct answers, trunk before leaves, one question at a time, and wrap up when criteria are met.
- Routes: `/` (goal entry + session list) and `/map/$id` (canvas). Each route gets its own head metadata.
- Errors: 402/429 messages are shown in a toast.
