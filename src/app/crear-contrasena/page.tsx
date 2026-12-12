"use client";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Llega aquí desde el email de invitación o de "he olvidado mi contraseña".
// Funciona con los emails estándar de Supabase (enlace con #access_token o con ?code=).
export default function SetPasswordPage() {
  const supabase = useMemo(() => createClient(), []);
  const [ready, setReady] = useState<"checking" | "ok" | "invalid">("checking");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const query = new URLSearchParams(window.location.search);
      const access_token = hash.get("access_token");
      const refresh_token = hash.get("refresh_token");
      const code = query.get("code");
      if (access_token && refresh_token) {
        await supabase.auth.setSession({ access_token, refresh_token });
        window.history.replaceState(null, "", window.location.pathname);
      } else if (code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => null);
        window.history.replaceState(null, "", window.location.pathname);
      }
      const { data } = await supabase.auth.getUser();
      setReady(data.user ? "ok" : "invalid");
    })();
  }, [supabase]);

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
        {ready === "checking" && <p className="muted">Comprobando el enlace…</p>}
        {ready === "invalid" && (
          <>
            <p className="muted">Este enlace ha caducado o ya se ha usado. Pide uno nuevo con «He olvidado mi contraseña».</p>
            <a className="btn pri" href="/login" style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>Ir a la página de acceso</a>
          </>
        )}
        {ready === "ok" && (
          <>
            <p className="muted" style={{ margin: 0 }}>La usarás para entrar a tu espacio a partir de ahora.</p>
            <label htmlFor="pw">Contraseña nueva</label>
            <input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            <label htmlFor="pw2">Repite la contraseña</label>
            <input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            {err && <p className="err" style={{ marginBottom: 0 }}>{err}</p>}
            <button className="btn pri" disabled={busy}>{busy ? "Guardando…" : "Guardar y entrar"}</button>
          </>
        )}
      </form>
    </main>
  );
}
