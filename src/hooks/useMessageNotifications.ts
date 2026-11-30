import { useEffect, useRef, useState } from "react";
import type { PhotoSession } from "../types/index";
import {
  getNotificationPermission,
  requestNotificationPermission,
  showNotification,
} from "../utils/notifications";
export function useMessageNotifications(
  sessions: PhotoSession[],
  role: "admin" | "client",
) {
  const seen = useRef(new Map<string, number>());
  const [permission, setPermission] = useState(getNotificationPermission);
  useEffect(() => {
    for (const session of sessions) {
      const incoming = (session.messages || []).filter(
        (message) => message.sender !== role,
      );
      const latest = incoming.reduce(
        (max, message) => Math.max(max, message.timestamp),
        0,
      );
      const previous = seen.current.get(session.id);
      if (previous !== undefined && latest > previous) {
        const message = incoming.find((item) => item.timestamp === latest);
        if (message && !message.read)
          showNotification(
            role === "admin"
              ? `Pesan klien · ${session.access_code}`
              : "Pesan baru dari studio",
            { body: message.text, tag: `sortir-${session.id}` },
          );
      }
      seen.current.set(session.id, latest);
    }
  }, [sessions, role]);
  const request = async () =>
    setPermission(await requestNotificationPermission());
  return { permission, request };
}
