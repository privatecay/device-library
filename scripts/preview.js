import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";

const root = new URL("../dist/", import.meta.url);
const types = {
  ".json": "application/json",
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
};
const port = Number(process.env.PORT ?? 4173);
createServer(async (req, res) => {
  const path = req.url.split("?")[0].replace(/\/$/, "/index.html");
  const type = types[extname(path)];
  if (!type || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.[a-z]+$/.test(path)) return res.writeHead(404).end();
  try {
    const body = await readFile(new URL(path.slice(1), root));
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`Marine Equipment Library: http://127.0.0.1:${port}/`));
