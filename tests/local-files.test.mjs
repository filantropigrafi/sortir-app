import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { movePhotos, readPhotos } = require("../electron/localFiles.cjs");
async function workspace(action) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "sortir-qa-"));
  try {
    await action(dir);
  } finally {
    assert.ok(
      path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep),
    );
    await rm(dir, { recursive: true, force: true });
  }
}
test("sorter moves JPG/RAW pairs exactly once even when both were selected", () =>
  workspace(async (dir) => {
    await writeFile(path.join(dir, "IMG_001.JPG"), "jpg");
    await writeFile(path.join(dir, "IMG_001.CR3"), "raw");
    await writeFile(path.join(dir, "other.JPG"), "other");
    const result = await movePhotos(dir, ["IMG_001.JPG", "IMG_001.CR3"]);
    assert.equal(result.success, true);
    assert.equal(result.count, 2);
    assert.equal(
      await readFile(path.join(dir, "FILE_SORTED", "IMG_001.CR3"), "utf8"),
      "raw",
    );
    assert.equal(await readFile(path.join(dir, "other.JPG"), "utf8"), "other");
  }));
test("sorter stops before moving anything when a destination conflicts", () =>
  workspace(async (dir) => {
    await writeFile(path.join(dir, "a.JPG"), "new");
    await writeFile(path.join(dir, "b.JPG"), "b");
    await mkdir(path.join(dir, "FILE_SORTED"));
    await writeFile(path.join(dir, "FILE_SORTED", "a.JPG"), "original");
    const result = await movePhotos(dir, ["b.JPG", "a.JPG"]);
    assert.equal(result.success, false);
    assert.equal(result.count, 0);
    assert.match(result.error, /Konflik/);
    assert.equal(
      await readFile(path.join(dir, "FILE_SORTED", "a.JPG"), "utf8"),
      "original",
    );
    assert.equal(await readFile(path.join(dir, "b.JPG"), "utf8"), "b");
  }));
test("sorter rejects missing file before starting and ignores directories", () =>
  workspace(async (dir) => {
    await writeFile(path.join(dir, "a.JPG"), "a");
    await mkdir(path.join(dir, "folder.JPG"));
    const result = await movePhotos(dir, ["a.JPG", "missing.JPG"]);
    assert.equal(result.success, false);
    assert.equal(result.count, 0);
    assert.deepEqual(
      (await readPhotos(dir)).map((file) => file.name),
      ["a.JPG"],
    );
  }));
test("sorter rejects traversal filenames", () =>
  workspace(async (dir) => {
    const result = await movePhotos(dir, ["../outside.JPG"]);
    assert.equal(result.success, false);
    assert.equal(result.count, 0);
  }));

test("preview list contains JPEG only and excludes matching RAW and unrelated PNG", () =>
  workspace(async (dir) => {
    await writeFile(path.join(dir, "a.JPG"), "jpeg");
    await writeFile(path.join(dir, "b.JPEG"), "jpeg");
    await writeFile(path.join(dir, "a.CR3"), "raw");
    await writeFile(path.join(dir, "c.NEF"), "raw");
    await writeFile(path.join(dir, "d.png"), "png");
    assert.deepEqual((await readPhotos(dir)).map((file) => file.name).sort(), [
      "a.JPG",
      "b.JPEG",
    ]);
    const { createPreviewAccess } = require("../electron/previewAccess.cjs");
    const access = createPreviewAccess();
    await assert.rejects(access.read(dir), /Pilih folder/);
    await access.approve(dir);
    const entries = await access.read(dir);
    assert.equal(entries.length, 2);
    assert.equal(access.resolve(entries[0].url), entries[0].path);
    assert.equal(
      access.resolve("sortir-local://photo/../../secret"),
      undefined,
    );
    assert.equal(access.resolve("https://photo/anything"), undefined);
  }));

test("folder metadata includes every JPEG beyond 1000 and excludes RAW", () =>
  workspace(async (dir) => {
    await Promise.all(
      Array.from({ length: 1005 }, (_, i) =>
        writeFile(
          path.join(dir, `photo-${String(i + 1).padStart(4, "0")}.JPG`),
          "jpeg",
        ),
      ),
    );
    await writeFile(path.join(dir, "photo-1005.CR3"), "raw");
    const { createPreviewAccess } = require("../electron/previewAccess.cjs");
    const access = createPreviewAccess();
    await access.approve(dir);
    const photos = await access.read(dir);
    assert.equal(photos.length, 1005);
    assert.equal(photos.at(-1).name, "photo-1005.JPG");
    assert.ok(
      photos.every((photo) =>
        photo.thumbnailUrl.startsWith("sortir-local://thumb/"),
      ),
    );
  }));

test("thumbnail work is deduplicated, cached, bounded to two decodes and invalidated after file change", () =>
  workspace(async (dir) => {
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        writeFile(path.join(dir, `${i}.JPG`), "jpeg"),
      ),
    );
    const { createPreviewAccess } = require("../electron/previewAccess.cjs");
    const access = createPreviewAccess();
    await access.approve(dir);
    const photos = await access.read(dir);
    let handler,
      active = 0,
      peak = 0,
      calls = 0;
    access.install(
      {
        handle(name, callback) {
          handler = callback;
        },
      },
      {},
      {
        async createThumbnailFromPath(file, size) {
          calls++;
          active++;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 2));
          active--;
          return {
            isEmpty: () => false,
            toJPEG: () => Buffer.from(`thumbnail ${size.width}`),
          };
        },
      },
    );
    const request = (url) => handler(new Request(url));
    const responses = await Promise.all([
      ...photos.map((photo) => request(photo.thumbnailUrl)),
      request(photos[0].thumbnailUrl),
    ]);
    assert.ok(responses.every((response) => response.status === 200));
    assert.equal(peak, 2);
    assert.equal(calls, 8);
    await request(photos[0].thumbnailUrl);
    assert.equal(calls, 8);
    await writeFile(photos[0].path, "changed jpeg bytes");
    const updated = await access.read(dir);
    assert.notEqual(updated[0].thumbnailUrl, photos[0].thumbnailUrl);
    assert.equal(access.resolve(photos[0].url), undefined);
    await request(updated[0].thumbnailUrl);
    assert.equal(calls, 9);
  }));
