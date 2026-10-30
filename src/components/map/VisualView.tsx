import { useEffect, useMemo, useState } from "react";
import katex from "katex";
import "katex/contrib/mhchem";
import "katex/dist/katex.min.css";
import type { Visual } from "@/lib/tutor-types";

export function VisualView({ v }: { v: Visual }) {
  return (
    <figure className="rounded-xl border bg-background p-3">
      {v.kind === "formula" && v.tex && <Formula tex={v.tex} />}
      {v.kind === "chart" && v.points && v.points.length > 1 && <Chart v={v} />}
      {v.kind === "molecule" && v.query && (
        <img
          src={`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(v.query)}/PNG?image_size=300x300`}
          alt={`Structure of ${v.query}`}
          className="mx-auto max-h-56 mix-blend-multiply"
          loading="lazy"
        />
      )}
      {v.kind === "image" && v.query && <WebImage q={v.query} />}
      <figcaption className="mt-2 text-center text-xs text-muted-foreground">
        {v.title}
        {v.kind === "molecule" && " · structure from PubChem"}
      </figcaption>
    </figure>
  );
}

function Formula({ tex }: { tex: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode: true, throwOnError: false });
    } catch {
      return null;
    }
  }, [tex]);
  if (!html) return <code className="block text-center text-sm">{tex}</code>;
  return <div className="overflow-x-auto text-foreground" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Chart({ v }: { v: Visual }) {
  const pts = [...(v.points ?? [])].sort((a, b) => a.x - b.x);
  const W = 300, H = 180, P = 32;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => P + ((x - x0) / (x1 - x0 || 1)) * (W - P - 8);
  const sy = (y: number) => H - P - ((y - y0) / (y1 - y0 || 1)) * (H - P - 8);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(" ");
  const fmt = (n: number) => (Math.abs(n) >= 100 ? n.toFixed(0) : +n.toFixed(2)).toString();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-foreground">
      <line x1={P} y1={H - P} x2={W - 4} y2={H - P} className="stroke-current" strokeWidth={1} opacity={0.5} />
      <line x1={P} y1={4} x2={P} y2={H - P} className="stroke-current" strokeWidth={1} opacity={0.5} />
      <path d={d} fill="none" stroke="var(--primary)" strokeWidth={2.2} strokeLinejoin="round" />
      <text x={P} y={H - P + 12} fontSize={9} className="fill-current" opacity={0.7}>{fmt(x0)}</text>
      <text x={W - 4} y={H - P + 12} fontSize={9} textAnchor="end" className="fill-current" opacity={0.7}>{fmt(x1)}</text>
      <text x={P - 3} y={sy(y1) + 3} fontSize={9} textAnchor="end" className="fill-current" opacity={0.7}>{fmt(y1)}</text>
      <text x={P - 3} y={sy(y0)} fontSize={9} textAnchor="end" className="fill-current" opacity={0.7}>{fmt(y0)}</text>
      {v.xLabel && <text x={(W + P) / 2} y={H - 4} fontSize={10} textAnchor="middle" className="fill-current">{v.xLabel}</text>}
      {v.yLabel && (
        <text x={10} y={(H - P) / 2} fontSize={10} textAnchor="middle" transform={`rotate(-90 10 ${(H - P) / 2})`} className="fill-current">
          {v.yLabel}
        </text>
      )}
    </svg>
  );
}

function WebImage({ q }: { q: string }) {
  const [img, setImg] = useState<{ url: string; page: string } | null | "none">(null);
  useEffect(() => {
    let off = false;
    const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime&iiurlwidth=500&format=json&origin=*`;
    fetch(u)
      .then((r) => r.json())
      .then((j) => {
        const pages = Object.values(j?.query?.pages ?? {}) as {
          index: number;
          imageinfo?: { thumburl?: string; descriptionurl?: string; mime?: string }[];
        }[];
        const hit = pages
          .sort((a, b) => a.index - b.index)
          .map((p) => p.imageinfo?.[0])
          .find((i) => i?.thumburl && /image\/(png|jpeg|svg)/.test(i.mime ?? ""));
        if (!off) setImg(hit ? { url: hit.thumburl!, page: hit.descriptionurl ?? "" } : "none");
      })
      .catch(() => !off && setImg("none"));
    return () => {
      off = true;
    };
  }, [q]);
  if (img === null) return <div className="h-32 animate-pulse rounded-lg bg-secondary" />;
  if (img === "none") return <p className="text-center text-xs text-muted-foreground">No picture found for "{q}".</p>;
  return (
    <a href={img.page} target="_blank" rel="noreferrer">
      <img src={img.url} alt={q} className="mx-auto max-h-60 rounded" loading="lazy" />
      <span className="mt-1 block text-center text-[10px] text-muted-foreground underline">Wikimedia Commons</span>
    </a>
  );
}
