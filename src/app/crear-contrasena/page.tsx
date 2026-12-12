"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SetPasswordPage() {
  const supabase = createClient();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < 8) return setErr("La contraseña debe tener al menos 8 caracteres.");
    if (pw !== pw2) return setErr("Las contraseñas no coinciden.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) {
      setErr("No se ha podido guardar. Si el enlace ha caducado, pide uno nuevo desde la página de acceso.");
      setBusy(false);
      return;
    }
    window.location.href = "/";
  }

  return (
    <main className="auth">
      <form className="authCard f" onSubmit={submit}>
        <div className="logo">Kairea<b>.</b></div>
        <h1>Crea tu contraseña</h1>
        <p className="muted" style={{ margin: 0 }}>La usarás para entrar a tu espacio a partir de ahora.</p>
        <label htmlFor="pw">Contraseña nueva</label>
        <input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <label htmlFor="pw2">Repite la contraseña</label>
        <input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {err && <p className="err" style={{ marginBottom: 0 }}>{err}</p>}
        <button className="btn pri" disabled={busy}>{busy ? "Guardando…" : "Guardar y entrar"}</button>
      </form>
    </main>
  );
}
