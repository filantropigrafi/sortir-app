
import { DriveFile } from '../types/index';
import { getDriveImageUrl, DRIVE_IMAGE_SIZES } from '../utils/imageLoader';

export const driveService = {
  getFolderIdFromUrl: (url: string): string | null => {
    if (!url) return null;
    const match = url.match(/folders\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    return match ? match[1] : null;
  },

  /**
   * Mengambil isi folder Google Drive menggunakan API Key.
   * Folder HARUS di-set ke "Anyone with the link" agar bisa diakses.
   * Menggunakan direct CDN URLs (lh3.googleusercontent.com) untuk menghindari ORB blocking.
   */
  fetchFolderContents: async (folderId: string, apiKey: string): Promise<DriveFile[]> => {
    try {
      // Query: File di dalam parent folderId, tidak di trash, dan tipenya image
      const q = `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`;
      const fields = "nextPageToken, files(id,name,mimeType,size,createdTime)";
      
      let allFiles: any[] = [];
      let pageToken = '';

      do {
        const response = await fetch(
          `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=1000&key=${apiKey}${pageToken ? `&pageToken=${pageToken}` : ''}`,
          {
            headers: {
              'Accept': 'application/json'
            },
          }
        );

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          
          if (response.status === 403) {
            throw new Error("AKSES_DITOLAK: Pastikan Folder Google Drive sudah di-set ke 'Anyone with the link' (Publik).");
          }
          
          throw new Error(errData.error?.message || "Gagal mengambil file dari Google Drive.");
        }

        const data = await response.json();
        
        if (data.files && data.files.length > 0) {
          allFiles = [...allFiles, ...data.files];
        }
        
        pageToken = data.nextPageToken;
      } while (pageToken);

      if (allFiles.length === 0) {
        return [];
      }

      return allFiles.map((file: any) => ({
        fileId: file.id,
        name: file.name,
        // Gunakan Google Drive CDN URLs (ORB-safe) - PATCHED
        thumbnailLink: getDriveImageUrl(file.id, DRIVE_IMAGE_SIZES.thumbnail),
        previewLink: getDriveImageUrl(file.id, DRIVE_IMAGE_SIZES.preview),
        fullSizeLink: getDriveImageUrl(file.id, DRIVE_IMAGE_SIZES.full),
        mimeType: file.mimeType,
        size: parseInt(file.size || '0'),
        createdTime: new Date(file.createdTime).getTime()
      }));
    } catch (err: any) {
      console.error("Drive Fetch Error:", err);
      throw err;
    }
  }
};
