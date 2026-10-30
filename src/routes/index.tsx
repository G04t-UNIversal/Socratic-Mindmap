import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Trash2 } from "lucide-react";
import { useSessions } from "@/lib/session-store";
import { useHydratedSessions } from "@/lib/use-hydrated-sessions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Rootwork — learn by growing a map" },
      {
        name: "description",
        content: "A Socratic AI tutor that helps you build your own mind map, trunk to leaves, one question at a time.",
      },
      { property: "og:title", content: "Rootwork — learn by growing a map" },
      {
        property: "og:description",
        content: "A Socratic AI tutor that helps you build your own mind map, trunk to leaves, one question at a time.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

const EXAMPLES = ["How to calculate a determinant", "Why do seasons happen?", "How does TCP guarantee delivery?"];

function Home() {
  const [goal, setGoal] = useState("");
  const navigate = useNavigate();
  const ready = useHydratedSessions();
  const sessions = useSessions((s) => s.sessions);
  const create = useSessions((s) => s.create);
  const remove = useSessions((s) => s.remove);
  const list = Object.values(sessions).sort((a, b) => b.updatedAt - a.updatedAt);

  const start = (g: string) => {
    const v = g.trim();
    if (!v) return;
    const id = crypto.randomUUID();
    create(id, v);
    navigate({ to: "/map/$id", params: { id } });
  };

  return (
    <main className="paper min-h-screen">
      <div className="mx-auto max-w-3xl px-6 pb-24 pt-20 md:pt-28">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">Rootwork</p>
        <h1 className="mt-4 font-display text-5xl font-medium leading-[1.05] tracking-tight md:text-6xl">
          Don't read the map.
          <br />
          <em className="text-primary">Grow it.</em>
        </h1>
        <p className="mt-5 max-w-xl text-lg text-foreground/70">
          Tell me what you want to understand. We'll sketch the trunk together, then I'll ask questions while you
          grow the branches in your own words.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(goal);
          }}
          className="mt-10 flex items-center gap-2 rounded-full border-2 border-foreground/80 bg-card p-1.5 pl-6 shadow-paper focus-within:border-primary"
        >
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="What do you want to understand?"
            className="flex-1 bg-transparent font-display text-lg outline-none placeholder:text-muted-foreground"
            autoFocus
          />
          <button
            type="submit"
            disabled={!goal.trim()}
            className="flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 font-medium text-primary-foreground transition disabled:opacity-40"
          >
            Plant it <ArrowRight className="h-4 w-4" />
          </button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => start(ex)}
              className="rounded-full border border-dashed border-foreground/30 px-3 py-1 text-sm text-foreground/70 hover:border-primary hover:text-foreground"
            >
              {ex}
            </button>
          ))}
        </div>

        <ol className="mt-16 grid gap-6 border-t pt-8 text-sm md:grid-cols-3">
          {[
            ["Trunk", "The big picture first — a few core ideas."],
            ["Branches", "Links and categories, uncovered by answering."],
            ["Leaves", "Details and examples, in your own words."],
          ].map(([t, d], i) => (
            <li key={t}>
              <span className="font-display text-2xl text-primary">{i + 1}.</span>
              <p className="mt-1 font-display text-lg">{t}</p>
              <p className="text-foreground/60">{d}</p>
            </li>
          ))}
        </ol>

        {ready && list.length > 0 && (
          <section id="maps" className="mt-16">
            <h2 className="font-display text-2xl">Your maps</h2>
            <ul className="mt-4 divide-y rounded-2xl border bg-card">
              {list.map((s) => {
                const pct = s.criteria.length ? Math.round((s.criteriaMet.length / s.criteria.length) * 100) : 0;
                return (
                  <li key={s.id} className="flex items-center gap-4 px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => navigate({ to: "/map/$id", params: { id: s.id } })}
                      className="flex-1 text-left"
                    >
                      <p className="font-display text-lg leading-tight">{s.goal}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.nodes.filter((n) => n.kind !== "answer").length} ideas · {s.wrap ? "complete" : `${pct}%`}
                      </p>
                    </button>
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full bg-sage" style={{ width: `${s.wrap ? 100 : pct}%` }} />
                    </div>
                    <button
                      type="button"
                      aria-label="Delete map"
                      onClick={() => remove(s.id)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
