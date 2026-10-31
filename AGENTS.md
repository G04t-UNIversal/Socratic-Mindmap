<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Tutor AI lives in `src/lib/tutor.server.ts` behind the `tutorTurn` server function and returns one structured action per turn; the client applies it with the pure `applyTutor` in `session-store.ts` (tested), so canvas logic stays testable and the AI never edits the map directly.
- Sessions persist in browser localStorage via zustand (`skipHydration`, rehydrated in `useHydratedSessions`) to avoid SSR hydration mismatches.
- Tutor visuals are data, not images: the AI returns a `visual` (formula/chart/molecule/image query) and the client renders it (KaTeX+mhchem, inline SVG chart, PubChem, Wikimedia Commons) so no image generation cost and sources stay real.
- The map holds concepts only (tutor `concepts` field); learner replies live in node history. Free questions use mode `ask` and keep `pending`.
- A stored `Session` is a whole subject map (root = subject); study sprints are `focus` sessions inside it (`startFocus`/`endFocus` → `history`), so the map keeps growing instead of spawning new maps. Persist version bumps go through `migrateSession`.
- Uploaded textbooks are extracted in the browser (pdfjs, lazy-loaded) and stored in IndexedDB via `src/lib/sources.ts`, because they exceed localStorage; each tutor turn sends only keyword-ranked page excerpts.
- Dedupe concept labels in the store (`findSameConcept`: ancestor/sibling/elsewhere) as well as in the prompt, because the model sometimes names a child after its parent.
- Live tutoring renders as an on-canvas React Flow node (`canvas-boxes.tsx`) next to the taught concept; the side panel only inspects nodes. Exchanges are saved as `session.cards` by `applyTutor` and can be placed on the canvas as note nodes.
- The map stays a distilled study sheet: `applyTutor` caps new nodes per turn (`conceptCap`), keeps one "Analogy:" leaf per branch with no children, and refines repeated concepts' detail in place, because the model over-grows the map from multi-round dialogue. `placeChild` searches for a collision-free spot.
