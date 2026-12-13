"use client";
import { useCallback, useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { FILE_CATS, detectCategory, fmtDateTime, fmtSize, safeName, type Client, type ClientFile, type Message } from "@/lib/constants";

export default function FilesTab({ supabase, mode, cur, clients, userId, onSeen, readOnly }: { supabase: SB; mode: "kairea" | "client"; cur: string; clients: Client[]; userId: string; onSeen: () => void; readOnly?: boolean }) {
  const isC = mode === "client";
  const all = cur === "all";
  const client = clients.find((c) => c.id === cur);
  const [files, setFiles] = useState<(ClientFile & { thumb?: string })[]>([]);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [cat, setCat] = useState("");
  const [forced, setForced] = useState("");
  const [note, setNote] = useState("");
  const [txt, setTxt] = useState("");
  const [hot, setHot] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    let fq = supabase.from("client_files").select("*").order("created_at", { ascending: false });
    let mq = supabase.from("client_messages").select("*").order("created_at", { ascending: false });
    if (!all) { fq = fq.eq("client_id", cur); mq = mq.eq("client_id", cur); }
    const [{ data: f }, { data: m }] = await Promise.all([fq, mq]);
    const list = (f ?? []) as (ClientFile & { thumb?: string })[];
    const imgs = list.filter((x) => (x.mime || "").startsWith("image/"));
    if (imgs.length) {
      const { data: s } = await supabase.storage.from("client-files").createSignedUrls(imgs.map((x) => x.path), 3600);
      const map = new Map((s ?? []).map((x) => [x.path, x.signedUrl]));
      list.forEach((x) => { x.thumb = map.get(x.path) ?? undefined; });
    }
    setFiles(list);
    setMsgs((m ?? []) as Message[]);
    // Kairea: al verlos, se marcan como vistos
    if (!isC) {
      const fIds = list.filter((x) => !x.seen_by_kairea).map((x) => x.id);
      const mIds = ((m ?? []) as Message[]).filter((x) => !x.seen_by_kairea && !x.from_kairea).map((x) => x.id);
      if (fIds.length) await supabase.from("client_files").update({ seen_by_kairea: true }).in("id", fIds);
      if (mIds.length) await supabase.from("client_messages").update({ seen_by_kairea: true }).in("id", mIds);
      if (fIds.length || mIds.length) onSeen();
    }
  }, [supabase, cur, all, isC, onSeen]);

  useEffect(() => { load(); }, [load]);

  async function upload(list: FileList | null) {
    if (!list || !client) return;
    setErr("");
    for (const f of [...list]) {
      setBusy(`Subiendo ${f.name}…`);
      const path = `${client.id}/${crypto.randomUUID()}-${safeName(f.name)}`;
      const up = await supabase.storage.from("client-files").upload(path, f, { contentType: f.type || "application/octet-stream" });
      if (up.error) { setErr(`No se ha podido subir ${f.name}: ${up.error.message}`); continue; }
      const { error } = await supabase.from("client_files").insert({
        client_id: client.id, path, name: f.name, mime: f.type || null, size: f.size, category: forced || detectCategory(f.name, f.type || ""),
        note: note.trim() || null, uploaded_by: userId, seen_by_kairea: false,
      });
      if (error) setErr(`No se ha podido registrar ${f.name}: ${error.message}`);
    }
    setBusy(""); setNote(""); load();
  }

  async function download(f: ClientFile) {
    const { data, error } = await supabase.storage.from("client-files").createSignedUrl(f.path, 120, { download: f.name });
    if (error || !data) return setErr("No se ha podido descargar " + f.name);
    window.location.href = data.signedUrl;
  }

  async function remove(f: ClientFile) {
    if (!confirmRemove[f.id]) { setConfirmRemove((c) => ({ ...c, [f.id]: true })); return; }
    await supabase.storage.from("client-files").remove([f.path]);
    await supabase.from("client_files").delete().eq("id", f.id);
    load();
  }
  const [confirmRemove, setConfirmRemove] = useState<Record<string, boolean>>({});

  async function sendMsg() {
    if (!txt.trim() || !client) return;
    const { error } = await supabase.from("client_messages").insert({ client_id: client.id, author_id: userId, from_kairea: !isC, body: txt.trim(), seen_by_kairea: !isC });
    if (error) return setErr("No se ha podido guardar el comentario.");
    setTxt(""); load();
  }

  const shown = files.filter((f) => !cat || f.category === cat);
  const ext = (n: string) => (n.split(".").pop() || "").toUpperCase();
  const cname = (id: string) => clients.find((c) => c.id === id)?.name ?? "";

  return (
    <section className="files f">
      <h1>{isC ? "Mis archivos" : client ? "Archivos de " + client.name : "Archivos de todos los clientes"}</h1>
      <p className="sub">{isC ? "Súbenos aquí todo lo que necesitemos: logos, tipografías, fotos, PDFs, textos… Kairea lo recibe al momento." : "Lo que te han enviado tus clientes. Los nuevos aparecen marcados en naranja."}</p>

      {isC && client && !readOnly && (
        <div className="up">
          <div className={"dz" + (hot ? " hot" : "")}
            onDragEnter={(e) => { e.preventDefault(); setHot(true); }} onDragOver={(e) => { e.preventDefault(); setHot(true); }}
            onDragLeave={() => setHot(false)} onDrop={(e) => { e.preventDefault(); setHot(false); upload(e.dataTransfer.files); }}>
            <strong>Arrastra aquí tus archivos</strong>
            <span>Logos, tipografías, PDFs, fotos, vídeos, documentos… lo que necesites.</span>
            <label className="pickf" htmlFor="cFile">Elegir archivos</label>
            <input type="file" id="cFile" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
            {busy && <span>{busy}</span>}
          </div>
          <div>
            <label htmlFor="cCat">Tipo (se detecta solo, puedes cambiarlo)</label>
            <select id="cCat" value={forced} onChange={(e) => setForced(e.target.value)}>
              <option value="">Detectar automáticamente</option>
              {FILE_CATS.map((c) => <option key={c}>{c}</option>)}
            </select>
            <label htmlFor="cNote">Nota para Kairea (opcional)</label>
            <textarea id="cNote" style={{ minHeight: 90 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: logo nuevo en vector, usar a partir de febrero" />
          </div>
        </div>
      )}
      {err && <p className="err">{err}</p>}

      <div className="msgs">
        <h2>Comentarios</h2>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          {isC ? "Escríbenos lo que necesites. Cada comentario se guarda con su fecha y hora." : all ? "Comentarios de todos los clientes. Elige un cliente para contestar." : "Lo que te escribe el cliente, con fecha y hora. Puedes contestar desde aquí."}
        </p>
        {!all && !readOnly && (
          <div className="mform">
            <textarea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={isC ? "Escribe tu comentario…" : "Contestar al cliente…"} aria-label="Comentario" />
            <button className="btn pri" onClick={sendMsg} disabled={!txt.trim()}>{isC ? "Guardar comentario" : "Enviar respuesta"}</button>
          </div>
        )}
        <div className="mlist">
          {msgs.length ? msgs.map((m) => (
            <div key={m.id} className={"msg" + (m.from_kairea ? " k" : "") + (!isC && !m.from_kairea && !m.seen_by_kairea ? " new" : "")}>
              <small><b>{m.from_kairea ? "Kairea" : isC ? "Tú" : cname(m.client_id) || "Cliente"}</b><span>{fmtDateTime(m.created_at)}</span></small>
              <div>{m.body}</div>
            </div>
          )) : <p className="muted" style={{ fontSize: 13, margin: 0 }}>Todavía no hay comentarios.</p>}
        </div>
      </div>

      <div className="fcats">
        {["", ...FILE_CATS].map((k) => {
          const n = k ? files.filter((f) => f.category === k).length : files.length;
          if (k && !n) return null;
          return <button key={k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>{k || "Todo"} · {n}</button>;
        })}
      </div>
      <div className="flist">
        {shown.length ? shown.map((f) => (
          <div key={f.id} className={"fc" + (!isC && !f.seen_by_kairea ? " new" : "")}>
            <div className="fprev" style={f.thumb ? { backgroundImage: `url("${f.thumb}")` } : undefined}>{f.thumb ? "" : ext(f.name) || "ARCHIVO"}</div>
            <div className="fb">
              {all && <span className="ccn">{cname(f.client_id)}</span>}
              <span className="fn">{f.name}</span>
              <small>{f.category} · {fmtSize(f.size)} · {fmtDateTime(f.created_at)}</small>
              {f.note && <span className="fnote">{f.note}</span>}
            </div>
            <div className="fa">
              {readOnly ? null : isC
                ? (f.uploaded_by === userId && <button className="btn del" onClick={() => remove(f)}>{confirmRemove[f.id] ? "¿Seguro?" : "Quitar"}</button>)
                : <><button className="btn pri" onClick={() => download(f)}>Descargar</button><button className="btn del" onClick={() => remove(f)}>{confirmRemove[f.id] ? "¿Seguro?" : "Borrar"}</button></>}
            </div>
          </div>
        )) : <p className="muted">{isC ? "Todavía no has subido ningún archivo." : "Aún no hay archivos."}</p>}
      </div>
    </section>
  );
}
