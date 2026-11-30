import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  lazy,
  Suspense,
} from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import toast from "react-hot-toast";
import type { ClientData, PhotoSession, SessionPreset } from "../types/index";
import { firebaseService } from "../services/firebase";
import { driveService } from "../services/driveService";
import { useMessageNotifications } from "../hooks/useMessageNotifications";
import { STATUS_LABELS } from "../utils/selection";
import { csvCell, downloadBlob } from "../utils/export";
import Brand from "./ui/Brand";
import Modal from "./ui/Modal";
import SessionDetail from "./SessionDetail";

const AlbumSettingsPanel = lazy(() => import("../album/AlbumSettingsPanel"));
const DEFAULT_PRESETS: SessionPreset[] = [
  {
    id: "portrait",
    name: "Potret",
    max_selection: 10,
    expiry_days: 14,
    service_type: "Potret",
  },
  {
    id: "family",
    name: "Keluarga",
    max_selection: 30,
    expiry_days: 30,
    service_type: "Keluarga",
  },
  {
    id: "event",
    name: "Acara",
    max_selection: 50,
    expiry_days: 30,
    service_type: "Acara",
  },
];
const initialForm = {
  client_name: "",
  email: "",
  phone: "",
  event_date: "",
  service_type: "Potret",
  title: "",
  drive_urls: [""],
  max_selection: 10,
  expiry_days: 14,
  assigned_editor: "",
};
const timestamp = (value: number) =>
  new Date(value).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export default function AdminDashboard({
  onLogout,
  onOpenManualSorter,
}: {
  onLogout: () => void;
  onOpenManualSorter: () => void;
}) {
  const [albumSettingsOpen, setAlbumSettingsOpen] = useState(false);
  const [clients, setClients] = useState<ClientData[]>([]),
    [sessions, setSessions] = useState<PhotoSession[]>([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("tasks"),
    [editorFilter, setEditorFilter] = useState("all");
  const [activeId, setActiveId] = useState<string | null>(null),
    [creating, setCreating] = useState(false),
    [navOpen, setNavOpen] = useState(false);
  const [form, setForm] = useState(initialForm),
    [presets, setPresets] = useState<SessionPreset[]>(DEFAULT_PRESETS),
    [presetName, setPresetName] = useState("");
  const [presetError, setPresetError] = useState(""),
    [logoutConfirm, setLogoutConfirm] = useState(false);
  const notifications = useMessageNotifications(sessions, "admin");
  const [now, setNow] = useState(Date.now());
  const closeDetail = useCallback(() => setActiveId(null), []),
    closeCreate = useCallback(() => setCreating(false), []),
    closeLogout = useCallback(() => setLogoutConfirm(false), []);
  useEffect(() => {
    let mounted = true;
    firebaseService
      .getClients()
      .then((items) => {
        if (mounted) setClients(items);
      })
      .catch(() =>
        setError(
          "Data klien gagal dimuat. Muat ulang halaman untuk mencoba lagi.",
        ),
      );
    const unsubscribe = firebaseService.subscribeToSessions(
      (items) => {
        setSessions(items);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
    const unsubPresets = firebaseService.subscribeToPresets(
      (items) => setPresets([...DEFAULT_PRESETS, ...items]),
      () =>
        setPresetError(
          "Preset studio belum dapat dimuat. Preset bawaan tetap tersedia.",
        ),
    );
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => {
      mounted = false;
      unsubscribe();
      unsubPresets();
      clearInterval(timer);
    };
  }, []);
  const byClient = useMemo(
    () => new Map(clients.map((client) => [client.id, client])),
    [clients],
  );
  const active = sessions.find((session) => session.id === activeId);
  const unread = (session: PhotoSession) =>
    (session.messages || []).filter(
      (message) => message.sender === "client" && !message.read,
    ).length;
  const needsAction = (session: PhotoSession) =>
    session.status === "submitted" ||
    session.album_status === "submitted" ||
    unread(session) > 0 ||
    (session.expiry_date - now < 3 * 86400000 &&
      session.expiry_date > now &&
      session.status === "open");
  const counts = {
    tasks: sessions.filter(
      (session) => session.expiry_date > now && needsAction(session),
    ).length,
    editing: sessions.filter(
      (session) =>
        ["confirmed", "editing"].includes(session.status) &&
        session.expiry_date > now,
    ).length,
    edited: sessions.filter((session) => session.status === "edited").length,
    unread: sessions.reduce((sum, session) => sum + unread(session), 0),
  };
  const visible = useMemo(
    () =>
      sessions
        .filter((session) => {
          const expired = session.expiry_date <= now;
          if (
            filter === "expired" ? !expired : filter !== "completed" && expired
          )
            return false;
          if (filter === "tasks" && !needsAction(session)) return false;
          if (
            filter === "editing" &&
            !["confirmed", "editing"].includes(session.status)
          )
            return false;
          if (filter === "edited" && session.status !== "edited") return false;
          if (filter === "completed" && session.status !== "completed")
            return false;
          if (filter === "all" && session.status === "completed") return false;
          if (
            editorFilter !== "all" &&
            (editorFilter === "unassigned"
              ? !!session.assigned_editor
              : session.assigned_editor !== editorFilter)
          )
            return false;
          const needle = query.trim().toLowerCase();
          return (
            !needle ||
            [
              byClient.get(session.client_id)?.client_name,
              session.access_code,
              session.title,
              session.assigned_editor,
            ].some((value) => value?.toLowerCase().includes(needle))
          );
        })
        .sort(
          (a, b) =>
            Number(b.status === "submitted") -
              Number(a.status === "submitted") ||
            unread(b) - unread(a) ||
            b.created_at - a.created_at,
        ),
    [sessions, filter, editorFilter, query, byClient, now],
  );
  const nav = [
    ["tasks", "Perlu tindakan"],
    ["all", "Semua sesi aktif"],
    ["editing", "Antrean editor"],
    ["edited", "Hasil tersedia"],
    ["completed", "Selesai"],
    ["expired", "Kedaluwarsa"],
  ];
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const validFolderIds = form.drive_urls.map((url) => {
        const folderId = driveService.getFolderIdFromUrl(url);
        if (!folderId)
          throw new Error("Pastikan semua tautan folder Google Drive valid.");
        return folderId;
      });
      if (new Set(validFolderIds).size !== validFolderIds.length)
        throw new Error("Tautan folder Google Drive tidak boleh duplikat.");
      const files = await driveService.fetchFoldersContents(
        validFolderIds,
        firebaseService.getSettings().google_api_key,
      );
      const id = crypto.randomUUID();
      const client: ClientData = {
        id,
        order_id: `SS-${id.slice(0, 8).toUpperCase()}`,
        client_name: form.client_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        event_date: form.event_date,
        service_type: form.service_type,
      };
      const { id: ignored, ...data } = client;
      const sessionId = await firebaseService.createSession(
        {
          title:
            form.title.trim() ||
            `${form.service_type} · ${form.client_name.trim()}`,
          access_code: crypto
            .randomUUID()
            .replaceAll("-", "")
            .slice(0, 12)
            .toUpperCase(),
          client_id: id,
          drive_folder_id: validFolderIds[0],
          drive_folder_ids: validFolderIds,
          max_selection: form.max_selection,
          drive_files: files,
          assigned_editor: form.assigned_editor.trim(),
        },
        form.expiry_days,
        data,
      );
      setClients((items) => [...items, client]);
      setCreating(false);
      setForm(initialForm);
      setActiveId(sessionId);
      toast.success("Sesi dibuat. Bagikan kode akses kepada klien.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const exportSessions = () => {
    const rows = [
      ["Klien", "Sesi", "Status", "Editor", "Foto dipilih", "Akses berakhir"],
      ...visible.map((session) => [
        byClient.get(session.client_id)?.client_name,
        session.title,
        STATUS_LABELS[session.status],
        session.assigned_editor,
        session.selected_files.length,
        timestamp(session.expiry_date),
      ]),
    ];
    downloadBlob(
      new Blob(
        ["\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
      "ringkasan-sesi.csv",
    );
  };
  const selectNav = (id: string) => {
    setFilter(id);
    setNavOpen(false);
  };
  return (
    <div className="studio-app admin-app">
      <header className="admin-mobile-header">
        <button
          className="icon-button"
          onClick={() => setNavOpen(!navOpen)}
          aria-label="Buka navigasi"
          aria-expanded={navOpen}
        >
          <Menu />
        </button>
        <Brand subtitle="Ruang kerja studio" />
        <button
          className="icon-button"
          onClick={() => setCreating(true)}
          aria-label="Buat sesi baru"
        >
          <Plus />
        </button>
      </header>
      {navOpen && (
        <button
          className="sidebar-scrim"
          onClick={() => setNavOpen(false)}
          aria-label="Tutup navigasi"
        />
      )}
      <aside className={`studio-sidebar ${navOpen ? "is-open" : ""}`}>
        <Brand subtitle="Ruang kerja studio" />
        <button
          className="button primary full"
          onClick={() => {
            setCreating(true);
            setNavOpen(false);
          }}
        >
          <Plus size={18} />
          Sesi baru
        </button>
        <p className="nav-label">Pekerjaan studio</p>
        <nav aria-label="Navigasi studio">
          {nav.map(([id, label]) => (
            <button
              key={id}
              className={filter === id ? "active" : ""}
              aria-current={filter === id ? "page" : undefined}
              onClick={() => selectNav(id)}
            >
              {id === "tasks" ? (
                <LayoutDashboard size={18} />
              ) : id === "editing" ? (
                <Settings2 size={18} />
              ) : id === "completed" ? (
                <CheckCircle2 size={18} />
              ) : (
                <FolderOpen size={18} />
              )}
              <span>{label}</span>
              {id === "tasks" && counts.tasks > 0 && <b>{counts.tasks}</b>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            className="button full"
            onClick={() => {
              setAlbumSettingsOpen(true);
              setNavOpen(false);
            }}
          >
            <Settings2 size={18} />
            Pengaturan album
          </button>
          <button
            className="button subtle full"
            disabled={notifications.permission === "granted"}
            onClick={notifications.request}
          >
            {notifications.permission === "granted"
              ? "Notifikasi aktif"
              : "Aktifkan notifikasi pesan"}
          </button>
          <button
            className="button full"
            disabled={!window.electron}
            title={
              window.electron
                ? "Pilih dan sortir foto di komputer"
                : "Tersedia di aplikasi desktop"
            }
            onClick={onOpenManualSorter}
          >
            <FolderOpen size={18} />
            Sortir lokal
          </button>
          {!window.electron && (
            <small>Sortir file tersedia di aplikasi desktop.</small>
          )}
          <button
            className="button subtle full"
            onClick={() => setLogoutConfirm(true)}
          >
            <LogOut size={17} />
            Keluar akun
          </button>
          <small>Sortir Studio · Filantropi Grafi</small>
        </div>
      </aside>
      <main className="dashboard-content">
        <header className="dashboard-heading">
          <div>
            <p className="eyebrow">Operasional studio</p>
            <h1>{nav.find(([id]) => id === filter)?.[1]}</h1>
            <p>
              {filter === "tasks"
                ? "Pilihan baru, pesan klien, dan sesi yang membutuhkan perhatian."
                : "Pantau progres sesi dan lanjutkan pekerjaan berikutnya."}
            </p>
          </div>
          <div className="button-row">
            <button
              className="button"
              onClick={exportSessions}
              disabled={!visible.length}
            >
              <ArrowDownToLine size={17} />
              Ekspor
            </button>
            <button
              className="button primary"
              onClick={() => setCreating(true)}
            >
              <Plus size={18} />
              Sesi baru
            </button>
          </div>
        </header>
        <section className="task-metrics" aria-label="Ringkasan pekerjaan">
          {[
            ["tasks", "Perlu tindakan", counts.tasks, "Tinjau sesi dan pesan"],
            [
              "editing",
              "Antrean editor",
              counts.editing,
              "Siap atau sedang dikerjakan",
            ],
            [
              "edited",
              "Hasil tersedia",
              counts.edited,
              "Menunggu penyelesaian",
            ],
          ].map(([id, label, count, description]) => (
            <button
              key={id}
              className={filter === id ? "active" : ""}
              onClick={() => setFilter(String(id))}
            >
              <span>{label}</span>
              <strong>{count}</strong>
              <small>{description}</small>
            </button>
          ))}
        </section>
        {error && (
          <div role="alert" className="notice warning">
            {error}
          </div>
        )}
        <div className="dashboard-toolbar">
          <label className="search-field">
            <Search size={18} />
            <input
              aria-label="Cari sesi"
              placeholder="Cari klien, sesi, kode, atau editor…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="sort-field">
            <span className="sr-only">Filter editor</span>
            <select
              value={editorFilter}
              onChange={(event) => setEditorFilter(event.target.value)}
            >
              <option value="all">Semua editor</option>
              <option value="unassigned">Belum ditugaskan</option>
              {[
                ...new Set(
                  sessions
                    .map((session) => session.assigned_editor)
                    .filter(Boolean),
                ),
              ].map((editor) => (
                <option key={editor} value={editor}>
                  {editor}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="results-line">
          <span>{visible.length} sesi</span>
          <span>{counts.unread} pesan belum dibaca</span>
        </div>
        {loading ? (
          <div role="status" className="empty">
            <span className="loader" />
            <p>Memuat sesi studio…</p>
          </div>
        ) : !visible.length ? (
          <div className="empty">
            <CheckCircle2 size={38} />
            <h2>
              {filter === "tasks" && !query
                ? "Semua sudah tertangani"
                : "Belum ada sesi di sini"}
            </h2>
            <p>
              {filter === "tasks"
                ? "Pilihan baru dan pesan klien akan muncul di antrean ini."
                : "Ubah filter atau buat sesi baru untuk memulai."}
            </p>
            <button
              className="button"
              onClick={() => {
                setFilter("all");
                setQuery("");
                setEditorFilter("all");
              }}
            >
              Lihat sesi aktif
            </button>
          </div>
        ) : (
          <div className="session-list">
            <div className="session-list-heading">
              <span>Klien & sesi</span>
              <span>Progres</span>
              <span>Editor & akses</span>
              <span />
            </div>
            {visible.map((session) => {
              const client = byClient.get(session.client_id),
                left = Math.ceil((session.expiry_date - now) / 86400000),
                unreadCount = unread(session);
              return (
                <button
                  className="session-row"
                  key={session.id}
                  onClick={() => setActiveId(session.id)}
                >
                  <div className="session-identity">
                    <span className="client-avatar">
                      {(client?.client_name || "?")
                        .split(" ")
                        .slice(0, 2)
                        .map((word) => word[0])
                        .join("")
                        .toUpperCase()}
                    </span>
                    <div>
                      <h3>{client?.client_name || "Memuat klien…"}</h3>
                      <p>
                        {session.title || client?.service_type || "Sesi foto"}
                      </p>
                      <small>{session.access_code}</small>
                    </div>
                  </div>
                  <div className="session-progress">
                    {session.album_status === "submitted" && (
                      <span className="status status-submitted">
                        Album menunggu tinjau
                      </span>
                    )}
                    <span className={`status status-${session.status}`}>
                      {STATUS_LABELS[session.status]}
                    </span>
                    <small>
                      {session.status === "open"
                        ? `${session.draft?.selected.length || 0} foto dalam draf`
                        : `${session.selected_files.length} foto dikirim · v${session.selection_revision || 0}`}
                    </small>
                    {unreadCount > 0 && (
                      <span className="unread-label">
                        <MessageCircle size={13} />
                        {unreadCount} pesan baru
                      </span>
                    )}
                  </div>
                  <div className="session-deadline">
                    <span>{session.assigned_editor || "Belum ada editor"}</span>
                    <small className={left < 4 ? "due-soon" : ""}>
                      <Clock3 size={13} />
                      {left <= 0
                        ? "Akses kedaluwarsa"
                        : `${left} hari lagi`} ·{" "}
                      {timestamp(session.expiry_date)}
                    </small>
                  </div>
                  <ArrowRight className="row-arrow" size={19} />
                </button>
              );
            })}
          </div>
        )}
      </main>
      {albumSettingsOpen && (
        <Suspense
          fallback={<div className="notice">Memuat pengaturan album...</div>}
        >
          <AlbumSettingsPanel onClose={() => setAlbumSettingsOpen(false)} />
        </Suspense>
      )}
      {active && (
        <SessionDetail
          key={active.id}
          session={active}
          client={byClient.get(active.client_id)}
          onClose={closeDetail}
          onDeleted={closeDetail}
        />
      )}
      {creating && (
        <Modal title="Buat sesi foto" onClose={closeCreate}>
          <form className="stack" onSubmit={create}>
            <p className="helper">
              Hubungkan foto, atur kuota, lalu bagikan kode akses kepada klien.
            </p>
            {error && (
              <div className="notice warning" role="alert">
                {error}
              </div>
            )}
            <fieldset className="preset-options">
              <legend>Mulai dari preset</legend>
              {presets.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  className="button small"
                  onClick={() =>
                    setForm((value) => ({
                      ...value,
                      max_selection: preset.max_selection,
                      expiry_days: preset.expiry_days,
                      service_type: preset.service_type,
                    }))
                  }
                >
                  {preset.name}
                  <small>
                    {preset.max_selection} foto · {preset.expiry_days} hari
                  </small>
                </button>
              ))}
            </fieldset>
            {presetError && <p className="error-text">{presetError}</p>}
            <label htmlFor="new-client">
              Nama klien <span aria-hidden="true">*</span>
            </label>
            <input
              id="new-client"
              required
              maxLength={150}
              value={form.client_name}
              onChange={(event) =>
                setForm({ ...form, client_name: event.target.value })
              }
              placeholder="Nama lengkap klien"
            />
            <label htmlFor="new-title">Nama sesi</label>
            <input
              id="new-title"
              maxLength={150}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
              placeholder="Contoh: Pernikahan Rani & Dimas"
            />
            <div className="form-grid">
              <div>
                <label htmlFor="new-email">Email klien</label>
                <input
                  id="new-email"
                  type="email"
                  value={form.email}
                  onChange={(event) =>
                    setForm({ ...form, email: event.target.value })
                  }
                />
              </div>
              <div>
                <label htmlFor="new-phone">Nomor telepon</label>
                <input
                  id="new-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) =>
                    setForm({ ...form, phone: event.target.value })
                  }
                />
              </div>
              <div>
                <label htmlFor="new-date">Tanggal pemotretan *</label>
                <input
                  id="new-date"
                  type="date"
                  required
                  value={form.event_date}
                  onChange={(event) =>
                    setForm({ ...form, event_date: event.target.value })
                  }
                />
              </div>
              <div>
                <label htmlFor="new-service">Jenis layanan *</label>
                <input
                  id="new-service"
                  required
                  value={form.service_type}
                  onChange={(event) =>
                    setForm({ ...form, service_type: event.target.value })
                  }
                />
              </div>
            </div>
            <div className="button-row">
              <label htmlFor="new-drive-0">Folder Google Drive *</label>
              <button
                type="button"
                className="button small"
                onClick={() =>
                  setForm((value) => ({
                    ...value,
                    drive_urls: [...value.drive_urls, ""],
                  }))
                }
              >
                <Plus size={15} />
                Tambah folder
              </button>
            </div>
            {form.drive_urls.map((url, index) => (
              <div className="button-row" key={`drive-folder-${index}`}>
                <input
                  id={`new-drive-${index}`}
                  type="url"
                  aria-label={`Tautan folder Google Drive ${index + 1}`}
                  required
                  value={url}
                  onChange={(event) =>
                    setForm((value) => ({
                      ...value,
                      drive_urls: value.drive_urls.map((item, itemIndex) =>
                        itemIndex === index ? event.target.value : item,
                      ),
                    }))
                  }
                  placeholder="https://drive.google.com/drive/folders/…"
                />
                {form.drive_urls.length > 1 && (
                  <button
                    type="button"
                    className="button subtle small"
                    aria-label={`Hapus folder ${index + 1}`}
                    onClick={() =>
                      setForm((value) => ({
                        ...value,
                        drive_urls: value.drive_urls.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      }))
                    }
                  >
                    Hapus
                  </button>
                )}
              </div>
            ))}
            <p className="helper">
              Pastikan setiap folder berisi foto dan dapat diakses melalui
              tautan.
            </p>
            <div className="form-grid">
              <div>
                <label htmlFor="new-limit">Kuota pilihan *</label>
                <input
                  id="new-limit"
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={form.max_selection}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      max_selection: Number(event.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label htmlFor="new-expiry">Masa akses (hari) *</label>
                <input
                  id="new-expiry"
                  type="number"
                  min={1}
                  max={365}
                  required
                  value={form.expiry_days}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      expiry_days: Number(event.target.value),
                    })
                  }
                />
              </div>
            </div>
            <label htmlFor="new-editor">Editor yang bertugas</label>
            <input
              id="new-editor"
              maxLength={100}
              value={form.assigned_editor}
              onChange={(event) =>
                setForm({ ...form, assigned_editor: event.target.value })
              }
              placeholder="Opsional, dapat ditugaskan nanti"
            />
            <details className="preset-save">
              <summary>Simpan pengaturan sebagai preset studio</summary>
              <div className="stack">
                <label htmlFor="preset-name">Nama preset</label>
                <div className="button-row">
                  <input
                    id="preset-name"
                    maxLength={80}
                    value={presetName}
                    onChange={(event) => setPresetName(event.target.value)}
                    placeholder="Contoh: Paket Wedding Silver"
                  />
                  <button
                    type="button"
                    className="button"
                    disabled={busy || !presetName.trim()}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await firebaseService.savePreset({
                          id: crypto.randomUUID(),
                          name: presetName.trim(),
                          max_selection: form.max_selection,
                          expiry_days: form.expiry_days,
                          service_type: form.service_type,
                        });
                        setPresetName("");
                        toast.success("Preset studio disimpan.");
                      } catch (err) {
                        setPresetError((err as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Simpan preset
                  </button>
                </div>
              </div>
            </details>
            <div className="button-row end">
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={closeCreate}
              >
                Batal
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? "Memeriksa & membuat sesi…" : "Buat sesi & kode akses"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {logoutConfirm && (
        <Modal title="Keluar akun studio?" onClose={closeLogout}>
          <div className="stack">
            <p>
              Pekerjaan yang sudah disimpan tetap tersedia saat Anda masuk
              kembali.
            </p>
            <div className="button-row end">
              <button className="button" onClick={closeLogout}>
                Batal
              </button>
              <button className="button primary" onClick={onLogout}>
                Keluar akun
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
