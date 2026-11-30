import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import ClientGallery from "../src/components/ClientGallery";
import AdminDashboard from "../src/components/AdminDashboard";
import ClientAccess from "../src/components/ClientAccess";
import ManualSorter from "../src/components/ManualSorter";
import AdminLogin from "../src/components/AdminLogin";
import { testBackend } from "./mockFirebase";
import "../src/index.css";
import "../src/earth.css";
import "../src/album/album.css";
const view = new URLSearchParams(location.search).get("view");
if (view === "sorter") {
  window.electron = {
    selectFolder: async () => "C:/QA/1005 photos",
    readLocalFolder: async () =>
      Array.from({ length: 1005 }, (_, i) => ({
        name: `PHOTO_${String(i + 1).padStart(4, "0")}.JPG`,
        path: `C:/QA/${i}.JPG`,
        url: "/og-image.jpg",
        thumbnailUrl: "/og-image.jpg",
        size: 5000000 + i,
        modified: i,
      })),
    moveFiles: async () => ({
      success: false,
      count: 0,
      error: "Demontrasi QA: tidak ada file yang dipindahkan.",
    }),
    onSortProgress() {},
    removeSortListeners() {},
    getPlatform: () => "win32",
  };
}
createRoot(document.getElementById("root")!).render(
  <>
    <div style={{ background: "#f5e7bf", padding: "4px 12px", fontSize: 11 }}>
      QA lokal · Data contoh, tidak terhubung database produksi ·{" "}
      <a href="?view=client">Klien</a> · <a href="?view=admin">Admin</a> ·{" "}
      <a href="?view=access">Akses</a> · <a href="?view=login">Login</a> |{" "}
      <a href="?view=sorter">Sortir 1.005 foto</a>
    </div>
    {view === "sorter" ? (
      <ManualSorter
        onBack={() => {
          location.search = "?view=admin";
        }}
      />
    ) : view === "admin" ? (
      <AdminDashboard onLogout={() => {}} onOpenManualSorter={() => {}} />
    ) : view === "access" ? (
      <ClientAccess onAccessSuccess={() => {}} onBack={() => {}} />
    ) : view === "login" ? (
      <AdminLogin onLoginSuccess={() => {}} onBack={() => {}} />
    ) : (
      <ClientGallery session={testBackend.value()} onExit={() => {}} />
    )}
    <Toaster />
  </>,
);
