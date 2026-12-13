"use client";
import { useCallback, useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { cap, fmtDateTime, fmtSize, safeName, type Client } from "@/lib/constants";

type Report = { id: string; client_id: string; period: string; title: string; path: string; name: string; mime: string | null; size: number | null; created_at: string };

const monthLabel = (period: string) => cap(new Date(period + "T00:00").toLocaleDateString("es-ES", { month: "long", year: "numeric" }));

export default function ReportsTab({ supabase, mode, cur, clients, userId }: { supabase: SB; mode: "kairea" | "client"; cur: string; clients: Client[]; userId: string }) {
  const isC = mode === "client";
  const all = cur === "all";
  const client = clients.find((c) => c.id === cur);
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [reports, setReports] = useState<Report[]>([]);
  const [period, setPeriod] = useState(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sure, setSure] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    let q = supabase.from("client_reports").select("*").order("period", { ascending: false }).order("created_at", { ascending: false });
    if (!all) q = q.eq("client_id", cur);
    const { data, error } = await q;
    if (error) setErr("No se han podido cargar los informes.");
    setReports((data ?? []) as Report[]);
  }, [supabase, cur, all]);
  useEffect(() => { load(); }, [load]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!client) return setErr("Elige primero un cliente en el desplegable.");
    if (!file) return setErr("Elige el archivo del informe.");
    setBusy("Subiendo…");
    const p = `${period}-01`;
    const path = `${client.id}/${period}/${crypto.randomUUID()}-${safeName(file.name)}`;
    const up = await supabase.storage.from("client-reports").upload(path, file, { contentType: file.type || "application/octet-stream" });
    if (up.error) { setBusy(""); return setErr("No se ha podido subir: " + up.error.message); }
    const { error } = await supabase.from("client_reports").insert({
      client_id: client.id, period: p, title: title.trim() || `Informe de rendimiento · ${monthLabel(p)}`,
      path, name: file.name, mime: file.type || null, size: file.size, uploaded_by: userId,
    });
    setBusy("");
    if (error) return setErr("No se ha podido registrar: " + error.message);
    setTitle(""); setFile(null);
    const fi = document.getElementById("rFile") as HTMLInputElement | null;
    if (fi) fi.value = "";
    load();
  }

  async function download(r: Report) {
    const { data, error } = await supabase.storage.from("client-reports").createSignedUrl(r.path, 120, { download: r.name });
    if (error || !data) return setErr("No se ha podido descargar " + r.name);
    window.location.href = data.signedUrl;
  }

  async function remove(r: Report) {
    if (!sure[r.id]) return setSure((s) => ({ ...s, [r.id]: true }));
    await supabase.storage.from("client-reports").remove([r.path]);
    await supabase.from("client_reports").delete().eq("id", r.id);
    load();
  }

  const groups = reports.reduce<Record<string, Report[]>>((acc, r) => { (acc[r.period] ||= []).push(r); return acc; }, {});
  const cname = (id: string) => clients.find((c) => c.id === id)?.name ?? "";

  return (
    <section className="files f">
      <h1>{isC ? "Informes" : client ? "Informes de " + client.name : "Informes de todos los clientes"}</h1>
      <p className="sub">{isC ? "Aquí tienes los informes mensuales de rendimiento de tus redes. Puedes descargarlos cuando quieras." : "Sube cada mes el informe de rendimiento de las redes. El cliente lo verá y podrá descargarlo desde su espacio."}</p>

      {!isC && (
        all ? (
          <p className="muted" style={{ marginTop: -6 }}>Para subir un informe, elige un cliente en el desplegable de arriba.</p>
        ) : (
          <form className="up" onSubmit={upload} style={{ alignItems: "end" }}>
            <div>
              <div className="row">
                <div>
                  <label htmlFor="rMonth">Mes del informe</label>
                  <input id="rMonth" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} style={{ width: "100%", background: "var(--bg)", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", fontSize: 16 }} />
                </div>
                <div>
                  <label htmlFor="rTitle">Título (opcional)</label>
                  <input id="rTitle" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Informe de rendimiento · ${monthLabel(period + "-01")}`} />
                </div>
              </div>
              <label htmlFor="rFile">Archivo (PDF, imagen, Excel…)</label>
              <div className="drop"><input id="rFile" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            </div>
            <div>
              <button className="btn pri" style={{ width: "100%", minHeight: 48 }} disabled={!!busy}>{busy || "Subir informe"}</button>
            </div>
          </form>
        )
      )}
      {err && <p className="err">{err}</p>}

      {Object.keys(groups).length ? Object.entries(groups).map(([per, rs]) => (
        <div key={per} style={{ marginBottom: 22 }}>
          <h3 style={{ margin: "0 0 10px", fontSize: 16 }}>{monthLabel(per)}</h3>
          <div className="flist">
            {rs.map((r) => (
              <div key={r.id} className="fc">
                <div className="fprev">{(r.name.split(".").pop() || "").toUpperCase()}</div>
                <div className="fb">
                  {all && <span className="ccn">{cname(r.client_id)}</span>}
                  <span className="fn">{r.title}</span>
                  <small>{r.name} · {fmtSize(r.size)} · subido {fmtDateTime(r.created_at)}</small>
                </div>
                <div className="fa">
                  <button className="btn pri" onClick={() => download(r)}>Descargar</button>
                  {!isC && <button className="btn del" onClick={() => remove(r)}>{sure[r.id] ? "¿Seguro?" : "Borrar"}</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )) : <p className="muted">{isC ? "Todavía no hay informes." : "Aún no has subido informes."}</p>}
    </section>
  );
}
