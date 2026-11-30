import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
  useSelectionDraft,
  fixtureSession,
  testBackend,
  validateSelection,
  validateTransition,
  assertRevision,
  csvCell,
  createZip,
  crc32,
  differenceHash,
  laplacianVariance,
  similarGroups,
  ClientGallery,
  AdminDashboard,
  AlbumDesigner,
  AlbumSettingsPanel,
  ManualSorter,
  LocalPhotoPreview,
  useAlbumDraft,
  DEFAULT_ALBUM_SETTINGS,
  BASE_ALBUM_TEMPLATES,
  newAlbum,
  newPage,
  newPlacement,
} from "../.qa/hook-bundle.mjs";
const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
  { url: "http://localhost:3010" },
);
for (const name of [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "HTMLElement",
  "Event",
  "Image",
])
  globalThis[name] = dom.window[name];
Object.defineProperty(globalThis, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
let online = true,
  root,
  latest;
Object.defineProperty(navigator, "onLine", {
  get: () => online,
  configurable: true,
});
function Probe() {
  latest = useSelectionDraft(testBackend.value());
  return null;
}
async function mount() {
  await act(async () => root.render(React.createElement(Probe)));
}
async function mutate(action) {
  await act(async () => {
    await action();
  });
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  online = true;
  testBackend.reset();
  root = createRoot(document.getElementById("root"));
});
afterEach(async () => {
  await act(async () => root.unmount());
});

test("selection survives realtime chat updates before synchronization", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() =>
    testBackend.patch({
      messages: [
        { id: "m", sender: "admin", text: "Halo", timestamp: Date.now() },
      ],
    }),
  );
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
  assert.equal(latest.dirty, true);
});
test("local draft is persisted synchronously and restored after refresh", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-1"));
  assert.deepEqual(
    JSON.parse(localStorage.getItem("sortir:draft:qa-session")).draft.selected,
    ["photo-1"],
  );
  await act(async () => root.unmount());
  root = createRoot(document.getElementById("root"));
  await mount();
  assert.deepEqual(latest.draft.selected, ["photo-1"]);
  assert.equal(latest.restored, true);
});
test("autosave synchronizes without submitting or changing status", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await act(async () => {
    await delay(1150);
  });
  assert.equal(testBackend.value().status, "open");
  assert.deepEqual(testBackend.value().draft.selected, ["photo-0"]);
  assert.equal(
    latest.dirty,
    false,
    JSON.stringify({
      error: latest.error,
      conflict: latest.conflict,
      syncing: latest.syncing,
      draft: latest.draft,
      remote: testBackend.value().draft,
    }),
  );
});
test("offline draft stays local, then syncs after reconnect", async () => {
  online = false;
  await mount();
  await mutate(() => latest.toggle("photo-2"));
  await assert.rejects(latest.flush(), /offline/);
  assert.equal(testBackend.value().draft, undefined);
  await mutate(() => {
    online = true;
    window.dispatchEvent(new Event("online"));
  });
  await act(async () => {
    await delay(1150);
  });
  assert.deepEqual(testBackend.value().draft.selected, ["photo-2"]);
});
test("remote conflict never replaces dirty draft and can be explicitly resolved", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() =>
    testBackend.patch({
      draft_revision: 1,
      draft: {
        selected: ["photo-3"],
        reviews: {},
        updated_at: Date.now(),
        device_id: "other",
      },
    }),
  );
  assert.equal(latest.conflict, true);
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
  await assert.rejects(latest.flush(), /perbedaan/);
  await mutate(() => latest.resolve(true));
  await mutate(() => latest.flush());
  assert.deepEqual(testBackend.value().draft.selected, ["photo-0"]);
  assert.equal(testBackend.value().draft_revision, 2);
});
test("choosing remote conflict draft clears dirty local version", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() =>
    testBackend.patch({
      draft_revision: 1,
      draft: {
        selected: ["photo-4"],
        reviews: {},
        updated_at: Date.now(),
        device_id: "other",
      },
    }),
  );
  await mutate(() => latest.resolve(false));
  assert.deepEqual(latest.draft.selected, ["photo-4"]);
  assert.equal(latest.dirty, false);
});
test("clean client adopts remote draft", async () => {
  await mount();
  await mutate(() =>
    testBackend.patch({
      draft_revision: 1,
      draft: {
        selected: ["photo-4"],
        reviews: {},
        updated_at: Date.now(),
        device_id: "other",
      },
    }),
  );
  assert.deepEqual(latest.draft.selected, ["photo-4"]);
  assert.equal(latest.conflict, false);
});
test("edits made during in-flight save remain dirty and are not lost", async () => {
  await mount();
  testBackend.pause(true);
  await mutate(() => latest.toggle("photo-0"));
  let saving;
  await act(async () => {
    saving = latest.flush();
    await delay(10);
    latest.toggle("photo-1");
    await saving;
  });
  assert.deepEqual(latest.draft.selected, ["photo-0", "photo-1"]);
  assert.equal(latest.dirty, true);
  await mutate(() => latest.flush());
  assert.deepEqual(testBackend.value().draft.selected, ["photo-0", "photo-1"]);
});
test("submission locks selection, persists version, and later status cannot alter draft", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() => latest.submit());
  assert.equal(latest.session.status, "submitted");
  assert.equal(testBackend.value().selection_revision, 1);
  await mutate(() => latest.toggle("photo-1"));
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
  await mutate(() => testBackend.patch({ status: "edited" }));
  await mutate(() => latest.toggle("photo-2"));
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
});
test("undo and redo restore both selected photos and review metadata", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() => latest.review("photo-0", { rating: 5 }));
  await mutate(() => latest.review("photo-0", { rejected: true }));
  assert.deepEqual(latest.draft.selected, []);
  await mutate(() => latest.undo());
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
  assert.equal(latest.draft.reviews["photo-0"].rating, 5);
  await mutate(() => latest.redo());
  assert.deepEqual(latest.draft.selected, []);
});
test("lock arriving before submission rejects write while preserving local draft", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  await mutate(() => testBackend.patch({ status: "confirmed" }));
  await act(async () => {
    await assert.rejects(latest.submit(), /terkunci/);
  });
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
  assert.equal(latest.dirty, true);
});
test("corrupted local storage does not crash draft initialization", async () => {
  localStorage.setItem("sortir:draft:qa-session", "{broken");
  await mount();
  assert.deepEqual(latest.draft.selected, []);
});
test("selection invariants reject invalid IDs, duplicates, quota overflow and expiry", () => {
  assert.throws(
    () => validateSelection(fixtureSession, ["missing"]),
    /tidak tersedia/,
  );
  assert.throws(
    () => validateSelection(fixtureSession, ["photo-0", "photo-0"]),
    /duplikat/,
  );
  assert.throws(
    () =>
      validateSelection({ ...fixtureSession, max_selection: 1 }, [
        "photo-0",
        "photo-1",
      ]),
    /kuota/,
  );
  assert.throws(
    () => validateSelection({ ...fixtureSession, expiry_date: 0 }, ["photo-0"]),
    /kedaluwarsa/,
  );
  assert.throws(() => validateSelection(fixtureSession, [], true), /minimal/);
  assert.throws(() => assertRevision(2, 1), /DRAFT_CONFLICT/);
});
test("workflow enforces order, revision reason and edited folder availability", () => {
  assert.doesNotThrow(() => validateTransition("submitted", "confirmed"));
  assert.throws(() => validateTransition("open", "completed"), /urutan/);
  assert.throws(() => validateTransition("edited", "open", ""), /alasan/);
  assert.throws(
    () => validateTransition("editing", "edited", "", false),
    /folder/,
  );
  assert.doesNotThrow(() =>
    validateTransition("edited", "open", "Ganti 2 foto"),
  );
});
test("CSV prevents spreadsheet formula execution and escapes quotes", () => {
  assert.equal(csvCell("=SUM(A1)"), '"\'=SUM(A1)"');
  assert.equal(csvCell('nama "foto"'), '"nama ""foto"""');
});
test("ZIP contains UTF-8 filenames, correct CRC and central directory", async () => {
  const data = new TextEncoder().encode("hello");
  assert.equal(crc32(data), 0x3610a686);
  const blob = createZip([
    { name: "foto.jpg", data },
    { name: "foto.jpg", data },
  ]);
  const buffer = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buffer.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(14, true), crc32(data));
  assert.equal(view.getUint32(buffer.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(buffer.length - 14, true), 2);
  assert.match(new TextDecoder().decode(buffer), /2-foto.jpg/);
});
test("image analysis separates flat from detailed image and groups similar hashes", () => {
  const flat = new Uint8ClampedArray(16 * 16 * 4).fill(120),
    texture = new Uint8ClampedArray(flat.length);
  for (let i = 0; i < texture.length; i += 4) {
    const value = ((Math.floor(i / 4 / 16) + ((i / 4) % 16)) % 2) * 255;
    texture.set([value, value, value, 255], i);
  }
  assert.equal(laplacianVariance(flat, 16, 16), 0);
  assert.ok(laplacianVariance(texture, 16, 16) > 1000);
  assert.equal(differenceHash(new Uint8ClampedArray(9 * 8 * 4)).length, 64);
  const groups = similarGroups([
    { id: "a", hash: "0".repeat(64), sharpness: 1 },
    { id: "b", hash: "0".repeat(63) + "1", sharpness: 1 },
    { id: "c", hash: "1".repeat(64), sharpness: 1 },
  ]);
  assert.deepEqual(groups, [["a", "b"]]);
});
test("client UI shows first-use guide, selection counts and explicit submit confirmation", async () => {
  await act(async () =>
    root.render(
      React.createElement(ClientGallery, {
        session: testBackend.value(),
        onExit() {},
      }),
    ),
  );
  assert.match(document.body.textContent, /Baru pertama kali/);
  const pick = document.querySelector('[aria-label="Pilih FG_0001.JPG"]');
  assert.ok(pick);
  await mutate(() => pick.click());
  const submit = [...document.querySelectorAll("button")].find((el) =>
    el.textContent.includes("Kirim pilihan"),
  );
  await mutate(() => submit.click());
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.match(document.body.textContent, /Kirim pilihan ke studio/);
});
test("admin UI renders task queue, editor filter and session details", async () => {
  await act(async () =>
    root.render(
      React.createElement(AdminDashboard, {
        onLogout() {},
        onOpenManualSorter() {},
      }),
    ),
  );
  assert.match(document.body.textContent, /Perlu tindakan/);
  assert.ok(
    document.querySelector('[aria-label="Filter editor"]') ||
      document.querySelector(".sort-field select"),
  );
  const row = document.querySelector(".session-row");
  assert.ok(row);
  await mutate(() => row.click());
  assert.match(document.body.textContent, /Proses kerja/);
});

test("cross-tab edits show conflict without replacing local draft", async () => {
  await mount();
  await mutate(() => latest.toggle("photo-0"));
  const incoming = {
    draft: {
      selected: ["photo-2"],
      reviews: {},
      updated_at: Date.now(),
      device_id: "another-tab",
    },
    dirty: true,
    revision: 0,
    selectionRevision: 0,
  };
  await mutate(() =>
    window.dispatchEvent(
      new window.StorageEvent("storage", {
        key: "sortir:draft:qa-session",
        newValue: JSON.stringify(incoming),
      }),
    ),
  );
  assert.equal(latest.conflict, true);
  assert.deepEqual(latest.draft.selected, ["photo-0"]);
});
test("draft writes blocked by browser storage retain state and report recovery warning", async () => {
  await mount();
  const original = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = function () {
    throw new Error("quota");
  };
  try {
    await mutate(() => latest.toggle("photo-0"));
    assert.deepEqual(latest.draft.selected, ["photo-0"]);
    assert.match(latest.storageError, /penyimpanan|Penyimpanan/);
  } finally {
    window.Storage.prototype.setItem = original;
  }
});
test("nested dialogs close only the top dialog with Escape", async () => {
  testBackend.patch({ selected_files: ["photo-0"], status: "submitted" });
  await act(async () =>
    root.render(
      React.createElement(AdminDashboard, {
        onLogout() {},
        onOpenManualSorter() {},
      }),
    ),
  );
  await mutate(() => document.querySelector(".session-row").click());
  const photosTab = [...document.querySelectorAll("button")].find((button) =>
    button.textContent.includes("Pilihan ("),
  );
  await mutate(() => photosTab.click());
  await mutate(() =>
    document.querySelector('[aria-label="Perbesar FG_0001.JPG"]').click(),
  );
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 2);
  await mutate(() =>
    document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
});

async function renderClientPreview() {
  await act(async () =>
    root.render(
      React.createElement(ClientGallery, {
        session: testBackend.value(),
        onExit() {},
      }),
    ),
  );
  await mutate(() =>
    document.querySelector('[aria-label="Perbesar FG_0001.JPG"]').click(),
  );
}
function pointer(target, type, x, y, extra = {}) {
  const event = new window.Event(type, { bubbles: true });
  Object.assign(event, {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX: x,
    clientY: y,
    ...extra,
  });
  target.dispatchEvent(event);
}
async function swipe(x1, y1, x2, y2) {
  const stage = document.querySelector(".touch-preview");
  await mutate(() => pointer(stage, "pointerdown", x1, y1));
  await mutate(() => pointer(stage, "pointermove", x2, y2));
  await mutate(() => pointer(stage, "pointerup", x2, y2));
}
test("client touch preview slides both directions and swipes down to close", async () => {
  await renderClientPreview();
  assert.ok(document.querySelector(".preview-blur-image"));
  assert.match(
    document.querySelector(".preview-load-indicator").textContent,
    /Memuat/,
  );
  await mutate(() =>
    document
      .querySelector(".preview-full-image")
      .dispatchEvent(new window.Event("load")),
  );
  assert.equal(document.querySelector(".preview-load-indicator"), null);
  await swipe(240, 160, 100, 165);
  assert.match(
    document.querySelector('[role="dialog"] h2').textContent,
    /FG_0002/,
  );
  assert.ok(document.querySelector(".preview-slide.from-right"));
  assert.ok(document.querySelector(".preview-blur-image"));
  await swipe(100, 160, 240, 165);
  assert.match(
    document.querySelector('[role="dialog"] h2').textContent,
    /FG_0001/,
  );
  assert.ok(document.querySelector(".preview-slide.from-left"));
  await swipe(150, 100, 155, 240);
  assert.equal(document.querySelector('[role="dialog"]'), null);
});
test("touch preview respects boundaries, cancelled gestures and zoom", async () => {
  await renderClientPreview();
  await swipe(100, 100, 220, 100);
  assert.match(
    document.querySelector('[role="dialog"] h2').textContent,
    /FG_0001/,
  );
  const stage = document.querySelector(".touch-preview");
  await mutate(() => {
    pointer(stage, "pointerdown", 200, 100);
    pointer(stage, "pointermove", 80, 100);
    pointer(stage, "pointercancel", 80, 100);
    pointer(stage, "pointerup", 80, 100);
  });
  assert.match(
    document.querySelector('[role="dialog"] h2').textContent,
    /FG_0001/,
  );
  await mutate(() => document.querySelector('[aria-label="Perbesar"]').click());
  await swipe(240, 100, 80, 100);
  assert.match(
    document.querySelector('[role="dialog"] h2').textContent,
    /FG_0001/,
  );
});
test("preview failed image exposes an explicit retry action", async () => {
  await renderClientPreview();
  await mutate(() =>
    document
      .querySelector(".preview-full-image")
      .dispatchEvent(new window.Event("error")),
  );
  assert.match(
    document.querySelector(".preview-load-indicator").textContent,
    /belum berhasil/,
  );
  const retry = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Coba lagi",
  );
  await mutate(() => retry.click());
  assert.match(
    document.querySelector(".preview-load-indicator").textContent,
    /Memuat/,
  );
});
test("gallery next and previous pages scroll to the gallery start", async () => {
  const original = window.HTMLElement.prototype.scrollIntoView,
    calls = [];
  window.HTMLElement.prototype.scrollIntoView = function (options) {
    calls.push({ element: this, options });
  };
  try {
    await act(async () =>
      root.render(
        React.createElement(ClientGallery, {
          session: testBackend.value(),
          onExit() {},
        }),
      ),
    );
    const next = [...document.querySelectorAll(".pagination button")].find(
      (button) => button.textContent.includes("Berikutnya"),
    );
    await mutate(() => next.click());
    assert.ok(document.querySelector('[aria-label="Perbesar FG_0037.JPG"]'));
    assert.equal(calls.at(-1).element.className, "gallery-navigation");
    assert.equal(calls.at(-1).options.block, "start");
    await mutate(() => document.querySelector(".pagination button").click());
    assert.ok(document.querySelector('[aria-label="Perbesar FG_0001.JPG"]'));
    assert.equal(calls.length, 2);
  } finally {
    window.HTMLElement.prototype.scrollIntoView = original;
  }
});
test("admin sees notes on unselected photos and distinguishes draft from submitted note", async () => {
  testBackend.patch({
    comments: { "photo-3": "Catatan terbaru pada foto belum dipilih" },
    submitted_comments: { "photo-3": "Catatan versi sebelumnya" },
  });
  await act(async () =>
    root.render(
      React.createElement(AdminDashboard, {
        onLogout() {},
        onOpenManualSorter() {},
      }),
    ),
  );
  await mutate(() => document.querySelector(".session-row").click());
  const tab = [...document.querySelectorAll("button")].find((button) =>
    button.textContent.includes("Catatan (1)"),
  );
  assert.ok(tab);
  await mutate(() => tab.click());
  assert.match(
    document.body.textContent,
    /Catatan terbaru pada foto belum dipilih/,
  );
  assert.match(document.body.textContent, /Catatan versi sebelumnya/);
  assert.match(document.body.textContent, /Belum masuk daftar pilihan/);
  await mutate(() =>
    document.querySelector('[aria-label="Buka catatan FG_0004.JPG"]').click(),
  );
  assert.match(
    document.querySelectorAll('[role="dialog"]')[1].textContent,
    /Catatan terbaru/,
  );
});
test("admin notes include legacy filename keys despite an empty official snapshot", async () => {
  testBackend.patch({
    comments: { FG_0004_JPG: "Catatan format lama" },
    submitted_comments: {},
  });
  await act(async () =>
    root.render(
      React.createElement(AdminDashboard, {
        onLogout() {},
        onOpenManualSorter() {},
      }),
    ),
  );
  await mutate(() => document.querySelector(".session-row").click());
  await mutate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.includes("Catatan (1)"))
      .click(),
  );
  assert.match(document.body.textContent, /Catatan format lama/);
});

test("source files remain valid UTF-8 without broken typography sequences", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  async function scan(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await scan(file);
      else if (/\.(tsx?|css|cjs)$/.test(file)) {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(
          await readFile(file),
        );
        assert.doesNotMatch(
          text,
          /\u00c3|\u00c2|\u00e2[\u0080-\u2122]|\ufffd/,
          file,
        );
      }
    }
  }
  await scan("src");
  await scan("electron");
});

let latestAlbum;
function AlbumProbe() {
  latestAlbum = useAlbumDraft(testBackend.value(), DEFAULT_ALBUM_SETTINGS, [
    "photo-0",
  ]);
  return null;
}
async function mountAlbum() {
  await act(async () => root.render(React.createElement(AlbumProbe)));
}
test("album draft survives refresh and realtime session chat never changes its content", async () => {
  await mountAlbum();
  await mutate(() =>
    latestAlbum.change((value) => ({
      ...value,
      title: "Album yang dipulihkan",
    })),
  );
  await mutate(() =>
    testBackend.patch({
      messages: [
        {
          id: "album-chat",
          sender: "admin",
          text: "Halo",
          timestamp: Date.now(),
        },
      ],
    }),
  );
  assert.equal(latestAlbum.document.title, "Album yang dipulihkan");
  await act(async () => root.unmount());
  root = createRoot(document.getElementById("root"));
  await mountAlbum();
  assert.equal(latestAlbum.document.title, "Album yang dipulihkan");
  assert.equal(latestAlbum.dirty, true);
});
test("album autosave, CAS conflict resolution and submission protect designs", async () => {
  await mountAlbum();
  await mutate(() =>
    latestAlbum.change((value) => ({ ...value, title: "Draf perangkat ini" })),
  );
  await mutate(() => latestAlbum.flush());
  assert.equal(testBackend.albumValue().revision, 1);
  assert.equal(latestAlbum.dirty, false);
  await mutate(() =>
    latestAlbum.change((value) => ({ ...value, title: "Perubahan lokal" })),
  );
  const remote = testBackend.albumValue();
  await mutate(() =>
    testBackend.albumPatch({
      ...remote,
      document: { ...remote.document, title: "Perangkat lain" },
      revision: 2,
      device_id: "other",
    }),
  );
  assert.equal(latestAlbum.conflict, true);
  assert.equal(latestAlbum.document.title, "Perubahan lokal");
  await mutate(() => latestAlbum.resolve(true));
  await mutate(() => latestAlbum.flush());
  assert.equal(testBackend.albumValue().revision, 3);
  await mutate(() =>
    latestAlbum.change((value) => ({
      ...value,
      pages: [
        {
          ...newPage(BASE_ALBUM_TEMPLATES[0]),
          placements: { hero: newPlacement("photo-0") },
        },
      ],
    })),
  );
  await mutate(() => latestAlbum.submit());
  assert.equal(latestAlbum.record.status, "submitted");
  await mutate(() =>
    latestAlbum.change((value) => ({ ...value, title: "Tidak boleh berubah" })),
  );
  assert.equal(latestAlbum.document.title, "Perubahan lokal");
});
test("client album designer places photos, changes template and auto-layouts after confirmation", async () => {
  await act(async () =>
    root.render(
      React.createElement(AlbumDesigner, {
        session: testBackend.value(),
        initialPhotos: ["photo-0", "photo-1"],
        onClose() {},
      }),
    ),
  );
  assert.match(document.body.textContent, /Foto pilihan menjadi cerita/);
  await mutate(() =>
    document.querySelector('[aria-label="Tempatkan FG_0001.JPG"]').click(),
  );
  await mutate(() =>
    document
      .querySelector('[aria-label="Bingkai 1: kosong"]')
      .dispatchEvent(new window.MouseEvent("click", { bubbles: true })),
  );
  assert.equal(
    document.querySelectorAll(".album-stage .album-canvas image").length,
    1,
  );
  const templateTab = [
    ...document.querySelectorAll(".album-library button"),
  ].find((button) => button.textContent === "Template");
  await mutate(() => templateTab.click());
  assert.equal(
    document.querySelectorAll(".album-template-list > button").length,
    15,
  );
  await mutate(() =>
    [...document.querySelectorAll(".album-stage button")]
      .find((button) => button.textContent.includes("Auto-layout"))
      .click(),
  );
  assert.match(
    document.querySelector('[role="dialog"]').textContent,
    /Susun album otomatis/,
  );
  await mutate(() =>
    [...document.querySelectorAll('[role="dialog"] button')]
      .find((button) => button.textContent === "Susun sekarang")
      .click(),
  );
  assert.match(document.body.textContent, /Halaman 1 dari 2/);
});
test("local sorter filters RAW even if a legacy bridge sends it", async () => {
  window.electron = {
    selectFolder: async () => "C:\\photos",
    readLocalFolder: async () => [
      {
        name: "one.JPG",
        path: "C:\\photos\\one.JPG",
        url: "sortir-local://photo/one",
      },
      { name: "one.CR3", path: "C:\\photos\\one.CR3", url: "file:///one.CR3" },
    ],
  };
  try {
    await act(async () =>
      root.render(React.createElement(ManualSorter, { onBack() {} })),
    );
    await mutate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === "Pilih folder foto")
        .click(),
    );
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/one",
    );
    assert.doesNotMatch(
      document.querySelector(".results-line").textContent,
      /2 file/,
    );
    assert.match(document.body.textContent, /Tinjau seleksi otomatis/);
  } finally {
    delete window.electron;
  }
});

test("album adopts key-reordered server acknowledgements without false conflict", async () => {
  await mountAlbum();
  await mutate(() =>
    latestAlbum.change((value) => ({
      ...value,
      title: "Sama meski urutan map berubah",
    })),
  );
  await mutate(() => latestAlbum.flush());
  assert.equal(latestAlbum.conflict, false);
  assert.equal(latestAlbum.dirty, false);
  assert.equal(latestAlbum.document.title, "Sama meski urutan map berubah");
});
test("album template settings expose 15 defaults, custom paper and template creation", async () => {
  await act(async () =>
    root.render(React.createElement(AlbumSettingsPanel, { onClose() {} })),
  );
  assert.equal(
    document.querySelectorAll(".album-template-strip > button").length,
    15,
  );
  await mutate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent.includes("Tambah ukuran"))
      .click(),
  );
  assert.match(document.body.textContent, /Ukuran baru/);
  await mutate(() =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Template baru")
      .click(),
  );
  const name = [...document.querySelectorAll("label")]
    .find((label) => label.textContent.startsWith("Nama template"))
    .querySelector("input");
  assert.equal(name.value, "Template baru");
});

test("album undo clamps the page index after removing the last duplicate", async () => {
  await act(async () =>
    root.render(
      React.createElement(AlbumDesigner, {
        session: testBackend.value(),
        onClose() {},
      }),
    ),
  );
  await mutate(() =>
    [...document.querySelectorAll(".album-stage button")]
      .find((button) => button.textContent.includes("Duplikat"))
      .click(),
  );
  assert.match(
    document.querySelector(".album-page-navigation").textContent,
    /Halaman 2 dari 2/,
  );
  await mutate(() =>
    document.querySelector('[aria-label="Urungkan perubahan album"]').click(),
  );
  assert.match(
    document.querySelector(".album-page-navigation").textContent,
    /Halaman 1 dari 1/,
  );
  assert.equal(
    document.querySelector('[aria-label="Halaman album sebelumnya"]').disabled,
    true,
  );
});

test("local preview recovers from errors and fits rotated images without cropping", async () => {
  let resize;
  const prior = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback) {
      resize = callback;
    }
    observe() {}
    disconnect() {}
  };
  try {
    await act(async () =>
      root.render(
        React.createElement(LocalPhotoPreview, {
          src: "sortir-local://photo/one",
          name: "one.JPG",
          zoom: 1,
          rotation: 0,
        }),
      ),
    );
    assert.match(document.body.textContent, /Memuat foto/);
    let image = document.querySelector(".local-preview-image img");
    await mutate(() => image.dispatchEvent(new window.Event("error")));
    assert.match(
      document.querySelector('[role="alert"]').textContent,
      /Foto tidak dapat dibuka/,
    );
    await mutate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === "Coba lagi")
        .click(),
    );
    image = document.querySelector(".local-preview-image img");
    const frame = document.querySelector(".local-preview-image");
    Object.defineProperties(frame, {
      clientWidth: { value: 800 },
      clientHeight: { value: 600 },
    });
    Object.defineProperties(image, {
      naturalWidth: { value: 1200 },
      naturalHeight: { value: 1800 },
    });
    await mutate(() => {
      resize();
      image.dispatchEvent(new window.Event("load"));
    });
    assert.equal(frame.getAttribute("aria-busy"), "false");
    assert.equal(image.style.height, "600px");
    assert.equal(image.style.width, "400px");
    await act(async () =>
      root.render(
        React.createElement(LocalPhotoPreview, {
          src: "sortir-local://photo/one",
          name: "one.JPG",
          zoom: 1,
          rotation: 90,
        }),
      ),
    );
    assert.ok(Math.abs(parseFloat(image.style.height) - 800) < 0.01);
    assert.ok(Math.abs(parseFloat(image.style.width) - 533.333) < 0.01);
    assert.match(image.style.transform, /rotate\(90deg\)/);
    await act(async () =>
      root.render(
        React.createElement(LocalPhotoPreview, {
          src: "sortir-local://photo/one",
          name: "one.JPG",
          zoom: 1,
          rotation: 0,
          actualSize: true,
        }),
      ),
    );
    assert.equal(image.style.width, "1200px");
    assert.equal(image.style.height, "1800px");
    assert.equal(frame.style.cursor, "grab");
    assert.match(
      document.querySelector(".local-image-dimensions").textContent,
      /1200 x 1800 px/,
    );
  } finally {
    globalThis.ResizeObserver = prior;
  }
});

test("local sorter pages through 1005 photos with bounded grid, bulk undo and folder recovery", async () => {
  const photos = Array.from({ length: 1005 }, (_, i) => ({
    name: `photo-${String(i + 1).padStart(4, "0")}.JPG`,
    path: `C:/photos/${i}`,
    url: `sortir-local://photo/${i}`,
    thumbnailUrl: `sortir-local://thumb/${i}`,
  }));
  window.electron = {
    selectFolder: async () => "C:/photos",
    readLocalFolder: async () => photos,
  };
  const click = async (text) =>
    mutate(() =>
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === text)
        .click(),
    );
  try {
    await act(async () =>
      root.render(React.createElement(ManualSorter, { onBack() {} })),
    );
    await click("Pilih folder foto");
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/0",
    );
    await click("Grid");
    assert.equal(document.querySelectorAll(".photo-card").length, 60);
    assert.equal(
      document.querySelector(".photo-card img").getAttribute("src"),
      "sortir-local://thumb/0",
    );
    const page = document.querySelector('[aria-label="Pilih halaman grid"]');
    await mutate(() => {
      page.value = "16";
      page.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    assert.equal(document.querySelectorAll(".photo-card").length, 45);
    assert.match(
      document.querySelector(".photo-grid").textContent,
      /photo-1005.JPG/,
    );
    await click("Pilih halaman ini (45)");
    assert.match(
      document.querySelector(".results-line").textContent,
      /45 dipilih/,
    );
    assert.equal(
      JSON.parse(localStorage.getItem("sortir:local:C:/photos")).length,
      45,
    );
    await click("Urungkan pilihan");
    assert.match(
      document.querySelector(".results-line").textContent,
      /0 dipilih/,
    );
    await click("Pilih halaman ini (45)");
    await mutate(() =>
      document.querySelector('[aria-label="Lihat photo-1005.JPG"]').click(),
    );
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/1004",
    );
    assert.match(
      document.querySelector(".preview-actions").textContent,
      /1005\/1005/,
    );
    assert.ok(document.querySelectorAll(".local-thumbnail-row").length < 20);
    assert.equal(
      document
        .querySelector('.local-thumbnail-open[aria-current="true"]')
        .getAttribute("aria-label"),
      "Preview foto 1005: photo-1005.JPG",
    );
    await mutate(() =>
      document
        .querySelector('[aria-label="Preview foto 1004: photo-1004.JPG"]')
        .click(),
    );
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/1003",
    );
    await mutate(() =>
      document
        .querySelector('[aria-label="Preview foto 1005: photo-1005.JPG"]')
        .click(),
    );
    await click("100% (1:1)");
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/1004",
    );
    await act(async () => root.render(null));
    await act(async () =>
      root.render(React.createElement(ManualSorter, { onBack() {} })),
    );
    await click("Pilih folder foto");
    assert.match(
      document.querySelector(".results-line").textContent,
      /45 dipilih/,
    );
    const filter = document.querySelector(
      '[aria-label="Filter pilihan lokal"]',
    );
    await mutate(() => {
      filter.value = "selected";
      filter.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    assert.match(
      document.querySelector(".results-line").textContent,
      /45 file/,
    );
    await mutate(() => {
      filter.value = "unselected";
      filter.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    assert.match(
      document.querySelector(".results-line").textContent,
      /960 file/,
    );
    const advance = document.querySelector('input[type="checkbox"]');
    await mutate(() => advance.click());
    await click("Pilih foto");
    assert.equal(
      document.querySelector(".local-preview-image img").getAttribute("src"),
      "sortir-local://photo/1",
    );
    await mutate(() =>
      document.querySelector('[aria-label="Foto berikutnya"]').dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "z",
          ctrlKey: true,
          bubbles: true,
        }),
      ),
    );
    assert.match(
      document.querySelector(".results-line").textContent,
      /45 dipilih/,
    );
  } finally {
    delete window.electron;
  }
});

test("similarity indexing preserves exact pairwise grouping for large and duplicate hash sets", () => {
  let seed = 123;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  const items = Array.from({ length: 350 }, (_, i) => ({
    id: String(i),
    hash:
      random().toString(2).padStart(32, "0") +
      random().toString(2).padStart(32, "0"),
    sharpness: 100,
  }));
  items.push(
    ...items.slice(0, 30).map((item, i) => ({ ...item, id: `copy-${i}` })),
  );
  const normalize = (groups) =>
    groups.map((group) => [...group].sort().join(",")).sort();
  for (const threshold of [0, 6, 20]) {
    const parent = items.map((_, i) => i);
    const root = (i) => (parent[i] === i ? i : (parent[i] = root(parent[i])));
    for (let i = 0; i < items.length; i++)
      for (let j = i + 1; j < items.length; j++) {
        let distance = 0;
        for (let k = 0; k < 64; k++)
          if (items[i].hash[k] !== items[j].hash[k]) distance++;
        if (distance <= threshold) parent[root(j)] = root(i);
      }
    const expected = new Map();
    items.forEach((item, i) => {
      const key = root(i);
      expected.set(key, [...(expected.get(key) || []), item.id]);
    });
    assert.deepEqual(
      normalize(similarGroups(items, threshold)),
      normalize([...expected.values()].filter((group) => group.length > 1)),
    );
  }
});

test("local analysis visits all 1005 thumbnail URLs and can resume without repeating completed work", async () => {
  const priorFetch = globalThis.fetch,
    priorBitmap = globalThis.createImageBitmap;
  const prototype = dom.window.HTMLCanvasElement.prototype;
  const priorContext = prototype.getContext;
  const requests = [];
  window.electron = {
    selectFolder: async () => "C:/analysis",
    readLocalFolder: async () =>
      Array.from({ length: 1005 }, (_, i) => ({
        name: `${i}.JPG`,
        path: `${i}`,
        url: `sortir-local://photo/${i}`,
        thumbnailUrl: `sortir-local://thumb/${i}`,
      })),
  };
  globalThis.fetch = async (url) => {
    requests.push(url);
    return { ok: true, blob: async () => new Blob() };
  };
  globalThis.createImageBitmap = async () => ({ close() {} });
  prototype.getContext = () => ({
    drawImage() {},
    getImageData(x, y, width, height) {
      return { data: new Uint8ClampedArray(width * height * 4) };
    },
  });
  const button = (text) =>
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === text,
    );
  try {
    await act(async () =>
      root.render(React.createElement(ManualSorter, { onBack() {} })),
    );
    await mutate(() => button("Pilih folder foto").click());
    await mutate(() => button("Analisis kemiripan & ketajaman").click());
    for (
      let tries = 0;
      tries < 400 && !button("Analisis kemiripan & ketajaman");
      tries++
    )
      await act(async () => delay(5));
    assert.ok(button("Analisis kemiripan & ketajaman"), "analysis finishes");
    assert.equal(requests.length, 1005);
    assert.ok(requests.includes("sortir-local://thumb/1004"));
    assert.ok(requests.every((url) => url.includes("://thumb/")));
    await mutate(() => button("Analisis kemiripan & ketajaman").click());
    assert.equal(requests.length, 1005, "completed photos are reused");
  } finally {
    globalThis.fetch = priorFetch;
    globalThis.createImageBitmap = priorBitmap;
    prototype.getContext = priorContext;
    delete window.electron;
  }
});
