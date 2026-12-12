"use client";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/env";
import { useEffect, useMemo, useState } from "react";
import { createClient as createSbClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

function explain(message: string) {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Email o contraseña incorrectos. Si no recuerdas la contraseña, pulsa «He olvidado mi contraseña».";
  if (m.includes("email not confirmed")) return "Tu email aún no está confirmado. Pulsa «He olvidado mi contraseña» para recibir un enlace.";
  if (m.includes("rate limit")) return "Se han enviado demasiados emails en poco tiempo. Espera una hora y vuelve a intentarlo.";
  if (m.includes("fetch") || m.includes("network")) return "No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.";
  return "No se ha podido completar: " + message;
}

export default function LoginPage() {
  const supabase = useMemo(() => createClient(), []);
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
    const mail = email.trim().toLowerCase();
    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
      if (error) {
        setMsg({ t: explain(error.message) });
        setBusy(false);
        return;
      }
      window.location.href = "/";
    } else {
      // Flujo "implícito": el enlace del email funciona en cualquier navegador o dispositivo
      const c = createSbClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { error } = await c.auth.resetPasswordForEmail(mail, { redirectTo: `${window.location.origin}/crear-contrasena` });
      setMsg(error ? { t: explain(error.message) } : { t: "Listo. Revisa tu email (también Spam) y pulsa el enlace: puedes abrirlo desde cualquier navegador o desde el móvil.", ok: true });
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form className="authCard f" onSubmit={submit}>
        <div className="logo">Kairea<b>.</b></div>
        <h1>{mode === "login" ? "Entrar" : "Recuperar contraseña"}</h1>
        <p className="muted" style={{ margin: 0 }}>{mode === "login" ? "Accede a tu calendario de contenidos." : "Te enviaremos un enlace a tu email para crear una contraseña nueva."}</p>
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
