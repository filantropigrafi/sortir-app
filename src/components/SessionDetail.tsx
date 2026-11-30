import { useCallback, useEffect, useState, lazy, Suspense } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  History,
  ArrowRight,
} from "lucide-react";
import toast from "react-hot-toast";
import type {
  ClientData,
  PhotoSession,
  SelectionVersion,
} from "../types/index";
import { SessionStatus } from "../types/index";
import { firebaseService } from "../services/firebase";
import { driveService } from "../services/driveService";
import { fileSorterService } from "../services/fileSorter";
import { exportSelection } from "../utils/export";
import { STATUS_LABELS, TRANSITIONS } from "../utils/selection";
import { getDriveImageUrl } from "../utils/imageLoader";
import Modal from "./ui/Modal";
import SessionChat from "./SessionChat";
import PhotoNoteDetails from "./PhotoNoteDetails";
import { sessionPhotoNotes } from "../utils/photoNotes";

const AlbumDesigner = lazy(() => import("../album/AlbumDesigner"));
export default function SessionDetail({
  session,
  client,
  onClose,
  onDeleted,
}: {
  session: PhotoSession;
  client?: ClientData;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [albumOpen, setAlbumOpen] = useState(false);
  const closeAlbum = useCallback(() => setAlbumOpen(false), []);
  const [tab, setTab] = useState("workflow"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [editor, setEditor] = useState(session.assigned_editor || ""),
    [reason, setReason] = useState("");
  const [editedUrl, setEditedUrl] = useState(""),
    [sourceFolderUrl, setSourceFolderUrl] = useState(""),
    [confirmation, setConfirmation] = useState<string | null>(null);
  const [source, setSource] = useState(""),
    [progress, setProgress] = useState("");
  const [versions, setVersions] = useState<SelectionVersion[]>([]),
    [versionsLoading, setVersionsLoading] = useState(false);
  useEffect(() => {
    if (tab !== "history") return;
    let active = true;
    setVersionsLoading(true);
    firebaseService
      .getSelectionVersions(session.id)
      .then((items) => {
        if (active) setVersions(items);
      })
      .catch(() => {
        if (active) setError("Riwayat versi belum dapat dimuat.");
      })
      .finally(() => {
        if (active) setVersionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, session.id, session.selection_revision]);
  const [preview, setPreview] = useState<string | null>(null);
  const selected = session.drive_files.filter((file) =>
    session.selected_files.includes(file.fileId),
  );
  const sourceFolderIds = session.drive_folder_ids?.length
    ? session.drive_folder_ids
    : [session.drive_folder_id];
  const notedFiles = session.drive_files.filter((file) => {
    const notes = sessionPhotoNotes(session, file);
    return notes.current.trim() || notes.official.trim();
  });
  const closePreview = useCallback(() => setPreview(null), []);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const changeStatus = async (status: string) =>
    run(async () => {
      await firebaseService.updateSessionStatus(
        session.id,
        status as SessionStatus,
        reason,
      );
      setReason("");
      setConfirmation(null);
      toast.success("Status sesi diperbarui.");
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(session.access_code);
      toast.success("Kode akses disalin.");
    } catch {
      setError(
        "Kode tidak dapat disalin otomatis. Salin kode yang ditampilkan.",
      );
    }
  };
  return (
    <Modal
      title={client?.client_name || session.title || "Detail sesi"}
      onClose={onClose}
      wide
    >
      <div className="detail-summary">
        <div>
          <span className={`status status-${session.status}`}>
            {STATUS_LABELS[session.status]}
          </span>
          <p>
            {client?.service_type || "Sesi foto"} ·{" "}
            {client?.event_date || "Tanggal belum diisi"}
          </p>
        </div>
        <button className="button" onClick={copy}>
          <Copy size={16} />
          {session.access_code}
        </button>
      </div>
      <nav className="tabs detail-tabs" aria-label="Detail sesi">
        {[
          ["workflow", "Proses kerja"],
          ["photos", `Pilihan (${selected.length})`],
          ["notes", `Catatan (${notedFiles.length})`],
          [
            "album",
            session.album_status === "submitted" ? "Album baru" : "Album",
          ],
          ["chat", "Percakapan"],
          ["history", "Aktivitas"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
            {id === "chat" &&
              (session.messages || []).some(
                (m) => m.sender === "client" && !m.read,
              ) && <span className="notification-dot" />}
          </button>
        ))}
      </nav>
      {error && (
        <div className="notice warning" role="alert">
          {error}
        </div>
      )}
      {tab === "workflow" && (
        <div className="detail-columns">
          <section className="stack">
            <div className="section-heading">
              <h3>Langkah berikutnya</h3>
              <p>
                Versi pilihan {session.selection_revision || 0} ·{" "}
                {selected.length}/{session.max_selection} foto dikirim
              </p>
            </div>
            <ol className="workflow-steps">
              {Object.entries(STATUS_LABELS).map(([status, label], index) => (
                <li
                  className={session.status === status ? "current" : ""}
                  key={status}
                >
                  <span>{index + 1}</span>
                  {label}
                </li>
              ))}
            </ol>
            {session.status === "open" && (
              <div className="notice">
                Klien sedang memilih. {session.draft?.selected.length || 0} foto
                ada dalam draf; daftar edit resmi tersedia setelah dikirim.
              </div>
            )}
            <div className="button-row">
              {(TRANSITIONS[session.status] || [])
                .filter((status) => status !== "open" && status !== "edited")
                .map((status) => (
                  <button
                    key={status}
                    className="button primary"
                    disabled={busy}
                    onClick={() => setConfirmation(status)}
                  >
                    {status === "confirmed"
                      ? "Konfirmasi pilihan"
                      : status === "editing"
                        ? "Mulai pengerjaan"
                        : "Selesaikan sesi"}
                    <ArrowRight size={17} />
                  </button>
                ))}
            </div>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                run(() => firebaseService.assignEditor(session.id, editor));
              }}
            >
              <label htmlFor="assigned-editor">Editor yang bertugas</label>
              <div className="button-row">
                <input
                  id="assigned-editor"
                  maxLength={100}
                  value={editor}
                  onChange={(event) => setEditor(event.target.value)}
                  placeholder="Nama editor"
                />
                <button className="button" disabled={busy}>
                  Simpan
                </button>
              </div>
              <small>
                Penugasan internal; tidak mengirim undangan atau pesan.
              </small>
            </form>
            {session.status === "editing" && (
              <form
                className="panel stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  run(async () => {
                    const id = driveService.getFolderIdFromUrl(editedUrl);
                    if (!id)
                      throw new Error(
                        "Masukkan tautan folder Drive yang valid.",
                      );
                    const files = await driveService.fetchFolderContents(
                      id,
                      firebaseService.getSettings().google_api_key,
                    );
                    if (!files.length)
                      throw new Error("Folder hasil edit belum berisi foto.");
                    await firebaseService.addEditedFolder(
                      session.id,
                      id,
                      files,
                      editedUrl,
                    );
                    setEditedUrl("");
                    toast.success("Hasil edit tersedia untuk klien.");
                  });
                }}
              >
                <h3>Kirim hasil edit</h3>
                <label htmlFor="edited-url">Tautan folder Google Drive</label>
                <input
                  id="edited-url"
                  type="url"
                  required
                  value={editedUrl}
                  onChange={(event) => setEditedUrl(event.target.value)}
                  placeholder="https://drive.google.com/drive/folders/…"
                />
                <p className="helper">
                  Periksa isi dan izin akses folder sebelum dikirim.
                </p>
                <button className="button primary" disabled={busy}>
                  {busy ? "Memeriksa folder…" : "Tambahkan hasil edit"}
                </button>
              </form>
            )}
            {session.edited_folder_id && (
              <a
                className="button"
                href={`https://drive.google.com/drive/folders/${session.edited_folder_id}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={17} />
                Buka hasil edit ({session.edited_files?.length || 0})
              </a>
            )}
            {session.status !== "open" && (
              <section className="panel stack">
                <h3>Buka revisi pilihan</h3>
                <p className="helper">
                  Daftar yang pernah dikirim tetap tercatat. Klien dapat
                  mengubah draf lalu mengirim versi baru. Koordinasikan ulang
                  pengerjaan dengan editor.
                </p>
                <label htmlFor="revision-reason">Alasan revisi</label>
                <textarea
                  id="revision-reason"
                  maxLength={1000}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Contoh: klien ingin mengganti 3 foto…"
                />
                <button
                  className="button"
                  disabled={busy || !reason.trim()}
                  onClick={() => setConfirmation("open")}
                >
                  Buka revisi untuk klien
                </button>
              </section>
            )}
          </section>
          <aside className="stack">
            <section className="panel stack">
              <h3>Informasi sesi</h3>
              <dl className="info-list">
                <div>
                  <dt>Klien</dt>
                  <dd>{client?.client_name || "Belum diisi"}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{client?.email || "Belum diisi"}</dd>
                </div>
                <div>
                  <dt>Telepon</dt>
                  <dd>{client?.phone || "Belum diisi"}</dd>
                </div>
                <div>
                  <dt>Akses berakhir</dt>
                  <dd>
                    {new Date(session.expiry_date).toLocaleDateString("id-ID")}
                  </dd>
                </div>
                <div>
                  <dt>Editor</dt>
                  <dd>{session.assigned_editor || "Belum ditugaskan"}</dd>
                </div>
              </dl>
              <button
                className="button"
                disabled={busy}
                onClick={() => setConfirmation("extend")}
              >
                Perpanjang 7 hari
              </button>
              {sourceFolderIds.map((folderId, index) => (
                <a
                  className="button"
                  href={`https://drive.google.com/drive/folders/${folderId}`}
                  target="_blank"
                  rel="noreferrer"
                  key={folderId}
                >
                  <FolderOpen size={17} />
                  {sourceFolderIds.length > 1
                    ? `Folder foto sumber ${index + 1}`
                    : "Folder foto sumber"}
                </a>
              ))}
              <form
                className="stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  run(async () => {
                    const folderId =
                      driveService.getFolderIdFromUrl(sourceFolderUrl);
                    if (!folderId)
                      throw new Error(
                        "Masukkan tautan folder Google Drive yang valid.",
                      );
                    if (sourceFolderIds.includes(folderId))
                      throw new Error(
                        "Folder ini sudah ditambahkan ke sesi.",
                      );
                    const files = await driveService.fetchFoldersContents(
                      [folderId],
                      firebaseService.getSettings().google_api_key,
                    );
                    const addedFiles = await firebaseService.addSourceFolder(
                      session.id,
                      folderId,
                      files,
                    );
                    setSourceFolderUrl("");
                    toast.success(
                      `Folder ditambahkan; ${addedFiles} foto baru tersedia.`,
                    );
                  });
                }}
              >
                <label htmlFor="source-folder-url">
                  Tambahkan folder Google Drive
                </label>
                <input
                  id="source-folder-url"
                  type="url"
                  required
                  value={sourceFolderUrl}
                  onChange={(event) => setSourceFolderUrl(event.target.value)}
                  placeholder="https://drive.google.com/drive/folders/…"
                />
                <small>
                  Foto yang sudah ada tidak akan digandakan.
                </small>
                <button className="button" disabled={busy}>
                  {busy ? "Memeriksa folder…" : "Tambahkan folder"}
                </button>
              </form>
            </section>
            <section className="panel stack">
              <h3>Ekspor daftar pilihan</h3>
              <p className="helper">
                Daftar resmi yang telah dikirim klien, termasuk rating dan
                catatan.
              </p>
              <div className="button-row">
                <button
                  className="button"
                  disabled={!selected.length}
                  onClick={() => exportSelection(session, "csv")}
                >
                  <Download size={16} />
                  CSV
                </button>
                <button
                  className="button"
                  disabled={!selected.length}
                  onClick={() => exportSelection(session, "txt")}
                >
                  TXT
                </button>
              </div>
            </section>
            {window.electron && (
              <section className="panel stack">
                <h3>Sortir file komputer</h3>
                <p className="helper">
                  File dengan nama dasar yang sama (JPG/RAW) dipindahkan ke
                  FILE_SORTED. Pastikan file sumber telah dicadangkan.
                </p>
                <button
                  className="button"
                  disabled={busy || !selected.length}
                  onClick={() =>
                    run(async () => {
                      const folder = await fileSorterService.pickLocalFolder();
                      if (folder) setSource(folder);
                    })
                  }
                >
                  <FolderOpen size={17} />
                  Pilih folder sumber
                </button>
                {source && (
                  <>
                    <p className="path-text">{source}</p>
                    <button
                      className="button"
                      disabled={
                        busy ||
                        !["confirmed", "editing"].includes(session.status)
                      }
                      onClick={() => setConfirmation("sort")}
                    >
                      Tinjau pemindahan {selected.length} foto
                    </button>
                  </>
                )}
                {progress && <p role="status">{progress}</p>}
              </section>
            )}
            <button
              className="button danger subtle"
              onClick={() => setConfirmation("delete")}
            >
              Hapus sesi
            </button>
          </aside>
        </div>
      )}
      {tab === "photos" && (
        <section className="stack">
          <div className="section-heading">
            <h3>Daftar edit resmi</h3>
            <p>
              {session.status === "open"
                ? "Draf klien belum menjadi daftar edit baru."
                : "Pilihan yang telah dikirim klien."}
            </p>
          </div>
          {!selected.length ? (
            <div className="empty compact">
              <p>Klien belum mengirim pilihan.</p>
            </div>
          ) : (
            <div className="photo-grid detail-photos">
              {selected.map((file) => (
                <article className="photo-card" key={file.fileId}>
                  <button
                    className="photo-image photo-open"
                    onClick={() => setPreview(file.fileId)}
                    aria-label={`Perbesar ${file.name}`}
                  >
                    <img
                      loading="lazy"
                      src={getDriveImageUrl(file.fileId, 600)}
                      alt={file.name}
                      referrerPolicy="no-referrer"
                    />
                  </button>
                  <div className="photo-caption">
                    <p>{file.name}</p>
                    <small>
                      Rating{" "}
                      {session.submitted_reviews?.[file.fileId]?.rating || 0}/5
                    </small>
                    <PhotoNoteDetails session={session} file={file} />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {tab === "notes" && (
        <section className="stack">
          <div className="section-heading">
            <h3>Catatan per foto</h3>
            <p>
              Semua catatan klien, termasuk foto yang belum dipilih. Catatan
              draf dibedakan dari catatan saat pilihan dikirim.
            </p>
          </div>
          {!notedFiles.length ? (
            <div className="empty compact">
              <p>Belum ada catatan pada sesi ini.</p>
            </div>
          ) : (
            <div className="admin-note-list">
              {notedFiles.map((file) => (
                <article className="admin-note-card" key={file.fileId}>
                  <button
                    onClick={() => setPreview(file.fileId)}
                    aria-label={`Buka catatan ${file.name}`}
                  >
                    <img
                      src={getDriveImageUrl(file.fileId, 400)}
                      alt={file.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                  <div>
                    <h3>{file.name}</h3>
                    <small>
                      {session.selected_files.includes(file.fileId)
                        ? "Masuk daftar pilihan"
                        : "Belum masuk daftar pilihan"}
                    </small>
                    <PhotoNoteDetails session={session} file={file} />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {tab === "album" && (
        <section className="stack">
          <h3>Desain album klien</h3>
          <p>
            Album disimpan terpisah dari pilihan retouch. Tinjau kiriman
            terakhir, unduh PDF/JPEG/JSON, atau buka revisi untuk klien.
          </p>
          <p className="helper">
            {session.album_title || "Belum ada album tersimpan"} -{" "}
            {session.album_status === "submitted"
              ? "Menunggu tinjauan studio"
              : "Draf klien"}
          </p>
          <button className="button primary" onClick={() => setAlbumOpen(true)}>
            Buka desain album
          </button>
        </section>
      )}
      {albumOpen && (
        <Modal title="Tinjauan album klien" onClose={closeAlbum} wide>
          <Suspense fallback={<p role="status">Memuat album...</p>}>
            <AlbumDesigner session={session} readOnly onClose={closeAlbum} />
          </Suspense>
        </Modal>
      )}
      {tab === "chat" && <SessionChat session={session} role="admin" />}
      {tab === "history" && (
        <section className="stack">
          <h3>Versi pilihan yang dikirim</h3>
          {versionsLoading ? (
            <p role="status">Memuat riwayat versi...</p>
          ) : versions.length ? (
            <div className="version-list">
              {versions.map((version) => (
                <div className="panel button-row" key={version.version}>
                  <div>
                    <strong>
                      Versi {version.version} - {version.selected_files.length}{" "}
                      foto
                    </strong>
                    <p className="helper">
                      {new Date(version.submitted_at).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <button
                    className="button small"
                    onClick={() =>
                      exportSelection(
                        {
                          ...session,
                          selected_files: version.selected_files,
                          drive_files: version.files,
                          submitted_reviews: version.reviews,
                          comments: version.comments,
                          submitted_comments: version.comments,
                          selection_revision: version.version,
                        },
                        "csv",
                      )
                    }
                  >
                    Unduh daftar versi {version.version}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="helper">
              Versi baru dicatat setiap kali klien mengirim pilihan melalui
              pembaruan aplikasi ini.
            </p>
          )}
          <h3>Aktivitas sesi</h3>
          <p className="helper">
            100 aktivitas operasional terakhir. Sesi lama mungkin belum memiliki
            riwayat lengkap.
          </p>
          <ol className="activity-list">
            {[...(session.activity || [])].reverse().map((item) => (
              <li key={item.id}>
                <History size={17} />
                <div>
                  <p>{item.text}</p>
                  <small>
                    {item.actor === "admin" ? "Studio" : "Klien"} ·{" "}
                    {new Date(item.timestamp).toLocaleString("id-ID")}
                  </small>
                </div>
              </li>
            ))}
          </ol>
          {!session.activity?.length && (
            <div className="empty compact">Belum ada riwayat aktivitas.</div>
          )}
        </section>
      )}
      {confirmation && (
        <div className="confirmation-panel" role="alert">
          <h3>
            {confirmation === "delete"
              ? "Hapus sesi ini?"
              : confirmation === "sort"
                ? "Pindahkan file sumber?"
                : confirmation === "extend"
                  ? "Perpanjang akses sesi?"
                  : confirmation === "open"
                    ? "Buka revisi pilihan?"
                    : "Ubah status sesi?"}
          </h3>
          <p>
            {confirmation === "delete"
              ? "Data sesi, draf, dan percakapan akan dihapus dari database. File di Google Drive tetap tersedia. Tindakan ini tidak dapat dibatalkan."
              : confirmation === "sort"
                ? `${selected.length} nama foto akan dicocokkan dengan file lokal dan dipindahkan. File sumber tidak lagi berada di lokasi awal.`
                : confirmation === "extend"
                  ? "Tambahkan 7 hari dari tanggal berakhir, atau dari hari ini jika sesi sudah kedaluwarsa."
                  : confirmation === "open"
                    ? `Alasan: ${reason}`
                    : `Status berikutnya: ${STATUS_LABELS[confirmation]}. Pastikan pekerjaan sebelumnya selesai.`}
          </p>
          <div className="button-row end">
            <button
              className="button"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              Batal
            </button>
            <button
              className={`button ${confirmation === "delete" ? "danger" : "primary"}`}
              disabled={busy}
              onClick={() => {
                if (confirmation === "delete")
                  run(async () => {
                    await firebaseService.deleteSession(session.id);
                    onDeleted();
                  });
                else if (confirmation === "extend")
                  run(async () => {
                    await firebaseService.extendExpiry(session.id, 7);
                    setConfirmation(null);
                    toast.success("Akses diperpanjang.");
                  });
                else if (confirmation === "sort")
                  run(async () => {
                    const result = await fileSorterService.autoSort(
                      source,
                      selected.map((file) => file.name),
                      (value) =>
                        setProgress(
                          `${value.percent}% · ${value.movedCount} file dipindahkan`,
                        ),
                    );
                    if (!result.success)
                      throw new Error(
                        result.error ||
                          "Sortir gagal. Periksa file sebelum mencoba lagi.",
                      );
                    setConfirmation(null);
                    toast.success(`${result.moved} file dipindahkan.`);
                  });
                else changeStatus(confirmation);
              }}
            >
              {busy ? "Memproses…" : "Ya, lanjutkan"}
            </button>
          </div>
        </div>
      )}
      {preview && (
        <Modal
          title={
            session.drive_files.find((file) => file.fileId === preview)?.name ||
            "Preview foto"
          }
          onClose={closePreview}
          wide
        >
          <div className="preview-stage">
            <img
              src={getDriveImageUrl(preview, 2000)}
              alt="Foto pilihan klien"
              referrerPolicy="no-referrer"
            />
          </div>
          {session.drive_files.find((file) => file.fileId === preview) && (
            <PhotoNoteDetails
              session={session}
              file={session.drive_files.find(
                (file) => file.fileId === preview,
              )!}
            />
          )}
        </Modal>
      )}
    </Modal>
  );
}
