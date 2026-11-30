import { useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { firebaseService } from "../services/firebase";
import Brand from "./ui/Brand";
export default function AdminLogin({
  onLoginSuccess,
  onBack,
}: {
  onLoginSuccess: () => void;
  onBack: () => void;
}) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="auth-layout">
      <aside className="auth-story">
        <Brand subtitle="Filantropi Grafi" />
        <div>
          <p className="eyebrow">Ruang kerja studio</p>
          <h1>Dari pilihan klien ke hasil terbaik.</h1>
          <p>
            Kelola sesi, koordinasikan editor, dan antarkan hasil foto melalui
            satu alur yang jelas.
          </p>
        </div>
        <small>Operasional fotografi · Sortir Studio</small>
      </aside>
      <main className="auth-panel">
        <div className="auth-form">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <p className="eyebrow">Akses studio</p>
          <h2>Masuk ke ruang kerja.</h2>
          <p>
            Gunakan akun admin studio untuk mengelola sesi dan pekerjaan editor.
          </p>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setLoading(true);
              setError("");
              try {
                await firebaseService.loginAdmin(email.trim(), password);
                onLoginSuccess();
              } catch {
                setError(
                  "Belum berhasil masuk. Periksa email, kata sandi, dan koneksi Anda.",
                );
              } finally {
                setLoading(false);
              }
            }}
          >
            <label htmlFor="admin-email">Email admin</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nama@studio.com"
            />
            <label htmlFor="admin-password">Kata sandi</label>
            <div className="button-row">
              <input
                id="admin-password"
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                className="icon-button"
                type="button"
                aria-label={
                  visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                }
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button className="button primary full" disabled={loading}>
              {loading ? "Memeriksa akun…" : "Masuk ke studio"}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="auth-support">
            Akses khusus tim studio. Data sesi yang sudah tersimpan tersedia
            kembali setelah masuk.
          </p>
          <button className="button subtle full" onClick={onBack}>
            Kembali ke galeri klien
          </button>
        </div>
      </main>
    </div>
  );
}
