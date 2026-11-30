export interface AlbumSlot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface AlbumTextBox extends AlbumSlot {
  align: "left" | "center" | "right";
}
export interface AlbumTemplate {
  id: string;
  name: string;
  category: string;
  background: string;
  text_color: string;
  font_size: number;
  slots: AlbumSlot[];
  caption?: AlbumTextBox;
  version: number;
  enabled: boolean;
}
export interface AlbumPaper {
  id: string;
  name: string;
  width_mm: number;
  height_mm: number;
  bleed_mm: number;
  safe_mm: number;
  dpi: number;
}
export interface AlbumSettings {
  version: number;
  papers: AlbumPaper[];
  default_paper_id: string;
  max_pages: number;
}
export interface AlbumPlacement {
  photo_id: string;
  zoom: number;
  offset_x: number;
  offset_y: number;
  rotation: number;
}
export interface AlbumPage {
  id: string;
  template: AlbumTemplate;
  placements: Record<string, AlbumPlacement>;
  caption: string;
}
export interface AlbumDocument {
  schema_version: 1;
  title: string;
  paper: AlbumPaper;
  photo_ids: string[];
  pages: AlbumPage[];
}
export interface AlbumRecord {
  document: AlbumDocument;
  revision: number;
  status: "draft" | "submitted";
  updated_at: number;
  device_id: string;
  submitted_document?: AlbumDocument;
  submitted_at?: number;
  admin_note?: string;
}
