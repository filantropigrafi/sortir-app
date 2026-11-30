import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Save, Copy, Settings2 } from "lucide-react";
import toast from "react-hot-toast";
import { firebaseService } from "../services/firebase";
import Modal from "../components/ui/Modal";
import AlbumCanvas from "./AlbumCanvas";
import {
  DEFAULT_ALBUM_SETTINGS,
  BASE_ALBUM_TEMPLATES,
  mergeAlbumTemplates,
} from "./templates";
import type { AlbumSettings, AlbumTemplate, AlbumPaper } from "./types";
import { newPage, validateSlot } from "./model";
export default function AlbumSettingsPanel({
  onClose,
}: {
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<AlbumSettings>(
      structuredClone(DEFAULT_ALBUM_SETTINGS),
    ),
    [templates, setTemplates] = useState<AlbumTemplate[]>(BASE_ALBUM_TEMPLATES);
  const [draft, setDraft] = useState<AlbumTemplate>(
      structuredClone(BASE_ALBUM_TEMPLATES[1]),
    ),
    [slotId, setSlotId] = useState(BASE_ALBUM_TEMPLATES[1].slots[0].id);
  const [paperId, setPaperId] = useState(
      DEFAULT_ALBUM_SETTINGS.default_paper_id,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dirty = useRef(false),
    serverSettings = useRef(settings);
  useEffect(() => {
    const a = firebaseService.subscribeAlbumSettings(
      (value) => {
        serverSettings.current = value;
        if (!dirty.current) setSettings(value);
      },
      (err) => setError(err.message),
    );
    const b = firebaseService.subscribeAlbumTemplates(
      (value) => setTemplates(mergeAlbumTemplates(value)),
      (err) => setError(err.message),
    );
    return () => {
      a();
      b();
    };
  }, []);
  const editSettings = (transform: (value: AlbumSettings) => AlbumSettings) => {
    dirty.current = true;
    setSettings(transform(settings));
  };
  const paper =
    settings.papers.find((item) => item.id === paperId) || settings.papers[0];
  const setPaper = (update: Partial<AlbumPaper>) =>
    editSettings((value) => ({
      ...value,
      papers: value.papers.map((item) =>
        item.id === paper.id ? { ...item, ...update } : item,
      ),
    }));
  const selectedSlot =
    draft.slots.find((slot) => slot.id === slotId) || draft.slots[0];
  const moveSlot = useCallback(
    (id: string, x: number, y: number) =>
      setDraft((value) => ({
        ...value,
        slots: value.slots.map((slot) =>
          slot.id === id ? { ...slot, x, y } : slot,
        ),
      })),
    [],
  );
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      toast.success("Pengaturan disimpan.");
    } catch (err) {
      setError(
        (err as Error).message === "DRAFT_CONFLICT"
          ? "Pengaturan berubah di perangkat lain. Muat ulang sebelum menyimpan."
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Pengaturan album & template" onClose={onClose} wide>
      <fieldset disabled={busy} className="album-settings stack">
        <p className="helper">
          15 template dasar tersedia. Atur ukuran kertas dalam mm, batas
          halaman, serta template yang boleh digunakan klien.
        </p>
        {error && (
          <div className="notice warning" role="alert">
            {error}
            <button
              className="button small"
              onClick={() => {
                dirty.current = false;
                setSettings(serverSettings.current);
                setError("");
              }}
            >
              Muat ulang pengaturan
            </button>
          </div>
        )}
        <section className="panel stack">
          <h3>Ukuran & aturan album</h3>
          <div className="form-grid">
            <label>
              Ukuran kertas
              <select
                value={paper.id}
                onChange={(event) => setPaperId(event.target.value)}
              >
                {settings.papers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nama ukuran
              <input
                value={paper.name}
                maxLength={100}
                onChange={(event) => setPaper({ name: event.target.value })}
              />
            </label>
            <label>
              Lebar (mm)
              <input
                type="number"
                min={50}
                max={1000}
                value={paper.width_mm}
                onChange={(event) =>
                  setPaper({ width_mm: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Tinggi (mm)
              <input
                type="number"
                min={50}
                max={1000}
                value={paper.height_mm}
                onChange={(event) =>
                  setPaper({ height_mm: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Bleed (mm)
              <input
                type="number"
                min={0}
                max={20}
                value={paper.bleed_mm}
                onChange={(event) =>
                  setPaper({ bleed_mm: Number(event.target.value) })
                }
              />
            </label>
            <label>
              Area aman (mm)
              <input
                type="number"
                min={0}
                max={50}
                value={paper.safe_mm}
                onChange={(event) =>
                  setPaper({ safe_mm: Number(event.target.value) })
                }
              />
            </label>
            <label>
              DPI ekspor
              <select
                value={paper.dpi}
                onChange={(event) =>
                  setPaper({ dpi: Number(event.target.value) })
                }
              >
                {[72, 150, 300].map((dpi) => (
                  <option key={dpi}>{dpi}</option>
                ))}
              </select>
            </label>
            <label>
              Maksimal halaman
              <input
                type="number"
                min={1}
                max={60}
                value={settings.max_pages}
                onChange={(event) =>
                  editSettings((value) => ({
                    ...value,
                    max_pages: Number(event.target.value),
                  }))
                }
              />
            </label>
            <label>
              Ukuran awal klien
              <select
                value={settings.default_paper_id}
                onChange={(event) =>
                  editSettings((value) => ({
                    ...value,
                    default_paper_id: event.target.value,
                  }))
                }
              >
                {settings.papers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="button-row">
            <button
              className="button"
              onClick={() => {
                const next = {
                  ...paper,
                  id: crypto.randomUUID(),
                  name: "Ukuran baru",
                };
                editSettings((value) => ({
                  ...value,
                  papers: [...value.papers, next],
                }));
                setPaperId(next.id);
              }}
              disabled={settings.papers.length >= 20}
            >
              <Plus size={16} />
              Tambah ukuran
            </button>
            <button
              className="button danger"
              disabled={
                settings.papers.length < 2 ||
                paper.id === settings.default_paper_id
              }
              onClick={() => {
                editSettings((value) => ({
                  ...value,
                  papers: value.papers.filter((item) => item.id !== paper.id),
                }));
                setPaperId(settings.default_paper_id);
              }}
            >
              Hapus ukuran dari pilihan baru
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const version = await firebaseService.saveAlbumSettings(
                    settings,
                    settings.version,
                  );
                  dirty.current = false;
                  setSettings({ ...settings, version });
                })
              }
            >
              <Save size={16} />
              Simpan aturan album
            </button>
          </div>
          <p className="helper">
            Ukuran yang dihapus tetap dipertahankan pada album yang sudah
            menggunakan ukuran tersebut.
          </p>
        </section>
        <section className="stack">
          <div className="button-row">
            <h3>Perpustakaan template</h3>
            <button
              className="button small"
              onClick={() => {
                const copy = structuredClone(BASE_ALBUM_TEMPLATES[1]);
                copy.id = crypto.randomUUID();
                copy.name = "Template baru";
                copy.version = 0;
                setDraft(copy);
                setSlotId(copy.slots[0].id);
              }}
            >
              <Plus size={16} />
              Template baru
            </button>
            <button
              className="button small"
              onClick={() =>
                setDraft((value) => ({
                  ...structuredClone(value),
                  id: crypto.randomUUID(),
                  name: `${value.name} - salinan`,
                  version: 0,
                }))
              }
            >
              <Copy size={16} />
              Duplikat template
            </button>
          </div>
          <div className="album-template-strip">
            {templates.map((template) => (
              <button
                key={template.id}
                className={`album-template-card ${draft.id === template.id ? "active" : ""}`}
                onClick={() => {
                  setDraft(structuredClone(template));
                  setSlotId(template.slots[0].id);
                }}
              >
                <AlbumCanvas
                  page={newPage(template)}
                  paper={paper}
                  files={[]}
                  mini
                />
                <span>{template.name}</span>
                <small>
                  {template.enabled ? "Aktif untuk klien" : "Disembunyikan"}
                </small>
              </button>
            ))}
          </div>
        </section>
        <section className="album-template-editor">
          <div>
            <AlbumCanvas
              page={newPage(draft)}
              paper={paper}
              files={[]}
              selectedSlot={slotId}
              onSlot={setSlotId}
              onMoveSlot={busy ? undefined : moveSlot}
              layoutMode={!busy}
            />
            <p className="helper">
              Geser bingkai pada kanvas atau atur persentasenya. Semua bingkai
              harus berada di dalam halaman.
            </p>
          </div>
          <div className="stack">
            <h3>
              <Settings2 size={16} />
              Editor template
            </h3>
            <label>
              Nama template
              <input
                value={draft.name}
                maxLength={100}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </label>
            <label>
              Kategori
              <input
                value={draft.category}
                maxLength={50}
                onChange={(event) =>
                  setDraft({ ...draft, category: event.target.value })
                }
              />
            </label>
            <div className="form-grid">
              <label>
                Latar
                <input
                  type="color"
                  value={draft.background}
                  onChange={(event) =>
                    setDraft({ ...draft, background: event.target.value })
                  }
                />
              </label>
              <label>
                Warna teks
                <input
                  type="color"
                  value={draft.text_color}
                  onChange={(event) =>
                    setDraft({ ...draft, text_color: event.target.value })
                  }
                />
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(event) =>
                  setDraft({ ...draft, enabled: event.target.checked })
                }
              />{" "}
              Tersedia untuk klien
            </label>
            <label>
              Bingkai
              <select
                value={selectedSlot.id}
                onChange={(event) => setSlotId(event.target.value)}
              >
                {draft.slots.map((slot, index) => (
                  <option key={slot.id} value={slot.id}>
                    Bingkai {index + 1}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-grid">
              {(["x", "y", "width", "height"] as const).map((field) => (
                <label key={field}>
                  {
                    { x: "Kiri", y: "Atas", width: "Lebar", height: "Tinggi" }[
                      field
                    ]
                  }{" "}
                  (%)
                  <input
                    type="number"
                    step={1}
                    min={0}
                    max={100}
                    value={Math.round(selectedSlot[field] * 100)}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        slots: draft.slots.map((slot) =>
                          slot.id === selectedSlot.id
                            ? {
                                ...slot,
                                [field]: Number(event.target.value) / 100,
                              }
                            : slot,
                        ),
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="button-row">
              <button
                className="button small"
                disabled={draft.slots.length >= 12}
                onClick={() => {
                  const id = crypto.randomUUID();
                  setDraft({
                    ...draft,
                    slots: [
                      ...draft.slots,
                      { id, x: 0.1, y: 0.1, width: 0.35, height: 0.35 },
                    ],
                  });
                  setSlotId(id);
                }}
              >
                Tambah bingkai
              </button>
              <button
                className="button danger small"
                disabled={draft.slots.length <= 1}
                onClick={() => {
                  setDraft({
                    ...draft,
                    slots: draft.slots.filter(
                      (slot) => slot.id !== selectedSlot.id,
                    ),
                  });
                  setSlotId(
                    draft.slots.find((slot) => slot.id !== selectedSlot.id)!.id,
                  );
                }}
              >
                Hapus bingkai
              </button>
            </div>
            <label>
              <input
                type="checkbox"
                checked={!!draft.caption}
                onChange={(event) => {
                  const value = { ...draft };
                  if (event.target.checked)
                    value.caption = {
                      id: "caption",
                      x: 0.08,
                      y: 0.82,
                      width: 0.84,
                      height: 0.12,
                      align: "center",
                    };
                  else delete value.caption;
                  setDraft(value);
                }}
              />{" "}
              Area teks halaman
            </label>
            {draft.caption && (
              <>
                <label>
                  Ukuran huruf (pt)
                  <input
                    type="number"
                    min={8}
                    max={72}
                    value={draft.font_size}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        font_size: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <div className="form-grid">
                  {(["x", "y", "width", "height"] as const).map((field) => (
                    <label key={field}>
                      Teks {field} (%)
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={Math.round(draft.caption![field] * 100)}
                        onChange={(event) =>
                          setDraft({
                            ...draft,
                            caption: {
                              ...draft.caption!,
                              [field]: Number(event.target.value) / 100,
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </>
            )}
            <button
              className="button primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  draft.slots.forEach(validateSlot);
                  const version = await firebaseService.saveAlbumTemplate(
                    draft,
                    draft.version,
                  );
                  setDraft({ ...draft, version });
                })
              }
            >
              Simpan template
            </button>
          </div>
        </section>
      </fieldset>
    </Modal>
  );
}
