"use client";
import { useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { cap, type Post, type PostComment } from "@/lib/constants";
import { MediaViewer, Modal, NetBadge, StatusTag } from "./ui";
import { CommentLine } from "./PostEditor";

export default function PostReview({ supabase, post, userId, onClose, onChanged, readOnly }: { supabase: SB; post: Post; userId: string; onClose: () => void; onChanged: () => void; readOnly?: boolean }) {
  const [p, setP] = useState(post);
  const [idx, setIdx] = useState(0);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [txt, setTxt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = async () => {
    const [{ data: c }, { data: fresh }] = await Promise.all([
      supabase.from("post_comments").select("*").eq("post_id", post.id).order("created_at"),
      supabase.from("posts").select("status").eq("id", post.id).single(),
    ]);
    setComments((c ?? []) as PostComment[]);
    if (fresh) setP((x) => ({ ...x, status: fresh.status }));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [post.id]);

  const media = (p.post_assets ?? []).map((a) => ({ url: a.url, mime: a.mime }));
  const fecha = cap(new Date(p.publish_date + "T00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }));
  const canApprove = p.status === "revision" || p.status === "cambios";
  const canChange = p.status === "revision" || p.status === "aprobada";

  async function comment() {
    if (!txt.trim()) return;
    setBusy(true); setErr("");
    const { error } = await supabase.from("post_comments").insert({ client_id: p.client_id, post_id: p.id, author_id: userId, from_kairea: false, kind: "comment", body: txt.trim() });
    setBusy(false);
    if (error) return setErr("No se ha podido guardar el comentario.");
    setTxt(""); load();
  }
  async function review(action: "approve" | "changes") {
    if (action === "changes" && !txt.trim()) { setErr("Cuéntanos qué cambiarías en el cuadro de comentario."); return; }
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("review_post", { p_post: p.id, p_action: action, p_body: txt.trim() || null });
    setBusy(false);
    if (error) return setErr(error.message);
    setTxt(""); await load(); onChanged();
  }

  return (
    <Modal title={p.title} onClose={onClose}>
      <div className="db f">
        <div>
          <MediaViewer items={media} index={idx} onIndex={setIdx} protect fallback={p.format} />
          <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>Vista de revisión: este contenido no se puede descargar.</p>
        </div>
        <div>
          <StatusTag status={p.status} />
          <div className="meta">
            <span>{fecha}{p.publish_time ? " · " + p.publish_time.slice(0, 5) : ""}</span>
            <span>{p.format}</span>
            {p.networks.map((k) => <NetBadge key={k} k={k} />)}
          </div>
          {p.client_request && p.client_request.trim() && (
            <div className="needBox">
              <b>Kairea necesita de ti</b>
              <div>{p.client_request}</div>
              <small>Puedes enviárnoslo desde la pestaña «Mis archivos» o contestar aquí en los comentarios.</small>
            </div>
          )}
          <span className="lb">Texto de la publicación</span>
          <div className="copy">{p.copy || <span className="muted">Sin texto</span>}</div>
          <label htmlFor="cTxt">Comentarios</label>
          <div className="coms">
            {comments.length ? comments.filter((c) => c.kind !== "status").map((c) => <CommentLine key={c.id} c={c} clientView />) : <span className="muted" style={{ fontSize: 13 }}>Sin comentarios todavía.</span>}
          </div>
          {readOnly ? (
            <p className="muted" style={{ fontSize: 13 }}>Vista previa: el cliente aquí puede comentar{(canApprove || canChange) ? ", pedir cambios o aprobar" : ""}.</p>
          ) : (<>
          <textarea id="cTxt" style={{ minHeight: 70 }} placeholder="Escribe un comentario…" value={txt} onChange={(e) => setTxt(e.target.value)} />
          {err && <p className="err">{err}</p>}
          <div className="acts">
            <button className="btn" onClick={comment} disabled={busy || !txt.trim()}>Comentar</button>
            {canChange && <button className="btn" onClick={() => review("changes")} disabled={busy}>Pedir cambios</button>}
            {canApprove && <button className="btn ok" onClick={() => review("approve")} disabled={busy}>Aprobar</button>}
          </div>
          </>)}
          {p.status === "aprobada" && <p className="muted" style={{ fontSize: 13 }}>Ya has aprobado esta publicación.</p>}
        </div>
      </div>
    </Modal>
  );
}
