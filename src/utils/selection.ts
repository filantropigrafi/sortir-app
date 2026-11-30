import type { PhotoSession, SelectionDraft } from "../types/index";

export const STATUS_LABELS: Record<string, string> = {
  open: "Memilih foto",
  submitted: "Menunggu konfirmasi",
  confirmed: "Siap diedit",
  editing: "Sedang diedit",
  edited: "Hasil tersedia",
  completed: "Selesai",
};
export const TRANSITIONS: Record<string, string[]> = {
  open: [],
  submitted: ["confirmed", "open"],
  confirmed: ["editing", "open"],
  editing: ["edited", "open"],
  edited: ["completed", "open"],
  completed: ["open"],
};
export function editable(
  session: Pick<PhotoSession, "status" | "expiry_date">,
  now = Date.now(),
) {
  return session.status === "open" && session.expiry_date > now;
}
export function validateSelection(
  session: Pick<
    PhotoSession,
    "status" | "expiry_date" | "max_selection" | "drive_files"
  >,
  selected: string[],
  submit = false,
  now = Date.now(),
) {
  if (!editable(session, now))
    throw new Error(
      "Pilihan terkunci atau sesi sudah kedaluwarsa. Hubungi studio untuk revisi.",
    );
  if (new Set(selected).size !== selected.length)
    throw new Error("Pilihan berisi foto duplikat.");
  if (selected.length > session.max_selection)
    throw new Error("Jumlah foto melebihi kuota sesi.");
  if (submit && selected.length === 0)
    throw new Error("Pilih minimal satu foto sebelum mengirim.");
  const ids = new Set(session.drive_files.map((f) => f.fileId));
  if (selected.some((id) => !ids.has(id)))
    throw new Error(
      "Ada foto yang sudah tidak tersedia. Periksa pilihan Anda.",
    );
}
export function draftContent(
  draft: Pick<SelectionDraft, "selected" | "reviews">,
) {
  return JSON.stringify([
    draft.selected,
    Object.entries(draft.reviews).sort(([a], [b]) => a.localeCompare(b)),
  ]);
}
export function validDraft(value: unknown): value is SelectionDraft {
  const item = value as SelectionDraft;
  return (
    !!item &&
    Array.isArray(item.selected) &&
    item.selected.every((id) => typeof id === "string") &&
    !!item.reviews &&
    typeof item.reviews === "object" &&
    !Array.isArray(item.reviews) &&
    Object.values(item.reviews).every(
      (review) =>
        !!review &&
        Number.isInteger(review.rating) &&
        review.rating >= 0 &&
        review.rating <= 5 &&
        typeof review.rejected === "boolean",
    ) &&
    Number.isFinite(item.updated_at) &&
    typeof item.device_id === "string"
  );
}
export function validateDraft(
  session: PhotoSession,
  draft: SelectionDraft,
  submit = false,
) {
  if (!validDraft(draft)) throw new Error("Format draf tidak valid.");
  validateSelection(session, draft.selected, submit);
  const ids = new Set(session.drive_files.map((file) => file.fileId));
  if (Object.keys(draft.reviews).some((id) => !ids.has(id)))
    throw new Error("Ada penilaian untuk foto yang tidak tersedia.");
  if (draft.selected.some((id) => draft.reviews[id]?.rejected))
    throw new Error("Foto yang dilewati tidak dapat ikut dipilih.");
}
export function assertRevision(actual: number | undefined, expected: number) {
  if ((actual || 0) !== expected) throw new Error("DRAFT_CONFLICT");
}
export function validateTransition(
  current: string,
  next: string,
  reason = "",
  hasEditedFiles = false,
) {
  if (!TRANSITIONS[current]?.includes(next))
    throw new Error("Perubahan status tidak sesuai urutan proses.");
  if (next === "open" && !reason.trim())
    throw new Error("Tuliskan alasan membuka revisi.");
  if (next === "edited" && !hasEditedFiles)
    throw new Error("Tambahkan folder hasil edit terlebih dahulu.");
}
