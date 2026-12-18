"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { FILE_CATS, detectCategory, fmtDateTime, fmtSize, safeName, type Client, type ClientFile, type Folder, type Message } from "@/lib/constants";

type FileRow = ClientFile & { thumb?: string };
type Sort = "new" | "old" | "name" | "type";
const NONE = "__none";

export default function FilesTab({ supabase, mode, cur, clients, userId, onSeen, readOnly }: { supabase: SB; mode: "kairea" | "client"; cur: string; clients: Client[]; userId: string; onSeen: () => void; readOnly?: boolean }) {
  const isC = mode === "client";
  const all = cur === "all";
  const client = clients.find((c) => c.id === cur);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [cat, setCat] = useState("");
  const [folder, setFolder] = useState(""); // "" = todas · NONE = sin carpeta · id
  const [sort, setSort] = useState<Sort>("new");
  const [forced, setForced] = useState("");
  const [upFolder, setUpFolder] = useState("");
  const [note, setNote] = useState("");
  const [txt, setTxt] = useState("");
  const [hot, setHot] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<Record<string, boolean>>({});
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [sureFolder, setSureFolder] = useState(false);

  const load = useCallback(async () => {
    let fq = supabase.from("client_files").select("*").order("created_at", { ascending: false });
    let mq = supabase.from("client_messages").select("*").order("created_at", { ascending: false });
    let dq = supabase.from("client_folders").select("*").order("name");
    if (!all) { fq = fq.eq("client_id", cur); mq = mq.eq("client_id", cur); dq = dq.eq("client_id", cur); }
    const [{ data: f }, { data: m }, { data: d }] = await Promise.all([fq, mq, dq]);
    const list = (f ?? []) as FileRow[];
    const imgs = list.filter((x) => (x.mime || "").startsWith("image/"));
    if (imgs.length) {
      const { data: s } = await supabase.storage.from("client-files").createSignedUrls(imgs.map((x) => x.path), 3600);
      const map = new Map((s ?? []).map((x) => [x.path, x.signedUrl]));
      list.forEach((x) => { x.thumb = map.get(x.path) ?? undefined; });
    }
    setFiles(list);
    setFolders((d ?? []) as Folder[]);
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
  useEffect(() => { setFolder(""); setUpFolder(""); setNewFolder(null); setRenaming(null); setSureFolder(false); }, [cur]);
  // Al entrar en una carpeta, lo que se sube va a esa carpeta
  useEffect(() => { setUpFolder(folder && folder !== NONE ? folder : ""); setSureFolder(false); setRenaming(null); }, [folder]);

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
        note: note.trim() || null, uploaded_by: userId, seen_by_kairea: !isC, from_kairea: !isC, folder_id: upFolder || null,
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

  async function move(f: ClientFile, to: string) {
    setErr("");
    const { error } = await supabase.rpc("move_client_file", { p_file: f.id, p_folder: to || null });
    if (error) return setErr("No se ha podido mover " + f.name + ": " + error.message);
    setFiles((xs) => xs.map((x) => (x.id === f.id ? { ...x, folder_id: to || null } : x)));
  }

  async function createFolder() {
    const name = (newFolder ?? "").trim();
    if (!name || !client) return;
    setErr("");
    const { data, error } = await supabase.from("client_folders").insert({ client_id: client.id, name, created_by: userId }).select("*").single();
    if (error || !data) return setErr("No se ha podido crear la carpeta: " + (error?.message ?? ""));
    setNewFolder(null);
    setFolders((d) => [...d, data as Folder].sort((a, b) => a.name.localeCompare(b.name, "es")));
    setFolder((data as Folder).id);
  }

  async function renameFolder(id: string) {
    const name = (renaming ?? "").trim();
    if (!name) return;
    const { error } = await supabase.from("client_folders").update({ name }).eq("id", id);
    if (error) return setErr("No se ha podido renombrar la carpeta: " + error.message);
    setRenaming(null);
    setFolders((d) => d.map((x) => (x.id === id ? { ...x, name } : x)).sort((a, b) => a.name.localeCompare(b.name, "es")));
  }

  async function deleteFolder(id: string) {
    if (!sureFolder) return setSureFolder(true);
    const { error } = await supabase.from("client_folders").delete().eq("id", id);
    if (error) return setErr("No se ha podido borrar la carpeta: " + error.message);
    setSureFolder(false);
    setFolder("");
    load();
  }

  async function sendMsg() {
    if (!txt.trim() || !client) return;
    const { error } = await supabase.from("client_messages").insert({ client_id: client.id, author_id: userId, from_kairea: !isC, body: txt.trim(), seen_by_kairea: !isC });
    if (error) return setErr("No se ha podido guardar el comentario.");
    setTxt(""); load();
  }

  const inFolder = files.filter((f) => !folder || (folder === NONE ? !f.folder_id : f.folder_id === folder));
  const shown = useMemo(() => {
    const xs = inFolder.filter((f) => !cat || f.category === cat);
    const ext = (n: string) => (n.split(".").pop() || "").toLowerCase();
    return [...xs].sort((a, b) =>
      sort === "old" ? a.created_at.localeCompare(b.created_at)
        : sort === "name" ? a.name.localeCompare(b.name, "es", { numeric: true })
        : sort === "type" ? (a.category || "").localeCompare(b.category || "", "es") || ext(a.name).localeCompare(ext(b.name)) || a.name.localeCompare(b.name, "es")
        : b.created_at.localeCompare(a.created_at));
  }, [inFolder, cat, sort]);
  const ext = (n: string) => (n.split(".").pop() || "").toUpperCase();
  const cname = (id: string) => clients.find((c) => c.id === id)?.name ?? "";
  const curFolder = folders.find((d) => d.id === folder);
  const canEditFolder = !!curFolder && (!isC || curFolder.created_by === userId);
  const canDelete = (f: ClientFile) => !isC || f.uploaded_by === userId;

  return (
    <section className="files f">
      <h1>{isC ? "Mis archivos" : client ? "Archivos de " + client.name : "Archivos de todos los clientes"}</h1>
      <p className="sub">
        {isC
          ? "Aquí compartimos archivos en los dos sentidos: súbenos lo que necesitemos (logos, tipografías, fotos, PDFs…) y descarga lo que te dejemos."
          : client ? "Lo que os envía el cliente y lo que le dejáis vosotros. Los dos podéis subir, descargar y ordenar en carpetas. Lo nuevo del cliente aparece en verde."
          : "Lo que os envían los clientes. Elige un cliente para subir archivos u ordenarlos en carpetas."}
      </p>

      {client && !readOnly && (
        <div className="up">
          <div className={"dz" + (hot ? " hot" : "")}
            onDragEnter={(e) => { e.preventDefault(); setHot(true); }} onDragOver={(e) => { e.preventDefault(); setHot(true); }}
            onDragLeave={() => setHot(false)} onDrop={(e) => { e.preventDefault(); setHot(false); upload(e.dataTransfer.files); }}>
            <strong>Arrastra aquí los archivos</strong>
            <span>{isC ? "Logos, tipografías, PDFs, fotos, vídeos, documentos… lo que necesites." : "Plan de social media, informes, piezas, plantillas… lo que quieras dejarle al cliente."}</span>
            <label className="pickf" htmlFor="cFile">Elegir archivos</label>
            <input type="file" id="cFile" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
            {busy && <span>{busy}</span>}
          </div>
          <div>
            <div className="row">
              <div>
                <label htmlFor="cFold">Subir a la carpeta</label>
                <select id="cFold" value={upFolder} onChange={(e) => setUpFolder(e.target.value)}>
                  <option value="">Sin carpeta</option>
                  {folders.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="cCat">Tipo</label>
                <select id="cCat" value={forced} onChange={(e) => setForced(e.target.value)}>
                  <option value="">Detectar solo</option>
                  {FILE_CATS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <label htmlFor="cNote">{isC ? "Nota para Kairea (opcional)" : "Nota para el cliente (opcional)"}</label>
            <textarea id="cNote" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder={isC ? "Ej.: logo nuevo en vector, usar a partir de febrero" : "Ej.: plan de social media de enero, revísalo cuando puedas"} />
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

      {client && (
        <div className="folders">
          <span className="lb">Carpetas</span>
          <div className="fold-list">
            <button className={folder === "" ? "on" : ""} onClick={() => setFolder("")}>Todas · {files.length}</button>
            <button className={folder === NONE ? "on" : ""} onClick={() => setFolder(NONE)}>Sin carpeta · {files.filter((f) => !f.folder_id).length}</button>
            {folders.map((d) => (
              <button key={d.id} className={folder === d.id ? "on" : ""} onClick={() => setFolder(d.id)}>
                <span className="ico" aria-hidden>▤</span>{d.name} · {files.filter((f) => f.folder_id === d.id).length}
              </button>
            ))}
            {readOnly ? null : newFolder === null ? (
              <button className="add" onClick={() => setNewFolder("")}>+ Nueva carpeta</button>
            ) : (
              <span className="fold-new">
                <input autoFocus value={newFolder} onChange={(e) => setNewFolder(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") createFolder(); if (e.key === "Escape") setNewFolder(null); }} placeholder="Nombre de la carpeta" aria-label="Nombre de la carpeta" />
                <button className="btn pri sm" onClick={createFolder} disabled={!newFolder.trim()}>Crear</button>
                <button className="btn sm" onClick={() => setNewFolder(null)}>Cancelar</button>
              </span>
            )}
          </div>
          {curFolder && canEditFolder && !readOnly && (
            <div className="fold-acts">
              {renaming === null ? (
                <>
                  <button className="btn sm" onClick={() => setRenaming(curFolder.name)}>Renombrar carpeta</button>
                  <button className="btn del sm" onClick={() => deleteFolder(curFolder.id)}>{sureFolder ? "¿Seguro? Los archivos pasan a «Sin carpeta»" : "Borrar carpeta"}</button>
                </>
              ) : (
                <span className="fold-new">
                  <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") renameFolder(curFolder.id); if (e.key === "Escape") setRenaming(null); }} aria-label="Nuevo nombre" />
                  <button className="btn pri sm" onClick={() => renameFolder(curFolder.id)} disabled={!renaming.trim()}>Guardar</button>
                  <button className="btn sm" onClick={() => setRenaming(null)}>Cancelar</button>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="ftools">
        <div className="fcats">
          {["", ...FILE_CATS].map((k) => {
            const n = k ? inFolder.filter((f) => f.category === k).length : inFolder.length;
            if (k && !n) return null;
            return <button key={k} className={cat === k ? "on" : ""} onClick={() => setCat(k)}>{k || "Todo"} · {n}</button>;
          })}
        </div>
        <label className="fsort">
          Ordenar
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar archivos">
            <option value="new">Más recientes</option>
            <option value="old">Más antiguos</option>
            <option value="name">Nombre (A-Z)</option>
            <option value="type">Tipo</option>
          </select>
        </label>
      </div>
      <div className="flist">
        {shown.length ? shown.map((f) => (
          <div key={f.id} className={"fc" + (!isC && !f.seen_by_kairea ? " new" : "")}>
            <div className="fprev" style={f.thumb ? { backgroundImage: `url("${f.thumb}")` } : undefined}>{f.thumb ? "" : ext(f.name) || "ARCHIVO"}</div>
            <div className="fb">
              {all && <span className="ccn">{cname(f.client_id)}</span>}
              <span className="fn">{f.name}</span>
              <small>{f.category} · {fmtSize(f.size)} · {fmtDateTime(f.created_at)}</small>
              <span className={"fwho" + (f.from_kairea ? " k" : "")}>{f.from_kairea ? "Subido por Kairea" : isC ? (f.uploaded_by === userId ? "Subido por ti" : "Subido por tu equipo") : "Subido por el cliente"}</span>
              {f.note && <span className="fnote">{f.note}</span>}
              {!all && !readOnly && (
                <select className="fmove" value={f.folder_id ?? ""} onChange={(e) => move(f, e.target.value)} aria-label={"Carpeta de " + f.name}>
                  <option value="">Sin carpeta</option>
                  {folders.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              )}
            </div>
            <div className="fa">
              {!readOnly && <button className="btn pri" onClick={() => download(f)}>Descargar</button>}
              {!readOnly && canDelete(f) && <button className="btn del" onClick={() => remove(f)}>{confirmRemove[f.id] ? "¿Seguro?" : isC ? "Quitar" : "Borrar"}</button>}
            </div>
          </div>
        )) : <p className="muted">{folder ? "No hay archivos en esta carpeta." : "Aún no hay archivos."}</p>}
      </div>
    </section>
  );
}
