import type { AlbumTemplate, AlbumSettings, AlbumSlot } from "./types";
const slot = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
): AlbumSlot => ({ id, x, y, width, height });
const grid = (
  columns: number,
  rows: number,
  margin = 0.06,
  gap = 0.025,
  bottom = 0.06,
) =>
  Array.from({ length: columns * rows }, (_, i) =>
    slot(
      `slot-${i + 1}`,
      margin + (i % columns) * ((1 - 2 * margin + gap) / columns),
      margin + Math.floor(i / columns) * ((1 - margin - bottom + gap) / rows),
      (1 - 2 * margin - gap * (columns - 1)) / columns,
      (1 - margin - bottom - gap * (rows - 1)) / rows,
    ),
  );
const template = (
  id: string,
  name: string,
  slots: AlbumSlot[],
  category = "Editorial",
  caption?: AlbumTemplate["caption"],
): AlbumTemplate => ({
  id,
  name,
  slots,
  category,
  ...(caption ? { caption } : {}),
  background: "#fbf7f1",
  text_color: "#4b392d",
  font_size: 16,
  version: 1,
  enabled: true,
});
const caption = {
  ...slot("caption", 0.08, 0.82, 0.84, 0.12),
  align: "center" as const,
};
export const BASE_ALBUM_TEMPLATES: AlbumTemplate[] = [
  template(
    "earth-full",
    "01 - Foto penuh",
    [slot("hero", 0, 0, 1, 1)],
    "Satu foto",
  ),
  template("earth-frame", "02 - Bingkai klasik", grid(1, 1, 0.08), "Satu foto"),
  template("earth-diptych", "03 - Dua sejajar", grid(2, 1), "Dua foto"),
  template("earth-stacked", "04 - Dua bertingkat", grid(1, 2), "Dua foto"),
  template("earth-three-columns", "05 - Triptych", grid(3, 1), "Tiga foto"),
  template("earth-three-rows", "06 - Tiga cerita", grid(1, 3), "Tiga foto"),
  template(
    "earth-hero-left",
    "07 - Fokus kiri",
    [
      slot("hero", 0.05, 0.05, 0.57, 0.9),
      slot("detail-1", 0.65, 0.05, 0.3, 0.435),
      slot("detail-2", 0.65, 0.515, 0.3, 0.435),
    ],
    "Tiga foto",
  ),
  template(
    "earth-hero-right",
    "08 - Fokus kanan",
    [
      slot("detail-1", 0.05, 0.05, 0.3, 0.435),
      slot("detail-2", 0.05, 0.515, 0.3, 0.435),
      slot("hero", 0.38, 0.05, 0.57, 0.9),
    ],
    "Tiga foto",
  ),
  template("earth-four", "09 - Empat momen", grid(2, 2), "Kolase"),
  template("earth-six", "10 - Enam kenangan", grid(2, 3), "Kolase"),
  template(
    "earth-mosaic",
    "11 - Mozaik",
    [
      slot("hero", 0.05, 0.05, 0.9, 0.52),
      slot("detail-1", 0.05, 0.6, 0.435, 0.35),
      slot("detail-2", 0.515, 0.6, 0.435, 0.35),
    ],
    "Kolase",
  ),
  template(
    "earth-nine",
    "12 - Lembar kontak",
    grid(3, 3, 0.05, 0.02),
    "Kolase",
  ),
  template(
    "earth-panorama",
    "13 - Panorama & cerita",
    [slot("hero", 0.06, 0.14, 0.88, 0.6)],
    "Cerita",
    caption,
  ),
  template(
    "earth-cover",
    "14 - Sampul editorial",
    [slot("hero", 0.08, 0.08, 0.84, 0.66)],
    "Sampul",
    caption,
  ),
  template(
    "earth-story",
    "15 - Sepasang cerita",
    [
      slot("left", 0.06, 0.08, 0.425, 0.66),
      slot("right", 0.515, 0.08, 0.425, 0.66),
    ],
    "Cerita",
    caption,
  ),
];
export const DEFAULT_ALBUM_SETTINGS: AlbumSettings = {
  version: 0,
  default_paper_id: "square-20",
  max_pages: 40,
  papers: [
    {
      id: "square-20",
      name: "Persegi 20 x 20 cm",
      width_mm: 200,
      height_mm: 200,
      bleed_mm: 3,
      safe_mm: 8,
      dpi: 300,
    },
    {
      id: "portrait-a4",
      name: "A4 Potret",
      width_mm: 210,
      height_mm: 297,
      bleed_mm: 3,
      safe_mm: 8,
      dpi: 300,
    },
    {
      id: "landscape-a4",
      name: "A4 Lanskap",
      width_mm: 297,
      height_mm: 210,
      bleed_mm: 3,
      safe_mm: 8,
      dpi: 300,
    },
    {
      id: "spread-40",
      name: "Spread 40 x 20 cm",
      width_mm: 400,
      height_mm: 200,
      bleed_mm: 3,
      safe_mm: 10,
      dpi: 300,
    },
  ],
};
export function mergeAlbumTemplates(custom: AlbumTemplate[]) {
  const map = new Map(BASE_ALBUM_TEMPLATES.map((item) => [item.id, item]));
  custom.forEach((item) => map.set(item.id, item));
  return [...map.values()];
}
