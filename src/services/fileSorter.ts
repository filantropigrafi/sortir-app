
export const fileSorterService = {
  autoSort: async (
    localPath: string, 
    selectedFilenames: string[], 
    onProgress?: (data: { percent: number, currentFile: string, movedCount: number }) => void
  ): Promise<{ success: boolean; moved: number; path?: string; error?: string }> => {
    
    if (window.electron) {
      if (onProgress) {
        window.electron.onSortProgress(onProgress);
      }
      
      try {
        const result = await window.electron.moveFiles(localPath, selectedFilenames);
        return {
          success: result.success,
          moved: result.count,
          path: result.path,
          error: result.error
        };
      } finally {
        window.electron.removeSortListeners();
      }
    }

    return new Promise((resolve) => {
      let current = 0;
      const interval = setInterval(() => {
        current += 10;
        if (onProgress) {
          onProgress({ 
            percent: current, 
            currentFile: `SIMULATING_${current}.RAW`,
            movedCount: Math.floor((current/100) * selectedFilenames.length)
          });
        }
        if (current >= 100) {
          clearInterval(interval);
          resolve({ success: true, moved: selectedFilenames.length });
        }
      }, 100);
    });
  },

  pickLocalFolder: async (): Promise<string | null> => {
    if (window.electron) {
      return await window.electron.selectFolder();
    }
    return null;
  },

  readLocalFolder: async (path: string): Promise<any[]> => {
    if (window.electron) {
      return await window.electron.readLocalFolder(path);
    }
    return [];
  }
};
