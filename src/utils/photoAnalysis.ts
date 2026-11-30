import type { DriveFile } from "../types/index";
import { getDriveImageUrl } from "./imageLoader";
export interface PhotoAnalysis {
  id: string;
  hash: string;
  sharpness: number;
  exposure?: number;
}
export function differenceHash(
  pixels: Uint8ClampedArray,
  width = 9,
  height = 8,
) {
  let hash = "";
  const gray = (i: number) =>
    pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width - 1; x++)
      hash +=
        gray((y * width + x) * 4) > gray((y * width + x + 1) * 4) ? "1" : "0";
  return hash;
}
export function laplacianVariance(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const gray = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  };
  let sum = 0,
    squares = 0,
    count = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const value =
        gray(x - 1, y) +
        gray(x + 1, y) +
        gray(x, y - 1) +
        gray(x, y + 1) -
        4 * gray(x, y);
      sum += value;
      squares += value * value;
      count++;
    }
  return count ? Math.max(0, squares / count - (sum / count) ** 2) : 0;
}
export function hashDistance(a: string, b: string) {
  if (a.length !== b.length) return Infinity;
  let count = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++;
  return count;
}
export function similarGroups(items: PhotoAnalysis[], threshold = 6) {
  const parent = items.map((_, i) => i);
  const root = (i: number): number => {
    let node = i;
    while (parent[node] !== node) node = parent[node];
    while (parent[i] !== i) {
      const next = parent[i];
      parent[i] = node;
      i = next;
    }
    return node;
  };
  const popcount = (value: number) => {
    value -= (value >>> 1) & 0x55555555;
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };
  const bits = items.map((item) =>
    /^[01]{64}$/.test(item.hash)
      ? [parseInt(item.hash.slice(0, 32), 2), parseInt(item.hash.slice(32), 2)]
      : null,
  );
  const distance = (a: number, b: number) =>
    bits[a] && bits[b]
      ? popcount(bits[a]![0] ^ bits[b]![0]) +
        popcount(bits[a]![1] ^ bits[b]![1])
      : hashDistance(items[a].hash, items[b].hash);
  type Node = { index: number; children: Map<number, Node> };
  let tree: Node | undefined;
  const exact = new Map<string, number>();
  for (let i = 0; i < items.length; i++) {
    const duplicate = exact.get(items[i].hash);
    if (duplicate !== undefined && threshold >= 0) {
      parent[root(i)] = root(duplicate);
      continue;
    }
    // BK-tree only visits distance bands that could contain a match.
    const stack = tree ? [tree] : [];
    while (stack.length) {
      const node = stack.pop()!;
      const d = distance(i, node.index);
      if (d <= threshold) parent[root(i)] = root(node.index);
      for (const [edge, child] of node.children)
        if (edge >= d - threshold && edge <= d + threshold) stack.push(child);
    }
    exact.set(items[i].hash, i);
    const inserted: Node = { index: i, children: new Map() };
    if (!tree) tree = inserted;
    else {
      let node = tree;
      while (true) {
        const edge = distance(i, node.index);
        const child = node.children.get(edge);
        if (!child) {
          node.children.set(edge, inserted);
          break;
        }
        node = child;
      }
    }
  }
  const groups = new Map<number, string[]>();
  items.forEach((item, i) => {
    const key = root(i);
    const group = groups.get(key);
    if (group) group.push(item.id);
    else groups.set(key, [item.id]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}

export async function analyzePhoto(
  file: DriveFile,
  signal: AbortSignal,
): Promise<PhotoAnalysis> {
  return analyzeImageUrl(
    file.fileId,
    getDriveImageUrl(file.fileId, 320),
    signal,
  );
}
export async function analyzeImageUrl(
  id: string,
  url: string,
  signal: AbortSignal,
): Promise<PhotoAnalysis> {
  const response = await fetch(url, { signal, referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error("Tidak dapat membaca preview.");
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 160;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Analisis gambar tidak tersedia.");
    context.drawImage(bitmap, 0, 0, 160, 160);
    const pixels = context.getImageData(0, 0, 160, 160).data;
    let exposure = 0;
    for (let i = 0; i < pixels.length; i += 4)
      exposure +=
        pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
    exposure /= pixels.length / 4;
    const sharpness = laplacianVariance(
      context.getImageData(0, 0, 160, 160).data,
      160,
      160,
    );
    canvas.width = 9;
    canvas.height = 8;
    context.drawImage(bitmap, 0, 0, 9, 8);
    return {
      id,
      exposure,
      sharpness,
      hash: differenceHash(context.getImageData(0, 0, 9, 8).data),
    };
  } finally {
    bitmap.close();
  }
}

export function recommendPhotos(items: PhotoAnalysis[], minSharpness = 80) {
  const eligible = items.filter(
    (item) =>
      item.sharpness >= minSharpness &&
      (item.exposure === undefined ||
        (item.exposure >= 25 && item.exposure <= 240)),
  );
  const grouped = similarGroups(eligible);
  const skipped = new Set<string>();
  const byId = new Map(eligible.map((item) => [item.id, item]));
  for (const group of grouped) {
    const ranked = group
      .map((id) => byId.get(id)!)
      .sort((a, b) => b.sharpness - a.sharpness || a.id.localeCompare(b.id));
    ranked.slice(1).forEach((item) => skipped.add(item.id));
  }
  return eligible
    .filter((item) => !skipped.has(item.id))
    .map((item) => item.id);
}
