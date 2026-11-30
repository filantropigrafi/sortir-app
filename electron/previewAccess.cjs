const fs = require("fs-extra");
const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { readPhotos } = require("./localFiles.cjs");
function createPreviewAccess() {
  const folders = new Set(),
    files = new Map(),
    tokens = new Map();
  async function approve(folder) {
    const resolved = await fs.realpath(folder);
    folders.add(resolved);
    return resolved;
  }
  async function approvedFolder(folder) {
    const resolved = await fs.realpath(folder);
    if (!folders.has(resolved))
      throw new Error("Pilih folder melalui dialog aplikasi terlebih dahulu.");
    return resolved;
  }
  const versions = new Map();
  async function read(folder) {
    const photos = await readPhotos(await approvedFolder(folder));
    return photos.map((photo) => {
      let token = tokens.get(photo.path);
      if (
        !token ||
        versions.get(photo.path) !== `${photo.size}/${photo.modified}`
      ) {
        if (token) files.delete(token);
        versions.set(photo.path, `${photo.size}/${photo.modified}`);
        token = randomUUID();
        tokens.set(photo.path, token);
        files.set(token, photo.path);
      }
      return {
        ...photo,
        url: `sortir-local://photo/${token}`,
        thumbnailUrl: `sortir-local://thumb/${token}`,
      };
    });
  }
  function resolve(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === "sortir-local:" &&
        ["photo", "thumb"].includes(parsed.hostname) &&
        !parsed.search &&
        !parsed.hash
        ? files.get(parsed.pathname.slice(1))
        : undefined;
    } catch {
      return undefined;
    }
  }
  function install(
    protocol,
    net,
    nativeImage = require("electron").nativeImage,
  ) {
    // Bound both decode concurrency and compressed cache memory; never retain original bitmaps.
    const cache = new Map(),
      pending = new Map();
    let bytes = 0,
      active = 0;
    const queue = [];
    const pump = () => {
      while (active < 2 && queue.length) {
        const job = queue.shift();
        active++;
        job().finally(() => {
          active--;
          pump();
        });
      }
    };
    function thumbnail(key, file, width, signal) {
      if (cache.has(key)) {
        const data = cache.get(key);
        cache.delete(key);
        cache.set(key, data);
        return Promise.resolve(data);
      }
      if (pending.has(key)) return pending.get(key);
      const promise = new Promise((resolve, reject) => {
        queue.push(async () => {
          try {
            if (signal?.aborted) throw new Error("Cancelled");
            const image = await nativeImage.createThumbnailFromPath(file, {
              width,
              height: width,
            });
            if (image.isEmpty()) throw new Error("Invalid JPEG");
            const data = image.toJPEG(85);
            cache.set(key, data);
            bytes += data.length;
            while (bytes > 48 * 1024 * 1024 || cache.size > 240) {
              const oldest = cache.keys().next().value;
              bytes -= cache.get(oldest).length;
              cache.delete(oldest);
            }
            resolve(data);
          } catch (error) {
            reject(error);
          } finally {
            pending.delete(key);
          }
        });
        // Defer pumping until pending is registered, even when a job fails synchronously.
        queueMicrotask(pump);
      });
      pending.set(key, promise);
      return promise;
    }
    protocol.handle("sortir-local", async (request) => {
      const file = resolve(request.url);
      if (!file || !["GET", "HEAD"].includes(request.method))
        return new Response("Preview tidak ditemukan", { status: 404 });
      try {
        const kind = new URL(request.url).hostname;
        if (kind !== "photo") {
          const data = await thumbnail(request.url, file, 320, request.signal);
          return new Response(request.method === "HEAD" ? null : data, {
            headers: {
              "Content-Type": "image/jpeg",
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "private, max-age=3600",
            },
          });
        }
        const response = await net.fetch(pathToFileURL(file).href);
        return new Response(request.method === "HEAD" ? null : response.body, {
          status: response.status,
          headers: {
            "Content-Type": "image/jpeg",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
          },
        });
      } catch {
        return new Response("Preview tidak dapat dibaca", { status: 404 });
      }
    });
  }
  return { approve, approvedFolder, read, resolve, install };
}
module.exports = { createPreviewAccess };
