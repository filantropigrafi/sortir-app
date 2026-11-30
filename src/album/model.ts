import type { DriveFile } from "../types/index";
import type {
  AlbumDocument,
  AlbumPage,
  AlbumPaper,
  AlbumPlacement,
  AlbumSettings,
  AlbumSlot,
  AlbumTemplate,
} from "./types";
import { BASE_ALBUM_TEMPLATES, DEFAULT_ALBUM_SETTINGS } from "./templates";
export const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));
export function newPage(
  template: AlbumTemplate = BASE_ALBUM_TEMPLATES[1],
): AlbumPage {
  return {
    id: crypto.randomUUID(),
    template: structuredClone(template),
    placements: {},
    caption: "",
  };
}
export function newAlbum(
  title: string,
  photoIds: string[] = [],
): AlbumDocument {
  return {
    schema_version: 1,
    title,
    paper: structuredClone(DEFAULT_ALBUM_SETTINGS.papers[0]),
    photo_ids: [...new Set(photoIds)],
    pages: [newPage()],
  };
}
export const newPlacement = (photo_id: string): AlbumPlacement => ({
  photo_id,
  zoom: 1,
  offset_x: 0,
  offset_y: 0,
  rotation: 0,
});
export function applyTemplate(
  page: AlbumPage,
  template: AlbumTemplate,
): AlbumPage {
  const photos = page.template.slots
    .map((slot) => page.placements[slot.id])
    .filter(Boolean);
  return {
    ...page,
    template: structuredClone(template),
    placements: Object.fromEntries(
      template.slots
        .map((slot, index) => [slot.id, photos[index]])
        .filter((entry): entry is [string, AlbumPlacement] => !!entry[1]),
    ),
  };
}
export function autoLayout(
  document: AlbumDocument,
  template: AlbumTemplate,
  maxPages = 40,
): AlbumDocument {
  if (!document.photo_ids.length)
    throw new Error("Pilih foto untuk album terlebih dahulu.");
  const count = Math.ceil(document.photo_ids.length / template.slots.length);
  if (count > maxPages)
    throw new Error(
      `Foto membutuhkan ${count} halaman, melebihi batas ${maxPages}. Gunakan template dengan lebih banyak bingkai.`,
    );
  const pages = Array.from({ length: count }, () => newPage(template));
  document.photo_ids.forEach((id, index) => {
    const page = pages[Math.floor(index / template.slots.length)];
    page.placements[template.slots[index % template.slots.length].id] =
      newPlacement(id);
  });
  return { ...document, pages };
}
export function validatePaper(paper: AlbumPaper) {
  if (
    !paper ||
    !paper.id ||
    !paper.name?.trim() ||
    ![paper.width_mm, paper.height_mm].every(
      (value) => Number.isFinite(value) && value >= 50 && value <= 1000,
    ) ||
    !Number.isFinite(paper.bleed_mm) ||
    paper.bleed_mm < 0 ||
    paper.bleed_mm > 20 ||
    !Number.isFinite(paper.safe_mm) ||
    paper.safe_mm < 0 ||
    paper.safe_mm > Math.min(paper.width_mm, paper.height_mm) / 4 ||
    ![72, 150, 300].includes(paper.dpi)
  )
    throw new Error("Ukuran kertas, bleed, area aman, atau DPI tidak valid.");
}
export function validateSlot(slot: AlbumSlot) {
  if (
    !slot?.id ||
    ![slot.x, slot.y, slot.width, slot.height].every(Number.isFinite) ||
    slot.x < 0 ||
    slot.y < 0 ||
    slot.width < 0.02 ||
    slot.height < 0.02 ||
    slot.x + slot.width > 1.001 ||
    slot.y + slot.height > 1.001
  )
    throw new Error("Bingkai harus berada di dalam halaman.");
}
export function validateTemplate(template: AlbumTemplate) {
  if (
    !template?.name?.trim() ||
    !template.id ||
    !Array.isArray(template.slots) ||
    !template.slots.length ||
    template.slots.length > 12 ||
    new Set(template.slots.map((slot) => slot.id)).size !==
      template.slots.length ||
    !/^#[0-9a-f]{6}$/i.test(template.background) ||
    !/^#[0-9a-f]{6}$/i.test(template.text_color) ||
    !Number.isFinite(template.font_size) ||
    template.font_size < 8 ||
    template.font_size > 72
  )
    throw new Error(
      "Template membutuhkan nama, warna, 1-12 bingkai, dan ukuran teks 8-72 pt.",
    );
  template.slots.forEach(validateSlot);
  if (template.caption) {
    validateSlot(template.caption);
    if (!["left", "center", "right"].includes(template.caption.align))
      throw new Error("Perataan teks tidak valid.");
  }
}
export function validateAlbumSettings(settings: AlbumSettings) {
  if (
    !settings.papers.length ||
    settings.papers.length > 20 ||
    !Number.isInteger(settings.max_pages) ||
    settings.max_pages < 1 ||
    settings.max_pages > 60 ||
    !settings.papers.some((paper) => paper.id === settings.default_paper_id) ||
    new Set(settings.papers.map((p) => p.id)).size !== settings.papers.length
  )
    throw new Error(
      "Pengaturan album tidak valid. Maksimal 60 halaman dan 20 ukuran kertas.",
    );
  settings.papers.forEach(validatePaper);
}
export function validateAlbum(
  document: AlbumDocument,
  files: DriveFile[],
  maxPages = 60,
  submit = false,
) {
  if (
    !document ||
    document.schema_version !== 1 ||
    typeof document.title !== "string" ||
    !document.title.trim() ||
    document.title.length > 200 ||
    !Array.isArray(document.pages) ||
    !document.pages.length ||
    document.pages.length > maxPages ||
    !Array.isArray(document.photo_ids) ||
    document.photo_ids.length > 3000 ||
    new Set(document.photo_ids).size !== document.photo_ids.length
  )
    throw new Error("Judul, jumlah halaman, atau pilihan album tidak valid.");
  validatePaper(document.paper);
  const ids = new Set(files.map((file) => file.fileId));
  if (document.photo_ids.some((id) => !ids.has(id)))
    throw new Error("Ada foto album yang tidak tersedia di galeri.");
  if (
    new Set(document.pages.map((page) => page.id)).size !==
    document.pages.length
  )
    throw new Error("ID halaman duplikat.");
  for (const page of document.pages) {
    validateTemplate(page.template);
    if (typeof page.caption !== "string" || page.caption.length > 2000)
      throw new Error("Teks halaman terlalu panjang.");
    for (const [slotId, photo] of Object.entries(page.placements)) {
      if (
        !page.template.slots.some((slot) => slot.id === slotId) ||
        !ids.has(photo.photo_id) ||
        !document.photo_ids.includes(photo.photo_id) ||
        !Number.isFinite(photo.zoom) ||
        photo.zoom < 1 ||
        photo.zoom > 4 ||
        ![photo.offset_x, photo.offset_y].every(
          (value) => Number.isFinite(value) && value >= -1 && value <= 1,
        ) ||
        ![0, 90, 180, 270].includes(photo.rotation)
      )
        throw new Error("Posisi, crop, atau foto dalam bingkai tidak valid.");
    }
    if (submit && page.template.slots.some((slot) => !page.placements[slot.id]))
      throw new Error(
        "Isi semua bingkai atau ganti template sebelum mengirim album.",
      );
  }
  if (new TextEncoder().encode(JSON.stringify(document)).length > 350000)
    throw new Error("Desain terlalu besar. Kurangi halaman atau panjang teks.");
}
export function cropGeometry(
  imageWidth: number,
  imageHeight: number,
  frameWidth: number,
  frameHeight: number,
  photo: AlbumPlacement,
) {
  const rotated = photo.rotation % 180 !== 0;
  const width = rotated ? imageHeight : imageWidth,
    height = rotated ? imageWidth : imageHeight;
  const scale = Math.max(frameWidth / width, frameHeight / height) * photo.zoom;
  return {
    width: imageWidth * scale,
    height: imageHeight * scale,
    centerX:
      frameWidth / 2 +
      (photo.offset_x * Math.max(0, width * scale - frameWidth)) / 2,
    centerY:
      frameHeight / 2 +
      (photo.offset_y * Math.max(0, height * scale - frameHeight)) / 2,
  };
}
export function captionLines(text: string, widthMm: number, fontSize: number) {
  const max = Math.max(
    1,
    Math.floor(widthMm / (((fontSize * 25.4) / 72) * 0.55)),
  );
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if ((line ? line.length + 1 : 0) + word.length > max && line) {
        lines.push(line);
        line = "";
      }
      if (word.length > max) {
        if (line) {
          lines.push(line);
          line = "";
        }
        for (let i = 0; i < word.length; i += max) {
          const chunk = word.slice(i, i + max);
          if (chunk.length === max) lines.push(chunk);
          else line = chunk;
        }
      } else line += (line ? " " : "") + word;
    }
    lines.push(line);
  }
  return lines;
}
export function albumWarnings(document: AlbumDocument) {
  const warnings: string[] = [];
  document.pages.forEach((page, index) => {
    const empty = page.template.slots.filter(
      (slot) => !page.placements[slot.id],
    ).length;
    if (empty) warnings.push(`Halaman ${index + 1}: ${empty} bingkai kosong.`);
    if (page.caption && !page.template.caption)
      warnings.push(
        `Halaman ${index + 1}: template ini tidak menampilkan teks. Pilih template cerita.`,
      );
    if (
      page.template.caption &&
      page.caption.trim() &&
      ((captionLines(
        page.caption,
        page.template.caption.width * document.paper.width_mm,
        page.template.font_size,
      ).length *
        page.template.font_size *
        25.4) /
        72) *
        1.3 >
        page.template.caption.height * document.paper.height_mm
    )
      warnings.push(
        `Halaman ${index + 1}: teks melebihi kotak. Pendekkan teks atau perbesar area teks.`,
      );
  });
  return warnings;
}

export function stableAlbumJson(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
        )
      : item,
  );
}
export function samePaper(
  a: AlbumPaper | undefined,
  b: AlbumPaper | undefined,
) {
  return (
    !!a &&
    !!b &&
    (
      ["id", "width_mm", "height_mm", "bleed_mm", "safe_mm", "dpi"] as const
    ).every((key) => a[key] === b[key])
  );
}
