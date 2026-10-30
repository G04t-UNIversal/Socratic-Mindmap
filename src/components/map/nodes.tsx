import { memo, useEffect, useRef, useState } from "react";
import {
  Handle,
  Position,
  NodeToolbar,
  BaseEdge,
  useInternalNode,
  type NodeProps,
  type EdgeProps,
} from "@xyflow/react";
import { Plus, Pencil, ChevronsDownUp, ChevronsUpDown, Trash2, HelpCircle, Check, Send, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { MNode, Session } from "@/lib/session-store";
import { useMap } from "./map-context";

export type ConceptData = { node: MNode; childCount: number };
export type BubbleData = { question: string; feedback: Session["lastFeedback"] };

const hidden = "!opacity-0 !pointer-events-none !w-1 !h-1 !min-w-0 !min-h-0 !border-0";

function CenterHandles() {
  return (
    <>
      <Handle type="target" position={Position.Top} className={hidden} style={{ top: "50%", left: "50%" }} />
      <Handle type="source" position={Position.Bottom} className={hidden} style={{ top: "50%", left: "50%" }} />
    </>
  );
}

const statusRing: Record<MNode["status"], string> = {
  unexplored: "border-border",
  active: "border-primary",
  understood: "border-sage",
  review: "border-amber",
};
const statusDot: Record<MNode["status"], string> = {
  unexplored: "bg-muted-foreground/40",
  active: "bg-primary",
  understood: "bg-sage",
  review: "bg-amber",
};

function ToolBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="grid h-7 w-7 place-items-center rounded-full text-foreground/70 transition hover:bg-secondary hover:text-foreground"
    >
      {children}
    </button>
  );
}

export const ConceptNode = memo(function ConceptNode({ data, selected }: NodeProps) {
  const { node, childCount } = data as ConceptData;
  const m = useMap();
  const editing = m.editingId === node.id;
  const [draft, setDraft] = useState(node.label);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) {
      setDraft(node.label);
      setTimeout(() => inputRef.current?.select(), 0);
    }
  }, [editing, node.label]);

  const isAnswer = node.kind === "answer";
  const sizes: Record<MNode["kind"], string> = {
    root: "px-6 py-4 text-xl font-display font-semibold max-w-[260px] border-2 bg-card shadow-paper",
    trunk: "px-4 py-2.5 text-base font-display font-medium max-w-[200px] border-[1.5px] bg-card shadow-paper",
    branch: "px-3.5 py-2 text-sm font-medium max-w-[180px] border bg-card",
    leaf: "px-3 py-1.5 text-sm max-w-[170px] border bg-card",
    prereq: "px-3.5 py-2 text-sm font-medium max-w-[180px] border border-dashed bg-card",
    answer: "px-3 py-1.5 text-xs italic max-w-[220px] border bg-paper-deep text-foreground/80",
  };

  const commit = () => {
    const v = draft.trim();
    if (v) m.rename(node.id, v);
    m.setEditing(null);
  };

  return (
    <div className="relative">
      <CenterHandles />
      <NodeToolbar isVisible={selected && !editing} position={Position.Top} offset={8}>
        <div className="flex items-center gap-0.5 rounded-full border bg-card px-1 py-0.5 shadow-paper">
          {node.ghost && (
            <ToolBtn label="Keep branch" onClick={() => m.accept(node.id)}>
              <Check className="h-3.5 w-3.5" />
            </ToolBtn>
          )}
          {!isAnswer && (
            <ToolBtn label="Ask me about this" onClick={() => m.askAbout(node.id)}>
              <HelpCircle className="h-3.5 w-3.5" />
            </ToolBtn>
          )}
          <ToolBtn label="Add sub-branch" onClick={() => m.addChild(node.id)}>
            <Plus className="h-3.5 w-3.5" />
          </ToolBtn>
          <ToolBtn label="Edit" onClick={() => m.setEditing(node.id)}>
            <Pencil className="h-3.5 w-3.5" />
          </ToolBtn>
          {childCount > 0 && (
            <ToolBtn label={node.collapsed ? "Expand" : "Collapse"} onClick={() => m.toggleCollapse(node.id)}>
              {node.collapsed ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
            </ToolBtn>
          )}
          {node.kind !== "root" && (
            <ToolBtn label="Delete" onClick={() => m.remove(node.id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </ToolBtn>
          )}
        </div>
      </NodeToolbar>

      <div
        onDoubleClick={() => m.setEditing(node.id)}
        className={cn(
          "relative rounded-[1.4rem] text-center leading-snug text-foreground transition-[opacity,box-shadow,border-color] duration-300",
          sizes[node.kind],
          statusRing[node.status],
          node.ghost && "border-dashed opacity-55",
          selected && "ring-2 ring-primary/30 ring-offset-2 ring-offset-background",
        )}
      >
        {editing ? (
          <textarea
            ref={inputRef}
            value={draft}
            rows={2}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                commit();
              }
              if (e.key === "Escape") m.setEditing(null);
            }}
            className="nodrag w-40 resize-none bg-transparent text-center outline-none"
          />
        ) : (
          <span className={cn(isAnswer && "line-clamp-3")}>{isAnswer ? `“${node.label}”` : node.label}</span>
        )}
        {node.kind !== "root" && (
          <span className={cn("absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-background", statusDot[node.status])} />
        )}
        {node.collapsed && childCount > 0 && (
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-foreground px-1.5 text-[10px] font-semibold text-background">
            +{childCount}
          </span>
        )}
        {node.questions.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Question history"
                onClick={(e) => e.stopPropagation()}
                className="nodrag absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground"
              >
                {node.questions.length}
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-72 space-y-3 bg-card text-sm">
              {node.questions.map((q, i) => (
                <div key={i} className="space-y-1 border-l-2 border-primary/40 pl-2.5">
                  <p className="font-display">{q.q}</p>
                  {q.a && <p className="text-xs italic text-muted-foreground">You: {q.a}</p>}
                  {q.feedback && <p className="text-xs text-foreground/70">{q.feedback}</p>}
                </div>
              ))}
            </PopoverContent>
          </Popover>
        )}
      </div>
    </div>
  );
});

export const BubbleNode = memo(function BubbleNode({ data }: NodeProps) {
  const { question, feedback } = data as BubbleData;
  const m = useMap();
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setText("");
    setTimeout(() => ref.current?.focus(), 50);
  }, [question]);
  const send = () => {
    if (!text.trim() || m.busy) return;
    m.answer(text.trim());
  };
  return (
    <div className="nodrag nopan bubble-in w-72 rounded-2xl rounded-tl-sm border border-primary/40 bg-card p-3.5 shadow-bubble">
      <button
        type="button"
        aria-label="Fold question away"
        onClick={m.dismiss}
        className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      {feedback && (
        <p
          className={cn(
            "mb-2 pr-4 text-xs leading-relaxed",
            feedback.verdict === "correct" ? "text-sage" : "text-amber",
          )}
        >
          {feedback.verdict === "correct" ? "✓ " : "◐ "}
          {feedback.text}
        </p>
      )}
      <p className="pr-4 font-display text-[15px] leading-snug text-foreground">{question}</p>
      <div className="mt-3 flex items-end gap-2">
        <textarea
          ref={ref}
          value={text}
          rows={2}
          disabled={m.busy}
          placeholder={m.busy ? "Thinking…" : "In your own words…"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          className="nowheel flex-1 resize-none rounded-lg border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary"
        />
        <button
          type="button"
          aria-label="Send answer"
          onClick={send}
          disabled={m.busy || !text.trim()}
          className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
});

function center(n: ReturnType<typeof useInternalNode>) {
  if (!n) return null;
  const w = n.measured.width ?? 0;
  const h = n.measured.height ?? 0;
  return { x: n.internals.positionAbsolute.x + w / 2, y: n.internals.positionAbsolute.y + h / 2 };
}

export function OrganicEdge({ id, source, target, data }: EdgeProps) {
  const s = center(useInternalNode(source));
  const t = center(useInternalNode(target));
  if (!s || !t) return null;
  const kind = (data as { kind?: string; depth?: number })?.kind ?? "tree";
  const depth = (data as { depth?: number })?.depth ?? 1;
  const dx = t.x - s.x;
  const dy = t.y - s.y;
  // gentle organic bend perpendicular to the line
  const bend = kind === "link" ? 0.25 : 0.12;
  const cx = s.x + dx / 2 - dy * bend;
  const cy = s.y + dy / 2 + dx * bend;

  if (kind === "tree") {
    // tapered ribbon: wide at source, thin at target
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w0 = Math.max(1.2, 5 - depth * 1.3);
    const w1 = 0.6;
    const d = `M ${s.x + nx * w0} ${s.y + ny * w0} Q ${cx} ${cy} ${t.x + nx * w1} ${t.y + ny * w1} L ${t.x - nx * w1} ${t.y - ny * w1} Q ${cx} ${cy} ${s.x - nx * w0} ${s.y - ny * w0} Z`;
    return <path id={id} d={d} className="fill-foreground/70" />;
  }
  const path = `M ${s.x} ${s.y} Q ${cx} ${cy} ${t.x} ${t.y}`;
  return (
    <BaseEdge
      id={id}
      path={path}
      style={{
        stroke: kind === "prereq" ? "var(--primary)" : "var(--sage)",
        strokeWidth: 1.6,
        strokeDasharray: kind === "prereq" ? "2 5" : "7 6",
        strokeLinecap: "round",
      }}
    />
  );
}
