"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { FORMATS, NETWORKS, STATUSES, fmtDateTime, netOf, statusOf, type Asset, type Client, type Post, type PostComment, type Status } from "@/lib/constants";
import { MediaViewer, Modal } from "./ui";

type Item = { kind: "old"; asset: Asset } | { kind: "new"; file: File; url: string };

export default function PostEditor({ supabase, post, date, clients, defaultClient, userId, onClose, onSaved }: {
  supabase: SB; post: Post | null; date: string; clients: Client[]; defaultClient?: string; userId: string;
  onClose: () => void; onSaved: (date?: string) => void;
}) {
  const isNew = !post;
  const [cid, setCid] = useState(post?.client_id ?? defaultClient ?? clients[0]?.id ?? "");
  const client = clients.find((c) => c.id === cid);
  const [title, setTitle] = useState(post?.title ?? "");
  const [pdate, setPdate] = useState(post?.publish_date ?? date);
  const [ptime, setPtime] = useState(post?.publish_time?.slice(0, 5) ?? "10:00");
  const [nets, setNets] = useState<string[]>(post?.networks ?? (client?.networks.slice(0, 1) ?? []));
  const [format, setFormat] = useState(post?.format ?? "Imagen");
  const [status, setStatus] = useState<Status>(post?.status ?? "borrador");
  const [copy, setCopy] = useState(post?.copy ?? "");
  const [need, setNeed] = useState(post?.client_request ?? "");
  const [items, setItems] = useState<Item[]>((post?.post_assets ?? []).map((a) => ({ kind: "old", asset: a })));
  const [removed, setRemoved] = useState<Asset[]>([]);
  const [idx, setIdx] = useState(0);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sureDel, setSureDel] = useState(false);

  const avail = client && client.networks.length ? client.networks : NETWORKS.map((n) => n.k);

  useEffect(() => {
    if (!post) return;
    supabase.from("post_comments").select("*").eq("post_id", post.id).order("created_at").then(({ data }) => setComments((data ?? []) as PostComment[]));
  }, [supabase, post]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => i.kind === "new" && URL.revokeObjectURL(i.url)), []);

  const media = useMemo(() => items.map((i) => (i.kind === "old" ? { url: i.asset.url, mime: i.asset.mime } : { url: i.url, mime: i.file.type })), [items]);

  function addFiles(fs: FileList | null) {
    if (!fs) return;
    const add: Item[] = [...fs].map((f) => ({ kind: "new", file: f, url: URL.createObjectURL(f) }));
    setIdx(items.length + add.length - 1);
    setItems([...items, ...add]);
  }
  function removeCurrent() {
    const it = items[idx];
    if (!it) return;
    if (it.kind === "old") setRemoved((r) => [...r, it.asset]);
    setItems(items.filter((_, j) => j !== idx));
    setIdx(0);
  }

  async function save(sendToReview: boolean) {
    setErr("");
    if (!cid) return setErr("Elige un cliente.");
    if (!pdate) return setErr("Pon una fecha.");
    setBusy(true);
    const newStatus: Status = sendToReview ? "revision" : status;
    const row = {
      client_id: cid, title: title.trim() || "Publicación sin título", publish_date: pdate, publish_time: ptime || null,
      networks: nets, format, copy, client_request: need.trim(), status: newStatus,
    };
    let id = post?.id;
    if (isNew) {
      const { data, error } = await supabase.from("posts").insert({ ...row, created_by: userId }).select("id").single();
      if (error || !data) { setBusy(false); return setErr("No se ha podido guardar: " + (error?.message ?? "")); }
      id = data.id;
    } else {
      const { error } = await supabase.from("posts").update(row).eq("id", id!);
      if (error) { setBusy(false); return setErr("No se ha podido guardar: " + error.message); }
    }
    // Archivos quitados
    if (removed.length) {
      await supabase.storage.from("post-media").remove(removed.map((a) => a.path));
      await supabase.from("post_assets").delete().in("id", removed.map((a) => a.id));
      if (post?.status === "aprobada" && newStatus === "aprobada") await supabase.from("posts").update({ status: "revision" }).eq("id", id!);
    }
    // Archivos nuevos y orden
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      if (it.kind === "new") {
        const ext = (it.file.name.split(".").pop() || "bin").toLowerCase();
        const path = `${cid}/${id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("post-media").upload(path, it.file, { contentType: it.file.type, upsert: false });
        if (up.error) { setBusy(false); return setErr(`No se ha podido subir ${it.file.name}: ${up.error.message}`); }
        await supabase.from("post_assets").insert({ client_id: cid, post_id: id, path, mime: it.file.type, position: j });
      } else if (it.asset.position !== j) {
        await supabase.from("post_assets").update({ position: j }).eq("id", it.asset.id);
      }
    }
    setBusy(false);
    onSaved(pdate);
  }

  async function del() {
    if (!post) return;
    if (!sureDel) return setSureDel(true);
    setBusy(true);
    const paths = (post.post_assets ?? []).map((a) => a.path);
    if (paths.length) await supabase.storage.from("post-media").remove(paths);
    const { error } = await supabase.from("posts").delete().eq("id", post.id);
    setBusy(false);
    if (error) return setErr("No se ha podido eliminar: " + error.message);
    onSaved();
  }

  async function sendReply() {
    if (!post || !reply.trim()) return;
    const { data, error } = await supabase.from("post_comments")
      .insert({ client_id: post.client_id, post_id: post.id, author_id: userId, from_kairea: true, kind: "comment", body: reply.trim() })
      .select("*").single();
    if (error) return setErr("No se ha podido enviar la respuesta.");
    setComments((c) => [...c, data as PostComment]);
    setReply("");
  }

  return (
    <Modal title={isNew ? "Nueva publicación" : "Editar publicación"} onClose={onClose}>
      <div className="db f">
        <div>
          <MediaViewer items={media} index={idx} onIndex={setIdx} fallback={format} />
          <label htmlFor="fFile">Imágenes o vídeo</label>
          <div className="drop">
            <input type="file" id="fFile" accept="image/jpeg,image/png,image/webp,video/mp4" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <br />JPG, PNG, WEBP o MP4. Varias imágenes para un carrusel.
          </div>
          {items.length > 0 && <button className="btn del" style={{ marginTop: 8 }} onClick={removeCurrent}>Quitar el archivo seleccionado</button>}
        </div>
        <div>
          <label htmlFor="fCli">Cliente</label>
          <select id="fCli" value={cid} onChange={(e) => { const c2 = clients.find((x) => x.id === e.target.value); setCid(e.target.value); setNets((n) => n.filter((k) => !c2 || !c2.networks.length || c2.networks.includes(k))); }} disabled={!isNew}>
            {clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <label htmlFor="fTitle">Título interno</label>
          <input type="text" id="fTitle" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej.: Consejo de la semana" />
          <div className="row">
            <div><label htmlFor="fDate">Fecha</label><input type="date" id="fDate" value={pdate} onChange={(e) => setPdate(e.target.value)} /></div>
            <div><label htmlFor="fTime">Hora</label><input type="time" id="fTime" value={ptime} onChange={(e) => setPtime(e.target.value)} /></div>
          </div>
          <span className="lb">Redes donde se publica</span>
          <div className="nets">
            {avail.map((k) => (
              <label key={k}><input type="checkbox" checked={nets.includes(k)} onChange={(e) => setNets(e.target.checked ? [...nets, k] : nets.filter((x) => x !== k))} />{netOf(k).n}</label>
            ))}
          </div>
          <div className="row">
            <div><label htmlFor="fFmt">Formato</label><select id="fFmt" value={format} onChange={(e) => setFormat(e.target.value)}>{FORMATS.map((f) => <option key={f}>{f}</option>)}</select></div>
            <div><label htmlFor="fSt">Estado</label><select id="fSt" value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUSES.map((s) => <option key={s.k} value={s.k}>{s.n}</option>)}</select></div>
          </div>
          <label htmlFor="fCopy">Texto / copy con hashtags</label>
          <textarea id="fCopy" value={copy} onChange={(e) => setCopy(e.target.value)} />
          <label htmlFor="fNeed">Lo que necesito del cliente (opcional)</label>
          <textarea id="fNeed" style={{ minHeight: 80 }} value={need} onChange={(e) => setNeed(e.target.value)} placeholder="Ej.: necesito 3 fotos del local con luz natural y el precio de la oferta. El cliente lo verá destacado en esta publicación y puede enviártelo desde «Mis archivos»." />
          {post?.status === "aprobada" && <p className="muted" style={{ fontSize: 12.5 }}>Esta publicación está aprobada. Si cambias el contenido volverá a «Pendiente de revisión» automáticamente.</p>}

          {!isNew && (
            <>
              <label htmlFor="cTxt">Comentarios e historial</label>
              <div className="coms">
                {comments.length ? comments.map((c) => <CommentLine key={c.id} c={c} />) : <span className="muted" style={{ fontSize: 13 }}>Sin comentarios todavía.</span>}
              </div>
              <textarea id="cTxt" style={{ minHeight: 70 }} placeholder="Responder al cliente…" value={reply} onChange={(e) => setReply(e.target.value)} />
            </>
          )}
          {err && <p className="err">{err}</p>}
          <div className="acts">
            {!isNew && <button className="btn del" onClick={del} disabled={busy}>{sureDel ? "¿Seguro? Pulsa otra vez" : "Eliminar"}</button>}
            {!isNew && <button className="btn" onClick={sendReply} disabled={busy || !reply.trim()}>Responder</button>}
            <button className="btn" onClick={() => save(true)} disabled={busy}>Guardar y enviar a revisión</button>
            <button className="btn pri" onClick={() => save(false)} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function CommentLine({ c, clientView }: { c: PostComment; clientView?: boolean }) {
  const when = fmtDateTime(c.created_at);
  const who = c.from_kairea ? "Kairea" : clientView ? "Tú" : "Cliente";
  if (c.kind === "status") {
    return <div className="com sys">{when} · Estado: {statusOf(c.old_status ?? "").n} → {statusOf(c.new_status ?? "").n}</div>;
  }
  const label = c.kind === "approve" ? " · ✓ Aprobada" : c.kind === "changes" ? " · Pidió cambios" : "";
  return (
    <div className={"com" + (c.from_kairea ? " k" : "")}>
      <small>{who}{label} · {when}</small>
      {c.body}
    </div>
  );
}
