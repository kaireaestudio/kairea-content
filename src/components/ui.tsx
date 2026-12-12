"use client";
import { useEffect } from "react";
import { netOf, statusOf } from "@/lib/constants";

export function NetBadge({ k }: { k: string }) {
  const n = netOf(k);
  return (
    <span className="nb" style={{ ["--c" as string]: n.c }} title={n.n}>
      {n.k === "BL" ? "Blog" : n.k}
    </span>
  );
}

export function StatusTag({ status }: { status: string }) {
  const s = statusOf(status);
  return (
    <span className="tag" style={{ color: s.c }}>
      <i className="dot" style={{ background: s.c }} />
      {s.n}
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="modalBg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="dh">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type MediaItem = { url?: string; mime: string | null };

export function MediaViewer({ items, index, onIndex, protect, fallback }: { items: MediaItem[]; index: number; onIndex: (i: number) => void; protect?: boolean; fallback: string }) {
  const a = items[index];
  const isVid = (m: string | null) => (m || "").startsWith("video");
  return (
    <>
      <div className={"media" + (protect ? " prot" : "")} onContextMenu={protect ? (e) => e.preventDefault() : undefined} onDragStart={protect ? (e) => e.preventDefault() : undefined}>
        {!a || !a.url ? (
          fallback
        ) : isVid(a.mime) ? (
          <video src={a.url} controls playsInline {...(protect ? { controlsList: "nodownload noplaybackrate", disablePictureInPicture: true } : {})} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={a.url} alt="" draggable={false} />
        )}
      </div>
      {items.length > 1 && (
        <div className="thumbs">
          {items.map((x, j) => (
            <button key={j} className={j === index ? "on" : ""} onClick={() => onIndex(j)} aria-label={`Archivo ${j + 1}`} style={!isVid(x.mime) && x.url ? { backgroundImage: `url("${x.url}")` } : undefined}>
              {isVid(x.mime) ? "▶" : ""}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
