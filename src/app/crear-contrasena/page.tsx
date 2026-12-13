"use client";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/env";
import { useEffect, useMemo, useRef, useState } from "react";
import { createClient as createSbClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

// Llega aquí desde el email de invitación o de recuperar contraseña.
// Los emails estándar de Supabase traen la sesión en la URL (#access_token=…).
// Se usa un cliente aparte, sin detección automática, para recoger esa sesión sin conflictos.
export default function SetPasswordPage() {
  const ssr = useMemo(() => createClient(), []);
  const linkClient = useRef<SupabaseClient | null>(null);
  const [state, setState] = useState<"checking" | "ok" | "invalid">("checking");
  const [email, setEmail] = useState("");
  const [why, setWhy] = useState("");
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
      const hashError = hash.get("error_description") || query.get("error_description");
      const code = query.get("code");
      window.history.replaceState(null, "", window.location.pathname);

      if (hashError) {
        setWhy(hashError);
        return setState("invalid");
      }
      if (access_token && refresh_token) {
        const c = createSbClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data, error } = await c.auth.setSession({ access_token, refresh_token });
        if (error || !data.user) {
          setWhy(error?.message ?? "");
          return setState("invalid");
        }
        linkClient.current = c;
        setEmail(data.user.email ?? "");
        return setState("ok");
      }
      if (code) {
        const { error } = await ssr.auth.exchangeCodeForSession(code);
        if (error) setWhy(error.message);
      }
      const { data } = await ssr.auth.getUser();
      if (data.user) {
        setEmail(data.user.email ?? "");
        return setState("ok");
      }
      setState("invalid");
    })();
  }, [ssr]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (pw.length < 8) return setErr("La contraseña debe tener al menos 8 caracteres.");
    if (pw !== pw2) return setErr("Las contraseñas no coinciden.");
    setBusy(true);
    const client = linkClient.current ?? ssr;
    const { error } = await client.auth.updateUser({ password: pw });
    if (error) {
      const m = error.message.toLowerCase();
      setErr(m.includes("different from the old")
        ? "Esa ya es tu contraseña actual. No hace falta cambiarla: ve a la página de acceso y entra con ella."
        : m.includes("weak") || m.includes("at least")
        ? "La contraseña es demasiado débil. Usa al menos 8 caracteres combinando letras y números."
        : "No se ha podido guardar: " + error.message);
      setBusy(false);
      return;
    }
    // Inicia la sesión normal de la web con la contraseña nueva
    if (linkClient.current && email) {
      const { error: e2 } = await ssr.auth.signInWithPassword({ email, password: pw });
      if (e2) {
        window.location.href = "/login";
        return;
      }
    }
    window.location.href = "/";
  }

  return (
    <main className="auth">
      <form className="authCard f" onSubmit={submit}>
        <div className="logo">Kairea<b>.</b></div>
        <h1>Crea tu contraseña</h1>
        {state === "checking" && <p className="muted">Comprobando el enlace…</p>}
        {state === "invalid" && (
          <>
            <p className="muted">Este enlace ha caducado o ya se ha usado. Pide uno nuevo con «He olvidado mi contraseña».</p>
            {why && <p className="muted" style={{ fontSize: 12 }}>Detalle: {why}</p>}
            <a className="btn pri" href="/login" style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>Ir a la página de acceso</a>
          </>
        )}
        {state === "ok" && (
          <>
            <p className="muted" style={{ margin: 0 }}>{email ? <>Cuenta: <b style={{ color: "var(--ink)" }}>{email}</b>. </> : null}La usarás para entrar a partir de ahora.</p>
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
