import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_ALBUM_TEMPLATES,
  DEFAULT_ALBUM_SETTINGS,
  newAlbum,
  newPage,
  newPlacement,
  validateAlbum,
  validateTemplate,
  validateAlbumSettings,
  autoLayout,
  applyTemplate,
  cropGeometry,
  albumWarnings,
  stableAlbumJson,
  samePaper,
  recommendPhotos,
} from "../.qa/album-bundle.mjs";
const files = Array.from({ length: 12 }, (_, i) => ({
  fileId: `p${i}`,
  name: `photo-${i}.JPG`,
  mimeType: "image/jpeg",
  thumbnailLink: "",
}));
test("all 15 base album templates are unique and geometrically valid", () => {
  assert.equal(BASE_ALBUM_TEMPLATES.length, 15);
  assert.equal(new Set(BASE_ALBUM_TEMPLATES.map((item) => item.id)).size, 15);
  BASE_ALBUM_TEMPLATES.forEach(validateTemplate);
  validateAlbumSettings(DEFAULT_ALBUM_SETTINGS);
});
test("auto-layout places every chosen photo once and obeys the page limit", () => {
  const album = newAlbum(
    "Test album",
    files.map((file) => file.fileId),
  );
  const laid = autoLayout(album, BASE_ALBUM_TEMPLATES[8]);
  assert.equal(laid.pages.length, 3);
  assert.deepEqual(
    laid.pages.flatMap((page) =>
      Object.values(page.placements).map((item) => item.photo_id),
    ),
    album.photo_ids,
  );
  validateAlbum(laid, files, 40, true);
  assert.throws(() => autoLayout(album, BASE_ALBUM_TEMPLATES[0], 3), /batas/);
});
test("switching templates preserves fitting placements and retains album photo pool", () => {
  const album = autoLayout(
    newAlbum(
      "Album",
      files.slice(0, 4).map((file) => file.fileId),
    ),
    BASE_ALBUM_TEMPLATES[8],
  );
  const switched = applyTemplate(album.pages[0], BASE_ALBUM_TEMPLATES[2]);
  assert.equal(Object.keys(switched.placements).length, 2);
  assert.deepEqual(album.photo_ids, ["p0", "p1", "p2", "p3"]);
  assert.notEqual(switched.template, BASE_ALBUM_TEMPLATES[2]);
});
test("template snapshots do not mutate source templates or other pages", () => {
  const first = newPage(BASE_ALBUM_TEMPLATES[1]),
    second = newPage(BASE_ALBUM_TEMPLATES[1]);
  first.template.slots[0].x = 0.1;
  assert.equal(second.template.slots[0].x, 0.08);
  assert.equal(BASE_ALBUM_TEMPLATES[1].slots[0].x, 0.08);
});
test("album validation rejects missing photos, invalid crop, empty frames, and duplicate pages", () => {
  const album = autoLayout(newAlbum("Album", ["p0"]), BASE_ALBUM_TEMPLATES[0]);
  assert.throws(
    () => validateAlbum({ ...album, photo_ids: ["missing"] }, files),
    /tidak tersedia/,
  );
  const bad = structuredClone(album);
  bad.pages[0].placements.hero.zoom = 9;
  assert.throws(() => validateAlbum(bad, files), /crop/);
  assert.throws(
    () => validateAlbum(newAlbum("Album"), files, 40, true),
    /bingkai/,
  );
  assert.throws(
    () =>
      validateAlbum(
        { ...album, pages: [album.pages[0], album.pages[0]] },
        files,
      ),
    /duplikat/,
  );
});
test("preflight catches hidden and overflowing captions", () => {
  const document = newAlbum("Album", ["p0"]);
  document.pages[0].caption = "Cerita yang tidak terlihat";
  assert.ok(
    albumWarnings(document).some((item) => /tidak menampilkan/.test(item)),
  );
  document.pages[0] = newPage(BASE_ALBUM_TEMPLATES[13]);
  document.pages[0].caption = "cerita ".repeat(300);
  assert.ok(albumWarnings(document).some((item) => /melebihi/.test(item)));
});
test("crop geometry handles 90 degree rotation, zoom and normalized pan consistently", () => {
  const photo = newPlacement("p0");
  const base = cropGeometry(4000, 2000, 100, 100, photo);
  assert.equal(base.width, 200);
  assert.equal(base.centerX, 50);
  const moved = cropGeometry(4000, 2000, 100, 100, { ...photo, offset_x: 1 });
  assert.equal(moved.centerX, 100);
  const rotated = cropGeometry(4000, 2000, 100, 100, {
    ...photo,
    rotation: 90,
  });
  assert.equal(rotated.width, 200);
  assert.equal(rotated.height, 100);
  const zoom = cropGeometry(4000, 2000, 100, 100, { ...photo, zoom: 2 });
  assert.equal(zoom.width, 400);
});
test("stable document comparison ignores Firestore map key ordering", () => {
  assert.equal(
    stableAlbumJson({ title: "A", paper: { width: 200, height: 100 } }),
    stableAlbumJson({ paper: { height: 100, width: 200 }, title: "A" }),
  );
  const paper = DEFAULT_ALBUM_SETTINGS.papers[0];
  assert.ok(
    samePaper(paper, Object.fromEntries(Object.entries(paper).reverse())),
  );
});
test("automatic local selection keeps the sharpest eligible photo per similar group", () => {
  const items = [
    { id: "a", hash: "0".repeat(64), sharpness: 90, exposure: 120 },
    { id: "b", hash: "0".repeat(63) + "1", sharpness: 200, exposure: 130 },
    { id: "c", hash: "1".repeat(64), sharpness: 40, exposure: 100 },
    { id: "dark", hash: "1010".repeat(16), sharpness: 250, exposure: 10 },
  ];
  assert.deepEqual(recommendPhotos(items), ["b"]);
});
