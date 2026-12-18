"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { FORMATS, cap, type Client, type Status } from "@/lib/constants";
import { buildDrafts, formatFor, isVideo, type Draft } from "@/lib/importMonth";
import { Modal } from "./ui";

type Row = Draft & { thumb?: string; thumbVideo?: boolean };

export default function ImportMonth({ supabase, client, month, userId, onClose, onDone }: {
  supabase: SB; client: Client; month: Date; userId: string; onClose: () => void; onDone: (n: number) => void;
}) {
  const y = month.getFullYear(), m = month.getMonth() + 1;
  const monthName = month.toLocaleDateString("es-ES", { month: "long" });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [folderName, setFolderName] = useState("");
  const [status, setStatus] = useState<Status>("borrador");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<{ ok: number; fail: string[] } | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function pick(list: FileList | null) {
    if (!list || !list.length) return;
    setErr(""); setDone(null);
    urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = [];
    const files = [...list].map((file) => ({ file, rel: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name }));
    setFolderName(files[0].rel.split("/")[0] || "");
    const drafts = buildDrafts(files, y, m);
    const out: Row[] = [];
    for (const d of drafts) {
      const copy = (await Promise.all(d.txt.map((t) => t.text().catch(() => "")))).map((t) => t.trim()).filter(Boolean).join("\n\n");
      const first = d.media[0];
      let thumb: string | undefined;
      if (first) { thumb = URL.createObjectURL(first); urls.current.push(thumb); }
      out.push({ ...d, copy, thumb, thumbVideo: first ? isVideo(first) : false });
    }
    setRows(out);
    if (!out.length) setErr("No he encontrado imágenes ni vídeos en esa carpeta.");
  }

  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const chosen = useMemo(() => (rows ?? []).filter((r) => r.include && r.date && r.media.length), [rows]);

  async function run() {
    if (!chosen.length) return;
    setErr("");
    const fail: string[] = [];
    let ok = 0;
    for (let i = 0; i < chosen.length; i++) {
      const r = chosen[i];
      setBusy(`Subiendo ${i + 1} de ${chosen.length}: ${r.title}…`);
      const { data, error } = await supabase.from("posts").insert({
        client_id: client.id, title: r.title.trim() || "Publicación sin título", publish_date: r.date, publish_time: null,
        networks: client.networks, format: r.format, copy: r.copy, client_request: "", status, created_by: userId,
      }).select("id").single();
      if (error || !data) { fail.push(`${r.title} (${r.date}): ${error?.message ?? "no se pudo crear"}`); continue; }
      let upFail = false;
      for (let j = 0; j < r.media.length; j++) {
        const f = r.media[j];
        const ext = (f.name.split(".").pop() || "bin").toLowerCase();
        const path = `${client.id}/${data.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("post-media").upload(path, f, { contentType: f.type || undefined, upsert: false });
        if (up.error) { upFail = true; fail.push(`${r.title}: no se pudo subir ${f.name} (${up.error.message})`); continue; }
        await supabase.from("post_assets").insert({ client_id: client.id, post_id: data.id, path, mime: f.type || null, position: j });
      }
      if (!upFail) ok++;
    }
    setBusy("");
    setDone({ ok, fail });
    if (ok) onDone(ok);
  }

  const outOfMonth = (d: string) => !!d && !d.startsWith(`${y}-${String(m).padStart(2, "0")}`);
  const fmtDay = (d: string) => cap(new Date(d + "T00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }));

  return (
    <Modal title={`Importar ${monthName} · ${client.name}`} onClose={busy ? () => {} : onClose}>
      <div className="imp f">
        {!rows && (
          <>
            <p className="sub" style={{ marginTop: 0 }}>
              Elige la carpeta del mes. Cada publicación se coloca en su fecha con sus imágenes o su vídeo, igual que si la subieras una a una.
            </p>
            <div className="imp-how">
              <strong>Cómo leo la carpeta</strong>
              <ul>
                <li><b>Una subcarpeta por publicación</b> con el día en el nombre: <code>05 Promo rebajas</code>, <code>2027-01-12 Reel</code>, <code>19 de enero</code>…</li>
                <li>O <b>archivos sueltos</b> que empiezan por el día: <code>05.jpg</code>, <code>12_1.jpg</code>, <code>12_2.jpg</code>… (los del mismo día van juntos).</li>
                <li>1 imagen = <b>Imagen</b> · varias = <b>Carrusel</b> (en orden de nombre) · un vídeo = <b>Reel</b>.</li>
                <li>Si dentro hay un <code>.txt</code>, lo uso como texto de la publicación.</li>
              </ul>
            </div>
            <label className="btn pri imp-pick" htmlFor="impDir">Elegir carpeta</label>
            <input id="impDir" type="file" multiple hidden {...{ webkitdirectory: "", directory: "" }} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
          </>
        )}

        {rows && !done && (
          <>
            <div className="imp-top">
              <span>Carpeta <b>{folderName}</b> · {rows.length} {rows.length === 1 ? "publicación encontrada" : "publicaciones encontradas"}</span>
              <label className="btn sm" htmlFor="impDir2">Cambiar carpeta</label>
              <input id="impDir2" type="file" multiple hidden {...{ webkitdirectory: "", directory: "" }} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
            </div>
            <div className="imp-list">
              {rows.map((r) => (
                <div key={r.key} className={"imp-row" + (r.include ? "" : " off")}>
                  <input type="checkbox" checked={r.include} disabled={!r.media.length} onChange={(e) => set(r.key, { include: e.target.checked })} aria-label={"Importar " + r.title} />
                  <div className="imp-th">
                    {r.thumb ? (r.thumbVideo ? <video src={r.thumb} muted playsInline preload="metadata" /> : <img src={r.thumb} alt="" />) : <span>Sin imagen</span>}
                    {r.media.length > 1 && <em>{r.media.length}</em>}
                  </div>
                  <div className="imp-b">
                    <input type="text" value={r.title} onChange={(e) => set(r.key, { title: e.target.value })} aria-label="Título" />
                    <div className="imp-meta">
                      <input type="date" value={r.date} onChange={(e) => set(r.key, { date: e.target.value, include: !!e.target.value && r.media.length > 0 })} aria-label="Fecha" />
                      <select value={r.format} onChange={(e) => set(r.key, { format: e.target.value })} aria-label="Formato">
                        {[...new Set([...FORMATS, formatFor(r.media)])].map((f) => <option key={f}>{f}</option>)}
                      </select>
                    </div>
                    <small className="muted">
                      {r.date ? fmtDay(r.date) : "Sin fecha: ponla para importarla"}
                      {outOfMonth(r.date) && <b className="imp-warn"> · fuera de {monthName}</b>}
                      {" · "}{r.media.length ? `${r.media.length} ${r.media.length === 1 ? "archivo" : "archivos"}` : "sin imágenes ni vídeo"}
                      {r.copy ? " · con texto" : ""}
                    </small>
                  </div>
                </div>
              ))}
            </div>
            <div className="imp-foot">
              <div>
                <label htmlFor="impSt">Cómo se crean</label>
                <select id="impSt" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  <option value="borrador">Borrador (el cliente aún no las ve)</option>
                  <option value="revision">Enviar a revisión del cliente</option>
                </select>
              </div>
              <button className="btn pri" onClick={run} disabled={!!busy || !chosen.length}>
                {busy || `Importar ${chosen.length} ${chosen.length === 1 ? "publicación" : "publicaciones"}`}
              </button>
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: "8px 0 0" }}>Redes: las de la ficha del cliente. Después puedes abrir cada publicación y cambiar lo que quieras.</p>
          </>
        )}

        {done && (
          <div className="imp-done">
            <h3>{done.ok ? `Listo: ${done.ok} ${done.ok === 1 ? "publicación importada" : "publicaciones importadas"}` : "No se ha importado nada"}</h3>
            {done.fail.length > 0 && (
              <>
                <p className="err">Ha habido problemas con:</p>
                <ul className="err">{done.fail.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </>
            )}
            <button className="btn pri" onClick={onClose}>Ver el calendario</button>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>
    </Modal>
  );
}
