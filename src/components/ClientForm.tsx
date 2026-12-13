"use client";
import { useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { NETWORKS, fmtDateTime, netOf, type Client } from "@/lib/constants";
import { Modal, NetBadge } from "./ui";

type Cred = { username: string; password: string; dirty: boolean; show: boolean };
type Invite = { id: string; email: string; created_at: string };
type Member = { userId: string; email: string; since: string; active: boolean; lastSignIn: string | null };

export default function ClientForm({ supabase, client, onClose, onSaved }: { supabase: SB; client: Client | null; onClose: () => void; onSaved: (id?: string) => void }) {
  const isNew = !client;
  const [name, setName] = useState(client?.name ?? "");
  const [contact, setContact] = useState(client?.contact_name ?? "");
  const [email, setEmail] = useState(client?.contact_email ?? "");
  const [nets, setNets] = useState<string[]>(client?.networks ?? []);
  const [active, setActive] = useState(client?.active ?? true);
  const [creds, setCreds] = useState<Record<string, Cred>>({});
  const [origNets, setOrigNets] = useState<string[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [invEmail, setInvEmail] = useState(client?.contact_email ?? "");
  const [invMsg, setInvMsg] = useState("");
  const [members, setMembers] = useState<Member[] | null>(null);
  const [sureRm, setSureRm] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sureDel, setSureDel] = useState(false);

  useEffect(() => {
    if (!client) return;
    supabase.rpc("get_client_credentials", { p_client: client.id }).then(({ data }) => {
      const m: Record<string, Cred> = {};
      ((data ?? []) as { network: string; username: string | null; password: string | null }[]).forEach((r) => {
        m[r.network] = { username: r.username ?? "", password: r.password ?? "", dirty: false, show: false };
      });
      setCreds(m);
      setOrigNets(Object.keys(m));
    });
    supabase.from("client_invites").select("id,email,created_at").eq("client_id", client.id).order("created_at", { ascending: false })
      .then(({ data }) => setInvites((data ?? []) as Invite[]));
  }, [supabase, client]);

  async function loadMembers() {
    if (!client) return;
    const res = await fetch(`/api/members?clientId=${client.id}`);
    const j = await res.json().catch(() => ({}));
    setMembers(res.ok ? (j.members as Member[]) : []);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadMembers(); }, [client?.id]);

  const cred = (k: string): Cred => creds[k] ?? { username: "", password: "", dirty: false, show: false };
  const setCred = (k: string, patch: Partial<Cred>) => setCreds((c) => ({ ...c, [k]: { ...cred(k), ...patch } }));

  async function save() {
    setErr("");
    if (!name.trim()) return setErr("Escribe el nombre del cliente.");
    setBusy(true);
    const row = { name: name.trim(), contact_name: contact.trim() || null, contact_email: email.trim() || null, networks: nets, active };
    let id = client?.id;
    if (isNew) {
      const { data, error } = await supabase.from("clients").insert(row).select("id").single();
      if (error || !data) { setBusy(false); return setErr("No se ha podido guardar: " + (error?.message ?? "")); }
      id = data.id;
    } else {
      const { error } = await supabase.from("clients").update(row).eq("id", id!);
      if (error) { setBusy(false); return setErr("No se ha podido guardar: " + error.message); }
    }
    for (const k of nets) {
      const c = cred(k);
      if (c.dirty) {
        const { error } = await supabase.rpc("set_client_credential", { p_client: id, p_network: k, p_username: c.username, p_password: c.password });
        if (error) { setBusy(false); return setErr("No se han podido guardar los accesos de " + netOf(k).n + ": " + error.message); }
      }
    }
    for (const k of origNets.filter((k) => !nets.includes(k))) {
      await supabase.rpc("delete_client_credential", { p_client: id, p_network: k });
    }
    setBusy(false);
    onSaved(id);
  }

  async function invite() {
    setInvMsg("");
    if (!client) return;
    const emails = [...new Set(invEmail.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    if (!emails.length) return setInvMsg("Escribe al menos un email.");
    const bad = emails.filter((e) => !/^\S+@\S+\.\S+$/.test(e));
    if (bad.length) return setInvMsg("Revisa estos emails: " + bad.join(", "));
    setBusy(true);
    const out: string[] = [];
    for (const e of emails) {
      const res = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, email: e }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) out.push(`${e}: ${j.error || "no se ha podido enviar"}`);
      else out.push(j.sent === "access" ? `${e}: ya tenía cuenta, le hemos dado acceso` : `${e}: invitación enviada`);
      if (res.ok) setInvites((i) => [{ id: crypto.randomUUID(), email: e, created_at: new Date().toISOString() }, ...i]);
    }
    setBusy(false);
    setInvMsg(out.join("\n"));
    setInvEmail("");
    loadMembers();
  }

  async function removeMember(m: Member) {
    if (!client) return;
    if (sureRm !== m.userId) return setSureRm(m.userId);
    setBusy(true);
    const res = await fetch("/api/members", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, userId: m.userId }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setSureRm("");
    setInvMsg(res.ok ? `${m.email} ya no tiene acceso a este espacio.` : j.error || "No se ha podido quitar el acceso.");
    loadMembers();
  }

  async function del() {
    if (!client) return;
    if (!sureDel) return setSureDel(true);
    setBusy(true);
    // Borra también los archivos guardados de este cliente
    const [{ data: a }, { data: f }] = await Promise.all([
      supabase.from("post_assets").select("path").eq("client_id", client.id),
      supabase.from("client_files").select("path").eq("client_id", client.id),
    ]);
    if (a?.length) await supabase.storage.from("post-media").remove(a.map((x) => x.path));
    if (f?.length) await supabase.storage.from("client-files").remove(f.map((x) => x.path));
    for (const k of origNets) await supabase.rpc("delete_client_credential", { p_client: client.id, p_network: k });
    const { error } = await supabase.from("clients").delete().eq("id", client.id);
    setBusy(false);
    if (error) return setErr("No se ha podido eliminar: " + error.message);
    onSaved();
  }

  return (
    <Modal title={isNew ? "Nuevo cliente" : "Ficha de " + client!.name} onClose={onClose}>
      <div className="db one f">
        <div>
          <label htmlFor="kName">Nombre del cliente</label>
          <input type="text" id="kName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Fundación City Cat Málaga" />
          <div className="row">
            <div><label htmlFor="kCon">Persona de contacto</label><input type="text" id="kCon" value={contact} onChange={(e) => setContact(e.target.value)} /></div>
            <div><label htmlFor="kMail">Email de contacto</label><input type="email" id="kMail" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          </div>
          <span className="lb">Redes que le llevamos</span>
          <div className="nets">
            {NETWORKS.map((n) => (
              <label key={n.k}><input type="checkbox" checked={nets.includes(n.k)} onChange={(e) => setNets(e.target.checked ? [...nets, n.k] : nets.filter((x) => x !== n.k))} />{n.n}</label>
            ))}
          </div>
          <div className="nets" style={{ marginTop: 12 }}>
            <label><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Espacio activo</label>
          </div>

          <div className="box">
            <h3>Acceso al espacio del cliente</h3>
            <p>Cada persona recibe un email con un enlace para crear su contraseña y entra solo a este calendario.</p>
            {isNew ? (
              <p style={{ marginTop: 10 }}>Guarda primero la ficha y después podrás invitar a las personas del cliente.</p>
            ) : (
              <>
                <label htmlFor="kInv">Invitar a una o varias personas</label>
                <textarea id="kInv" style={{ minHeight: 64 }} value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder={"uno@cliente.com\notra@cliente.com"} />
                <button className="btn pri" style={{ marginTop: 8, width: "100%" }} onClick={invite} disabled={busy || !invEmail.trim()}>{busy ? "Enviando…" : "Enviar invitaciones"}</button>
                {invMsg && <div className="ist" style={{ whiteSpace: "pre-wrap" }}>{invMsg}</div>}

                <span className="lb" style={{ marginTop: 16 }}>Personas con acceso</span>
                {members === null ? <p>Cargando…</p> : members.length === 0 ? <p>Todavía nadie tiene acceso a este espacio.</p> : (
                  <div>
                    {members.map((m) => (
                      <div className="mem" key={m.userId}>
                        <div className="who2">
                          <span>{m.email}</span>
                          <small>{m.active && m.lastSignIn ? `Último acceso: ${fmtDateTime(m.lastSignIn)}` : `Invitado el ${fmtDateTime(m.since)}`}</small>
                        </div>
                        <span className={"st " + (m.active ? "ok" : "pend")}>{m.active ? "Activo" : "Pendiente"}</span>
                        <button className="btn del" onClick={() => removeMember(m)} disabled={busy}>{sureRm === m.userId ? "¿Seguro?" : "Quitar acceso"}</button>
                      </div>
                    ))}
                  </div>
                )}
                {invites.length > 0 && (
                  <details style={{ marginTop: 10, fontSize: 13 }} className="muted">
                    <summary>Historial de invitaciones</summary>
                    {invites.map((i) => <div key={i.id}>{i.email} · {fmtDateTime(i.created_at)}</div>)}
                  </details>
                )}
              </>
            )}
          </div>
        </div>
        <div>
          <div className="box" style={{ marginTop: 0 }}>
            <h3>Accesos a las redes</h3>
            <p>Usuario y contraseña de cada red marcada. Se guardan cifradas y solo las ve Kairea; el cliente nunca.</p>
            {nets.length ? nets.map((k) => {
              const c = cred(k);
              return (
                <div className="acc" key={k}>
                  <NetBadge k={k} />
                  <input type="text" value={c.username} onChange={(e) => setCred(k, { username: e.target.value, dirty: true })} placeholder={k === "BL" ? "URL o usuario del panel" : "Usuario o email"} aria-label={"Usuario " + netOf(k).n} autoComplete="off" />
                  <input type={c.show ? "text" : "password"} value={c.password} onChange={(e) => setCred(k, { password: e.target.value, dirty: true })} placeholder="Contraseña" aria-label={"Contraseña " + netOf(k).n} autoComplete="new-password" />
                  <button className="eye" type="button" onClick={() => setCred(k, { show: !c.show })}>{c.show ? "Ocultar" : "Ver"}</button>
                </div>
              );
            }) : <p style={{ marginTop: 10 }}>Marca primero las redes que le llevamos.</p>}
          </div>
          {err && <p className="err">{err}</p>}
          <div className="acts">
            {!isNew && <button className="btn del" onClick={del} disabled={busy}>{sureDel ? "Se borrará todo lo del cliente. Pulsa otra vez" : "Eliminar cliente"}</button>}
            <button className="btn pri" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar ficha"}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
