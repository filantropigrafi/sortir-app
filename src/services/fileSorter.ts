import type { LocalPhoto } from "../types/index";
export const fileSorterService = {
  autoSort: async (
    localPath: string,
    selectedFilenames: string[],
    onProgress?: (data: {
      percent: number;
      currentFile: string;
      movedCount: number;
    }) => void,
  ): Promise<{
    success: boolean;
    moved: number;
    path?: string;
    error?: string;
  }> => {
    if (!window.electron)
      return {
        success: false,
        moved: 0,
        error: "Sortir file hanya tersedia di aplikasi desktop.",
      };
    if (onProgress) window.electron.onSortProgress(onProgress);
    try {
      const result = await window.electron.moveFiles(
        localPath,
        selectedFilenames,
      );
      return {
        success: result.success,
        moved: result.count || 0,
        path: result.path,
        error: result.error,
      };
    } finally {
      window.electron.removeSortListeners();
    }
  },
  pickLocalFolder: async (): Promise<string | null> =>
    window.electron ? window.electron.selectFolder() : null,
  readLocalFolder: async (path: string): Promise<LocalPhoto[]> => {
    if (!window.electron)
      throw new Error("Folder lokal hanya tersedia di aplikasi desktop.");
    return window.electron.readLocalFolder(path);
  },
};
