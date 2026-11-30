import toast from "react-hot-toast";

export type ToastKind = "success" | "error" | "info";

interface ToastOptions {
  id?: string;
  duration?: number;
}

export function showToast(
  message: string,
  kind: ToastKind = "info",
  options: ToastOptions = {},
) {
  if (!message) return;

  const toastOptions = {
    id: options.id || message, // Use message as ID to prevent duplicates
    duration: options.duration || 2000, // Default duration 2s
  };

  if (kind === "success") {
    toast.success(message, toastOptions);
    return;
  }

  if (kind === "error") {
    toast.error(message, toastOptions);
    return;
  }

  toast(message, toastOptions);
}
