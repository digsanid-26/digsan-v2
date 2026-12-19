/**
 * AI-31 — Teks ditempel terpisah (keputusan AI-00 2026-12-19).
 *
 * Model gambar masih bisa salah eja/posisi teks, jadi gambar dibuat TANPA
 * teks dan judul/subjudul/CTA/disclaimer ditempel server sebagai SVG di atas
 * gambar dasar. Fungsi di sini murni: menghitung tata letak dan menghasilkan
 * SVG. Teks dimasukkan apa adanya (hanya di-escape untuk XML) sehingga
 * ejaannya 100% sama dengan masukan admin, dan disclaimer tidak pernah
 * dipotong/diubah — bila tidak muat, ukurannya yang mengecil.
 */
import type { AdOverlayText, TextSpace } from './ai-prompt-builder.util';

export const AI_LABEL = 'Dibuat dengan AI';

export interface OverlayOptions {
  width: number;
  height: number;
  textSpace: TextSpace;
  text: AdOverlayText;
  palette: string[];
  font?: string | null;
  /** Label kecil "Dibuat dengan AI" (keputusan AI-00) — default true. */
  aiLabel?: boolean;
}

export interface Box { x: number; y: number; w: number; h: number }

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Lebar rata-rata satu karakter terhadap ukuran font (sans-serif tebal). */
const CHAR_W = 0.56;

/** Pecah teks menjadi baris agar muat di lebar `maxW` pada ukuran `size`. Kata tidak pernah diubah. */
export function wrapText(text: string, size: number, maxW: number): string[] {
  const perLine = Math.max(1, Math.floor(maxW / (size * CHAR_W)));
  const lines: string[] = [];
  let cur = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length <= perLine || !cur) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Ukuran font terbesar (≤ max) agar teks muat dalam `maxLines` baris. */
export function fitSize(text: string, maxW: number, max: number, min: number, maxLines: number): { size: number; lines: string[] } {
  for (let size = Math.round(max); size >= min; size -= 1) {
    const lines = wrapText(text, size, maxW);
    if (lines.length <= maxLines && lines.every((l) => l.length * size * CHAR_W <= maxW * 1.02 || l.split(' ').length === 1)) {
      return { size, lines };
    }
  }
  return { size: Math.round(min), lines: wrapText(text, min, maxW) };
}

/** Zona teks sesuai komposisi yang diminta ke model (ruang kosong di gambar). */
export function textZone(width: number, height: number, space: TextSpace): Box {
  const px = Math.round(width * 0.05);
  const py = Math.round(height * 0.07);
  switch (space) {
    case 'left': return { x: px, y: py, w: Math.round(width * 0.42), h: height - 2 * py };
    case 'top': return { x: px, y: py, w: width - 2 * px, h: Math.round(height * 0.32) };
    case 'bottom': return { x: px, y: Math.round(height * 0.62), w: width - 2 * px, h: Math.round(height * 0.3) };
    case 'center': return { x: Math.round(width * 0.14), y: Math.round(height * 0.28), w: Math.round(width * 0.72), h: Math.round(height * 0.44) };
    case 'none': return { x: px, y: Math.round(height * 0.66), w: width - 2 * px, h: Math.round(height * 0.26) };
    case 'right':
    default: return { x: Math.round(width * 0.53), y: py, w: Math.round(width * 0.42), h: height - 2 * py };
  }
}

const HEX = /^#[0-9a-f]{6}$/i;
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Warna teks yang kontras di atas `bg`. */
export const contrastOn = (bg: string): string => (HEX.test(bg) && luminance(bg) > 0.45 ? '#111827' : '#FFFFFF');

export interface OverlayLayout {
  zone: Box;
  headline?: { size: number; lines: string[]; y: number };
  subline?: { size: number; lines: string[]; y: number };
  cta?: { size: number; text: string; x: number; y: number; w: number; h: number };
  disclaimer?: { size: number; lines: string[]; y: number };
}

/** Tata letak murni — dipakai SVG dan diuji terpisah. */
export function layoutOverlay(o: OverlayOptions): OverlayLayout {
  const { width, height } = o;
  const zone = textZone(width, height, o.textSpace);
  const base = Math.min(width, height);
  const layout: OverlayLayout = { zone };
  const pad = Math.round(zone.w * 0.06);
  const innerW = zone.w - 2 * pad;
  let y = zone.y + pad;

  const headline = (o.text.headline ?? '').trim();
  const subline = (o.text.subline ?? '').trim();
  const cta = (o.text.cta ?? '').trim();
  const disclaimer = (o.text.disclaimer ?? '').trim();

  // Disclaimer selalu utuh di bawah lebar penuh; ukurannya mengecil bila panjang.
  if (disclaimer) {
    const dw = width - Math.round(width * 0.1);
    const fit = fitSize(disclaimer, dw, base * 0.032, Math.max(9, base * 0.018), 3);
    const lh = fit.size * 1.25;
    layout.disclaimer = { ...fit, y: height - Math.round(height * 0.03) - lh * (fit.lines.length - 1) };
  }

  const budget = zone.h - 2 * pad;
  if (headline) {
    const fit = fitSize(headline, innerW, Math.min(base * 0.13, budget * 0.42), Math.max(14, base * 0.045), 3);
    y += fit.size;
    layout.headline = { ...fit, y };
    y += fit.size * 1.15 * (fit.lines.length - 1) + fit.size * 0.45;
  }
  if (subline) {
    const fit = fitSize(subline, innerW, base * 0.055, Math.max(11, base * 0.03), 3);
    y += fit.size;
    layout.subline = { ...fit, y };
    y += fit.size * 1.2 * (fit.lines.length - 1) + fit.size * 0.7;
  }
  if (cta) {
    const size = Math.round(Math.max(12, Math.min(base * 0.05, innerW / (cta.length * CHAR_W + 2))));
    const h = Math.round(size * 2.1);
    const w = Math.min(innerW, Math.round(cta.length * size * CHAR_W + size * 2));
    layout.cta = { size, text: cta, x: zone.x + pad, y: Math.round(y + size * 0.2), w, h };
  }
  return layout;
}

/** SVG lengkap seukuran gambar dasar — siap di-composite oleh sharp. */
export function buildOverlaySvg(o: OverlayOptions): string {
  const L = layoutOverlay(o);
  const primary = o.palette.find((c) => HEX.test(c)) ?? '#1E3A5F';
  const accent = o.palette.filter((c) => HEX.test(c))[1] ?? '#D4A943';
  const fam = escapeXml([o.font ? `'${o.font.replace(/'/g, '')}'` : null, "'DejaVu Sans'", 'Arial', 'sans-serif'].filter(Boolean).join(', '));
  const pad = Math.round(L.zone.w * 0.06);
  const tx = L.zone.x + pad;
  const parts: string[] = [];

  const hasZoneText = L.headline || L.subline || L.cta;
  if (hasZoneText) {
    // Latar semi-transparen warna utama merek → teks selalu terbaca di atas foto apa pun.
    parts.push(`<rect x="${L.zone.x}" y="${L.zone.y}" width="${L.zone.w}" height="${L.zone.h}" rx="${Math.round(Math.min(L.zone.w, L.zone.h) * 0.04)}" fill="${primary}" fill-opacity="0.62"/>`);
  }
  const lines = (ls: string[], y: number, size: number, lh: number, weight: number, fill: string, x = tx, anchor = 'start') =>
    ls.map((l, i) => `<text x="${x}" y="${Math.round(y + i * size * lh)}" font-family="${fam}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeXml(l)}</text>`).join('');

  if (L.headline) parts.push(lines(L.headline.lines, L.headline.y, L.headline.size, 1.15, 800, '#FFFFFF'));
  if (L.subline) parts.push(lines(L.subline.lines, L.subline.y, L.subline.size, 1.2, 500, '#F3F4F6'));
  if (L.cta) {
    const c = L.cta;
    parts.push(`<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${Math.round(c.h / 2)}" fill="${accent}"/>`);
    parts.push(`<text x="${c.x + c.w / 2}" y="${Math.round(c.y + c.h / 2 + c.size * 0.36)}" font-family="${fam}" font-size="${c.size}" font-weight="700" fill="${contrastOn(accent)}" text-anchor="middle">${escapeXml(c.text)}</text>`);
  }
  if (L.disclaimer) {
    const d = L.disclaimer;
    const top = d.y - d.size * 1.1;
    const h = o.height - top;
    parts.push(`<rect x="0" y="${Math.round(top)}" width="${o.width}" height="${Math.round(h)}" fill="#000000" fill-opacity="0.45"/>`);
    parts.push(lines(d.lines, d.y, d.size, 1.25, 400, '#FFFFFF', Math.round(o.width / 2), 'middle'));
  }
  if (o.aiLabel !== false) {
    const s = Math.max(9, Math.round(Math.min(o.width, o.height) * 0.022));
    const w = Math.round(AI_LABEL.length * s * 0.55 + s);
    const bottom = L.disclaimer ? L.disclaimer.y - L.disclaimer.size * 1.1 - s * 0.4 : o.height - s * 0.6;
    const x = o.width - w - Math.round(s * 0.6);
    const y = Math.round(bottom - s * 1.5);
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${Math.round(s * 1.5)}" rx="${Math.round(s * 0.4)}" fill="#000000" fill-opacity="0.5"/>`);
    parts.push(`<text x="${x + w / 2}" y="${Math.round(y + s * 1.08)}" font-family="${fam}" font-size="${s}" fill="#FFFFFF" text-anchor="middle">${AI_LABEL}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.height}" viewBox="0 0 ${o.width} ${o.height}">${parts.join('')}</svg>`;
}
