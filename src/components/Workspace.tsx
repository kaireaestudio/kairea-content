"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { NETWORKS, cap, statusOf, timeAgo, ymd, type Client, type Post } from "@/lib/constants";
import { NetBadge } from "./ui";
import PostEditor from "./PostEditor";
import PostReview from "./PostReview";
import ClientForm from "./ClientForm";
import FilesTab from "./FilesTab";
import ReportsTab from "./ReportsTab";
import ServiceBar from "./ServiceBar";
import ImportMonth from "./ImportMonth";
import ActivityTab from "./ActivityTab";
import ChangePassword from "./ChangePassword";
import { downloadCalendarPdf } from "@/lib/calendarPdf";

type Mode = "kairea" | "client";

export default function Workspace({ mode, userId, email, isAdmin }: { mode: Mode; userId: string; email: string; isAdmin: boolean }) {
  const supabase = useMemo(() => createClient(), []);
  const isK = mode === "kairea";
  const [clients, setClients] = useState<Client[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [cur, setCur] = useState<string>("all");
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [posts, setPosts] = useState<Post[]>([]);
  const [tab, setTab] = useState<"cal" | "fil" | "inf" | "act">("cal");
  const [changingPw, setChangingPw] = useState(false);
  const [importing, setImporting] = useState(false);
  const [lastSeen, setLastSeen] = useState<Record<string, string>>({});
  const [pdfBusy, setPdfBusy] = useState("");
  // Vista previa del cliente (solo lectura) desde el panel de Kairea
  const [preview, setPreview] = useState(false);
  const [pop, setPop] = useState(false);
  const [q, setQ] = useState("");
  const [fNet, setFNet] = useState("");
  const [pending, setPending] = useState<Record<string, number>>({});
  const [unseen, setUnseen] = useState(0);
  const [editing, setEditing] = useState<{ post: Post | null; date?: string } | null>(null);
  const [reviewing, setReviewing] = useState<Post | null>(null);
  const [clientForm, setClientForm] = useState<{ client: Client | null } | null>(null);
  const [error, setError] = useState("");

  const pv = isK && preview && cur !== "all";
  const asClient = !isK || pv;
  const editable = isK && !pv;
  useEffect(() => { if (cur === "all") setPreview(false); }, [cur]);

  const cli = useCallback((id: string) => clients.find((c) => c.id === id), [clients]);

  // Clientes
  const loadClients = useCallback(async () => {
    const { data, error } = await supabase.from("clients").select("*").order("name");
    if (error) setError("No se han podido cargar los clientes.");
    const list = (data ?? []) as Client[];
    setClients(list);
    setLoaded(true);
    if (!isK) setCur((c) => (c !== "all" && list.some((x) => x.id === c) ? c : list[0]?.id ?? "all"));
    return list;
  }, [supabase, isK]);

  useEffect(() => {
    loadClients();
    try {
      const saved = localStorage.getItem("kairea-cur");
      if (saved && isK) setCur(saved);
    } catch {}
  }, [loadClients, isK]);

  useEffect(() => {
    try {
      if (isK) localStorage.setItem("kairea-cur", cur);
    } catch {}
  }, [cur, isK]);

  // Rango visible del calendario
  const grid = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    const off = (new Date(y, m, 1).getDay() + 6) % 7;
    const start = new Date(y, m, 1 - off);
    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      if (i >= 35 && d.getMonth() !== m) break;
      days.push(d);
    }
    return days;
  }, [month]);

  const loadPosts = useCallback(async () => {
    if (!loaded) return;
    if (!isK && cur === "all") { setPosts([]); return; }
    let query = supabase
      .from("posts")
      .select("*, post_assets(*)")
      .gte("publish_date", ymd(grid[0]))
      .lte("publish_date", ymd(grid[grid.length - 1]))
      .order("publish_date")
      .order("publish_time", { nullsFirst: true });
    if (cur !== "all") query = query.eq("client_id", cur);
    const { data, error } = await query;
    if (error) { setError("No se han podido cargar las publicaciones."); return; }
    const list = (data ?? []) as Post[];
    const paths = list.flatMap((p) => (p.post_assets ?? []).map((a) => a.path));
    if (paths.length) {
      const { data: signed } = await supabase.storage.from("post-media").createSignedUrls(paths, 3600);
      const map = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      list.forEach((p) => {
        p.post_assets = (p.post_assets ?? []).sort((a, b) => a.position - b.position).map((a) => ({ ...a, url: map.get(a.path) ?? undefined }));
      });
    }
    setPosts(list);
  }, [supabase, grid, cur, loaded, isK]);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  // Presencia: al abrir la app y cada 4 minutos mientras está a la vista
  useEffect(() => {
    const touch = () => { if (document.visibilityState === "visible") supabase.rpc("touch_presence").then(() => {}, () => {}); };
    touch();
    const t = setInterval(touch, 4 * 60 * 1000);
    document.addEventListener("visibilitychange", touch);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", touch); };
  }, [supabase]);

  // Equipo: última conexión de cada cliente
  useEffect(() => {
    if (!isK) return;
    supabase.from("client_visits").select("client_id, last_seen_at").order("last_seen_at", { ascending: false }).limit(1000)
      .then(({ data }) => {
        const m: Record<string, string> = {};
        for (const r of data ?? []) if (!m[r.client_id]) m[r.client_id] = r.last_seen_at;
        setLastSeen(m);
      });
  }, [supabase, isK, clients]);

  // Pendientes por cliente y novedades (solo Kairea)
  const loadCounts = useCallback(async () => {
    if (!isK) return;
    const { data } = await supabase.from("posts").select("client_id,status").in("status", ["revision", "cambios"]);
    const p: Record<string, number> = {};
    (data ?? []).forEach((r: { client_id: string }) => { p[r.client_id] = (p[r.client_id] ?? 0) + 1; });
    setPending(p);
    let fq = supabase.from("client_files").select("id", { count: "exact", head: true }).eq("seen_by_kairea", false);
    let mq = supabase.from("client_messages").select("id", { count: "exact", head: true }).eq("seen_by_kairea", false).eq("from_kairea", false);
    if (cur !== "all") { fq = fq.eq("client_id", cur); mq = mq.eq("client_id", cur); }
    const [f, m] = await Promise.all([fq, mq]);
    setUnseen((f.count ?? 0) + (m.count ?? 0));
  }, [supabase, isK, cur]);

  useEffect(() => { loadCounts(); }, [loadCounts, posts]);

  const refresh = () => { loadPosts(); loadCounts(); };

  const c = cur !== "all" ? cli(cur) : undefined;
  useEffect(() => { if (tab === "act" && (!c || pv)) setTab("cal"); }, [tab, c, pv]);
  const today = ymd(new Date());
  const visible = pv ? posts.filter((p) => p.status !== "borrador") : posts;
  const inMonth = visible.filter((p) => { const d = new Date(p.publish_date + "T00:00"); return d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear(); });
  const cnt = (k: string) => inMonth.filter((p) => p.status === k).length;
  const filteredClients = clients
    .filter((x) => x.name.toLowerCase().includes(q.toLowerCase()) && (!fNet || x.networks.includes(fNet)));

  async function makePdf() {
    setPdfBusy("Generando PDF…");
    try {
      await downloadCalendarPdf({
        posts: inMonth,
        month,
        clientName: c ? c.name : "Todos los clientes",
        clientNames: cur === "all" ? Object.fromEntries(clients.map((x) => [x.id, x.name])) : undefined,
        onProgress: (t) => setPdfBusy(t || "Generando PDF…"),
      });
    } catch {
      setError("No se ha podido generar el PDF. Inténtalo de nuevo.");
    }
    setPdfBusy("");
  }

  const openPost = (p: Post) => (editable ? setEditing({ post: p }) : setReviewing(p));

  const chip = (p: Post) => {
    const s = statusOf(p.status);
    const first = (p.post_assets ?? [])[0];
    const img = first?.url && !(first.mime || "").startsWith("video") ? first.url : null;
    return (
      <button key={p.id} className="chip" onClick={() => openPost(p)}>
        <span className="th" style={img ? { backgroundImage: `url("${img}")` } : undefined}>{img ? "" : p.format.slice(0, 4)}</span>
        <span>
          {cur === "all" && editable && cli(p.client_id) && <span className="cn">{cli(p.client_id)!.name}</span>}
          <span className="t">{p.title}</span>
          <span className="m">
            <i className="dot" style={{ background: s.c }} title={s.n} />
            {p.publish_time?.slice(0, 5)} {p.networks.map((k) => <NetBadge key={k} k={k} />)}
            {p.client_request && p.client_request.trim() ? <span className="needTag" title="Hay material pendiente del cliente">Material</span> : null}
          </span>
        </span>
      </button>
    );
  };

  if (loaded && !isK && clients.length === 0) {
    return (
      <div className="empty">
        <div className="logo">Kairea<b>.</b></div>
        <h1>Tu espacio aún no está activo</h1>
        <p className="muted">Kairea todavía no te ha dado acceso a ningún calendario. Si crees que es un error, escríbenos.</p>
        <a className="btn" href="/salir" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Salir</a>
      </div>
    );
  }

  return (
    <>
      <header className="top">
        <div className="logo">Kairea<b>.</b></div>
        {(isK || clients.length > 1) && (
          <div className="pick" onKeyDown={(e) => e.key === "Escape" && setPop(false)}>
            <button className="pickBtn" onClick={() => setPop(!pop)} aria-expanded={pop}>
              <span><small>Cliente</small>{c ? c.name : "Todos los clientes"}</span>
              {c && <span className="nbs">{c.networks.map((k) => <NetBadge key={k} k={k} />)}</span>}
              <span aria-hidden="true">▾</span>
            </button>
            {pop && (
              <div className="pop">
                <div className="f">
                  <input type="text" placeholder="Buscar cliente…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Buscar cliente" />
                </div>
                <div className="fchips">
                  {[{ k: "", n: "Todas las redes" }, ...NETWORKS].map((n) => (
                    <button key={n.k} className={fNet === n.k ? "on" : ""} onClick={() => setFNet(n.k)}>{n.n}</button>
                  ))}
                </div>
                <div className="clist">
                  {isK && !q && !fNet && (
                    <button className={"citem" + (cur === "all" ? " on" : "")} onClick={() => { setCur("all"); setPop(false); }}>
                      <span className="nm">Todos los clientes</span>
                    </button>
                  )}
                  {filteredClients.map((x) => (
                    <button key={x.id} className={"citem" + (cur === x.id ? " on" : "")} onClick={() => { setCur(x.id); setPop(false); }}>
                      <span className="nm">{x.name}{!x.active && <span className="muted"> · inactivo</span>}
                        <small className="seen">{lastSeen[x.id] ? "Conectado " + timeAgo(lastSeen[x.id]) : "Aún no ha entrado"}</small>
                      </span>
                      {pending[x.id] ? <span className="pend" title="Pendientes o con cambios">{pending[x.id]}</span> : null}
                      <span className="nbs">{x.networks.map((k) => <NetBadge key={k} k={k} />)}</span>
                    </button>
                  ))}
                  {!filteredClients.length && <p className="muted" style={{ fontSize: 13, padding: 8 }}>Ningún cliente coincide.</p>}
                </div>
                {isAdmin && <button className="newCli" onClick={() => { setPop(false); setClientForm({ client: null }); }}>+ Nuevo cliente</button>}
              </div>
            )}
          </div>
        )}
        {!isK && clients.length === 1 && c && (
          <div style={{ fontWeight: 700, display: "flex", gap: 8, alignItems: "center" }}>
            {c.name} <span className="nbs">{c.networks.map((k) => <NetBadge key={k} k={k} />)}</span>
          </div>
        )}
        {editable && isAdmin && c && <button className="gear" onClick={() => setClientForm({ client: c })}>Ficha del cliente</button>}
        {isK && c && (
          <button className={"gear" + (pv ? " on" : "")} onClick={() => setPreview(!pv)} aria-pressed={pv}>
            {pv ? "Salir de la vista cliente" : "Ver como cliente"}
          </button>
        )}
        <div className="who">
          <span>{email}</span>
          <button className="pwbtn" onClick={() => setChangingPw(true)}>Contraseña</button>
          <a href="/salir">Salir</a>
        </div>
      </header>

      {pv && c && (
        <div className="pvBanner" role="status">
          <span><b>Vista del cliente · {c.name}</b> Así ve {c.name} su espacio: sin borradores ni herramientas de Kairea. Solo lectura.</span>
          <button className="btn" onClick={() => setPreview(false)}>Volver a mi panel</button>
        </div>
      )}

      {c && <ServiceBar client={c} onEdit={editable && isAdmin ? () => setClientForm({ client: c }) : undefined} />}

      <nav className="tabs">
        <button className={tab === "cal" ? "on" : ""} onClick={() => setTab("cal")}>Calendario</button>
        <button className={tab === "fil" ? "on" : ""} onClick={() => setTab("fil")}>
          {asClient ? "Mis archivos" : "Archivos"} {editable && unseen > 0 && tab !== "fil" && <span className="pend">{unseen}</span>}
        </button>
        <button className={tab === "inf" ? "on" : ""} onClick={() => setTab("inf")}>Informes</button>
        {editable && c && (
          <button className={tab === "act" ? "on" : ""} onClick={() => setTab("act")}>
            Actividad {lastSeen[c.id] && <small className="seen">· {timeAgo(lastSeen[c.id])}</small>}
          </button>
        )}
      </nav>

      {error && <p className="err" style={{ maxWidth: 1400, margin: "10px auto", padding: "0 clamp(16px,3vw,32px)" }}>{error}</p>}

      {tab === "cal" ? (
        <>
          <div className="bar">
            <div className="navb">
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Mes anterior">←</button>
              <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Mes siguiente">→</button>
            </div>
            <h1>{cap(month.toLocaleDateString("es-ES", { month: "long", year: "numeric" }))}</h1>
            {editable && clients.length > 0 && <button className="btn pri" onClick={() => setEditing({ post: null })}>+ Nueva publicación</button>}
            {editable && clients.length > 0 && (
              <button className="btn" onClick={() => setImporting(true)} disabled={!c} title={c ? "Crear las publicaciones del mes desde una carpeta" : "Elige primero un cliente"}>
                Importar mes
              </button>
            )}
            <button className="btn" onClick={makePdf} disabled={!!pdfBusy || inMonth.length === 0} title={inMonth.length === 0 ? "No hay publicaciones este mes" : "Descargar el calendario del mes en PDF"}>
              {pdfBusy || "Descargar PDF"}
            </button>
            {isK && loaded && clients.length === 0 && isAdmin && <button className="btn pri" onClick={() => setClientForm({ client: null })}>+ Crear el primer cliente</button>}
            <div className="stats">
              <span><b>{inMonth.length}</b>publicaciones</span>
              <span><b>{cnt("revision")}</b>por revisar</span>
              <span><b>{cnt("cambios")}</b>con cambios</span>
              <span><b>{cnt("aprobada") + cnt("publicada")}</b>aprobadas</span>
            </div>
          </div>
          <main className="cal">
            <div className="grid">
              {["L", "M", "X", "J", "V", "S", "D"].map((d) => <div key={d} className="dow">{d}</div>)}
              {grid.map((d) => {
                const k = ymd(d);
                const ps = visible.filter((p) => p.publish_date === k);
                return (
                  <div key={k} className={"day" + (d.getMonth() !== month.getMonth() ? " out" : "") + (k === today ? " today" : "")}>
                    <div className="n">
                      <span>{d.getDate()}</span>
                      {editable && clients.length > 0 && <button className="plus" onClick={() => setEditing({ post: null, date: k })} aria-label={`Añadir el ${d.getDate()}`}>+</button>}
                    </div>
                    {ps.map(chip)}
                  </div>
                );
              })}
            </div>
            <div className="agenda">
              {inMonth.length ? (
                Object.entries(inMonth.reduce<Record<string, Post[]>>((acc, p) => { (acc[p.publish_date] ||= []).push(p); return acc; }, {})).map(([k, ps]) => (
                  <div key={k} className="ag">
                    <h3>{cap(new Date(k + "T00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }))}</h3>
                    {ps.map(chip)}
                  </div>
                ))
              ) : (
                <p className="muted">No hay publicaciones este mes.</p>
              )}
            </div>
          </main>
        </>
      ) : tab === "fil" ? (
        <FilesTab supabase={supabase} mode={asClient ? "client" : "kairea"} readOnly={pv} cur={cur} clients={clients} userId={userId} onSeen={loadCounts} />
      ) : tab === "act" && editable && c ? (
        <ActivityTab supabase={supabase} client={c} />
      ) : (
        <ReportsTab supabase={supabase} mode={asClient ? "client" : "kairea"} cur={cur} clients={clients} userId={userId} />
      )}

      {editing && (
        <PostEditor
          supabase={supabase}
          post={editing.post}
          date={editing.date ?? ymd(new Date(month.getFullYear(), month.getMonth(), Math.min(15, new Date().getDate())))}
          clients={clients}
          defaultClient={cur !== "all" ? cur : clients[0]?.id}
          userId={userId}
          onClose={() => setEditing(null)}
          onSaved={(d) => { setEditing(null); if (d) { const dd = new Date(d + "T00:00"); setMonth(new Date(dd.getFullYear(), dd.getMonth(), 1)); } refresh(); }}
        />
      )}
      {changingPw && <ChangePassword supabase={supabase} onClose={() => setChangingPw(false)} />}
      {importing && c && (
        <ImportMonth supabase={supabase} client={c} month={month} userId={userId} onClose={() => setImporting(false)} onDone={refresh} />
      )}
      {reviewing && (
        <PostReview supabase={supabase} post={reviewing} userId={userId} readOnly={pv} onClose={() => setReviewing(null)} onChanged={refresh} />
      )}
      {clientForm && (
        <ClientForm
          supabase={supabase}
          client={clientForm.client}
          onClose={() => setClientForm(null)}
          onSaved={async (id) => { setClientForm(null); await loadClients(); if (id) setCur(id); else setCur("all"); }}
        />
      )}
    </>
  );
}
