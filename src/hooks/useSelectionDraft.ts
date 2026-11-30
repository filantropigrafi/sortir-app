import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoSession, PhotoReview, SelectionDraft } from "../types/index";
import { firebaseService } from "../services/firebase";
import { draftContent, editable, validDraft } from "../utils/selection";

interface LocalDraft {
  draft: SelectionDraft;
  revision: number;
  selectionRevision: number;
  dirty: boolean;
}
function deviceId() {
  try {
    const saved = sessionStorage.getItem("sortir-device");
    if (saved) return saved;
    const id = crypto.randomUUID();
    sessionStorage.setItem("sortir-device", id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
const makeDraft = (session: PhotoSession, device: string): SelectionDraft => ({
  selected: session.draft?.selected || session.selected_files || [],
  reviews: session.draft?.reviews || {},
  updated_at: Date.now(),
  device_id: device,
});

export function useSelectionDraft(initial: PhotoSession) {
  const device = useRef(deviceId());
  const key = `sortir:draft:${initial.id}`;
  const ownKey = `${key}:${device.current}`;
  const initialLocal = useRef<LocalDraft | null>(null);
  const initialized = useRef(false);
  if (!initialized.current) {
    initialized.current = true;
    try {
      const raw = localStorage.getItem(ownKey) || localStorage.getItem(key);
      const saved = raw ? JSON.parse(raw) : null;
      if (
        saved &&
        validDraft(saved.draft) &&
        Number.isInteger(saved.revision) &&
        Number.isInteger(saved.selectionRevision)
      )
        initialLocal.current = saved;
    } catch {
      /* A corrupt saved draft must not stop the gallery. */
    }
  }
  const [session, setSession] = useState(initial);
  const [draft, setDraft] = useState<SelectionDraft>(
    initialLocal.current?.dirty
      ? initialLocal.current.draft
      : makeDraft(initial, device.current),
  );
  const [dirty, setDirty] = useState(!!initialLocal.current?.dirty);
  const [conflict, setConflict] = useState(
    !!initialLocal.current?.dirty &&
      initialLocal.current.revision !== (initial.draft_revision || 0),
  );
  const [online, setOnline] = useState(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const revision = useRef(
    initialLocal.current?.dirty
      ? initialLocal.current.revision
      : initial.draft_revision || 0,
  );
  const selectionRevision = useRef(
    initialLocal.current?.dirty
      ? initialLocal.current.selectionRevision
      : initial.selection_revision || 0,
  );
  const current = useRef(draft);
  const dirtyRef = useRef(dirty);
  const sessionRef = useRef(session);
  const conflictRef = useRef(conflict);
  const pending = useRef<string | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const [history, setHistory] = useState<SelectionDraft[]>([]);
  const [future, setFuture] = useState<SelectionDraft[]>([]);
  const persist = useCallback(
    (value: SelectionDraft, unsaved: boolean) => {
      const record: LocalDraft = {
        draft: value,
        revision: revision.current,
        selectionRevision: selectionRevision.current,
        dirty: unsaved,
      };
      try {
        const json = JSON.stringify(record);
        localStorage.setItem(ownKey, json);
        localStorage.setItem(key, json);
        setStorageError("");
      } catch {
        setStorageError(
          "Penyimpanan perangkat penuh atau diblokir. Unduh cadangan draf sebelum menutup halaman.",
        );
      }
    },
    [key, ownKey],
  );
  const replace = useCallback(
    (value: SelectionDraft, unsaved: boolean) => {
      current.current = value;
      dirtyRef.current = unsaved;
      setDraft(value);
      setDirty(unsaved);
      persist(value, unsaved);
    },
    [persist],
  );
  const change = useCallback(
    (transform: (value: SelectionDraft) => SelectionDraft) => {
      if (!editable(sessionRef.current)) return;
      const old = current.current;
      const next = {
        ...transform(old),
        updated_at: Date.now(),
        device_id: device.current,
      };
      if (draftContent(old) === draftContent(next)) return;
      setHistory((items) => [...items, old].slice(-40));
      setFuture([]);
      setError("");
      replace(next, true);
    },
    [replace],
  );
  const toggle = (id: string) =>
    change((value) => {
      const selected = value.selected.includes(id)
        ? value.selected.filter((item) => item !== id)
        : value.selected.length < sessionRef.current.max_selection
          ? [...value.selected, id]
          : value.selected;
      return {
        ...value,
        selected,
        reviews: {
          ...value.reviews,
          ...(selected.includes(id)
            ? {
                [id]: {
                  rating: value.reviews[id]?.rating || 0,
                  rejected: false,
                },
              }
            : {}),
        },
      };
    });
  const review = (id: string, update: Partial<PhotoReview>) =>
    change((value) => {
      const item = {
        rating: 0,
        rejected: false,
        ...value.reviews[id],
        ...update,
      };
      return {
        ...value,
        reviews: { ...value.reviews, [id]: item },
        selected: item.rejected
          ? value.selected.filter((item) => item !== id)
          : value.selected,
      };
    });
  const undo = () => {
    if (!editable(sessionRef.current) || !history.length) return;
    const previous = current.current;
    setFuture((items) => [previous, ...items]);
    replace(history[history.length - 1], true);
    setHistory((items) => items.slice(0, -1));
  };
  const redo = () => {
    if (!editable(sessionRef.current) || !future.length) return;
    const previous = current.current;
    setHistory((items) => [...items, previous]);
    replace(future[0], true);
    setFuture((items) => items.slice(1));
  };
  useEffect(() => {
    const unsubscribe = firebaseService.subscribeToSession(
      initial.id,
      (updated) => {
        sessionRef.current = updated;
        setSession(updated);
        const nextRevision = updated.draft_revision || 0;
        if (nextRevision === revision.current) return; // Chat/status updates must never replace a draft.
        const remote = makeDraft(updated, device.current);
        if (
          pending.current === draftContent(remote) &&
          updated.draft?.device_id === device.current
        )
          return;
        if (dirtyRef.current) {
          conflictRef.current = true;
          setConflict(true);
          return;
        }
        revision.current = nextRevision;
        selectionRevision.current = updated.selection_revision || 0;
        replace(remote, false);
        setHistory([]);
        setFuture([]);
      },
      (err) => setError(err.message),
    );
    return unsubscribe;
  }, [initial.id, replace]);
  useEffect(() => {
    const connected = () => {
      setOnline(true);
      setError("");
    };
    const disconnected = () => setOnline(false);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || conflictRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== key || !event.newValue) return;
      try {
        const remote = JSON.parse(event.newValue) as LocalDraft;
        if (
          remote.draft.device_id !== device.current &&
          remote.dirty &&
          draftContent(remote.draft) !== draftContent(current.current)
        ) {
          conflictRef.current = true;
          setConflict(true);
        }
      } catch {
        /* Invalid cross-tab data is ignored. */
      }
    };
    window.addEventListener("online", connected);
    window.addEventListener("offline", disconnected);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("storage", storage);
    };
  }, [key]);
  const flush = useCallback(async () => {
    if (inFlight.current) await inFlight.current;
    if (!dirtyRef.current) return;
    if (!navigator.onLine)
      throw new Error("Sedang offline. Draf tetap tersimpan di perangkat ini.");
    if (conflictRef.current)
      throw new Error("Selesaikan perbedaan draf terlebih dahulu.");
    const operation = (async () => {
      const value = current.current;
      pending.current = draftContent(value);
      setSyncing(true);
      try {
        const next = await firebaseService.saveDraft(
          initial.id,
          value,
          revision.current,
        );
        revision.current = next;
        const stillDirty =
          draftContent(current.current) !== draftContent(value);
        replace(current.current, stillDirty);
        setError("");
      } catch (err) {
        if (err instanceof Error && err.message === "DRAFT_CONFLICT") {
          conflictRef.current = true;
          setConflict(true);
        }
        throw err;
      } finally {
        pending.current = null;
        setSyncing(false);
      }
    })();
    inFlight.current = operation;
    try {
      await operation;
    } finally {
      inFlight.current = null;
    }
  }, [initial.id, replace]);
  useEffect(() => {
    if (!dirty || conflict || !online || !editable(session) || syncing || error)
      return;
    const timer = window.setTimeout(() => {
      flush().catch((err) =>
        setError(
          err.message === "DRAFT_CONFLICT"
            ? "Draf berbeda dengan perangkat lain."
            : err.message,
        ),
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [
    draft,
    dirty,
    conflict,
    online,
    session.status,
    session.expiry_date,
    syncing,
    error,
    flush,
  ]);
  const resolve = async (keepLocal: boolean) => {
    if (inFlight.current) await inFlight.current.catch(() => {});
    const fresh = await firebaseService.getSessionById(initial.id);
    if (!fresh) throw new Error("Sesi tidak ditemukan.");
    sessionRef.current = fresh;
    setSession(fresh);
    revision.current = fresh.draft_revision || 0;
    selectionRevision.current = fresh.selection_revision || 0;
    conflictRef.current = false;
    setConflict(false);
    setError("");
    replace(
      keepLocal
        ? {
            ...current.current,
            device_id: device.current,
            updated_at: Date.now(),
          }
        : makeDraft(fresh, device.current),
      keepLocal,
    );
    setHistory([]);
    setFuture([]);
  };
  const submit = async () => {
    const intended = current.current;
    await flush();
    if (dirtyRef.current)
      throw new Error("Draf masih berubah. Coba kirim kembali.");
    if (draftContent(intended) !== draftContent(current.current))
      throw new Error(
        "Draf berubah selama pengiriman. Tinjau pilihan lalu kirim kembali.",
      );
    const expectedDraft = revision.current,
      expectedSelection = selectionRevision.current;
    await firebaseService.updateSessionSelection(
      initial.id,
      intended,
      expectedDraft,
      expectedSelection,
    );
    revision.current = expectedDraft + 1;
    selectionRevision.current = expectedSelection + 1;
    replace(current.current, false);
    sessionRef.current = {
      ...sessionRef.current,
      status: "submitted" as PhotoSession["status"],
      selected_files: current.current.selected,
    };
    setSession(sessionRef.current);
  };
  return {
    session,
    draft,
    dirty,
    conflict,
    online,
    syncing,
    error,
    storageError,
    toggle,
    review,
    change,
    undo,
    redo,
    canUndo: !!history.length,
    canRedo: !!future.length,
    flush,
    submit,
    resolve,
    restored: !!initialLocal.current?.dirty,
  };
}
