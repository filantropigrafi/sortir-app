import type { DriveFile, PhotoSession } from "../types/index";

export function photoNote(
  notes: Record<string, string> | undefined,
  file: DriveFile,
): string {
  return (
    notes?.[file.fileId] ??
    notes?.[file.name] ??
    notes?.[file.name.replace(/\./g, "_")] ??
    ""
  );
}
export function sessionPhotoNotes(session: PhotoSession, file: DriveFile) {
  const current = photoNote(session.comments, file);
  const official = photoNote(session.submitted_comments, file);
  return {
    current,
    official,
    hasOfficial: session.submitted_comments !== undefined,
  };
}
