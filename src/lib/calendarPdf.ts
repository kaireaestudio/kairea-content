"use client";
import type { jsPDF as JsPDF } from "jspdf";
import { cap, netOf, statusOf, ymd, type Post } from "@/lib/constants";

// PDF tipo presentación (A4 apaisado): portada, vista del mes y una diapositiva por publicación.

const W = 297, H = 210;
const BG: [number, number, number] = [13, 13, 14];
const S1: [number, number, number] = [22, 22, 24];
const S2: [number, number, number] = [31, 31, 34];
const LINE: [number, number, number] = [42, 42, 46];
const INK: [number, number, number] = [243, 241, 238];
const MUT: [number, number, number] = [154, 152, 147];
const OR: [number, number, number] = [255, 106, 26];

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
// Las fuentes estándar del PDF no tienen emojis: se quitan para que no salgan símbolos raros.
const clean = (s: string) =>
  (s || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF–—•…€]/g, "").replace(/[ \t]+\n/g, "\n").trim();

type Img = { data: string; w: number; h: number } | null;

async function loadImage(url?: string): Promise<Img> {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const max = 1400;
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#1f1f22";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

function fill(doc: JsPDF, c: [number, number, number]) { doc.setFillColor(c[0], c[1], c[2]); }
function color(doc: JsPDF, c: [number, number, number]) { doc.setTextColor(c[0], c[1], c[2]); }

function page(doc: JsPDF, n: number, total: number, label: string) {
  fill(doc, BG); doc.rect(0, 0, W, H, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(11); color(doc, INK);
  doc.text("Kairea", 14, H - 9);
  color(doc, OR); doc.text(".", 14 + doc.getTextWidth("Kairea"), H - 9);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); color(doc, MUT);
  doc.text(clean(label), W / 2, H - 9, { align: "center" });
  doc.text(`${n} / ${total}`, W - 14, H - 9, { align: "right" });
}

function chip(doc: JsPDF, x: number, y: number, text: string, c: [number, number, number]) {
  doc.setFont("helvetica", "bold"); doc.setFontSize(8);
  const w = doc.getTextWidth(text) + 5;
  doc.setFillColor(Math.round(c[0] * 0.25 + BG[0] * 0.75), Math.round(c[1] * 0.25 + BG[1] * 0.75), Math.round(c[2] * 0.25 + BG[2] * 0.75));
  doc.setDrawColor(c[0], c[1], c[2]);
  doc.roundedRect(x, y - 4, w, 6, 1.5, 1.5, "FD");
  color(doc, c); doc.text(text, x + 2.5, y);
  return w + 2;
}

function fitImage(doc: JsPDF, img: Img, x: number, y: number, bw: number, bh: number, fallback: string) {
  fill(doc, S2); doc.roundedRect(x, y, bw, bh, 3, 3, "F");
  if (!img) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); color(doc, MUT);
    doc.text(clean(fallback), x + bw / 2, y + bh / 2, { align: "center", baseline: "middle" });
    return;
  }
  const k = Math.min(bw / img.w, bh / img.h);
  const w = img.w * k, h = img.h * k;
  doc.addImage(img.data, "JPEG", x + (bw - w) / 2, y + (bh - h) / 2, w, h, undefined, "FAST");
}

export async function downloadCalendarPdf(opts: {
  posts: Post[];
  month: Date;
  clientName: string;
  clientNames?: Record<string, string>;
  onProgress?: (t: string) => void;
}) {
  const { jsPDF } = await import("jspdf");
  const { month, clientName, clientNames, onProgress } = opts;
  const mLabel = cap(month.toLocaleDateString("es-ES", { month: "long", year: "numeric" }));
  const posts = opts.posts
    .filter((p) => { const d = new Date(p.publish_date + "T00:00"); return d.getMonth() === month.getMonth() && d.getFullYear() === month.getFullYear(); })
    .sort((a, b) => (a.publish_date + (a.publish_time ?? "")).localeCompare(b.publish_date + (b.publish_time ?? "")));

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const total = 2 + posts.length;
  const footer = `${clientName} · ${mLabel}`;

  // 1 · Portada
  fill(doc, BG); doc.rect(0, 0, W, H, "F");
  fill(doc, OR); doc.rect(0, 0, 8, H, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); color(doc, INK);
  doc.text("Kairea", 24, 28); color(doc, OR); doc.text(".", 24 + doc.getTextWidth("Kairea"), 28);
  doc.setFontSize(12); color(doc, MUT); doc.setFont("helvetica", "normal");
  doc.text("Calendario de contenidos", 24, 78);
  doc.setFont("helvetica", "bold"); doc.setFontSize(40); color(doc, INK);
  doc.text(doc.splitTextToSize(clean(clientName), 240).slice(0, 2), 24, 96);
  doc.setFontSize(26); color(doc, OR);
  doc.text(mLabel, 24, clientName.length > 28 ? 130 : 114);
  const nets = [...new Set(posts.flatMap((p) => p.networks))];
  const byStatus = (k: string) => posts.filter((p) => p.status === k).length;
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); color(doc, MUT);
  const stats = [
    [String(posts.length), "publicaciones"],
    [String(byStatus("revision")), "por revisar"],
    [String(byStatus("aprobada") + byStatus("publicada")), "aprobadas"],
  ];
  stats.forEach(([n, l], i) => {
    const x = 24 + i * 52;
    doc.setFont("helvetica", "bold"); doc.setFontSize(24); color(doc, INK); doc.text(n, x, 165);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); color(doc, MUT); doc.text(l, x, 172);
  });
  let nx = 24;
  nets.forEach((k) => { const n = netOf(k); nx += chip(doc, nx, 186, n.n, hex(n.c)); });
  doc.setFontSize(8.5); color(doc, MUT);
  doc.text(`Generado el ${new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" })}`, W - 14, H - 9, { align: "right" });

  // 2 · Vista del mes
  doc.addPage(); page(doc, 2, total, footer);
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); color(doc, INK);
  doc.text(mLabel, 14, 20);
  const gx = 14, gy = 28, gw = W - 28, gh = H - 46;
  const y0 = month.getFullYear(), m0 = month.getMonth();
  const off = (new Date(y0, m0, 1).getDay() + 6) % 7;
  const days = new Date(y0, m0 + 1, 0).getDate();
  const rows = Math.ceil((off + days) / 7);
  const cw = gw / 7, headH = 7, ch = (gh - headH) / rows;
  ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].forEach((d, i) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); color(doc, MUT);
    doc.text(d, gx + i * cw + 2, gy + 5);
  });
  for (let i = 0; i < rows * 7; i++) {
    const day = i - off + 1;
    const x = gx + (i % 7) * cw, y = gy + headH + Math.floor(i / 7) * ch;
    fill(doc, day >= 1 && day <= days ? S1 : BG);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.rect(x, y, cw, ch, "FD");
    if (day < 1 || day > days) continue;
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); color(doc, MUT);
    doc.text(String(day), x + 2, y + 4.5);
    const key = ymd(new Date(y0, m0, day));
    const ps = posts.filter((p) => p.publish_date === key);
    let ly = y + 9;
    ps.slice(0, Math.max(1, Math.floor((ch - 8) / 6.5))).forEach((p) => {
      const sc = hex(statusOf(p.status).c);
      fill(doc, sc); doc.circle(x + 3, ly - 1.1, 0.9, "F");
      doc.setFont("helvetica", "normal"); doc.setFontSize(6.5); color(doc, INK);
      const t = clean((p.publish_time ? p.publish_time.slice(0, 5) + " " : "") + p.title);
      doc.text(doc.splitTextToSize(t, cw - 7)[0], x + 5, ly);
      ly += 6.5;
    });
    if (ps.length > Math.max(1, Math.floor((ch - 8) / 6.5))) {
      doc.setFontSize(6); color(doc, MUT); doc.text(`+${ps.length - Math.floor((ch - 8) / 6.5)} más`, x + 5, ly);
    }
  }

  // 3 · Una diapositiva por publicación
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    onProgress?.(`Preparando ${i + 1} de ${posts.length}…`);
    doc.addPage(); page(doc, 3 + i, total, footer);
    const assets = (p.post_assets ?? []).filter((a) => !(a.mime || "").startsWith("video"));
    const hasVideo = (p.post_assets ?? []).some((a) => (a.mime || "").startsWith("video"));
    const main = await loadImage(assets[0]?.url);
    const ix = 14, iy = 16, ih = assets.length > 1 ? 140 : 168, iw = ih * 0.8;
    fitImage(doc, main, ix, iy, iw, ih, hasVideo && !main ? "Vídeo" : p.format);
    if (assets.length > 1) {
      const tw = (iw - 6) / 4;
      for (let j = 1; j < Math.min(assets.length, 5); j++) {
        const t = await loadImage(assets[j].url);
        fitImage(doc, t, ix + (j - 1) * (tw + 2), iy + ih + 3, tw, 25, String(j + 1));
      }
    }
    const rx = ix + iw + 14, rw = W - rx - 14;
    let y = 24;
    const d = new Date(p.publish_date + "T00:00");
    doc.setFont("helvetica", "normal"); doc.setFontSize(10); color(doc, OR);
    doc.text(clean(cap(d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })) + (p.publish_time ? " · " + p.publish_time.slice(0, 5) : "")), rx, y);
    y += 10;
    if (clientNames && clientNames[p.client_id]) {
      doc.setFontSize(9); color(doc, MUT); doc.text(clean(clientNames[p.client_id]), rx, y - 3); y += 3;
    }
    doc.setFont("helvetica", "bold"); doc.setFontSize(20); color(doc, INK);
    const tl = doc.splitTextToSize(clean(p.title), rw).slice(0, 2);
    doc.text(tl, rx, y); y += tl.length * 8 + 3;
    let cx = rx;
    cx += chip(doc, cx, y, statusOf(p.status).n, hex(statusOf(p.status).c));
    cx += chip(doc, cx, y, p.format, MUT);
    p.networks.forEach((k) => { const n = netOf(k); cx += chip(doc, cx, y, n.n, hex(n.c)); });
    y += 10;
    fill(doc, S1); doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    const boxH = H - 22 - y;
    doc.roundedRect(rx, y, rw, boxH, 3, 3, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); color(doc, MUT);
    doc.text("TEXTO DE LA PUBLICACIÓN", rx + 6, y + 8);
    doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); color(doc, INK);
    const lines: string[] = doc.splitTextToSize(clean(p.copy) || "Sin texto todavía.", rw - 12);
    const maxLines = Math.floor((boxH - 16) / 5);
    const shown = lines.length > maxLines ? [...lines.slice(0, maxLines - 1), "…"] : lines;
    doc.text(shown, rx + 6, y + 15, { lineHeightFactor: 1.35 });
  }
  onProgress?.("");
  const safe = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9 ._-]+/g, "").trim();
  doc.save(`Calendario ${safe(clientName)} ${safe(mLabel)}.pdf`);
}
