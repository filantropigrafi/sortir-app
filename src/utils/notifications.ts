import { showToast } from "./toast";

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getNotificationPermission(): NotificationPermission {
  if (!isNotificationSupported()) return "denied";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isNotificationSupported()) return "denied";
  try {
    return await Notification.requestPermission();
  } catch {
    return "denied";
  }
}

export function showNotification(
  title: string,
  options?: NotificationOptions,
): Notification | null {
  if (!isNotificationSupported()) {
    showToast(title, "info");
    return null;
  }

  if (Notification.permission !== "granted") {
    const body = typeof options?.body === "string" ? options.body : "";
    showToast(body ? `${title}: ${body}` : title, "info");
    return null;
  }

  try {
    return new Notification(title, options);
  } catch {
    const body = typeof options?.body === "string" ? options.body : "";
    showToast(body ? `${title}: ${body}` : title, "info");
    return null;
  }
}
