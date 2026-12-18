"use client";
import { useEffect, useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { NETWORKS, SERVICE_PERIODS, fmtDateTime, netOf, type Client } from "@/lib/constants";
import { Modal, NetBadge } from "./ui";

type Cred = { username: string; password: string; dirty: boolean; show: boolean };
type Member = { user_id: string; email: string; role: string; since: string; last_sign_in: string | null; pending: boolean };

export default function ClientForm({ supabase, client, onClose, onSaved }: { supabase: SB; client: Client | null; onClose: () => void; onSaved: (id?: string) => void }) {
  const isNew = !client;
  const [name, setName] = useState(client?.name ?? "");
  const [contact, setContact] = useState(client?.contact_name ?? "");
  const [email, setEmail] = useState(client?.contact_email ?? "");
  const [nets, setNets] = useState<string[]>(client?.networks ?? []);
  const [active, setActive] = useState(client?.active ?? true);
  const [svcName, setSvcName] = useState(client?.service_name ?? "");
  const [svcPeriod, setSvcPeriod] = useState(client?.service_period ?? "");
  const [svcStart, setSvcStart] = useState(client?.service_start ?? "");
  const [svcEnd, setSvcEnd] = useState(client?.service_end ?? "");
  const [svcDetails, setSvcDetails] = useState(client?.service_details ?? "");
  const [creds, setCreds] = useState<Record<string, Cred>>({});
  const [origNets, setOrigNets] = useState<string[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [sureMember, setSureMember] = useState<string | null>(null);
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pwVal, setPwVal] = useState("");
  const [pwDone, setPwDone] = useState<{ email: string; pw: string } | null>(null);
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
    loadMembers(client.id);
  }, [supabase, client]);

  async function loadMembers(id: string) {
    const res = await fetch("/api/members?clientId=" + encodeURIComponent(id));
    const j = await res.json().catch(() => ({}));
    if (res.ok) setMembers(j.members ?? []);
  }

  function genPassword() {
    // Fácil de dictar por teléfono: sin letras que se confunden (l, I, O, 0, 1)
    const L = "abcdefghjkmnpqrstuvwxyz", U = "ABCDEFGHJKMNPQRSTUVWXYZ", N = "23456789";
    const r = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
    const word = (n: number) => r(U) + Array.from({ length: n - 1 }, () => r(L)).join("");
    return `${word(5)}-${word(5)}-${r(N)}${r(N)}${r(N)}`;
  }

  async function setPassword(m: Member) {
    if (!client) return;
    setInvMsg(""); setPwDone(null);
    if (pwVal.length < 8) return setInvMsg("La contraseña debe tener al menos 8 caracteres.");
    setBusy(true);
    const res = await fetch("/api/members", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, userId: m.user_id, password: pwVal }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setInvMsg(j.error || "No se ha podido cambiar la contraseña.");
    setPwDone({ email: m.email, pw: pwVal });
    setPwFor(null); setPwVal("");
    loadMembers(client.id);
  }

  async function removeMember(m: Member) {
    if (!client) return;
    if (sureMember !== m.user_id) return setSureMember(m.user_id);
    setBusy(true); setInvMsg("");
    const res = await fetch("/api/members", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, userId: m.user_id }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false); setSureMember(null);
    if (!res.ok) return setInvMsg(j.error || "No se ha podido quitar el acceso.");
    setInvMsg(j.deleted?.length ? `Cuenta de ${m.email} borrada. Ya no puede entrar.` : `${m.email} ya no tiene acceso a este cliente (su cuenta se mantiene porque tiene acceso a otro cliente o es del equipo).`);
    loadMembers(client.id);
  }

  const cred = (k: string): Cred => creds[k] ?? { username: "", password: "", dirty: false, show: false };
  const setCred = (k: string, patch: Partial<Cred>) => setCreds((c) => ({ ...c, [k]: { ...cred(k), ...patch } }));

  async function save() {
    setErr("");
    if (!name.trim()) return setErr("Escribe el nombre del cliente.");
    if (svcStart && svcEnd && svcEnd < svcStart) return setErr("La fecha de fin del servicio es anterior a la de inicio.");
    setBusy(true);
    const row = {
      name: name.trim(), contact_name: contact.trim() || null, contact_email: email.trim() || null, networks: nets, active,
      service_name: svcName.trim() || null, service_period: svcPeriod || null, service_start: svcStart || null, service_end: svcEnd || null,
      service_details: svcDetails.trim() || null,
    };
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
    }
    setBusy(false);
    setInvMsg(out.join("\n"));
    setInvEmail("");
    loadMembers(client.id);
  }

  async function del() {
    if (!client) return;
    if (!sureDel) return setSureDel(true);
    setBusy(true);
    // Primero borra las cuentas que tenían acceso a este cliente
    const resM = await fetch("/api/members", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: client.id, all: true }) });
    if (!resM.ok) {
      const j = await resM.json().catch(() => ({}));
      setBusy(false);
      return setErr("No se han podido borrar las cuentas con acceso: " + (j.error || "error desconocido") + ". El cliente no se ha borrado.");
    }
    // Borra también los archivos guardados de este cliente
    const [{ data: a }, { data: f }, { data: r }] = await Promise.all([
      supabase.from("post_assets").select("path").eq("client_id", client.id),
      supabase.from("client_files").select("path").eq("client_id", client.id),
      supabase.from("client_reports").select("path").eq("client_id", client.id),
    ]);
    if (a?.length) await supabase.storage.from("post-media").remove(a.map((x) => x.path));
    if (f?.length) await supabase.storage.from("client-files").remove(f.map((x) => x.path));
    if (r?.length) await supabase.storage.from("client-reports").remove(r.map((x) => x.path));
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
          <input type="text" id="kName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Vitalia Clínica de Fisioterapia" />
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
            <h3>Servicio contratado</h3>
            <p>Lo ve también el cliente en su espacio, pero solo podéis cambiarlo vosotros.</p>
            <label htmlFor="sName">Servicio</label>
            <input type="text" id="sName" value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="Ej.: Gestión de redes sociales · Plan Starter" />
            <label htmlFor="sPer">Periodo</label>
            <select id="sPer" value={svcPeriod} onChange={(e) => setSvcPeriod(e.target.value)}>
              <option value="">Sin indicar</option>
              {[...new Set([...SERVICE_PERIODS, ...(svcPeriod ? [svcPeriod] : [])])].map((p) => <option key={p}>{p}</option>)}
            </select>
            <div className="row">
              <div><label htmlFor="sStart">Inicio del servicio</label><input type="date" id="sStart" value={svcStart} onChange={(e) => setSvcStart(e.target.value)} /></div>
              <div><label htmlFor="sEnd">Fin del servicio</label><input type="date" id="sEnd" value={svcEnd} onChange={(e) => setSvcEnd(e.target.value)} /></div>
            </div>
            <label htmlFor="sDet">Qué incluye</label>
            <textarea id="sDet" style={{ minHeight: 80 }} value={svcDetails} onChange={(e) => setSvcDetails(e.target.value)} placeholder="Ej.: 8 publicaciones al mes en Instagram y Facebook, 4 stories por semana, informe mensual" />
            <p style={{ marginTop: 8 }}>Las redes que se muestran son las marcadas arriba en «Redes que le llevamos».</p>
          </div>

          <div className="box">
            <h3>Invitar al cliente</h3>
            <p>Puedes invitar a varias personas a la vez (una por línea o separadas por comas). A cada una le llega un email para crear su contraseña y entrar solo a este calendario.</p>
            {isNew ? (
              <p style={{ marginTop: 10 }}>Guarda primero la ficha y después podrás invitarle.</p>
            ) : (
              <>
                <div className="inv">
                  <textarea value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder={"email@cliente.com\notra@cliente.com"} aria-label="Emails a invitar (uno por línea o separados por comas)" style={{ minHeight: 64 }} />
                  <button className="btn pri" onClick={invite} disabled={busy}>Enviar invitación</button>
                </div>
                {invMsg && <div className="ist">{invMsg}</div>}
                <span className="lb" style={{ marginTop: 14 }}>Personas con acceso</span>
                {members.length ? (
                  <div className="mbrs">
                    {members.map((m) => (
                      <div className="mbr" key={m.user_id}>
                        <div>
                          <strong>{m.email}</strong>
                          <small className="muted">{m.pending ? "Invitación enviada, aún no ha entrado" : "Último acceso: " + fmtDateTime(m.last_sign_in!)}</small>
                        </div>
                        <div className="mbr-acts">
                          <button className="btn sm" onClick={() => { setPwFor(pwFor === m.user_id ? null : m.user_id); setPwVal(""); setPwDone(null); }} disabled={busy}>
                            {pwFor === m.user_id ? "Cancelar" : "Poner contraseña"}
                          </button>
                          <button className="btn del sm" onClick={() => removeMember(m)} disabled={busy}>
                            {sureMember === m.user_id ? "¿Seguro? Pulsa otra vez" : "Borrar acceso"}
                          </button>
                        </div>
                        {pwFor === m.user_id && (
                          <div className="mbr-pw">
                            <input type="text" value={pwVal} onChange={(e) => setPwVal(e.target.value)} placeholder="Nueva contraseña (mín. 8)" autoComplete="new-password" spellCheck={false} aria-label={"Nueva contraseña para " + m.email} />
                            <button className="btn sm" onClick={() => setPwVal(genPassword())} disabled={busy}>Generar</button>
                            <button className="btn pri sm" onClick={() => setPassword(m)} disabled={busy || pwVal.length < 8}>Guardar</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>Nadie tiene acceso todavía.</p>}
                {pwDone && (
                  <div className="pwdone">
                    <span>Contraseña cambiada para <b>{pwDone.email}</b>. Dásela al cliente por teléfono o WhatsApp:</span>
                    <code>{pwDone.pw}</code>
                    <button className="btn sm" onClick={() => navigator.clipboard?.writeText(pwDone.pw)}>Copiar</button>
                    <small className="muted">Ya puede entrar con su email y esta contraseña. Si más adelante la vuelve a perder, se la cambias desde aquí.</small>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <div>
          <div className="box" style={{ marginTop: 0 }}>
            <h3>Accesos a las redes</h3>
            <p>Usuario y contraseña de cada red marcada. Se guardan cifrados y solo los ve el equipo de Kairea; el cliente nunca.</p>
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
            {!isNew && <button className="btn del" onClick={del} disabled={busy}>{sureDel ? "Se borrará todo, también las cuentas con acceso. Pulsa otra vez" : "Eliminar cliente"}</button>}
            <button className="btn pri" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar ficha"}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
