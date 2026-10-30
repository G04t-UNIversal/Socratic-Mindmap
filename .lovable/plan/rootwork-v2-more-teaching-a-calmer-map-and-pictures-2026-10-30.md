# Rootwork v2: More teaching, a calmer map, and pictures

## 1. Ask what you want to learn first
- After you type a topic, a short intake card asks 2–3 quick things: what you already know (none / some / solid), what you want from this session (overview, exam prep, solve problems, deep understanding), and anything specific to focus on.
- The tutor uses these answers to set the goal, the "done when" checks and how much it explains before it asks.

## 2. Teach first, then ask
- Each step starts with a short explanation (2–4 sentences) attached to the branch. Then comes one check question.
- Beginners get more explanation and fewer questions. Experienced learners get more questions.
- Regularly ask you to come up with your own analogy or example ("How would you explain this to a friend?").
- No more than about one question per new idea. If you say "I don't know", the tutor explains instead of asking more.
- A "Just explain it" button skips the question at any time.

## 3. Pictures for visual subjects
- The tutor can attach a visual to a node when it helps:
  - Formulas, displayed properly (e.g. chemical equations, math).
  - Simple charts it draws itself (e.g. reaction energy curves, titration curves) from data it provides.
  - Molecule structures, drawn from the molecule's name or formula.
  - A web image lookup (Wikipedia/Wikimedia) for things like lab setups or diagrams, with the source shown.
- Visuals open in a side panel so the map stays clean, with a small picture icon on the node.

## 4. Calmer layout
- Floating question bubbles are removed. A single side panel on the right shows the current explanation, picture, question and answer box. Past questions for a node show there when you click it.
- The goal bar shrinks to one line and expands on click. The "done when" checks become small dots.
- Clear hierarchy: the center topic is biggest, main branches are bold, sub-branches are medium, details are small. Each level gets its own color shade, and lines get thinner as you go deeper.
- Each connecting line gets a short label saying how the ideas relate (e.g. "is a type of", "requires", "example of").

## 5. One map per topic
- When the goal is met, a summary card appears, but the map stays open. "Keep going" adds a new goal to the same map and grows new branches from it. Past goals stay listed in the goal bar.

## Technical details
- Tutor output schema gains: `explanation`, `visual` ({type: formula|chart|molecule|image, data}), `edgeLabel` per new node, and an intake step (`mode: "intake"`). The learner's level and focus are stored on the session and included in every prompt. `applyTutor` changes are covered by updated tests.
- Prompt rewritten: explain then check, adapt the ratio to level, include analogy prompts, and treat "I don't know" as a cue to teach.
- Formulas: KaTeX (with mhchem for chemistry). Charts: a small line chart from AI-provided points. Molecules: PubChem structure images by name. Web images: Wikimedia search via a server function.
- Side panel replaces the bubble node. Edge labels go on the curved edges. Node size and stroke depend on depth.
- Session gets `goals[]` history; wrap-up no longer ends the session.
- The model stays GPT-6.1 Sol.
