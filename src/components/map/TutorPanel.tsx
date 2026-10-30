import { useEffect, useRef, useState } from "react";
import { Send, X, BookOpen, Loader2, ArrowRight, MessageCircleQuestion } from "lucide-react";
import type { MNode, Session } from "@/lib/session-store";
import { cn } from "@/lib/utils";
import { VisualView } from "./VisualView";

interface Props {
  session: Session;
  node: MNode | null;
  busy: boolean;
  onAnswer: (t: string) => void;
  onExplain: () => void;
  onAsk: (id: string) => void;
  onFreeAsk: (t: string) => void;
  onResume: () => void;
  onCloseFree: () => void;
  onClose: () => void;
}

export function TutorPanel({ session, node, busy, onAnswer, onExplain, onAsk, onFreeAsk, onResume, onCloseFree, onClose }: Props) {
  const p = session.pending;
  const free = session.freeAnswer ?? null;
  const asking = !free && !!p && node?.id === p.nodeId;
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setText("");
    if (asking) setTimeout(() => ref.current?.focus(), 60);
  }, [p?.question, asking]);

  if (!node) return null;
  const explanation = asking ? (p.explanation ?? node.explanation) : node.explanation;
  const visual = asking ? (p.visual ?? node.visual) : node.visual;
  const fb = asking ? session.lastFeedback : null;
  const send = () => {
    if (!text.trim() || busy) return;
    onAnswer(text.trim());
  };

  return (
    <aside className="bubble-in nowheel absolute inset-x-2 bottom-2 z-20 flex max-h-[55vh] flex-col overflow-hidden rounded-2xl border bg-card shadow-bubble md:inset-x-auto md:bottom-4 md:right-4 md:top-16 md:max-h-none md:w-[370px]">
      <header className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
            {asking ? "Learning" : node.kind === "answer" ? "Your words" : "Node"}
          </p>
          <h2 className="font-display text-lg leading-tight">{node.label}</h2>
        </div>
        <button type="button" aria-label="Close panel" onClick={onClose} className="mt-1 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm leading-relaxed">
        {free && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-display text-[15px] leading-snug">{free.q}</p>
              <button type="button" aria-label="Close answer" onClick={onCloseFree} className="text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-foreground/90">{free.a}</p>
            {free.visual && <VisualView v={free.visual} />}
            <p className="text-[11px] text-muted-foreground">New branches were added to the map.</p>
          </div>
        )}
        {fb && (
          <p className={cn("rounded-lg px-3 py-2 text-xs", fb.verdict === "correct" ? "bg-sage/15" : "bg-amber/15")}>
            {fb.verdict === "correct" ? "✓ " : "◐ "}
            {fb.text}
          </p>
        )}
        {!free && explanation && <p className="text-foreground/90">{explanation}</p>}
        {!free && visual && <VisualView v={visual} />}

        {!asking && !free && node.questions.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">History</p>
            {node.questions.map((q, i) => (
              <div key={i} className="space-y-0.5 border-l-2 border-primary/40 pl-2.5">
                <p className="font-display">{q.q}</p>
                {q.a ? <p className="text-xs italic text-muted-foreground">You: {q.a}</p> : <p className="text-xs text-muted-foreground">Skipped</p>}
                {q.feedback && <p className="text-xs text-foreground/70">{q.feedback}</p>}
              </div>
            ))}
          </div>
        )}
        {!asking && !free && !explanation && node.questions.length === 0 && (
          <p className="text-muted-foreground">Nothing learned here yet.</p>
        )}
      </div>

      <footer className="border-t px-4 py-3">
        {busy ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Thinking…
          </p>
        ) : asking ? (
          <>
            <p className="font-display text-[15px] leading-snug">{p.question}</p>
            <div className="mt-2 flex items-end gap-2">
              <textarea
                ref={ref}
                value={text}
                rows={2}
                placeholder="In your own words…"
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                className="flex-1 resize-none rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary"
              />
              <button
                type="button"
                aria-label="Send answer"
                onClick={send}
                disabled={!text.trim()}
                className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex gap-2 text-xs">
              <button type="button" onClick={onExplain} className="flex items-center gap-1 rounded-full border px-3 py-1 hover:border-primary">
                <BookOpen className="h-3 w-3" /> Just explain it
              </button>
              <button type="button" onClick={() => onAnswer("I don't know.")} className="rounded-full border px-3 py-1 hover:border-primary">
                I don't know
              </button>
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            {p || free ? (
              <button type="button" onClick={onResume} className="flex items-center gap-1 rounded-full border px-3 py-1 text-xs hover:border-primary">
                Continue <ArrowRight className="h-3 w-3" />
              </button>
            ) : node.kind !== "answer" ? (
              <button type="button" onClick={() => onAsk(node.id)} className="flex items-center gap-1 rounded-full border px-3 py-1 text-xs hover:border-primary">
                Learn this <ArrowRight className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        )}
        {!busy && (
          <div className="mt-3">
            <AskBar onAsk={onFreeAsk} />
          </div>
        )}
      </footer>
    </aside>
  );
}

export function AskBar({ onAsk, onResume }: { onAsk: (t: string) => void; onResume?: (() => void) | undefined }) {
  const [q, setQ] = useState("");
  const go = () => {
    if (!q.trim()) return;
    onAsk(q.trim());
    setQ("");
  };
  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-1 items-center gap-2 rounded-full border bg-card px-3 py-1.5 shadow-paper focus-within:border-primary">
        <MessageCircleQuestion className="h-4 w-4 shrink-0 text-primary" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go()}
          placeholder="Ask anything about this topic…"
          aria-label="Ask a question"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <button type="button" aria-label="Send question" onClick={go} disabled={!q.trim()} className="text-primary disabled:opacity-40">
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>
      {onResume && (
        <button type="button" onClick={onResume} className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-xs shadow-paper hover:border-primary">
          Continue <ArrowRight className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
