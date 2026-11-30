import type { DriveFile, PhotoSession } from "../types/index";
import { sessionPhotoNotes } from "../utils/photoNotes";

export default function PhotoNoteDetails({
  session,
  file,
}: {
  session: PhotoSession;
  file: DriveFile;
}) {
  const { current, official, hasOfficial } = sessionPhotoNotes(session, file);
  return (
    <div className="photo-note-details">
      <strong>
        {session.status === "open" ? "Catatan draf klien" : "Catatan klien"}
      </strong>
      <p>{current.trim() ? current : "Belum ada catatan."}</p>
      {hasOfficial && official !== current && (
        <div className="official-photo-note">
          <strong>Catatan saat pilihan terakhir dikirim</strong>
          <p>
            {official.trim() ? official : "Tidak ada catatan saat dikirim."}
          </p>
        </div>
      )}
    </div>
  );
}
