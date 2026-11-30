import { initializeApp } from "firebase/app";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  setDoc,
  getDocs,
  getDoc,
  updateDoc,
  doc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  arrayUnion,
  runTransaction,
  writeBatch,
} from "firebase/firestore";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  browserLocalPersistence,
  setPersistence,
} from "firebase/auth";
import {
  ClientData,
  PhotoSession,
  SessionStatus,
  StudioSettings,
  ChatMessage,
  DriveHistoryEntry,
  DriveFile,
  SelectionDraft,
  ActivityEntry,
  SessionPreset,
  SelectionVersion,
} from "../types/index";
import {
  assertRevision,
  validateDraft,
  validateTransition,
  STATUS_LABELS,
} from "../utils/selection";

import type {
  AlbumDocument,
  AlbumRecord,
  AlbumSettings,
  AlbumTemplate,
} from "../album/types";
import { DEFAULT_ALBUM_SETTINGS } from "../album/templates";
import {
  validateAlbum,
  validateAlbumSettings,
  validateTemplate,
  albumWarnings,
  samePaper,
} from "../album/model";
const cleanAlbum = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const albumFiles = (session: PhotoSession) => [
  ...session.drive_files,
  ...(session.edited_files || []),
];

const activityEntry = (
  text: string,
  actor: "admin" | "client" = "admin",
): ActivityEntry => ({
  id: crypto.randomUUID(),
  timestamp: Date.now(),
  actor,
  text,
});
const history = (session: PhotoSession, entry: ActivityEntry) =>
  [...(session.activity || []), entry].slice(-100);

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Validate required environment variables
const requiredEnvVars = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
];
const missingEnvVars = requiredEnvVars.filter(
  (envVar) => !import.meta.env[envVar],
);

if (missingEnvVars.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingEnvVars.join(", ")}. Please check your .env.local file.`,
  );
}

const app = initializeApp(firebaseConfig);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
  // experimentalForceLongPolling: true,
});
const auth = getAuth(app);

// Enable persistence
setPersistence(auth, browserLocalPersistence).catch(console.error);

export const firebaseService = {
  getAuth: () => auth,
  subscribeAlbumTemplates: (
    callback: (templates: AlbumTemplate[]) => void,
    onError?: (error: Error) => void,
  ) =>
    onSnapshot(
      collection(db, "album_templates"),
      (snap) =>
        callback(
          snap.docs.map(
            (item) => ({ ...item.data(), id: item.id }) as AlbumTemplate,
          ),
        ),
      onError,
    ),
  subscribeAlbumSettings: (
    callback: (settings: AlbumSettings) => void,
    onError?: (error: Error) => void,
  ) =>
    onSnapshot(
      doc(db, "album_settings", "studio"),
      (snap) =>
        callback(
          snap.exists()
            ? (snap.data() as AlbumSettings)
            : structuredClone(DEFAULT_ALBUM_SETTINGS),
        ),
      onError,
    ),
  saveAlbumSettings: async (
    settings: AlbumSettings,
    expectedVersion: number,
  ) => {
    validateAlbumSettings(settings);
    return runTransaction(db, async (transaction) => {
      const ref = doc(db, "album_settings", "studio"),
        snap = await transaction.get(ref);
      assertRevision(snap.exists() ? snap.data().version : 0, expectedVersion);
      transaction.set(
        ref,
        cleanAlbum({ ...settings, version: expectedVersion + 1 }),
      );
      return expectedVersion + 1;
    });
  },
  saveAlbumTemplate: async (
    template: AlbumTemplate,
    expectedVersion: number,
  ) => {
    validateTemplate(template);
    return runTransaction(db, async (transaction) => {
      const ref = doc(db, "album_templates", template.id),
        snap = await transaction.get(ref);
      assertRevision(
        snap.exists() ? snap.data().version : expectedVersion,
        expectedVersion,
      );
      const version = expectedVersion + 1;
      transaction.set(ref, cleanAlbum({ ...template, version }));
      return version;
    });
  },
  subscribeAlbum: (
    sessionId: string,
    callback: (album: AlbumRecord | null) => void,
    onError?: (error: Error) => void,
  ) =>
    onSnapshot(
      doc(db, "sessions", sessionId, "albums", "main"),
      (snap) => callback(snap.exists() ? (snap.data() as AlbumRecord) : null),
      onError,
    ),
  getAlbum: async (sessionId: string): Promise<AlbumRecord | null> => {
    const snap = await getDoc(doc(db, "sessions", sessionId, "albums", "main"));
    return snap.exists() ? (snap.data() as AlbumRecord) : null;
  },
  saveAlbum: async (
    sessionId: string,
    document: AlbumDocument,
    expectedRevision: number,
    deviceId: string,
    submit = false,
  ) => {
    return runTransaction(db, async (transaction) => {
      const sessionRef = doc(db, "sessions", sessionId),
        albumRef = doc(db, "sessions", sessionId, "albums", "main");
      const [sessionSnap, albumSnap, settingsSnap] = await Promise.all([
        transaction.get(sessionRef),
        transaction.get(albumRef),
        transaction.get(doc(db, "album_settings", "studio")),
      ]);
      if (!sessionSnap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = sessionSnap.data() as PhotoSession,
        previous = albumSnap.exists()
          ? (albumSnap.data() as AlbumRecord)
          : null;
      if (session.expiry_date <= Date.now())
        throw new Error("Akses sesi sudah berakhir. Hubungi studio.");
      assertRevision(previous?.revision, expectedRevision);
      if (previous?.status === "submitted")
        throw new Error(
          "Album sudah dikirim dan terkunci. Minta admin membuka revisi.",
        );
      const settings = settingsSnap.exists()
        ? (settingsSnap.data() as AlbumSettings)
        : DEFAULT_ALBUM_SETTINGS;
      validateAlbum(document, albumFiles(session), settings.max_pages, submit);
      const paperAllowed = settings.papers.some((paper) =>
        samePaper(paper, document.paper),
      );
      if (!paperAllowed && !samePaper(previous?.document.paper, document.paper))
        throw new Error(
          "Ukuran kertas ini tidak diizinkan studio. Pilih ukuran yang tersedia.",
        );
      if (submit && albumWarnings(document).length)
        throw new Error(
          "Selesaikan pemeriksaan halaman sebelum mengirim album.",
        );
      const now = Date.now(),
        revision = expectedRevision + 1;
      const record: AlbumRecord = {
        ...(previous || {}),
        document: cleanAlbum(document),
        revision,
        status: submit ? "submitted" : "draft",
        device_id: deviceId,
        updated_at: now,
        ...(submit
          ? { submitted_document: cleanAlbum(document), submitted_at: now }
          : {}),
      };
      transaction.set(albumRef, record);
      transaction.update(sessionRef, {
        album_status: record.status,
        album_title: document.title,
        album_updated_at: now,
        ...(submit
          ? {
              activity: history(
                session,
                activityEntry(
                  `Album dikirim: ${document.title} (${document.pages.length} halaman)`,
                  "client",
                ),
              ),
            }
          : {}),
      });
      if (submit)
        transaction.set(
          doc(
            db,
            "sessions",
            sessionId,
            "albums",
            "main",
            "submissions",
            String(revision),
          ),
          { document: cleanAlbum(document), revision, submitted_at: now },
        );
      return revision;
    });
  },
  reopenAlbum: async (sessionId: string, reason: string) => {
    if (!reason.trim()) throw new Error("Tuliskan alasan revisi album.");
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId, "albums", "main"),
        sessionRef = doc(db, "sessions", sessionId);
      const [snap, sessionSnap] = await Promise.all([
        transaction.get(ref),
        transaction.get(sessionRef),
      ]);
      if (!snap.exists() || !sessionSnap.exists())
        throw new Error("Album tidak ditemukan.");
      const album = snap.data() as AlbumRecord,
        session = sessionSnap.data() as PhotoSession;
      if (album.status !== "submitted") throw new Error("Album belum dikirim.");
      transaction.update(ref, {
        status: "draft",
        admin_note: reason.trim(),
        revision: album.revision + 1,
        updated_at: Date.now(),
      });
      transaction.update(sessionRef, {
        album_status: "draft",
        activity: history(
          session,
          activityEntry(`Revisi album: ${reason.trim()}`),
        ),
      });
    });
  },

  subscribeToPresets: (
    callback: (presets: SessionPreset[]) => void,
    onError?: (error: Error) => void,
  ) =>
    onSnapshot(
      collection(db, "session_presets"),
      (snap) =>
        callback(
          snap.docs.map(
            (item) => ({ ...item.data(), id: item.id }) as SessionPreset,
          ),
        ),
      onError,
    ),
  savePreset: async (preset: SessionPreset) => {
    if (
      !preset.name.trim() ||
      !Number.isInteger(preset.max_selection) ||
      preset.max_selection < 1 ||
      preset.max_selection > 10000 ||
      !Number.isInteger(preset.expiry_days) ||
      preset.expiry_days < 1 ||
      preset.expiry_days > 365
    )
      throw new Error("Nama, kuota, atau masa berlaku preset tidak valid.");
    await setDoc(doc(db, "session_presets", preset.id), preset);
  },
  loginAdmin: async (email: string, pass: string) => {
    return await signInWithEmailAndPassword(auth, email, pass);
  },

  logoutAdmin: async () => {
    return await signOut(auth);
  },

  getSettings: (): StudioSettings => ({
    google_api_key:
      import.meta.env.VITE_GOOGLE_API_KEY ||
      (() => {
        throw new Error(
          "VITE_GOOGLE_API_KEY is required. Please check your .env.local file.",
        );
      })(),
  }),

  getClients: async (): Promise<ClientData[]> => {
    const q = query(collection(db, "clients"), orderBy("client_name", "asc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ClientData);
  },

  subscribeToSessions: (
    callback: (sessions: PhotoSession[]) => void,
    onError?: (error: Error) => void,
  ) => {
    const q = query(collection(db, "sessions"), orderBy("created_at", "desc"));
    return onSnapshot(
      q,
      (snap) => {
        const data = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as PhotoSession,
        );
        callback(data);
      },
      onError,
    );
  },

  subscribeToSession: (
    sessionId: string,
    callback: (session: PhotoSession) => void,
    onError?: (error: Error) => void,
  ) => {
    return onSnapshot(
      doc(db, "sessions", sessionId),
      (doc) => {
        if (doc.exists()) {
          callback({ id: doc.id, ...doc.data() } as PhotoSession);
        } else onError?.(new Error("Sesi sudah dihapus oleh studio."));
      },
      onError,
    );
  },

  createSession: async (
    session: Omit<
      PhotoSession,
      "id" | "status" | "created_at" | "selected_files" | "expiry_date"
    >,
    expiryDays: number,
    client: Omit<ClientData, "id">,
  ): Promise<string> => {
    if (
      !Number.isInteger(session.max_selection) ||
      session.max_selection < 1 ||
      session.max_selection > 10000
    )
      throw new Error("Kuota foto harus antara 1–10.000.");
    if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 365)
      throw new Error("Masa akses harus antara 1–365 hari.");
    if (!session.drive_files.length)
      throw new Error("Folder belum berisi foto yang didukung.");
    const now = Date.now();
    const expiryTime = expiryDays * 24 * 60 * 60 * 1000;
    const driveFolderIds = [
      ...new Set(
        session.drive_folder_ids?.length
          ? session.drive_folder_ids
          : [session.drive_folder_id],
      ),
    ];

    const newSession = {
      ...session,
      drive_folder_ids: driveFolderIds,
      status: SessionStatus.OPEN,
      created_at: now,
      expiry_date: now + expiryTime,
      selected_files: [],
      comments: {},
      messages: [],
      drive_history: driveFolderIds.map((folderId) => ({
          type: "original",
          url: `https://drive.google.com/drive/folders/${folderId}`,
          timestamp: now,
          folderId,
      })),
      is_confirmed: false,
      selection_revision: 0,
      draft_revision: 0,
      activity: [activityEntry("Sesi dibuat")],
    };
    const docRef = doc(collection(db, "sessions"));
    const batch = writeBatch(db);
    batch.set(doc(db, "clients", session.client_id), client);
    batch.set(docRef, newSession);
    await batch.commit();
    return docRef.id;
  },

  addSourceFolder: async (
    sessionId: string,
    folderId: string,
    files: DriveFile[],
  ): Promise<number> => {
    if (!folderId.trim()) throw new Error("Folder Google Drive tidak valid.");
    if (!files.length) throw new Error("Folder belum berisi foto.");
    return runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      const folderIds = [
        ...new Set([
          session.drive_folder_id,
          ...(session.drive_folder_ids || []),
        ]),
      ];
      if (folderIds.includes(folderId))
        throw new Error("Folder ini sudah ditambahkan ke sesi.");

      let addedFiles = 0;
      const mergedFiles = new Map(
        session.drive_files.map((file) => [file.fileId, file]),
      );
      for (const file of files) {
        if (!mergedFiles.has(file.fileId)) {
          mergedFiles.set(file.fileId, file);
          addedFiles += 1;
        }
      }

      const now = Date.now();
      const historyEntry: DriveHistoryEntry = {
        type: "original",
        url: `https://drive.google.com/drive/folders/${folderId}`,
        timestamp: now,
        folderId,
      };
      transaction.update(ref, {
        drive_folder_ids: [...folderIds, folderId],
        drive_files: [...mergedFiles.values()],
        drive_history: arrayUnion(historyEntry),
        activity: history(
          session,
          activityEntry(`Folder foto sumber ditambahkan (${addedFiles} foto baru)`),
        ),
      });
      return addedFiles;
    });
  },

  deleteSession: async (sessionId: string) => {
    const albumVersions = await getDocs(
      collection(db, "sessions", sessionId, "albums", "main", "submissions"),
    );
    for (let index = 0; index < albumVersions.docs.length; index += 450) {
      const batch = writeBatch(db);
      albumVersions.docs
        .slice(index, index + 450)
        .forEach((version) => batch.delete(version.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, "sessions", sessionId, "albums", "main"));
    const versions = await getDocs(
      collection(db, "sessions", sessionId, "selection_versions"),
    );
    for (let index = 0; index < versions.docs.length; index += 450) {
      const batch = writeBatch(db);
      versions.docs
        .slice(index, index + 450)
        .forEach((version) => batch.delete(version.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, "sessions", sessionId));
  },

  extendExpiry: async (sessionId: string, days: number) => {
    const docRef = doc(db, "sessions", sessionId);
    const extraTime = days * 24 * 60 * 60 * 1000;
    if (!Number.isInteger(days) || days < 1 || days > 365)
      throw new Error("Perpanjangan tidak valid.");
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(docRef);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      transaction.update(docRef, {
        expiry_date: Math.max(Date.now(), session.expiry_date) + extraTime,
        activity: history(
          session,
          activityEntry(`Akses diperpanjang ${days} hari`),
        ),
      });
    });
  },

  validateAccessCode: async (code: string): Promise<PhotoSession | null> => {
    const q = query(
      collection(db, "sessions"),
      where("access_code", "==", code.trim().toUpperCase()),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const session = {
      id: snap.docs[0].id,
      ...snap.docs[0].data(),
    } as PhotoSession;

    // Validasi masa berlaku
    if (Date.now() > session.expiry_date) {
      throw new Error("EXPIRED");
    }

    return session;
  },

  getSessionById: async (sessionId: string): Promise<PhotoSession | null> => {
    const docRef = doc(db, "sessions", sessionId);
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;

    const session = { id: snap.id, ...snap.data() } as PhotoSession;

    // Validasi masa berlaku
    if (Date.now() > session.expiry_date) {
      throw new Error("EXPIRED");
    }

    return session;
  },

  saveDraft: async (
    sessionId: string,
    draft: SelectionDraft,
    expectedRevision: number,
  ) => {
    return runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      validateDraft(session, draft);
      assertRevision(session.draft_revision, expectedRevision);
      const next = expectedRevision + 1;
      transaction.update(ref, { draft, draft_revision: next });
      return next;
    });
  },

  updateSessionSelection: async (
    sessionId: string,
    draft: SelectionDraft,
    expectedDraftRevision: number,
    expectedSelectionRevision: number,
  ) => {
    return runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      validateDraft(session, draft, true);
      assertRevision(session.draft_revision, expectedDraftRevision);
      assertRevision(session.selection_revision, expectedSelectionRevision);
      transaction.update(ref, {
        selected_files: draft.selected,
        submitted_reviews: draft.reviews,
        submitted_comments: session.comments || {},
        draft,
        draft_revision: expectedDraftRevision + 1,
        selection_revision: expectedSelectionRevision + 1,
        status: SessionStatus.SUBMITTED,
        submitted_at: Date.now(),
        is_confirmed: false,
        activity: history(
          session,
          activityEntry(
            `${draft.selected.length} foto dikirim · versi ${expectedSelectionRevision + 1}`,
            "client",
          ),
        ),
      });
      transaction.set(
        doc(
          db,
          "sessions",
          sessionId,
          "selection_versions",
          String(expectedSelectionRevision + 1),
        ),
        {
          version: expectedSelectionRevision + 1,
          submitted_at: Date.now(),
          selected_files: draft.selected,
          files: session.drive_files.filter((file) =>
            draft.selected.includes(file.fileId),
          ),
          reviews: draft.reviews,
          comments: session.comments || {},
        },
      );
    });
  },

  getSelectionVersions: async (
    sessionId: string,
  ): Promise<SelectionVersion[]> => {
    const snap = await getDocs(
      query(
        collection(db, "sessions", sessionId, "selection_versions"),
        orderBy("version", "desc"),
      ),
    );
    return snap.docs.map((item) => item.data() as SelectionVersion);
  },

  sendMessage: async (sessionId: string, message: Omit<ChatMessage, "id">) => {
    const docRef = doc(db, "sessions", sessionId);
    const msgWithId = { ...message, id: crypto.randomUUID(), read: false };
    await updateDoc(docRef, {
      messages: arrayUnion(msgWithId),
    });
  },

  markMessagesAsRead: async (
    sessionId: string,
    viewerRole: "admin" | "client",
    currentMessages: ChatMessage[],
  ) => {
    const readIds = new Set(
      currentMessages
        .filter((m) => m.sender !== viewerRole && !m.read)
        .map((m) => m.id),
    );
    if (!readIds.size) return;
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) return;
      const messages = (snap.data().messages || []) as ChatMessage[];
      transaction.update(ref, {
        messages: messages.map((m) =>
          readIds.has(m.id) ? { ...m, read: true } : m,
        ),
      });
    });
  },

  updatePhotoComment: async (
    sessionId: string,
    fileId: string,
    comment: string,
  ) => {
    if (comment.length > 2000) throw new Error("Catatan terlalu panjang.");
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      if (
        session.status !== SessionStatus.OPEN ||
        session.expiry_date <= Date.now()
      )
        throw new Error("Catatan terkunci. Minta studio membuka revisi.");
      if (!session.drive_files.some((file) => file.fileId === fileId))
        throw new Error("Foto tidak ditemukan.");
      transaction.update(ref, {
        comments: { ...(session.comments || {}), [fileId]: comment.trim() },
      });
    });
  },

  updateSessionStatus: async (
    sessionId: string,
    status: SessionStatus,
    reason = "",
  ) => {
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      validateTransition(
        session.status,
        status,
        reason,
        !!session.edited_files?.length,
      );
      const revision = status === SessionStatus.OPEN;
      transaction.update(ref, {
        status,
        is_confirmed: !revision,
        ...(revision
          ? {
              revision_note: reason.trim(),
              draft: {
                selected: session.selected_files,
                reviews: session.draft?.reviews || {},
                updated_at: Date.now(),
                device_id: "admin",
              },
              draft_revision: (session.draft_revision || 0) + 1,
            }
          : {}),
        activity: history(
          session,
          activityEntry(
            revision
              ? `Revisi dibuka: ${reason.trim()}`
              : `Status: ${STATUS_LABELS[status]}`,
          ),
        ),
      });
    });
  },

  assignEditor: async (sessionId: string, editor: string) => {
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, "sessions", sessionId);
      const snap = await transaction.get(ref);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      transaction.update(ref, {
        assigned_editor: editor.trim(),
        activity: history(
          session,
          activityEntry(`Editor: ${editor.trim() || "belum ditugaskan"}`),
        ),
      });
    });
  },

  addEditedFolder: async (
    sessionId: string,
    folderId: string,
    files: any[],
    url: string,
  ) => {
    const docRef = doc(db, "sessions", sessionId);
    const historyEntry: DriveHistoryEntry = {
      type: "edited",
      url: url,
      timestamp: Date.now(),
      folderId: folderId,
    };

    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(docRef);
      if (!snap.exists()) throw new Error("Sesi tidak ditemukan.");
      const session = snap.data() as PhotoSession;
      validateTransition(
        session.status,
        SessionStatus.EDITED,
        "",
        files.length > 0,
      );
      transaction.update(docRef, {
        edited_folder_id: folderId,
        edited_files: files,
        status: SessionStatus.EDITED,
        drive_history: arrayUnion(historyEntry),
        activity: history(
          session,
          activityEntry(`${files.length} hasil edit ditambahkan`),
        ),
      });
    });
  },
};
