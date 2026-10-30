# Rootwork v4: One map per subject, with focus sessions inside it

## The new idea
```text
SUBJECT MAP  "Linear Algebra"   (lives forever, keeps growing)
  ├─ Focus session: "Determinants"     (done, summary saved)
  ├─ Focus session: "Eigenvalues"      (active now)
  └─ free questions any time
```
- A map is a whole subject. A "session" is a short study sprint on one part of it, not a new map.

## 1. Creating a subject (home page)
- Step 1: the subject ("Linear Algebra").
- Step 2: why you're learning it: exam prep (with optional exam date), class, curiosity, work. Plus how deep and your current level.
- Step 3 (optional): upload a textbook or notes (PDF or text). The tutor uses it as its source, quotes page numbers, and plans the trunk from its chapters.
- The home list shows subjects, not sessions.

## 2. On the map
- The tutor builds the trunk for the whole subject (from the textbook's chapters if uploaded).
- Top bar shows the subject plus a "Start a focus session" button. Pick a branch or type a goal ("I want to learn determinants"); the tutor asks what "done" means, then teaches around that branch.
- While a session runs, a slim bar shows the goal and progress dots; "End session" saves a short summary.
- Without a session you can still ask free questions; branches still grow.
- A "Sessions" list in the side panel shows past sessions and their summaries; clicking one highlights its branches.

## 3. Old maps
- Existing maps become subjects; their current goal becomes their first session.

## Technical details
- Store: `Session` becomes the subject (keep type/key for migration) with `subject`, `purpose`, `examDate?`, `sources[]` meta, `focus: {goal, criteria, criteriaMet, nodeIds, startedAt} | null`, `history: {goal, summary, nodeIds}[]` (replaces `pastGoals`). Migration via zustand `persist` `version`/`migrate`.
- Textbook: extract text in the browser with `pdfjs-dist` (lazy-loaded, client only), split into page chunks, store in IndexedDB (too big for localStorage). Each tutor turn sends the top few chunks by simple keyword match against the active node/question; on creation sends the table of contents/headings to plan trunks.
- Tutor: new mode `plan_subject`; `start` becomes "start focus" (criteria for the focus goal); prompt includes purpose/exam and source excerpts with page refs. Wrap-up ends the focus, not the map.
- Pure helpers `startFocus`, `endFocus`, `migrateSession` with tests in `session-store.test.ts`.
- AGENTS.md: replace one-map-per-topic rule with subject/focus-session rule and textbook-in-IndexedDB rule.
