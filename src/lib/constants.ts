export type Role = "admin" | "collaborator" | "client";
export type Status = "borrador" | "revision" | "cambios" | "aprobada" | "publicada";

export const STATUSES: { k: Status; n: string; c: string }[] = [
  { k: "borrador", n: "Borrador", c: "#7c7a75" },
  { k: "revision", n: "Pendiente de revisión", c: "#ff8c4d" },
  { k: "cambios", n: "Cambios solicitados", c: "#e5484d" },
  { k: "aprobada", n: "Aprobada", c: "#30a46c" },
  { k: "publicada", n: "Publicada", c: "#3e8ef7" },
];
export const statusOf = (k: string) => STATUSES.find((s) => s.k === k) ?? STATUSES[0];

export const NETWORKS = [
  { k: "IG", n: "Instagram", c: "#e1306c" },
  { k: "FB", n: "Facebook", c: "#1877f2" },
  { k: "TT", n: "TikTok", c: "#20c5c0" },
  { k: "IN", n: "LinkedIn", c: "#3b82c4" },
  { k: "BL", n: "Blog", c: "#ff6a1a" },
];
export const netOf = (k: string) => NETWORKS.find((n) => n.k === k) ?? NETWORKS[0];

export const FORMATS = ["Imagen", "Carrusel", "Reel", "Stories", "Vídeo", "Artículo de blog"];

export const FILE_CATS = ["Logos", "Tipografías", "Imágenes", "Vídeos", "Documentos", "Otros"];

export function detectCategory(name: string, type: string) {
  const e = (name.split(".").pop() || "").toLowerCase();
  if (["ttf", "otf", "woff", "woff2"].includes(e) || /font/i.test(name)) return "Tipografías";
  if (/logo/i.test(name) || ["ai", "eps"].includes(e)) return "Logos";
  if (type.startsWith("image/")) return "Imágenes";
  if (type.startsWith("video/")) return "Vídeos";
  if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "odt", "csv", "key", "pages"].includes(e)) return "Documentos";
  return "Otros";
}

export type Client = {
  id: string;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  networks: string[];
  active: boolean;
  service_name?: string | null;
  service_period?: string | null;
  service_start?: string | null;
  service_end?: string | null;
  service_details?: string | null;
};

export const SERVICE_PERIODS = ["Mensual", "Trimestral", "Semestral", "Anual", "Puntual"];

export type Folder = { id: string; client_id: string; name: string; created_by: string | null; created_at: string };

export type Asset = { id: string; post_id: string; client_id: string; path: string; mime: string | null; position: number; url?: string };

export type Post = {
  id: string;
  client_id: string;
  title: string;
  publish_date: string;
  publish_time: string | null;
  networks: string[];
  format: string;
  copy: string;
  client_request: string;
  status: Status;
  approved_at: string | null;
  post_assets?: Asset[];
};

export type PostComment = {
  id: string;
  post_id: string;
  author_id: string | null;
  from_kairea: boolean;
  kind: "comment" | "approve" | "changes" | "status";
  body: string | null;
  old_status: Status | null;
  new_status: Status | null;
  created_at: string;
};

export type ClientFile = {
  id: string;
  client_id: string;
  path: string;
  name: string;
  mime: string | null;
  size: number | null;
  category: string | null;
  note: string | null;
  uploaded_by: string | null;
  seen_by_kairea: boolean;
  from_kairea: boolean;
  folder_id: string | null;
  created_at: string;
};

export type Message = {
  id: string;
  client_id: string;
  author_id: string | null;
  from_kairea: boolean;
  body: string;
  seen_by_kairea: boolean;
  created_at: string;
};

export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtSize = (b: number | null) => (!b ? "" : b > 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
export const safeName = (n: string) => n.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-120);

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
  if (s < 300) return "ahora mismo";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days <= 1) return "ayer";
  if (days < 30) return `hace ${days} días`;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}
