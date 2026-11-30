import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { firebaseService, adapter } from "../.qa/service-bundle.mjs";
const session = {
  status: "open",
  expiry_date: Date.now() + 86400000,
  max_selection: 2,
  selected_files: [],
  draft_revision: 0,
  selection_revision: 0,
  drive_files: [{ fileId: "a", name: "a.JPG" }],
  messages: [],
  activity: [],
};
const draft = {
  selected: ["a"],
  reviews: { a: { rating: 5, rejected: false } },
  updated_at: Date.now(),
  device_id: "test",
};
beforeEach(() => {
  adapter.reset();
  adapter.seed("sessions/test", session);
});
test("Firebase service autosave increments draft revision without submitting", async () => {
  assert.equal(await firebaseService.saveDraft("test", draft, 0), 1);
  const saved = adapter.read("sessions/test");
  assert.equal(saved.status, "open");
  assert.equal(saved.draft_revision, 1);
  assert.deepEqual(saved.selected_files, []);
});
test("Firebase service rejects stale writes without changing database", async () => {
  await firebaseService.saveDraft("test", draft, 0);
  await assert.rejects(
    firebaseService.saveDraft("test", { ...draft, selected: [] }, 0),
    /DRAFT_CONFLICT/,
  );
  assert.deepEqual(adapter.read("sessions/test").draft.selected, ["a"]);
});
test("Firebase service submission atomically stores official selection and immutable version", async () => {
  await firebaseService.updateSessionSelection("test", draft, 0, 0);
  const saved = adapter.read("sessions/test"),
    version = adapter.read("sessions/test/selection_versions/1");
  assert.equal(saved.status, "submitted");
  assert.equal(saved.selection_revision, 1);
  assert.deepEqual(version.selected_files, ["a"]);
  assert.deepEqual(saved.submitted_reviews, draft.reviews);
  await assert.rejects(
    firebaseService.saveDraft("test", { ...draft, selected: [] }, 1),
    /terkunci/,
  );
});
test("Firebase service rejects quota and invalid review metadata", async () => {
  await assert.rejects(
    firebaseService.saveDraft(
      "test",
      { ...draft, reviews: { a: { rating: 9, rejected: false } } },
      0,
    ),
    /Format/,
  );
  await assert.rejects(
    firebaseService.saveDraft(
      "test",
      { ...draft, reviews: { a: { rating: 0, rejected: true } } },
      0,
    ),
    /dilewati/,
  );
});
test("Firebase service revision keeps previously submitted selection intact", async () => {
  await firebaseService.updateSessionSelection("test", draft, 0, 0);
  await firebaseService.updateSessionStatus("test", "open", "Ganti foto");
  const saved = adapter.read("sessions/test");
  assert.equal(saved.status, "open");
  assert.deepEqual(saved.selected_files, ["a"]);
  assert.equal(saved.revision_note, "Ganti foto");
  assert.equal(saved.draft_revision, 2);
  assert.ok(adapter.read("sessions/test/selection_versions/1"));
});
test("Firebase service saves every original Drive folder and its history", async () => {
  const sessionId = await firebaseService.createSession(
    {
      access_code: "ABC123",
      client_id: "client",
      drive_folder_id: "folder-one",
      drive_folder_ids: ["folder-one", "folder-two"],
      max_selection: 2,
      drive_files: [{ fileId: "photo-one", name: "photo-one.jpg" }],
    },
    7,
    {
      order_id: "SS-12345678",
      client_name: "Client",
      email: "",
      phone: "",
      event_date: "2026-11-30",
      service_type: "Potret",
    },
  );
  const saved = adapter.read(`sessions/${sessionId}`);
  assert.deepEqual(saved.drive_folder_ids, ["folder-one", "folder-two"]);
  assert.deepEqual(
    saved.drive_history.map((entry) => entry.folderId),
    ["folder-one", "folder-two"],
  );
  assert.equal(adapter.read("clients/client").client_name, "Client");
  const legacySessionId = await firebaseService.createSession(
    {
      access_code: "OLD123",
      client_id: "client",
      drive_folder_id: "legacy-folder",
      max_selection: 2,
      drive_files: [{ fileId: "legacy-photo", name: "legacy-photo.jpg" }],
    },
    7,
    {
      order_id: "SS-12345678",
      client_name: "Client",
      email: "",
      phone: "",
      event_date: "2026-11-30",
      service_type: "Potret",
    },
  );
  const legacySession = adapter.read(`sessions/${legacySessionId}`);
  assert.deepEqual(legacySession.drive_folder_ids, ["legacy-folder"]);
  assert.deepEqual(
    legacySession.drive_history.map((entry) => entry.folderId),
    ["legacy-folder"],
  );
});
test("Firebase service adds a source folder atomically without duplicate photos or folders", async () => {
  adapter.seed("sessions/test", {
    ...session,
    drive_folder_id: "folder-one",
    drive_folder_ids: ["folder-one"],
    drive_files: [{ fileId: "existing", name: "existing.jpg" }],
    drive_history: [],
  });
  const added = await firebaseService.addSourceFolder("test", "folder-two", [
    { fileId: "existing", name: "duplicate.jpg" },
    { fileId: "new", name: "new.jpg" },
  ]);
  const saved = adapter.read("sessions/test");
  assert.equal(added, 1);
  assert.deepEqual(saved.drive_folder_ids, ["folder-one", "folder-two"]);
  assert.deepEqual(
    saved.drive_files.map((file) => file.fileId),
    ["existing", "new"],
  );
  assert.deepEqual(
    saved.drive_history.map((entry) => entry.folderId),
    ["folder-two"],
  );
  await assert.rejects(
    firebaseService.addSourceFolder("test", "folder-two", [
      { fileId: "another", name: "another.jpg" },
    ]),
    /sudah ditambahkan/,
  );
});
test("marking old messages read preserves messages that arrived later", async () => {
  adapter.seed("sessions/test", {
    ...session,
    messages: [
      { id: "old", sender: "client", read: false },
      { id: "new", sender: "client", read: false },
    ],
  });
  await firebaseService.markMessagesAsRead("test", "admin", [
    { id: "old", sender: "client", read: false },
  ]);
  const messages = adapter.read("sessions/test").messages;
  assert.equal(messages.length, 2);
  assert.equal(messages[0].read, true);
  assert.equal(messages[1].read, false);
});
test("photo notes are locked after submission and use photo IDs", async () => {
  await firebaseService.updatePhotoComment("test", "a", "Cerahkan wajah");
  assert.equal(adapter.read("sessions/test").comments.a, "Cerahkan wajah");
  await firebaseService.updateSessionSelection("test", draft, 0, 0);
  await assert.rejects(
    firebaseService.updatePhotoComment("test", "a", "Ubah lagi"),
    /terkunci/,
  );
});

test("revision notes remain drafts until a new official selection is submitted", async () => {
  await firebaseService.updatePhotoComment("test", "a", "Old official note");
  await firebaseService.updateSessionSelection("test", draft, 0, 0);
  await firebaseService.updateSessionStatus("test", "open", "Revise notes");
  await firebaseService.updatePhotoComment("test", "a", "New draft note");
  const saved = adapter.read("sessions/test");
  assert.equal(saved.comments.a, "New draft note");
  assert.equal(saved.submitted_comments.a, "Old official note");
  assert.equal(
    adapter.read("sessions/test/selection_versions/1").comments.a,
    "Old official note",
  );
});

import {
  newAlbum,
  autoLayout,
  BASE_ALBUM_TEMPLATES,
  DEFAULT_ALBUM_SETTINGS,
} from "../.qa/album-bundle.mjs";
const albumDocument = () =>
  autoLayout(newAlbum("Album klien", ["a"]), BASE_ALBUM_TEMPLATES[0]);
test("album autosave and submission keep retouch selection independent", async () => {
  const doc = albumDocument();
  assert.equal(await firebaseService.saveAlbum("test", doc, 0, "client"), 1);
  assert.equal(adapter.read("sessions/test").status, "open");
  assert.deepEqual(adapter.read("sessions/test").selected_files, []);
  assert.equal(
    await firebaseService.saveAlbum("test", doc, 1, "client", true),
    2,
  );
  assert.equal(adapter.read("sessions/test").album_status, "submitted");
  assert.equal(adapter.read("sessions/test/albums/main").status, "submitted");
  assert.deepEqual(
    adapter.read("sessions/test/albums/main/submissions/2").document,
    doc,
  );
});
test("album writes reject stale revision and locked submissions", async () => {
  const doc = albumDocument();
  await firebaseService.saveAlbum("test", doc, 0, "one");
  await assert.rejects(
    firebaseService.saveAlbum("test", doc, 0, "two"),
    /DRAFT_CONFLICT/,
  );
  await firebaseService.saveAlbum("test", doc, 1, "one", true);
  await assert.rejects(
    firebaseService.saveAlbum("test", doc, 2, "one"),
    /terkunci/,
  );
});
test("album revision preserves the submitted snapshot until resubmission", async () => {
  const doc = albumDocument();
  await firebaseService.saveAlbum("test", doc, 0, "one", true);
  await assert.rejects(firebaseService.reopenAlbum("test", ""), /alasan/);
  await firebaseService.reopenAlbum("test", "Ganti sampul");
  const reopened = adapter.read("sessions/test/albums/main");
  assert.equal(reopened.status, "draft");
  assert.equal(reopened.revision, 2);
  const changed = { ...doc, title: "Album direvisi" };
  await firebaseService.saveAlbum("test", changed, 2, "one");
  assert.equal(
    adapter.read("sessions/test/albums/main").submitted_document.title,
    "Album klien",
  );
  assert.equal(
    adapter.read("sessions/test/albums/main/submissions/1").document.title,
    "Album klien",
  );
});
test("album source, expiry, empty frames and paper policy are validated before any write", async () => {
  const doc = albumDocument();
  const missing = { ...doc, photo_ids: ["missing"] };
  await assert.rejects(
    firebaseService.saveAlbum("test", missing, 0, "one"),
    /tidak tersedia/,
  );
  await assert.rejects(
    firebaseService.saveAlbum(
      "test",
      { ...doc, paper: { ...doc.paper, width_mm: 555 } },
      0,
      "one",
    ),
    /tidak diizinkan/,
  );
  await assert.rejects(
    firebaseService.saveAlbum("test", newAlbum("Kosong"), 0, "one", true),
    /bingkai/,
  );
  adapter.seed("sessions/test", { ...session, expiry_date: 0 });
  await assert.rejects(
    firebaseService.saveAlbum("test", doc, 0, "one"),
    /berakhir/,
  );
  assert.equal(adapter.read("sessions/test/albums/main"), undefined);
});
test("shared album settings and template updates are revision checked", async () => {
  const settings = structuredClone(DEFAULT_ALBUM_SETTINGS);
  assert.equal(await firebaseService.saveAlbumSettings(settings, 0), 1);
  await assert.rejects(
    firebaseService.saveAlbumSettings(settings, 0),
    /DRAFT_CONFLICT/,
  );
  const template = structuredClone(BASE_ALBUM_TEMPLATES[0]);
  assert.equal(await firebaseService.saveAlbumTemplate(template, 1), 2);
  await assert.rejects(
    firebaseService.saveAlbumTemplate(template, 1),
    /DRAFT_CONFLICT/,
  );
});
