"use client";
import { useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { cap, timeAgo, type Client } from "@/lib/constants";

type Ev = { at: string; end?: string; who: string; kind: "visit" | "approve" | "changes" | "comment" | "file" | "msg"; text: string };

const ICON: Record<Ev["kind"], string> = { visit: "●", approve: "✓", changes: "↺", comment: "✎", file: "↑", msg: "✉" };
const hm = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const dayKey = (iso: string) => new Date(iso).toDateString();
const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date();
  const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Hoy";
  if (d.toDateString() === y.toDateString()) return "Ayer";
  return cap(d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }));
};
const short = (s: string | null | undefined, n = 90) => { const t = (s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };

// Lo que ha hecho el cliente en su espacio: cuándo entra y qué hace. Solo lo ve el equipo de Kairea.
export default function ActivityTab({ supabase, client }: { supabase: SB; client: Client }) {
  const [evs, setEvs] = useState<Ev[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let off = false;
    (async () => {
      setEvs(null); setErr("");
      const since = new Date(Date.now() - 90 * 86400000).toISOString();
      const id = client.id;
      const [v, pc, f, m] = await Promise.all([
        supabase.from("client_visits").select("user_id, started_at, last_seen_at").eq("client_id", id).gte("started_at", since).order("started_at", { ascending: false }).limit(200),
        supabase.from("post_comments").select("author_id, kind, body, created_at, posts(title, publish_date)").eq("client_id", id).eq("from_kairea", false).gte("created_at", since).order("created_at", { ascending: false }).limit(200),
        supabase.from("client_files").select("uploaded_by, name, created_at").eq("client_id", id).eq("from_kairea", false).gte("created_at", since).order("created_at", { ascending: false }).limit(200),
        supabase.from("client_messages").select("author_id, body, created_at").eq("client_id", id).eq("from_kairea", false).gte("created_at", since).order("created_at", { ascending: false }).limit(200),
      ]);
      if (v.error) { if (!off) setErr("No se ha podido cargar la actividad: " + v.error.message); return; }
      const ids = [...new Set([...(v.data ?? []).map((x) => x.user_id), ...(pc.data ?? []).map((x) => x.author_id), ...(f.data ?? []).map((x) => x.uploaded_by), ...(m.data ?? []).map((x) => x.author_id)].filter(Boolean))] as string[];
      const { data: profs } = ids.length ? await supabase.from("profiles").select("id, email").in("id", ids) : { data: [] as { id: string; email: string | null }[] };
      const who = (uid: string | null) => (profs ?? []).find((p) => p.id === uid)?.email ?? "Cuenta borrada";
      const out: Ev[] = [];
      for (const x of v.data ?? []) out.push({ at: x.started_at, end: x.last_seen_at, who: who(x.user_id), kind: "visit", text: "Entró en su espacio" });
      for (const x of pc.data ?? []) {
        const post = Array.isArray(x.posts) ? x.posts[0] : x.posts;
        const t = post ? `«${short(post.title, 50)}»` : "una publicación";
        if (x.kind === "approve") out.push({ at: x.created_at, who: who(x.author_id), kind: "approve", text: `Aprobó ${t}` });
        else if (x.kind === "changes") out.push({ at: x.created_at, who: who(x.author_id), kind: "changes", text: `Pidió cambios en ${t}${x.body ? ": " + short(x.body) : ""}` });
        else if (x.kind === "comment") out.push({ at: x.created_at, who: who(x.author_id), kind: "comment", text: `Comentó en ${t}: ${short(x.body)}` });
      }
      for (const x of f.data ?? []) out.push({ at: x.created_at, who: who(x.uploaded_by), kind: "file", text: `Subió el archivo ${x.name}` });
      for (const x of m.data ?? []) out.push({ at: x.created_at, who: who(x.author_id), kind: "msg", text: `Escribió un comentario: ${short(x.body)}` });
      out.sort((a, b) => b.at.localeCompare(a.at));
      if (!off) setEvs(out.slice(0, 300));
    })();
    return () => { off = true; };
  }, [supabase, client.id]);

  const last = evs?.find((e) => e.kind === "visit");
  const lastSeen = last?.end ?? last?.at;

  return (
    <section className="act">
      <h1>Actividad de {client.name}</h1>
      <p className="sub">
        {evs === null ? "Cargando…" : lastSeen ? <>Última conexión: <b>{timeAgo(lastSeen)}</b> ({new Date(lastSeen).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}). </> : "Todavía no ha entrado en su espacio. "}
        Últimos 90 días. Solo lo veis vosotros.
      </p>
      {err && <p className="err">{err}</p>}
      {evs && !evs.length && !err && <p className="muted">Sin actividad todavía.</p>}
      {evs && evs.length > 0 && (
        <div className="act-list">
          {evs.map((e, i) => (
            <div key={i}>
              {(i === 0 || dayKey(evs[i - 1].at) !== dayKey(e.at)) && <h3 className="act-day">{dayLabel(e.at)}</h3>}
              <div className={"act-ev " + e.kind}>
                <span className="act-ic" aria-hidden>{ICON[e.kind]}</span>
                <span className="act-t">
                  {e.text}
                  <small>{e.who}</small>
                </span>
                <span className="act-h">{e.kind === "visit" && e.end && hm(e.end) !== hm(e.at) ? `${hm(e.at)} – ${hm(e.end)}` : hm(e.at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
