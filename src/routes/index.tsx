import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, ArrowLeft, Trash2, Upload, Loader2, FileText } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Intake } from "@/lib/tutor-types";
import { deletePages, extractFile, savePages, type SourcePage } from "@/lib/sources";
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

const EXAMPLES = ["Linear algebra", "Organic chemistry", "Computer networks"];
const PURPOSES = ["Prepare for an exam", "Class / coursework", "Curiosity", "Work or a project"];
const LEVELS: { v: Intake["level"]; t: string }[] = [
  { v: "none", t: "Totally new" },
  { v: "some", t: "Know some basics" },
  { v: "solid", t: "Fairly solid, want depth" },
];

function Home() {
  const [goal, setGoal] = useState("");
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<Intake["level"] | null>(null);
  const [purpose, setPurpose] = useState<string | null>(null);
  const [examDate, setExamDate] = useState("");
  const [focus, setFocus] = useState("");
  const [files, setFiles] = useState<{ name: string; pages: SourcePage[]; outline: string }[]>([]);
  const [reading, setReading] = useState(false);
  const navigate = useNavigate();
  const ready = useHydratedSessions();
  const sessions = useSessions((s) => s.sessions);
  const create = useSessions((s) => s.create);
  const remove = useSessions((s) => s.remove);
  const list = Object.values(sessions).sort((a, b) => b.updatedAt - a.updatedAt);

  const toStep1 = (g: string) => {
    if (!g.trim()) return;
    setGoal(g);
    setStep(1);
  };
  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setReading(true);
    try {
      for (const f of Array.from(list)) {
        const r = await extractFile(f);
        if (!r.pages.length) toast.error(`No readable text in ${f.name} (scanned PDFs aren't supported yet).`);
        else setFiles((cur) => [...cur, { name: r.pages[0]!.name, pages: r.pages, outline: r.outline }]);
      }
    } catch (e) {
      console.error(e);
      toast.error("Couldn't read that file.");
    } finally {
      setReading(false);
    }
  };
  const start = async () => {
    const v = goal.trim();
    if (!v || !level || !purpose) return;
    const id = crypto.randomUUID();
    if (files.length) await savePages(id, files.flatMap((f) => f.pages));
    create(id, v, {
      intake: { level, purpose, focus: focus.trim() },
      examDate: purpose === "Prepare for an exam" && examDate ? examDate : null,
      sources: files.map((f) => ({ name: f.name, pages: f.pages.length })),
      outline: files.length ? files.map((f) => f.outline).join("\n\n").slice(0, 4800) : null,
    });
    navigate({ to: "/map/$id", params: { id } });
  };
  const chip = (on: boolean) =>
    cn("rounded-full border px-3.5 py-1.5 text-sm transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary");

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

        {step === 0 && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                toStep1(goal);
              }}
              className="mt-10 flex items-center gap-2 rounded-full border-2 border-foreground/80 bg-card p-1.5 pl-6 shadow-paper focus-within:border-primary"
            >
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="What subject do you want to learn?"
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
                  onClick={() => toStep1(ex)}
                  className="rounded-full border border-dashed border-foreground/30 px-3 py-1 text-sm text-foreground/70 hover:border-primary hover:text-foreground"
                >
                  {ex}
                </button>
              ))}
            </div>
          </>
        )}

        {step > 0 && (
          <div className="bubble-in mt-10 rounded-3xl border bg-card p-6 shadow-paper">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Step {step + 1} of 3</p>
            <h2 className="mt-1 font-display text-2xl">{goal}</h2>
            {step === 1 && (
              <>
                <p className="mt-5 text-sm font-medium">Why are you learning it?</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {PURPOSES.map((p) => (
                    <button key={p} type="button" className={chip(purpose === p)} onClick={() => setPurpose(p)}>{p}</button>
                  ))}
                </div>
                {purpose === "Prepare for an exam" && (
                  <label className="mt-3 flex items-center gap-2 text-sm">
                    Exam date <span className="text-muted-foreground">(optional)</span>
                    <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="rounded-lg border bg-background px-2 py-1" />
                  </label>
                )}
                <p className="mt-5 text-sm font-medium">How much do you know already?</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {LEVELS.map((l) => (
                    <button key={l.v} type="button" className={chip(level === l.v)} onClick={() => setLevel(l.v)}>{l.t}</button>
                  ))}
                </div>
                <p className="mt-5 text-sm font-medium">How deep, or anything to focus on? <span className="text-muted-foreground">(optional)</span></p>
                <input
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                  placeholder="e.g. enough to solve exam problems; weak on proofs"
                  className="mt-2 w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              </>
            )}
            {step === 2 && (
              <>
                <p className="mt-5 text-sm font-medium">Add your textbook or notes <span className="text-muted-foreground">(optional, PDF or text)</span></p>
                <p className="text-sm text-muted-foreground">The tutor plans the map from its chapters and teaches from its pages. It stays in this browser.</p>
                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-sm hover:border-primary">
                  {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {reading ? "Reading…" : "Choose files"}
                  <input type="file" accept=".pdf,.txt,.md,application/pdf,text/plain" multiple className="hidden" disabled={reading} onChange={(e) => void addFiles(e.target.files)} />
                </label>
                <ul className="mt-3 space-y-1 text-sm">
                  {files.map((f, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" /> {f.name} <span className="text-muted-foreground">· {f.pages.length} pages</span>
                      <button type="button" aria-label="Remove file" onClick={() => setFiles((c) => c.filter((_, j) => j !== i))} className="ml-auto text-muted-foreground hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-6 flex items-center gap-2">
              <button type="button" onClick={() => setStep(step - 1)} className="flex items-center gap-1 rounded-full border px-4 py-2 text-sm">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
              {step === 1 ? (
                <button type="button" disabled={!level || !purpose} onClick={() => setStep(2)} className="flex items-center gap-2 rounded-full bg-primary px-5 py-2 font-medium text-primary-foreground disabled:opacity-40">
                  Next <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" disabled={reading} onClick={() => void start()} className="flex items-center gap-2 rounded-full bg-primary px-5 py-2 font-medium text-primary-foreground disabled:opacity-40">
                  {files.length ? "Start the map" : "Skip and start"} <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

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
            <h2 className="font-display text-2xl">Your subjects</h2>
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
                        {s.nodes.filter((n) => n.kind !== "answer").length} ideas · {s.history?.length ?? 0} sessions
                        {s.focus ? ` · now: ${s.restatedGoal ?? s.focus.goal} (${pct}%)` : ""}
                      </p>
                    </button>
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full bg-sage" style={{ width: `${s.focus ? pct : 0}%` }} />
                    </div>
                    <button
                      type="button"
                      aria-label="Delete map"
                      onClick={() => {
                        remove(s.id);
                        void deletePages(s.id).catch(() => {});
                      }}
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
