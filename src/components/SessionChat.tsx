import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import type { PhotoSession } from "../types/index";
import { firebaseService } from "../services/firebase";

export default function SessionChat({
  session,
  role,
}: {
  session: PhotoSession;
  role: "admin" | "client";
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const messages = session.messages || [];
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
    if (messages.some((m) => m.sender !== role && !m.read))
      firebaseService
        .markMessagesAsRead(session.id, role, messages)
        .catch(() => setError("Status baca belum tersinkron."));
  }, [session.id, messages, role]);
  return (
    <section className="session-chat" aria-label="Percakapan sesi">
      <div className="chat-messages" aria-live="polite">
        {!messages.length && (
          <div className="empty compact">
            <h3>Mulai percakapan</h3>
            <p>Tanyakan pilihan foto atau sampaikan kebutuhan edit di sini.</p>
          </div>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`chat-message ${message.sender === role ? "mine" : ""}`}
          >
            <span>{message.sender === "admin" ? "Studio" : "Klien"}</span>
            <p>{message.text}</p>
            <small>
              {new Date(message.timestamp).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              })}
              {message.sender === role && message.read ? " · Dibaca" : ""}
            </small>
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <form
        className="chat-compose"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!text.trim() || busy) return;
          setBusy(true);
          setError("");
          try {
            await firebaseService.sendMessage(session.id, {
              sender: role,
              text: text.trim(),
              timestamp: Date.now(),
            });
            setText("");
          } catch {
            setError("Pesan gagal dikirim. Coba lagi.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="sr-only" htmlFor={`message-${role}`}>
          Pesan
        </label>
        <input
          id={`message-${role}`}
          maxLength={4000}
          placeholder="Tulis pesan…"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button
          className="button primary"
          disabled={busy || !text.trim()}
          aria-label="Kirim pesan"
        >
          <Send size={18} />
        </button>
      </form>
    </section>
  );
}
