# Socratic Mindmap

I want to design an AI-assisted mindmap web app that helps users learn things visually through Socratic active recall.

Instead of a traditional chatbot where conversations get buried in a vertical scroll, or an automated mindmap that dumps a pre-made rigid tree:
- The canvas is interactive, organic, and non-rigid (not fixed corporate boxes like XMind).
- The map is not generated automatically all at once; the AI acts as a visual Socratic tutor helping the user discover and build the map step-by-step.
- Before a session begins, understand the central goal of the user (e.g. "How to calculate determinant") to keep the session anchored so the user doesn't get lost in rabbit holes.
- Structure principle: Tree trunks (holistic big picture) -> Branches (links and taxonomies) -> Leaves (concept details, specific examples, or practice). Holistic understanding before going deep.
- Bi-directional branching: Goes forward into details/examples, but also backward to fundamental concepts when there is confusion, and prompts cross-connections between related concepts.
- Socratic interaction flow:
  1. User asks a question or states a goal.
  2. Canvas generates structural topic branches.
  3. Instead of giving direct answers, the AI asks the user a targeted guiding question to test their understanding.
  4. The question is an ephemeral, temporary assistive bubble next to the active branch (NOT a permanent dense card; it disappears or folds away once answered/resolved).
  5. The user responds via text or voice.
  6. The user's response is placed on the branch.
  7. The AI evaluates the response for accuracy and gaps. If correct, it validates and moves forward. If not understood, it guides the user with sub-questions/scaffolding until the user can articulate the concept in their own words.
  8. Once the session's central goal is met, the AI wraps up the session rather than asking endless questions, leaving the user in control to ask their next inquiry or prune the canvas.
- The user can freely drag, adjust, add sub-branches, collapse/expand branches, and edit the canvas at any time. Keep cards minimal, clean, and focused on relationships rather than heavy text.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b999b521-1c8f-4a64-8e4f-88230321f190).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
