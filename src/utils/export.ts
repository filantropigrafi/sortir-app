import { photoNote } from "./photoNotes";
import type { DriveFile, PhotoSession } from "../types/index";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${(/^[=+@\-\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""')}"`;
}
export function selectionCsv(session: PhotoSession) {
  const ids = new Set(session.selected_files);
  return (
    "\uFEFF" +
    [
      ["Nama file", "ID foto", "Rating", "Catatan", "Versi pilihan", "Editor"],
      ...session.drive_files
        .filter((file) => ids.has(file.fileId))
        .map((file) => [
          file.name,
          file.fileId,
          session.submitted_reviews?.[file.fileId]?.rating || 0,
          photoNote(session.submitted_comments ?? session.comments, file),
          session.selection_revision || 0,
          session.assigned_editor || "",
        ]),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n")
  );
}
export function exportSelection(session: PhotoSession, format: "csv" | "txt") {
  const text =
    format === "csv"
      ? selectionCsv(session)
      : session.drive_files
          .filter((file) => session.selected_files.includes(file.fileId))
          .map((file) => file.name)
          .join("\r\n");
  downloadBlob(
    new Blob([text], {
      type:
        format === "csv"
          ? "text/csv;charset=utf-8"
          : "text/plain;charset=utf-8",
    }),
    `pilihan-${session.access_code}.${format}`,
  );
}
export const originalDownloadUrl = (file: DriveFile) =>
  `https://drive.google.com/uc?export=download&id=${encodeURIComponent(file.fileId)}`;

// ZIP32, stored entries. No recompression: camera images are already compressed.
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function createZip(files: { name: string; data: Uint8Array }[]): Blob {
  const parts: BlobPart[] = [],
    central: BlobPart[] = [];
  let offset = 0,
    centralSize = 0;
  if (files.length > 65535)
    throw new Error("Terlalu banyak file untuk satu paket ZIP.");
  const names = new Set<string>();
  files.forEach((file, index) => {
    let safe =
      file.name.replace(/[\\/\x00-\x1f]/g, "_").replace(/^\.+/, "_") || "foto";
    if (names.has(safe)) safe = `${index + 1}-${safe}`;
    while (names.has(safe)) safe = "_" + safe;
    names.add(safe);
    const name = new TextEncoder().encode(safe),
      crc = crc32(file.data);
    if (name.length > 65535) throw new Error("Nama file terlalu panjang.");
    const local = new Uint8Array(30 + name.length),
      view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x800, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    const header = new Uint8Array(46 + name.length),
      cv = new DataView(header.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    header.set(name, 46);
    parts.push(local, file.data as Uint8Array<ArrayBuffer>);
    central.push(header);
    offset += local.length + file.data.length;
    centralSize += header.length;
    if (offset + centralSize > 0xffffffff)
      throw new Error("Paket terlalu besar. Gunakan folder Drive.");
  });
  const end = new Uint8Array(22),
    ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
