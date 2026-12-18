// Lee una carpeta del ordenador y la convierte en publicaciones fechadas para un mes.
//
// Formas de organizar la carpeta que entiende (se pueden mezclar):
//  · Una subcarpeta por publicación, con la fecha en el nombre: "05 - Promo enero/", "2027-01-05/", "5 de enero/"…
//    Todo lo que hay dentro es esa publicación: 1 imagen = Imagen, varias = Carrusel, un vídeo = Reel.
//  · Archivos sueltos con la fecha en el nombre: "05.jpg", "05_2.jpg", "2027-01-12 reel.mp4"…
//    Los archivos sueltos con la misma fecha forman una sola publicación.
//  · Un .txt dentro de la publicación (o con la misma fecha) se usa como texto/caption.

export type ImportFile = { file: File; rel: string };
export type Draft = {
  key: string;
  title: string;
  date: string; // YYYY-MM-DD o "" si no se ha encontrado fecha
  format: string;
  copy: string;
  media: File[];
  txt: File[];
  include: boolean;
};

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6,
  jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, set: 9, setiembre: 9, oct: 10, octubre: 10,
  nov: 11, noviembre: 11, dic: 12, diciembre: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");
const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const isMedia = (f: File) => /^(image|video)\//.test(f.type) || /\.(jpe?g|png|gif|webp|heic|heif|avif|mp4|mov|m4v|webm)$/i.test(f.name);
export const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
const isTxt = (f: File) => /\.(txt|md)$/i.test(f.name);
const ignored = (rel: string) => rel.split("/").some((p) => p.startsWith(".") || p === "__MACOSX") || /(^|\/)(Thumbs\.db|desktop\.ini)$/i.test(rel);

function valid(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(y, m, 0).getDate();
}

/** Busca una fecha en un texto. year/month = mes que se está importando (para cuando solo aparece el día). */
export function findDate(raw: string, year: number, month: number): { date: string; rest: string } | null {
  const s = strip(raw.replace(/\.[a-z0-9]{2,4}$/i, ""));
  const tries: [RegExp, (m: RegExpMatchArray) => [number, number, number]][] = [
    [/(?<!\d)(20\d{2})[-_. ]?(\d{1,2})[-_. ]?(\d{1,2})(?!\d)/, (m) => [+m[1], +m[2], +m[3]]], // 2027-01-05 · 20270105
    [/(?<!\d)(\d{1,2})[-_.\/](\d{1,2})[-_.\/](20\d{2}|\d{2})(?!\d)/, (m) => [m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]]], // 05-01-2027
    [/(?<!\d)(\d{1,2})\s*(?:de\s+)?([a-z]{3,10})(?:\s+(?:de\s+)?(20\d{2}))?/, (m) => [m[3] ? +m[3] : year, MONTHS[m[2]] ?? 0, +m[1]]], // 5 de enero
    // 05-01 · 05.01 (solo si es el mes que se importa: así "26_2" o "26-2" se leen como día 26, imagen 2)
    [/(?<!\d)(\d{1,2})[-.\/](\d{1,2})(?![\d])/, (m) => (+m[2] === month ? [year, +m[2], +m[1]] : [0, 0, 0])],
    [/^(?:dia\s*)?(\d{1,2})(?!\d)/, (m) => [year, month, +m[1]]], // 05 · 5_post · día 5
  ];
  for (const [re, get] of tries) {
    const m = s.match(re);
    if (!m) continue;
    const [y, mo, d] = get(m);
    if (!valid(y, mo, d)) continue;
    const rest = (s.slice(0, m.index) + " " + s.slice((m.index ?? 0) + m[0].length)).replace(/^(?:dia)\b/, "");
    return { date: `${y}-${pad(mo)}-${pad(d)}`, rest };
  }
  return null;
}

const natural = (a: File, b: File) => a.name.localeCompare(b.name, "es", { numeric: true, sensitivity: "base" });

function cleanTitle(rest: string, fallback: string) {
  const t = rest.replace(/[_\-.]+/g, " ").replace(/\b(\d{1,2}|copia|copy|final)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return fallback;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function formatFor(media: File[]) {
  if (media.some(isVideo)) return "Reel";
  return media.length > 1 ? "Carrusel" : "Imagen";
}

/** Agrupa los archivos de la carpeta en borradores de publicación. */
export function buildDrafts(files: ImportFile[], year: number, month: number): Draft[] {
  const groups = new Map<string, { title: string; date: string; files: File[] }>();
  for (const { file, rel } of files) {
    if (ignored(rel)) continue;
    if (!isMedia(file) && !isTxt(file)) continue;
    const parts = rel.split("/").filter(Boolean);
    // parts[0] es la carpeta elegida. Si hay subcarpeta, la publicación es la subcarpeta de primer nivel.
    const inSub = parts.length >= 3;
    let key: string, title: string, date: string;
    if (inSub) {
      const sub = parts[1];
      const found = findDate(sub, year, month) ?? findDate(file.name, year, month);
      key = "d:" + sub;
      date = found?.date ?? "";
      title = cleanTitle(found ? findDate(sub, year, month)?.rest ?? sub : sub, "Publicación");
    } else {
      const found = findDate(file.name, year, month);
      date = found?.date ?? "";
      key = date ? "f:" + date : "x:" + file.name;
      title = cleanTitle(found?.rest ?? file.name.replace(/\.[^.]+$/, ""), "Publicación");
    }
    const g = groups.get(key) ?? { title, date, files: [] };
    if (!groups.has(key)) groups.set(key, g);
    else if (g.title === "Publicación" && title !== "Publicación") g.title = title;
    g.files.push(file);
  }
  const drafts: Draft[] = [];
  for (const [key, g] of groups) {
    const media = g.files.filter(isMedia).sort(natural);
    const txt = g.files.filter(isTxt).sort(natural);
    if (!media.length && !txt.length) continue;
    drafts.push({ key, title: g.title, date: g.date, format: formatFor(media), copy: "", media, txt, include: !!g.date && media.length > 0 });
  }
  return drafts.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.title.localeCompare(b.title, "es"));
}
