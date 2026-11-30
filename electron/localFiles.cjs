const fs = require("fs-extra");
const path = require("node:path");
const EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".arw",
  ".cr2",
  ".cr3",
  ".nef",
  ".nrw",
  ".dng",
  ".orf",
  ".raf",
  ".rw2",
]);
async function readPhotos(folder) {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const photos = [];
  const jpegEntries = entries.filter(
    (entry) => entry.isFile() && /\.jpe?g$/i.test(entry.name),
  );
  // Avoid a stat round trip per file in sequence, without flooding slow/network disks.
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, jpegEntries.length) }, async () => {
      while (cursor < jpegEntries.length) {
        const entry = jpegEntries[cursor++];
        const filename = path.join(folder, entry.name);
        try {
          const stat = await fs.stat(filename);
          photos.push({
            name: entry.name,
            path: filename,
            size: stat.size,
            modified: stat.mtimeMs,
          });
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
      }
    }),
  );
  const collator = new Intl.Collator("id", { numeric: true });
  photos.sort((a, b) => collator.compare(a.name, b.name));
  return photos;
}
async function movePhotos(sourceDir, filenames, onProgress = () => {}) {
  let count = 0;
  try {
    if (
      !path.isAbsolute(sourceDir) ||
      !Array.isArray(filenames) ||
      !filenames.length ||
      filenames.some(
        (name) => typeof name !== "string" || name !== path.basename(name),
      )
    )
      throw new Error("Folder atau nama file tidak valid.");
    const targetDir = path.join(sourceDir, "FILE_SORTED");
    const entries = await fs.readdir(sourceDir, { withFileTypes: true });
    const candidates = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          EXTENSIONS.has(path.extname(entry.name).toLowerCase()),
      )
      .map((entry) => entry.name);
    const bases = [
      ...new Set(filenames.map((name) => path.parse(name).name.toLowerCase())),
    ];
    const plan = [];
    for (const base of bases) {
      const matches = candidates.filter(
        (name) => path.parse(name).name.toLowerCase() === base,
      );
      if (!matches.length)
        throw new Error(
          `File tidak ditemukan: ${base}. Tidak ada file dipindahkan.`,
        );
      plan.push(...matches);
    }
    for (const name of plan)
      if (await fs.pathExists(path.join(targetDir, name)))
        throw new Error(
          `Konflik nama: ${name} sudah ada di FILE_SORTED. Tidak ada file dipindahkan.`,
        );
    await fs.ensureDir(targetDir);
    for (let index = 0; index < plan.length; index++) {
      await fs.move(
        path.join(sourceDir, plan[index]),
        path.join(targetDir, plan[index]),
        { overwrite: false },
      );
      count++;
      onProgress({
        percent: Math.round(((index + 1) / plan.length) * 100),
        currentFile: plan[index],
        movedCount: count,
      });
    }
    return { success: true, count, path: targetDir };
  } catch (error) {
    return {
      success: false,
      count,
      error: `${error.message}${count ? ` ${count} file sudah dipindahkan; periksa folder tujuan sebelum mencoba lagi.` : ""}`,
    };
  }
}
module.exports = { readPhotos, movePhotos };
