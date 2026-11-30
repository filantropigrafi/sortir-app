import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import type { DriveFile } from "../types/index";
import Modal from "./ui/Modal";
import { createZip, downloadBlob, originalDownloadUrl } from "../utils/export";

export default function DownloadPackage({
  files,
  folderId,
  onClose,
}: {
  files: DriveFile[];
  folderId: string;
  onClose: () => void;
}) {
  const [progress, setProgress] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const limitMB = window.innerWidth <= 640 ? 50 : 200;
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const build = async () => {
    setBusy(true);
    setMessage("");
    setProgress(0);
    controller.current = new AbortController();
    const packed: { name: string; data: Uint8Array }[] = [],
      failed: string[] = [];
    let bytes = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        try {
          const response = await fetch(originalDownloadUrl(file), {
            signal: AbortSignal.any([
              controller.current.signal,
              AbortSignal.timeout(20000),
            ]),
          });
          if (
            !response.ok ||
            !response.headers.get("content-type")?.startsWith("image/")
          )
            throw new Error("File asli tidak dapat diakses browser.");
          const remaining = limitMB * 1024 * 1024 - bytes;
          if (Number(response.headers.get("content-length")) > remaining)
            throw new Error("Batas memori tercapai.");
          const reader = response.body?.getReader();
          if (!reader) throw new Error("Stream unduhan tidak tersedia.");
          const chunks: Uint8Array[] = [];
          let length = 0;
          try {
            while (true) {
              const chunk = await reader.read();
              if (chunk.done) break;
              length += chunk.value.length;
              if (length > remaining) {
                await reader.cancel();
                throw new Error("Batas memori tercapai.");
              }
              chunks.push(chunk.value);
            }
          } finally {
            reader.releaseLock();
          }
          const data = new Uint8Array(length);
          let offset = 0;
          for (const chunk of chunks) {
            data.set(chunk, offset);
            offset += chunk.length;
          }
          bytes += length;
          packed.push({ name: file.name, data });
        } catch (err) {
          if (controller.current.signal.aborted)
            throw new Error("Pengunduhan dibatalkan.");
          failed.push(`${file.name}\t${originalDownloadUrl(file)}`);
        }
        setProgress(i + 1);
        if (failed.length === 3 && !packed.length) {
          failed.push(
            ...files
              .slice(i + 1)
              .map((file) => `${file.name}\t${originalDownloadUrl(file)}`),
          );
          break;
        }
      }
      if (!packed.length) {
        setMessage(
          "Browser tidak dapat mengambil file asli dari Drive. Buka folder Drive untuk mengunduh semuanya sebagai ZIP, atau unduh daftar tautan.",
        );
        return;
      }
      if (failed.length)
        packed.push({
          name: "BELUM_TERUNDUH.txt",
          data: new TextEncoder().encode(
            "File berikut belum masuk paket. Unduh melalui tautan Drive:\n" +
              failed.join("\n"),
          ),
        });
      downloadBlob(createZip(packed), "hasil-foto.zip");
      setMessage(
        failed.length
          ? `Paket sebagian siap. ${failed.length} file belum terunduh; lihat BELUM_TERUNDUH.txt di dalam ZIP.`
          : `${files.length} file asli berhasil dimasukkan ke paket ZIP.`,
      );
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Unduh hasil foto" onClose={onClose}>
      <div className="stack">
        <p>
          {files.length} file hasil edit. Paket menggunakan file asli, tanpa
          mengubah resolusi.
        </p>
        <div className="notice">
          Jika Drive membatasi akses unduhan di browser, buka folder Drive lalu
          gunakan menu Unduh. Paket langsung dibatasi {limitMB} MB untuk menjaga
          perangkat tetap responsif.
        </div>
        <a
          className="button primary"
          href={`https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={18} />
          Buka folder Drive
        </a>
        <button
          className="button"
          onClick={build}
          disabled={busy || !files.length}
        >
          <Download size={18} />
          {busy
            ? `Menyiapkan ${progress}/${files.length}…`
            : "Buat paket ZIP di perangkat"}
        </button>
        {busy && (
          <>
            <progress max={files.length} value={progress} />
            <button
              className="button"
              onClick={() => controller.current?.abort()}
            >
              Batalkan
            </button>
          </>
        )}
        <button
          className="button subtle"
          onClick={() =>
            downloadBlob(
              new Blob(
                [
                  files
                    .map((file) => `${file.name}\t${originalDownloadUrl(file)}`)
                    .join("\r\n"),
                ],
                { type: "text/plain" },
              ),
              "tautan-hasil-foto.txt",
            )
          }
        >
          Unduh daftar tautan
        </button>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
      </div>
    </Modal>
  );
}
