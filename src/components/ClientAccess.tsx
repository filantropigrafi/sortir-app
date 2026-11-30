import { useState } from "react";
import { ArrowRight, Clipboard } from "lucide-react";
import { firebaseService } from "../services/firebase";
import type { PhotoSession } from "../types/index";
import Brand from "./ui/Brand";
export default function ClientAccess({
  onAccessSuccess,
}: {
  onAccessSuccess: (session: PhotoSession) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Brand subtitle="Filantropi Grafi" />
        <div>
          <p className="eyebrow">Setiap momen punya cerita</p>
          <h1>Temukan foto yang paling berarti.</h1>
          <p>
            Lihat kembali momen Anda, pilih favorit, dan serahkan sentuhan
            akhirnya kepada studio.
          </p>
        </div>
        <small>Ruang pilihan foto Anda · Sortir Studio</small>
      </aside>
      <main className="auth-panel">
        <div className="auth-form">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <p className="eyebrow">Galeri klien</p>
          <h2>Selamat datang kembali.</h2>
          <p>
            Masukkan kode akses dari studio untuk membuka galeri dan melanjutkan
            pilihan Anda.
          </p>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setLoading(true);
              setError("");
              try {
                const session = await firebaseService.validateAccessCode(code);
                if (!session)
                  setError(
                    "Kode belum ditemukan. Periksa kembali kode dari studio.",
                  );
                else onAccessSuccess(session);
              } catch (err) {
                setError(
                  (err as Error).message === "EXPIRED"
                    ? "Masa akses telah berakhir. Hubungi studio untuk perpanjangan."
                    : "Galeri belum dapat dibuka. Periksa koneksi lalu coba lagi.",
                );
              } finally {
                setLoading(false);
              }
            }}
          >
            <label htmlFor="access-code">Kode akses galeri</label>
            <input
              className="auth-code"
              id="access-code"
              autoComplete="off"
              spellCheck={false}
              maxLength={16}
              required
              value={code}
              onChange={(event) =>
                setCode(event.target.value.toUpperCase().replace(/\s/g, ""))
              }
              placeholder="KODE AKSES"
              aria-describedby={error ? "access-error" : "access-hint"}
            />
            <button
              className="button subtle small"
              type="button"
              onClick={async () => {
                try {
                  setCode(
                    (await navigator.clipboard.readText()).trim().toUpperCase(),
                  );
                } catch {
                  setError(
                    "Gunakan Tempel pada kolom kode untuk menempelkan kode dari studio.",
                  );
                }
              }}
            >
              <Clipboard size={15} />
              Tempel kode
            </button>
            {error && (
              <p id="access-error" className="error-text" role="alert">
                {error}
              </p>
            )}
            <button
              className="button primary full"
              disabled={loading || !code.trim()}
            >
              {loading ? "Membuka galeri…" : "Buka galeri saya"}
              <ArrowRight size={18} />
            </button>
          </form>
          <p id="access-hint" className="auth-support">
            Belum menerima kode? Hubungi fotografer atau admin studio yang
            menangani sesi Anda.
          </p>
          <a className="auth-switch" href="#admin">
            Masuk sebagai admin studio
          </a>
        </div>
      </main>
    </div>
  );
}
