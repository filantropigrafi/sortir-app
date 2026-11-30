const { app, protocol, net, nativeImage, BrowserWindow } = require("electron");
const fs = require("fs-extra");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createPreviewAccess } = require("../electron/previewAccess.cjs");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "sortir-local",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
app.whenReady().then(async () => {
  let folder, window;
  try {
    folder = await fs.mkdtemp(path.join(os.tmpdir(), "sortir-preview-"));
    await fs.copy(
      path.join(__dirname, "../public/og-image.jpg"),
      path.join(folder, "foto ruang #1.JPG"),
    );
    await fs.writeFile(
      path.join(folder, "foto ruang #1.CR3"),
      "raw-not-preview",
    );
    const access = createPreviewAccess();
    access.install(protocol, net);
    await assert.rejects(access.read(folder), /Pilih folder/);
    await access.approve(folder);
    const photos = await access.read(folder);
    assert.equal(photos.length, 1);
    assert.ok(photos[0].url.startsWith("sortir-local://photo/"));
    const response = await net.fetch(photos[0].url);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    const decoded = nativeImage.createFromBuffer(
      Buffer.from(await response.arrayBuffer()),
    );
    assert.equal(decoded.isEmpty(), false);
    assert.ok(decoded.getSize().width > 0);
    assert.equal(
      (await net.fetch("sortir-local://photo/not-granted")).status,
      404,
    );
    // Exercise Chromium image loading with the app's real CSP in both file and HTTP origins.
    for (const [url, maxWidth] of [[photos[0].thumbnailUrl, 320]]) {
      const res = await net.fetch(url);
      assert.equal(res.status, 200);
      const small = nativeImage.createFromBuffer(
        Buffer.from(await res.arrayBuffer()),
      );
      assert.equal(small.isEmpty(), false);
      assert.ok(small.getSize().width <= maxWidth);
      const cached = await net.fetch(url);
      assert.equal(cached.status, 200);
    }
    const http = require("node:http");
    const csp = (
      await fs.readFile(path.join(__dirname, "../index.html"), "utf8")
    ).match(
      /http-equiv="Content-Security-Policy"[\s\S]*?content="([\s\S]*?)"/,
    )[1];
    const html = `<meta http-equiv="Content-Security-Policy" content="${csp}"><title>Preview test</title>`;
    const fixture = path.join(folder, "preview.html");
    await fs.writeFile(fixture, html);
    const server = http.createServer((request, response) => {
      response.setHeader("Content-Type", "text/html");
      response.end(html);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      window = new BrowserWindow({
        show: false,
        webPreferences: {
          webSecurity: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      for (const origin of [
        require("node:url").pathToFileURL(fixture).href,
        `http://127.0.0.1:${server.address().port}/`,
      ]) {
        await window.loadURL(origin);
        for (const imageUrl of [photos[0].url, photos[0].thumbnailUrl]) {
          const result = await window.webContents
            .executeJavaScript(`(async () => {
          const image = new Image();
          const loaded = new Promise(resolve => { image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = () => resolve({ error: 'image load failed' }); });
          image.src = ${JSON.stringify(imageUrl)}; document.body.append(image);
          const dimensions = await loaded;
          const response = await fetch(image.src);
          const bitmap = await createImageBitmap(await response.blob());
          const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
          const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
          return { ...dimensions, pixel: [...context.getImageData(0, 0, 1, 1).data] };
        })()`);
          assert.ok(result.width > 0, JSON.stringify(result));
          assert.equal(result.pixel[3], 255);
        }
      }
    } finally {
      window?.destroy();
      window = null;
      await new Promise((resolve) => server.close(resolve));
    }
    console.log(
      "PASS Electron: JPEG preview protocol, native decode, 320px thumbnail/cache + original-resolution preview, renderer img/fetch/canvas with production CSP (file + HTTP), RAW exclusion, spaces and special filename, folder permission, invalid token.",
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    window?.destroy();
    if (folder) {
      assert.ok(
        path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep),
      );
      await fs.remove(folder);
    }
    app.exit(process.exitCode || 0);
  }
});
