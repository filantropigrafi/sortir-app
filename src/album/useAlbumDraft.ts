import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoSession } from "../types/index";
import type { AlbumDocument, AlbumRecord, AlbumSettings } from "./types";
import { newAlbum, validateAlbum, stableAlbumJson } from "./model";
import { firebaseService } from "../services/firebase";

export function useAlbumDraft(
  session: PhotoSession,
  settings: AlbumSettings,
  initialPhotos: string[],
  readOnly = false,
) {
  const key = `sortir:album:${session.id}`;
  const [device] = useState(() => {
    try {
      let id = sessionStorage.getItem("sortir:album-device");
      if (!id) {
        id = crypto.randomUUID();
        sessionStorage.setItem("sortir:album-device", id);
      }
      return id;
    } catch {
      return crypto.randomUUID();
    }
  });
  const [local] = useState(() => {
    if (readOnly) return null;
    try {
      const raw =
        localStorage.getItem(`${key}:${device}`) || localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      validateAlbum(
        parsed.document,
        [...session.drive_files, ...(session.edited_files || [])],
        60,
      );
      if (!Number.isInteger(parsed.revision)) return null;
      return parsed;
    } catch {
      return null;
    }
  });
  const [document, setDocument] = useState<AlbumDocument>(() =>
    local?.dirty
      ? local.document
      : {
          ...newAlbum(session.title || "Album cerita saya", initialPhotos),
          paper: structuredClone(
            settings.papers.find((p) => p.id === settings.default_paper_id) ||
              settings.papers[0],
          ),
        },
  );
  const [record, setRecord] = useState<AlbumRecord | null>(null),
    [dirty, setDirty] = useState(!!local?.dirty),
    [conflict, setConflict] = useState(false),
    [syncing, setSyncing] = useState(false),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [storageError, setStorageError] = useState(""),
    [online, setOnline] = useState(navigator.onLine);
  const current = useRef(document),
    dirtyRef = useRef(dirty),
    revision = useRef<number>(local?.dirty ? local.revision : 0),
    remote = useRef<AlbumRecord | null>(null),
    conflictRef = useRef(false),
    pending = useRef<string | null>(null),
    flight = useRef<Promise<void> | null>(null);
  const [past, setPast] = useState<AlbumDocument[]>([]),
    [future, setFuture] = useState<AlbumDocument[]>([]);
  const persist = useCallback(
    (value: AlbumDocument, unsaved: boolean) => {
      if (readOnly) return;
      try {
        const json = JSON.stringify({
          document: value,
          revision: revision.current,
          dirty: unsaved,
          device,
        });
        localStorage.setItem(`${key}:${device}`, json);
        localStorage.setItem(key, json);
        setStorageError("");
      } catch {
        setStorageError(
          "Draf belum tersimpan di perangkat. Unduh berkas desain sebagai cadangan sebelum menutup halaman.",
        );
      }
    },
    [key, device, readOnly],
  );
  const replace = useCallback(
    (value: AlbumDocument, unsaved: boolean) => {
      current.current = value;
      dirtyRef.current = unsaved;
      setDocument(value);
      setDirty(unsaved);
      persist(value, unsaved);
    },
    [persist],
  );
  const change = (transform: (value: AlbumDocument) => AlbumDocument) => {
    if (
      readOnly ||
      remote.current?.status === "submitted" ||
      session.expiry_date <= Date.now()
    )
      return;
    const previous = current.current,
      next = transform(structuredClone(previous));
    if (stableAlbumJson(next) === stableAlbumJson(previous)) return;
    setPast((items) => [...items, previous].slice(-20));
    setFuture([]);
    setError("");
    replace(next, true);
  };
  const undo = () => {
    if (readOnly || record?.status === "submitted" || !past.length) return;
    const previous = current.current;
    setFuture((items) => [previous, ...items]);
    replace(past[past.length - 1], true);
    setPast((items) => items.slice(0, -1));
  };
  const redo = () => {
    if (readOnly || record?.status === "submitted" || !future.length) return;
    const previous = current.current;
    setPast((items) => [...items, previous]);
    replace(future[0], true);
    setFuture((items) => items.slice(1));
  };
  useEffect(
    () =>
      firebaseService.subscribeAlbum(
        session.id,
        (value) => {
          remote.current = value;
          setRecord(value);
          setLoaded(true);
          if (!value) return;
          if (value.revision === revision.current) return;
          if (
            pending.current === stableAlbumJson(value.document) &&
            value.device_id === device
          )
            return;
          if (dirtyRef.current) {
            conflictRef.current = true;
            setConflict(true);
            return;
          }
          revision.current = value.revision;
          replace(value.document, false);
          setPast([]);
          setFuture([]);
        },
        (err) => {
          setError(err.message);
          setLoaded(true);
        },
      ),
    [session.id, replace, device],
  );
  useEffect(() => {
    const on = () => {
        setOnline(true);
        setError("");
      },
      off = () => setOnline(false);
    const unload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== key || !event.newValue || readOnly) return;
      try {
        const value = JSON.parse(event.newValue);
        if (
          value.device !== device &&
          value.dirty &&
          stableAlbumJson(value.document) !== stableAlbumJson(current.current)
        ) {
          conflictRef.current = true;
          setConflict(true);
        }
      } catch {}
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    window.addEventListener("beforeunload", unload);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("storage", storage);
    };
  }, [key, device, readOnly]);
  const flush = useCallback(async () => {
    if (flight.current) await flight.current;
    if (!dirtyRef.current) return;
    if (!navigator.onLine)
      throw new Error(
        "Sedang offline. Draf album tetap tersimpan di perangkat.",
      );
    if (conflictRef.current)
      throw new Error("Tinjau konflik draf terlebih dahulu.");
    const operation = (async () => {
      const snapshot = current.current;
      pending.current = stableAlbumJson(snapshot);
      setSyncing(true);
      try {
        const next = await firebaseService.saveAlbum(
          session.id,
          snapshot,
          revision.current,
          device,
        );
        revision.current = next;
        replace(
          current.current,
          stableAlbumJson(current.current) !== stableAlbumJson(snapshot),
        );
        setError("");
      } catch (err) {
        if ((err as Error).message === "DRAFT_CONFLICT") {
          conflictRef.current = true;
          setConflict(true);
        }
        throw err;
      } finally {
        pending.current = null;
        setSyncing(false);
      }
    })();
    flight.current = operation;
    try {
      await operation;
    } finally {
      flight.current = null;
    }
  }, [session.id, device, replace]);
  useEffect(() => {
    if (
      !dirty ||
      !online ||
      conflict ||
      syncing ||
      error ||
      readOnly ||
      record?.status === "submitted"
    )
      return;
    const timer = window.setTimeout(
      () =>
        flush().catch((err) =>
          setError(
            err.message === "DRAFT_CONFLICT"
              ? "Album berubah di perangkat lain."
              : err.message,
          ),
        ),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [
    document,
    dirty,
    online,
    conflict,
    syncing,
    error,
    readOnly,
    record?.status,
    flush,
  ]);
  const resolve = async (keepLocal: boolean) => {
    if (flight.current) await flight.current.catch(() => {});
    const value = await firebaseService.getAlbum(session.id);
    if (!value) throw new Error("Draf tersinkron belum tersedia.");
    remote.current = value;
    setRecord(value);
    revision.current = value.revision;
    conflictRef.current = false;
    setConflict(false);
    setError("");
    replace(keepLocal ? current.current : value.document, keepLocal);
    setPast([]);
    setFuture([]);
  };
  const submit = async () => {
    const intended = stableAlbumJson(current.current);
    await flush();
    if (dirtyRef.current || intended !== stableAlbumJson(current.current))
      throw new Error("Draf masih berubah. Tinjau lalu kirim ulang.");
    const next = await firebaseService.saveAlbum(
      session.id,
      current.current,
      revision.current,
      device,
      true,
    );
    revision.current = next;
    const value: AlbumRecord = {
      ...(remote.current || {}),
      document: current.current,
      submitted_document: current.current,
      status: "submitted",
      revision: next,
      device_id: device,
      updated_at: Date.now(),
      submitted_at: Date.now(),
    };
    remote.current = value;
    setRecord(value);
    replace(current.current, false);
  };
  return {
    document,
    record,
    dirty,
    conflict,
    syncing,
    loaded,
    error,
    storageError,
    online,
    change,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
    flush,
    resolve,
    submit,
  };
}
