"use client";
import { useState } from "react";
import type { SB } from "@/lib/supabase/client";
import { Modal } from "./ui";

// Cambiar la propia contraseña estando dentro (clientes y equipo)
export default function ChangePassword({ supabase, onClose }: { supabase: SB; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);

  async function save() {
    setErr("");
    if (pw.length < 8) return setErr("La contraseña debe tener al menos 8 caracteres.");
    if (pw !== pw2) return setErr("Las dos contraseñas no coinciden.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) {
      const m = error.message || "";
      return setErr(/same|different/i.test(m) ? "La nueva contraseña tiene que ser distinta de la actual."
        : /weak|password/i.test(m) ? "La contraseña es demasiado débil. Usa al menos 8 caracteres combinando letras y números."
        : "No se ha podido cambiar la contraseña. Inténtalo de nuevo.");
    }
    setOk(true);
  }

  return (
    <Modal title="Cambiar mi contraseña" onClose={onClose}>
      <div className="f" style={{ padding: "18px 20px 20px" }}>
        {ok ? (
          <>
            <p className="okmsg" style={{ marginTop: 0 }}>Listo. Tu contraseña se ha cambiado. La próxima vez entra con la nueva.</p>
            <button className="btn pri" onClick={onClose}>Cerrar</button>
          </>
        ) : (
          <>
            <label htmlFor="npw">Nueva contraseña</label>
            <input id="npw" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
            <label htmlFor="npw2">Repítela</label>
            <input id="npw2" type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" onKeyDown={(e) => e.key === "Enter" && save()} />
            <label className="chk" style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400, marginTop: 10 }}>
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar
            </label>
            <p className="muted" style={{ fontSize: 12.5 }}>Mínimo 8 caracteres. Mejor si combinas letras y números.</p>
            {err && <p className="err">{err}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="btn pri" onClick={save} disabled={busy || !pw || !pw2}>{busy ? "Guardando…" : "Guardar contraseña"}</button>
              <button className="btn" onClick={onClose}>Cancelar</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
