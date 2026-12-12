"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [msg, setMsg] = useState<{ t: string; ok?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Enlaces de invitación o recuperación que llegan aquí (con el token en la URL): a crear contraseña
  useEffect(() => {
    const h = window.location.hash;
    const q = window.location.search;
    if (/access_token=|type=(invite|recovery)/.test(h) || /[?&]code=/.test(q)) {
      window.location.replace("/crear-contrasena" + q + h);
    } else if (/error_description=/.test(h)) {
      setMsg({ t: "El enlace ha caducado o ya se ha usado. Pide uno nuevo con «He olvidado mi contraseña»." });
    }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setMsg({ t: "Email o contraseña incorrectos." });
        setBusy(false);
        return;
      }
      window.location.href = "/";
    } else {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/crear-contrasena`,
      });
      setMsg(error ? { t: "No se ha podido enviar el email. Inténtalo de nuevo." } : { t: "Si el email existe, te hemos enviado un enlace para crear una contraseña nueva.", ok: true });
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form className="authCard f" onSubmit={submit}>
        <div className="logo">Kairea<b>.</b></div>
        <h1>{mode === "login" ? "Entrar" : "Recuperar contraseña"}</h1>
        <p className="muted" style={{ margin: 0 }}>{mode === "login" ? "Accede a tu calendario de contenidos." : "Te enviaremos un enlace a tu email."}</p>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode === "login" && (
          <>
            <label htmlFor="pw">Contraseña</label>
            <input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </>
        )}
        {msg && <p className={msg.ok ? "muted" : "err"} style={{ marginBottom: 0 }}>{msg.t}</p>}
        <button className="btn pri" disabled={busy}>{busy ? "Un momento…" : mode === "login" ? "Entrar" : "Enviar enlace"}</button>
        <button type="button" className="linkBtn" onClick={() => { setMode(mode === "login" ? "reset" : "login"); setMsg(null); }}>
          {mode === "login" ? "He olvidado mi contraseña" : "Volver a entrar"}
        </button>
      </form>
    </main>
  );
}
