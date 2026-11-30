export enum SessionStatus {
  OPEN = "open",
  SUBMITTED = "submitted",
  CONFIRMED = "confirmed",
  EDITING = "editing",
  EDITED = "edited",
  COMPLETED = "completed",
}

export interface ChatMessage {
  id: string;
  sender: "admin" | "client";
  text: string;
  timestamp: number;
  read?: boolean;
}

export interface DriveHistoryEntry {
  type: "original" | "edited";
  url: string;
  timestamp: number;
  folderId: string;
}

export interface DriveFile {
  fileId: string;
  name: string;
  thumbnailLink: string;
  previewLink?: string;
  fullSizeLink?: string;
  mimeType: string;
  size?: number;
  createdTime?: number;
  downloadUrl?: string;
}

export interface PhotoSession {
  album_status?: "draft" | "submitted";
  album_title?: string;
  album_updated_at?: number;
  submitted_comments?: Record<string, string>;
  submitted_reviews?: Record<string, PhotoReview>;
  title?: string;
  assigned_editor?: string;
  selection_revision?: number;
  draft_revision?: number;
  draft?: SelectionDraft;
  revision_note?: string;
  submitted_at?: number;
  activity?: ActivityEntry[];
  id: string;
  access_code: string;
  client_id: string;
  drive_folder_id: string;
  drive_folder_ids?: string[];
  edited_folder_id?: string;
  max_selection: number;
  selected_files: string[];
  comments?: { [filename: string]: string };
  messages?: ChatMessage[];
  drive_history?: DriveHistoryEntry[];
  expiry_date: number;
  status: SessionStatus;
  created_at: number;
  drive_files: DriveFile[];
  edited_files?: DriveFile[];
  is_confirmed?: boolean;
}
export interface SelectionVersion {
  version: number;
  submitted_at: number;
  selected_files: string[];
  files: DriveFile[];
  reviews: Record<string, PhotoReview>;
  comments: Record<string, string>;
}

export interface PhotoReview {
  rating: number;
  rejected: boolean;
}
export interface SelectionDraft {
  selected: string[];
  reviews: Record<string, PhotoReview>;
  updated_at: number;
  device_id: string;
}
export interface ActivityEntry {
  id: string;
  timestamp: number;
  actor: "admin" | "client";
  text: string;
}
export interface SessionPreset {
  id: string;
  name: string;
  max_selection: number;
  expiry_days: number;
  service_type: string;
}

export interface ClientData {
  id: string;
  order_id: string;
  client_name: string;
  email: string;
  phone: string;
  event_date: string;
  service_type: string;
}

export interface StudioSettings {
  google_api_key: string;
}

export interface ElectronBridge {
  selectFolder: () => Promise<string | null>;
  moveFiles: (
    sourceDir: string,
    filenames: string[],
  ) => Promise<{
    success: boolean;
    count: number;
    path?: string;
    error?: string;
  }>;
  readLocalFolder: (path: string) => Promise<LocalPhoto[]>;
  getPlatform: () => string;
  onSortProgress: (
    callback: (data: {
      percent: number;
      currentFile: string;
      movedCount: number;
    }) => void,
  ) => void;
  removeSortListeners: () => void;
}
export interface LocalPhoto {
  thumbnailUrl?: string;
  name: string;
  path: string;
  url: string;
  size?: number;
  modified?: number;
}

declare global {
  interface Window {
    electron?: ElectronBridge;
  }
}
