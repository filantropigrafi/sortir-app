// GLOBAL DRIVE IMAGE LOADER - PATCHED
// ===================================================
// This is the ONLY file that should contain Google Drive image URL logic
// All other files should import from here
// ===================================================

/**
 * GLOBAL FUNCTION - Get Google Drive CDN Image URL
 * This is the ONLY function to use for all Google Drive images
 * 
 * @param fileId Google Drive file ID
 * @param size Image width in pixels
 * @returns Direct CDN URL
 */
export function getDriveImageUrl(fileId: string, size: number = 800): string {
  return `https://lh3.googleusercontent.com/d/${fileId}=w${size}`;
}

/**
 * Size presets for different use cases
 */
export const DRIVE_IMAGE_SIZES = {
  thumbnail: 400,  // w400 - thumbnail
  grid: 600,       // w600 - grid view
  preview: 1200,   // w1200 - preview
  full: 2000       // w2000 - zoom/full
} as const;

/**
 * Get image URL by size name
 */
export function getDriveImageBySize(fileId: string, size: keyof typeof DRIVE_IMAGE_SIZES): string {
  return getDriveImageUrl(fileId, DRIVE_IMAGE_SIZES[size]);
}

/**
 * Extract fileId from any Drive URL
 */
export const extractFileIdFromDriveUrl = (url: string): string | null => {
  if (!url) return null;

  const patterns = [
    /\/d\/([a-zA-Z0-9_-]{25,})/,
    /id=([a-zA-Z0-9_-]{25,})/,
    /\/folders\/([a-zA-Z0-9_-]{25,})/,
    /^([a-zA-Z0-9_-]{25,})$/
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match?.[1]) return match[1];
  }

  return null;
};

/**
 * Clean blob URLs if any exist
 */
export const cleanupObjectUrls = (urls: string[]) => {
  urls.forEach(url => {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  });
};

// Export all functions for global use
export default {
  getDriveImageUrl,
  getDriveImageBySize,
  DRIVE_IMAGE_SIZES,
  extractFileIdFromDriveUrl,
  cleanupObjectUrls
};
