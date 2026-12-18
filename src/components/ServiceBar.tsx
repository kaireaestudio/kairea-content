"use client";
import { useState } from "react";
import type { Client } from "@/lib/constants";
import { NetBadge } from "./ui";

const fmt = (d: string) => new Date(d + "T00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

// Servicio contratado: lo ven Kairea y el cliente; solo el admin lo edita (desde la ficha).
export default function ServiceBar({ client, onEdit }: { client: Client; onEdit?: () => void }) {
  const [open, setOpen] = useState(false);
  const { service_name: name, service_period: period, service_start: start, service_end: end, service_details: details } = client;
  const hasAny = name || period || start || end || details || client.networks.length;
  if (!hasAny && !onEdit) return null;

  let state = "";
  const today = new Date(new Date().toDateString());
  if (start && new Date(start + "T00:00") > today) {
    state = "Empieza el " + fmt(start);
  } else if (end) {
    const days = Math.round((new Date(end + "T00:00").getTime() - today.getTime()) / 86400000);
    state = days < 0 ? "Finalizado" : days === 0 ? "Termina hoy" : `Activo · quedan ${days} ${days === 1 ? "día" : "días"}`;
  } else if (start) {
    state = "Activo";
  }

  return (
    <div className="svc">
      <div className="svc-row">
        <span className="svc-k">Servicio</span>
        {hasAny ? (
          <>
            {name && <strong>{name}</strong>}
            {period && <span className="svc-pill">{period}</span>}
            {(start || end) && <span>{start ? fmt(start) : "…"} → {end ? fmt(end) : "sin fecha de fin"}</span>}
            {state && <span className={"svc-st" + (state === "Finalizado" ? " off" : "")}>{state}</span>}
            {client.networks.length > 0 && <span className="nbs">{client.networks.map((k) => <NetBadge key={k} k={k} />)}</span>}
          </>
        ) : <span className="muted">Aún no hay datos del servicio.</span>}
        <span className="svc-sp" />
        {details && <button className="svc-btn" onClick={() => setOpen(!open)}>{open ? "Ocultar" : "Qué incluye"}</button>}
        {onEdit && <button className="svc-btn" onClick={onEdit}>Editar</button>}
      </div>
      {open && details && <div className="svc-det">{details}</div>}
    </div>
  );
}
