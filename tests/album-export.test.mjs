import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFile, mkdir } from "node:fs/promises";
import {
  autoLayout,
  newAlbum,
  BASE_ALBUM_TEMPLATES,
  renderAlbumPage,
  exportAlbum,
} from "../.qa/album-bundle.mjs";
const source = createCanvas(800, 600),
  paint = source.getContext("2d");
paint.fillStyle = "#ab7451";
paint.fillRect(0, 0, 400, 600);
paint.fillStyle = "#e3c79e";
paint.fillRect(400, 0, 400, 600);
paint.fillStyle = "#ffffff";
paint.fillRect(250, 200, 300, 200);
const png = source.toBuffer("image/png");
const originalFetch = globalThis.fetch;
globalThis.fetch = async () =>
  new Response(png, { status: 200, headers: { "content-type": "image/png" } });
globalThis.createImageBitmap = async (blob) => {
  const image = await loadImage(Buffer.from(await blob.arrayBuffer()));
  image.close = () => {};
  return image;
};
globalThis.document = {
  createElement() {
    const canvas = createCanvas(1, 1);
    canvas.toBlob = (callback) =>
      callback(
        new Blob([canvas.toBuffer("image/jpeg")], { type: "image/jpeg" }),
      );
    return canvas;
  },
};
const files = [
  {
    fileId: "p0",
    name: "fixture.JPG",
    mimeType: "image/jpeg",
    thumbnailLink: "",
  },
];
const album = autoLayout(
  newAlbum("Album export fixture", ["p0"]),
  BASE_ALBUM_TEMPLATES[13],
);
album.pages[0].caption = "Momen yang berarti";
album.paper = { ...album.paper, dpi: 150 };
test("album page renderer creates a valid JPEG with physical aspect ratio and text", async () => {
  const output = await renderAlbumPage(
    album.pages[0],
    album,
    files,
    new AbortController().signal,
  );
  const decoded = await loadImage(Buffer.from(output.data));
  assert.ok(decoded.width > 1000);
  assert.ok(
    Math.abs(
      decoded.width / decoded.height - output.width_mm / output.height_mm,
    ) < 0.002,
  );
  await mkdir(".qa", { recursive: true });
  await writeFile(".qa/album-page.jpg", output.data);
});
test("album PDF and JPEG ZIP exports contain actual rendered pages", async () => {
  const progress = [];
  const pdf = await exportAlbum(
    album,
    files,
    "pdf",
    new AbortController().signal,
    (value) => progress.push(value),
  );
  const data = new Uint8Array(await pdf.blob.arrayBuffer());
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), "%PDF");
  assert.deepEqual(progress, [1]);
  await writeFile(".qa/album-export.pdf", data);
  const archive = await exportAlbum(
    album,
    files,
    "jpeg",
    new AbortController().signal,
    () => {},
  );
  assert.equal(archive.blob.type, "application/zip");
  await writeFile(
    ".qa/album-export.zip",
    new Uint8Array(await archive.blob.arrayBuffer()),
  );
});
test("album export fails honestly on missing image instead of creating blank success", async () => {
  globalThis.fetch = async () => new Response("forbidden", { status: 403 });
  try {
    await assert.rejects(
      renderAlbumPage(
        album.pages[0],
        album,
        files,
        new AbortController().signal,
      ),
      /belum dapat diunduh/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("JPEG page carries the intended output DPI metadata", async () => {
  globalThis.fetch = async () =>
    new Response(png, {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  const output = await renderAlbumPage(
    album.pages[0],
    album,
    files,
    new AbortController().signal,
  );
  const bytes = output.data;
  const text = new TextDecoder("latin1").decode(bytes);
  const start = text.indexOf("JFIF");
  assert.ok(start >= 0);
  assert.equal(bytes[start + 7], 1);
  assert.equal((bytes[start + 8] << 8) | bytes[start + 9], 150);
});
test("cancelled album export does not return a downloadable success", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    exportAlbum(album, files, "pdf", controller.signal, () => {}),
    /abort/i,
  );
});
