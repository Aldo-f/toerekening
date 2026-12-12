import { realpathSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, relative as relativePath, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const runtimeTopLevels = new Set(["index.html", "src", "vendor"]);

function decodeUrlPath(urlPath) {
  try {
    const decoded = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
    return decoded.includes("\0") ? null : decoded;
  } catch {
    return null;
  }
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".csv": "text/csv; charset=utf-8",
};

export function resolveRuntimePath(urlPath) {
  const decoded = decodeUrlPath(urlPath);
  if (decoded === null) return null;

  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const fullPath = normalize(resolve(join(repositoryRoot, relative)));
  if (fullPath !== repositoryRoot && !fullPath.startsWith(repositoryRoot + sep)) return null;

  // Serve only runtime assets, never repository internals such as `.git`, tests, or package files.
  const runtimeRelative = relativePath(repositoryRoot, fullPath).split(sep).join("/");
  const topLevel = runtimeRelative.split("/")[0];
  if (!runtimeTopLevels.has(topLevel)) return null;
  return fullPath;
}

export function requestPathStatus(urlPath) {
  if (decodeUrlPath(urlPath) === null) return 400;
  return resolveRuntimePath(urlPath) ? 200 : 404;
}

export function createRuntimeServer() {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end("Method not allowed");
      return;
    }

    const fullPath = resolveRuntimePath(request.url || "/");
    if (!fullPath) {
      const status = requestPathStatus(request.url || "/");
      response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
      response.end(status === 404 ? "Not found" : "Bad request");
      return;
    }

    try {
      const body = await readFile(fullPath);
      response.writeHead(200, { "Content-Type": contentTypes[extname(fullPath).toLowerCase()] || "application/octet-stream" });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
  });
}

function startServer() {
  const port = Number(process.env.PORT || 8000);
  const host = process.env.HOST || "127.0.0.1";

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be an integer from 1 to 65535.");
    process.exit(1);
  }

  const server = createRuntimeServer();
  server.listen(port, host, () => {
    console.log(`Serving ${repositoryRoot} at http://${host}:${port}`);
  });
}

function realpathOfFile(candidate) {
  try {
    return statSync(candidate).isFile() ? realpathSync(candidate) : null;
  } catch {
    return null;
  }
}

function realpathOfEntry(entryArg) {
  const entry = resolve(entryArg);
  for (const candidate of [entry, `${entry}.js`, `${entry}.json`, `${entry}.node`]) {
    const resolvedPath = realpathOfFile(candidate);
    if (resolvedPath) return resolvedPath;
  }
  return null;
}

export function isEntryPoint(entryArg, moduleUrl) {
  if (!entryArg) return false;
  try {
    const modulePath = realpathOfFile(fileURLToPath(moduleUrl));
    return modulePath !== null && realpathOfEntry(entryArg) === modulePath;
  } catch {
    return false;
  }
}

if (isEntryPoint(process.argv[1], import.meta.url)) startServer();
