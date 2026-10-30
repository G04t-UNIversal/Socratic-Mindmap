# Rootwork v3: Concept branches instead of answers, and a free question bar

## 1. The map shows knowledge, not your replies
- Your typed answers no longer appear as cards on the map. They stay in the side panel's history for that branch.
- After each exchange (answer, "Just explain it", or a free question), the tutor adds the real sub-ideas it just covered as branches, with labels on the lines. Example: under "Acid–Base Definitions" you get "Arrhenius", "Brønsted–Lowry", "Lewis", each with their own details (e.g. "proton donor", "electron-pair acceptor").
- The branch you just showed you understand turns green; new sub-branches it added are placed neatly around it.
- Existing old maps keep their answer cards; new ones won't get them.

## 2. Ask anything, any time
- A question bar sits at the bottom of the side panel: "Ask anything about this topic…". It's always there, even while the tutor is waiting on its own question.
- When you ask, the tutor answers directly (free questions are the exception to "don't give answers"), with a picture if useful, and grows the map: it attaches new branches where the idea belongs (under the right existing branch, or a new main branch if it's new).
- Your learning path is not lost: the tutor's pending question stays saved, and a small "Continue" button returns to it.
- The old big "Ask the tutor" button becomes that small "Continue" button.

## Technical details
- New tutor mode `ask` (free question): input `answer` = learner question; output `explanation` = direct answer, `newNodes`/`edgeLabels`/`targetNodeId` for placement, plus new optional `subNodes` (array of `{parent: label-index, label, edgeLabel}`) so two levels can be added in one turn. `question` null; current `pending` preserved.
- Answer mode: stop creating `answer` nodes in `MapCanvas.actions.answer`; store the reply in the active node's `questions[]` only. Prompt requires `newNodes` (2–4 concept children under the node just discussed) whenever a concept was explained or confirmed, regardless of action, and `applyTutor` adds them under `targetNodeId` for any action (not only `propose_branches`).
- `applyTutor` gains handling for `ask` (keep pending, add nodes, attach explanation to the node they land on) and for `subNodes`. Panel shows the free-question answer as a dismissible card.
- Tests in `session-store.test.ts`: answer adds no answer node; concept children added on `ask` action after answer; `ask` mode keeps pending question; `subNodes` create grandchildren.
- AGENTS.md rule updated: map holds concepts only; learner text lives in node history.
