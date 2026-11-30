export function getDriveImageUrl(fileId: string, size = 800): string {
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w${size}`;
}
export const DRIVE_IMAGE_SIZES = { thumbnail: 400, grid: 600, preview: 1200, full: 2000 } as const;
