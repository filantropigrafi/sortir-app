import type { DriveFile } from "../types/index";
import type { AlbumDocument, AlbumPage } from "./types";
import { albumWarnings, captionLines, cropGeometry } from "./model";
import { getDriveImageUrl } from "../utils/imageLoader";
import { createZip } from "../utils/export";

export function jpegWithDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw new Error("Data halaman bukan JPEG yang valid.");
  const density = Math.max(1, Math.min(65535, Math.round(dpi)));
  for (let index = 2; index + 18 <= bytes.length;) {
    if (bytes[index] !== 0xff) break;
    const marker = bytes[index + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[index + 2] << 8) | bytes[index + 3];
    if (length < 2 || index + 2 + length > bytes.length) break;
    if (
      marker === 0xe0 &&
      String.fromCharCode(...bytes.slice(index + 4, index + 9)) === "JFIF\0"
    ) {
      const result = bytes.slice(),
        view = new DataView(result.buffer);
      result[index + 11] = 1;
      view.setUint16(index + 12, density);
      view.setUint16(index + 14, density);
      return result;
    }
    index += 2 + length;
  }
  const header = new Uint8Array([
    255,
    224,
    0,
    16,
    74,
    70,
    73,
    70,
    0,
    1,
    1,
    1,
    density >> 8,
    density & 255,
    density >> 8,
    density & 255,
    0,
    0,
  ]);
  const result = new Uint8Array(bytes.length + header.length);
  result.set(bytes.slice(0, 2));
  result.set(header, 2);
  result.set(bytes.slice(2), 2 + header.length);
  return result;
}

export interface RenderedAlbumPage {
  data: Uint8Array;
  width_mm: number;
  height_mm: number;
  warnings: string[];
}
export async function renderAlbumPage(
  page: AlbumPage,
  document: AlbumDocument,
  files: DriveFile[],
  signal: AbortSignal,
): Promise<RenderedAlbumPage> {
  const paper = document.paper,
    widthMm = paper.width_mm + 2 * paper.bleed_mm,
    heightMm = paper.height_mm + 2 * paper.bleed_mm;
  const requested = paper.dpi,
    bounded = Math.min(
      requested,
      Math.sqrt(12000000 / (widthMm * heightMm)) * 25.4,
    );
  const width = Math.round((widthMm / 25.4) * bounded),
    height = Math.round((heightMm / 25.4) * bounded),
    scale = width / widthMm;
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Perangkat tidak mendukung ekspor gambar.");
  const warnings: string[] = [];
  if (bounded < requested - 1)
    warnings.push(
      `Ukuran besar dibatasi ke ${Math.round(bounded)} DPI untuk menjaga memori perangkat.`,
    );
  context.fillStyle = page.template.background;
  context.fillRect(0, 0, width, height);
  for (const slot of page.template.slots) {
    signal.throwIfAborted();
    const placement = page.placements[slot.id];
    if (!placement) continue;
    const file = files.find((item) => item.fileId === placement.photo_id);
    if (!file) throw new Error("Ada foto yang tidak tersedia untuk diekspor.");
    const size = Math.min(
      5000,
      Math.ceil(
        (Math.max(slot.width * paper.width_mm, slot.height * paper.height_mm) /
          25.4) *
          bounded *
          placement.zoom,
      ),
    );
    let bitmap: ImageBitmap;
    try {
      const response = await fetch(
        getDriveImageUrl(file.fileId, Math.max(1200, size)),
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
          referrerPolicy: "no-referrer",
        },
      );
      if (
        !response.ok ||
        !response.headers.get("content-type")?.startsWith("image/")
      )
        throw new Error();
      if (Number(response.headers.get("content-length")) > 40 * 1024 * 1024)
        throw new Error();
      const blob = await response.blob();
      if (blob.size > 40 * 1024 * 1024) throw new Error();
      bitmap = await createImageBitmap(blob);
    } catch {
      if (signal.aborted) throw new Error("Ekspor dibatalkan.");
      throw new Error(
        `Foto ${file.name} belum dapat diunduh untuk ekspor. Periksa koneksi dan izin Drive. Berkas desain JSON tetap dapat diunduh.`,
      );
    }
    try {
      const frameWidth = slot.width * paper.width_mm,
        frameHeight = slot.height * paper.height_mm;
      const geometry = cropGeometry(
        bitmap.width,
        bitmap.height,
        frameWidth,
        frameHeight,
        placement,
      );
      if (25.4 / (geometry.width / bitmap.width) < paper.dpi * 0.9)
        warnings.push(
          `${file.name}: resolusi efektif ${Math.round(25.4 / (geometry.width / bitmap.width))} DPI, di bawah target ${paper.dpi} DPI setelah crop.`,
        );
      context.save();
      context.translate(
        (slot.x * paper.width_mm + paper.bleed_mm) * scale,
        (slot.y * paper.height_mm + paper.bleed_mm) * scale,
      );
      context.beginPath();
      context.rect(0, 0, frameWidth * scale, frameHeight * scale);
      context.clip();
      context.translate(geometry.centerX * scale, geometry.centerY * scale);
      context.rotate((placement.rotation * Math.PI) / 180);
      context.drawImage(
        bitmap,
        (-geometry.width * scale) / 2,
        (-geometry.height * scale) / 2,
        geometry.width * scale,
        geometry.height * scale,
      );
      context.restore();
    } finally {
      bitmap.close();
    }
  }
  if (page.template.caption && page.caption) {
    const box = page.template.caption,
      fontMm = (page.template.font_size * 25.4) / 72;
    context.save();
    const x = (box.x * paper.width_mm + paper.bleed_mm) * scale,
      y = (box.y * paper.height_mm + paper.bleed_mm) * scale,
      w = box.width * paper.width_mm * scale,
      h = box.height * paper.height_mm * scale;
    context.beginPath();
    context.rect(x, y, w, h);
    context.clip();
    context.fillStyle = page.template.text_color;
    context.font = `${fontMm * scale}px Georgia, serif`;
    context.textAlign = box.align;
    context.textBaseline = "alphabetic";
    captionLines(
      page.caption,
      box.width * paper.width_mm,
      page.template.font_size,
    ).forEach((line, index) =>
      context.fillText(
        line,
        box.align === "left" ? x : box.align === "right" ? x + w : x + w / 2,
        y + (index + 1) * fontMm * 1.3 * scale,
      ),
    );
    context.restore();
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.94),
  );
  canvas.width = 1;
  canvas.height = 1;
  if (!blob) throw new Error("Perangkat gagal membuat gambar halaman.");
  return {
    data: jpegWithDpi(new Uint8Array(await blob.arrayBuffer()), bounded),
    width_mm: widthMm,
    height_mm: heightMm,
    warnings,
  };
}
export async function exportAlbum(
  document: AlbumDocument,
  files: DriveFile[],
  format: "pdf" | "jpeg",
  signal: AbortSignal,
  onProgress: (value: number) => void,
) {
  const preflight = albumWarnings(document);
  if (preflight.length) throw new Error(preflight[0]);
  const warnings: string[] = [];
  const images: { name: string; data: Uint8Array }[] = [];
  const { jsPDF } = await import("jspdf");
  const width = document.paper.width_mm + document.paper.bleed_mm * 2,
    height = document.paper.height_mm + document.paper.bleed_mm * 2;
  const pdf =
    format === "pdf"
      ? new jsPDF({
          unit: "mm",
          format: [width, height],
          orientation: width > height ? "landscape" : "portrait",
          compress: true,
        })
      : null;
  pdf?.setProperties({
    title: document.title,
    subject:
      "Album proof sRGB - periksa resolusi, bleed, dan warna sebelum produksi",
    creator: "Sortir Studio - Filantropi Grafi",
  });
  let bytes = 0;
  for (let index = 0; index < document.pages.length; index++) {
    signal.throwIfAborted();
    const rendered = await renderAlbumPage(
      document.pages[index],
      document,
      files,
      signal,
    );
    signal.throwIfAborted();
    warnings.push(
      ...rendered.warnings.map((warning) => `Halaman ${index + 1}: ${warning}`),
    );
    bytes += rendered.data.length;
    if (bytes > 100 * 1024 * 1024)
      throw new Error(
        "Paket melebihi 100 MB. Turunkan DPI atau kurangi halaman lalu coba lagi.",
      );
    if (pdf) {
      if (index)
        pdf.addPage([width, height], width > height ? "landscape" : "portrait");
      pdf.addImage(
        rendered.data,
        "JPEG",
        0,
        0,
        width,
        height,
        undefined,
        "FAST",
      );
    } else
      images.push({
        name: `halaman-${String(index + 1).padStart(3, "0")}.jpg`,
        data: rendered.data,
      });
    onProgress(index + 1);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  const note =
    "Album proof sRGB. Ukuran halaman sudah termasuk margin bleed. Margin bleed berwarna latar; periksa perpanjangan gambar, warna, font dan resolusi bersama percetakan sebelum produksi.\n" +
    warnings.join("\n");
  if (!pdf) {
    images.push({
      name: "CATATAN-EKSPOR.txt",
      data: new TextEncoder().encode(note),
    });
    images.push({
      name: "desain-album.json",
      data: new TextEncoder().encode(JSON.stringify(document, null, 2)),
    });
  }
  return { blob: pdf ? pdf.output("blob") : createZip(images), warnings, note };
}
