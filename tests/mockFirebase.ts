import type {
  AlbumRecord,
  AlbumDocument,
  AlbumSettings,
  AlbumTemplate,
} from "../src/album/types";
import { DEFAULT_ALBUM_SETTINGS } from "../src/album/templates";
import {
  validateAlbum,
  albumWarnings,
  stableAlbumJson,
} from "../src/album/model";
let albumRecord: AlbumRecord | null = null;
const albumListeners = new Set<(record: AlbumRecord | null) => void>();
const emitAlbum = () =>
  albumListeners.forEach((listener) =>
    listener(albumRecord ? JSON.parse(stableAlbumJson(albumRecord)) : null),
  );
import type { PhotoSession, SelectionDraft } from "../src/types/index";
import { SessionStatus } from "../src/types/index";
import {
  assertRevision,
  validateSelection,
  validateTransition,
} from "../src/utils/selection";
export const fixtureSession: PhotoSession = {
  id: "qa-session",
  title: "Pernikahan Rani & Dimas",
  client_id: "qa-client",
  access_code: "QA-DEMO-001",
  drive_folder_id: "qa-folder",
  expiry_date: Date.now() + 30 * 86400000,
  created_at: Date.now(),
  status: SessionStatus.OPEN,
  max_selection: 10,
  selected_files: [],
  draft_revision: 0,
  selection_revision: 0,
  drive_files: Array.from({ length: 64 }, (_, i) => ({
    fileId: `photo-${i}`,
    name: `FG_${String(i + 1).padStart(4, "0")}.JPG`,
    mimeType: "image/jpeg",
    thumbnailLink: "/og-image.jpg",
    createdTime: Date.now() + i * 1000,
  })),
};
let session = structuredClone(fixtureSession);
const listeners = new Set<(session: PhotoSession) => void>();
let paused = false;
export const testBackend = {
  reset(value = fixtureSession) {
    session = structuredClone(value);
    listeners.clear();
    paused = false;
    albumRecord = null;
    albumListeners.clear();
  },
  albumValue() {
    return albumRecord ? structuredClone(albumRecord) : null;
  },
  albumPatch(value: AlbumRecord) {
    albumRecord = structuredClone(value);
    emitAlbum();
  },
  value() {
    return structuredClone(session);
  },
  patch(value: Partial<PhotoSession>) {
    session = { ...session, ...structuredClone(value) };
    emit();
  },
  pause(value: boolean) {
    paused = value;
  },
};
const emit = () =>
  listeners.forEach((listener) => listener(structuredClone(session)));
export const firebaseService = {
  subscribeAlbumSettings: (callback: (settings: AlbumSettings) => void) => {
    callback(structuredClone(DEFAULT_ALBUM_SETTINGS));
    return () => {};
  },
  subscribeAlbumTemplates: (callback: (templates: AlbumTemplate[]) => void) => {
    callback([]);
    return () => {};
  },
  saveAlbumSettings: async (_settings: AlbumSettings, expected: number) =>
    expected + 1,
  saveAlbumTemplate: async (_template: AlbumTemplate, expected: number) =>
    expected + 1,
  subscribeAlbum: (
    _id: string,
    callback: (record: AlbumRecord | null) => void,
  ) => {
    albumListeners.add(callback);
    callback(albumRecord ? structuredClone(albumRecord) : null);
    return () => {
      albumListeners.delete(callback);
    };
  },
  getAlbum: async () => (albumRecord ? structuredClone(albumRecord) : null),
  saveAlbum: async (
    _id: string,
    document: AlbumDocument,
    expected: number,
    device: string,
    submit = false,
  ) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    assertRevision(albumRecord?.revision, expected);
    if (albumRecord?.status === "submitted")
      throw new Error("Album sudah dikirim dan terkunci.");
    validateAlbum(
      document,
      [...session.drive_files, ...(session.edited_files || [])],
      40,
      submit,
    );
    if (submit && albumWarnings(document).length)
      throw new Error("Selesaikan pemeriksaan halaman.");
    albumRecord = {
      ...(albumRecord || {}),
      document: structuredClone(document),
      revision: expected + 1,
      status: submit ? "submitted" : "draft",
      device_id: device,
      updated_at: Date.now(),
      ...(submit
        ? {
            submitted_document: structuredClone(document),
            submitted_at: Date.now(),
          }
        : {}),
    };
    emitAlbum();
    return expected + 1;
  },
  reopenAlbum: async (_id: string, reason: string) => {
    if (!reason.trim()) throw new Error("Alasan revisi diperlukan.");
    if (albumRecord) {
      albumRecord = {
        ...albumRecord,
        status: "draft",
        revision: albumRecord.revision + 1,
        admin_note: reason,
      };
      emitAlbum();
    }
  },

  getAuth: () => ({
    currentUser: null,
    onAuthStateChanged: (callback: (user: unknown) => void) => {
      callback(null);
      return () => {};
    },
  }),
  loginAdmin: async () => {},
  logoutAdmin: async () => {},
  getSettings: () => ({ google_api_key: "qa-only" }),
  getClients: async () => [
    {
      id: "qa-client",
      client_name: "Rani & Dimas",
      service_type: "Pernikahan",
      event_date: "2026-10-31",
      email: "",
      phone: "",
      order_id: "QA",
    },
  ],
  subscribeToPresets: (callback: (items: unknown[]) => void) => {
    callback([]);
    return () => {};
  },
  savePreset: async () => {},
  createSession: async () => "qa-session",
  subscribeToSessions: (callback: (items: PhotoSession[]) => void) => {
    const listener = () =>
      callback([
        testBackend.value(),
        {
          ...testBackend.value(),
          id: "qa-2",
          status: SessionStatus.SUBMITTED,
          selected_files: ["photo-1"],
          title: "Potret keluarga",
          assigned_editor: "Nadia",
        },
        {
          ...testBackend.value(),
          id: "qa-3",
          status: SessionStatus.EDITING,
          title: "Wisuda",
          assigned_editor: "Arif",
        },
      ]);
    listener();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  subscribeToSession: (
    _id: string,
    callback: (value: PhotoSession) => void,
  ) => {
    listeners.add(callback);
    callback(testBackend.value());
    return () => {
      listeners.delete(callback);
    };
  },
  getSessionById: async () => testBackend.value(),
  validateAccessCode: async () => testBackend.value(),
  saveDraft: async (_id: string, draft: SelectionDraft, expected: number) => {
    await new Promise((resolve) => setTimeout(resolve, paused ? 80 : 5));
    validateSelection(session, draft.selected);
    assertRevision(session.draft_revision, expected);
    session.draft = structuredClone(draft);
    session.draft_revision = expected + 1;
    emit();
    return expected + 1;
  },
  updateSessionSelection: async (
    _id: string,
    draft: SelectionDraft,
    draftVersion: number,
    selectionVersion: number,
  ) => {
    validateSelection(session, draft.selected, true);
    assertRevision(session.draft_revision, draftVersion);
    assertRevision(session.selection_revision, selectionVersion);
    session = {
      ...session,
      selected_files: draft.selected,
      draft,
      submitted_reviews: draft.reviews,
      draft_revision: draftVersion + 1,
      selection_revision: selectionVersion + 1,
      status: SessionStatus.SUBMITTED,
    };
    emit();
  },
  updateSessionStatus: async (
    _id: string,
    status: SessionStatus,
    reason = "",
  ) => {
    validateTransition(
      session.status,
      status,
      reason,
      !!session.edited_files?.length,
    );
    session.status = status;
    emit();
  },
  assignEditor: async (_id: string, editor: string) => {
    session.assigned_editor = editor;
    emit();
  },
  extendExpiry: async () => {},
  deleteSession: async () => {},
  addEditedFolder: async () => {},
  getSelectionVersions: async () => [],
  updatePhotoComment: async (_id: string, name: string, text: string) => {
    session.comments = {
      ...session.comments,
      [name.replace(/\./g, "_")]: text,
    };
    emit();
  },
  sendMessage: async (
    _id: string,
    message: { sender: "client" | "admin"; text: string; timestamp: number },
  ) => {
    session.messages = [
      ...(session.messages || []),
      { ...message, id: crypto.randomUUID(), read: false },
    ];
    emit();
  },
  markMessagesAsRead: async () => {},
};
