"use client";
import { useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { NETWORKS, fmtDateTime, netOf, type Client } from "@/lib/constants";
import { Modal, NetBadge } from "./ui";

type Cred = { username: string; password: string; dirty: boolean; show: boolean };
type Invite = { id: string; email: string; created_at: string };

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
    if (!/^\S+@\S+\.\S+$/.test(invEmail.trim())) return setInvMsg("Escribe un email válido.");
    setBusy(true);
    const res = await fetch("/api/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, email: invEmail.trim() }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setInvMsg(j.error || "No se ha podido enviar la invitación.");
    setInvMsg(j.sent === "access" ? "Esa persona ya tenía cuenta: le hemos dado acceso a este cliente." : "Invitación enviada. Le llegará un email para crear su contraseña.");
    setInvites((i) => [{ id: crypto.randomUUID(), email: invEmail.trim(), created_at: new Date().toISOString() }, ...i]);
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
            <h3>Invitar al cliente</h3>
            <p>Le llega un email con un enlace para crear su contraseña y entrar solo a su calendario.</p>
            {isNew ? (
              <p style={{ marginTop: 10 }}>Guarda primero la ficha y después podrás invitarle.</p>
            ) : (
              <>
                <div className="inv">
                  <input type="email" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="email@cliente.com" aria-label="Email a invitar" />
                  <button className="btn pri" onClick={invite} disabled={busy}>Enviar invitación</button>
                </div>
                {invMsg && <div className="ist">{invMsg}</div>}
                {invites.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: 13 }} className="muted">
                    {invites.map((i) => <div key={i.id}>{i.email} · {fmtDateTime(i.created_at)}</div>)}
                  </div>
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
