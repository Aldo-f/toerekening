import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isEntryPoint, requestPathStatus, resolveRuntimePath } from "../../scripts/serve.js";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)), "..");

test("GitHub Pages preparation includes every runtime asset in `_site`; workflow uploads `_site`", async () => {
  execFileSync(process.execPath, [resolve(repositoryRoot, "scripts/prepare-pages.js")], { cwd: repositoryRoot, stdio: "pipe" });

  const outputDirectory = resolve(repositoryRoot, "_site");
  for (const runtimeAsset of [
    "index.html",
    "src/app.js",
    "src/app.css",
    "src/core.js",
    "src/legal-rates.js",
    "vendor/chart.umd.js",
    "vendor/tailwind.css",
  ]) {
    const asset = resolve(outputDirectory, runtimeAsset);
    assert.equal((await stat(asset)).isFile(), true, runtimeAsset);
    assert.ok((await readFile(asset)).length > 0, runtimeAsset);
  }

  const html = await readFile(resolve(outputDirectory, "index.html"), "utf8");
  for (const reference of ["./src/app.js", "./src/app.css", "./vendor/chart.umd.js", "./vendor/tailwind.css"]) {
    assert.ok(html.includes(reference), reference);
  }
  assert.equal(html.includes("https://cdn.tailwindcss.com"), false);
  assert.ok(html.includes('name="referrer" content="no-referrer"'));
  assert.ok(html.includes('http-equiv="Content-Security-Policy"'));

  const workflow = await readFile(resolve(repositoryRoot, ".github/workflows/deploy.yml"), "utf8");
  assert.ok(workflow.includes("actions/upload-pages-artifact"));
  assert.ok(workflow.includes("path: '_site'") || workflow.includes("path: _site"));
  assert.ok(workflow.includes("node scripts/prepare-pages.js"));
  assert.ok(workflow.includes("actions/deploy-pages"));
});

test("generated local Tailwind CSS has no external runtime imports/URLs; build is pinned and reproducible", async () => {
  const css = await readFile(resolve(repositoryRoot, "vendor/tailwind.css"), "utf8");
  assert.ok(css.length > 0);
  assert.doesNotMatch(css, /@import\s+(?:url\()?["']?https?:/i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:/i);
  assert.doesNotMatch(css, /https:\/\/cdn\.tailwindcss\.com/);
  assert.ok(css.includes(".hidden"), "generated utilities include classes used by app");
  assert.ok(css.includes(".flex"), "generated utilities include classes used by app");

  const pkg = JSON.parse(await readFile(resolve(repositoryRoot, "package.json"), "utf8"));
  assert.equal(pkg.devDependencies.tailwindcss, "4.3.5");
  assert.equal(pkg.devDependencies["@tailwindcss/cli"], "4.3.5");
  assert.equal(pkg.scripts["build:css"], "tailwindcss -i styles/tailwind-input.css -o vendor/tailwind.css");

  const lock = JSON.parse(await readFile(resolve(repositoryRoot, "package-lock.json"), "utf8"));
  assert.equal(lock.packages["node_modules/tailwindcss"]?.version, "4.3.5");
  assert.equal(lock.packages["node_modules/@tailwindcss/cli"]?.version, "4.3.5");
});

test("no runtime HTML/JS source uses unsafe HTML insertion", async () => {
  for (const file of ["index.html", "src/app.js", "src/core.js", "src/legal-rates.js"]) {
    const source = await readFile(resolve(repositoryRoot, file), "utf8");
    for (const unsafeSink of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write"]) {
      assert.equal(source.includes(unsafeSink), false, `${file}: ${unsafeSink}`);
    }
  }
});

test("local server resolves only runtime assets and rejects dot-segments and repository internals", () => {
  for (const allowed of ["/", "/index.html", "/src/app.js", "/src/core.js", "/src/legal-rates.js", "/vendor/chart.umd.js", "/vendor/tailwind.css"]) {
    const resolved = resolveRuntimePath(allowed);
    assert.ok(resolved, allowed);
    assert.ok(resolved.startsWith(repositoryRoot), allowed);
  }

  for (const blocked of [
    "/.git",
    "/.git/config",
    "/.git/HEAD",
    "/package.json",
    "/package-lock.json",
    "/README.md",
    "/AGENTS.md",
    "/tests/unit/core.test.js",
    "/scripts/serve.js",
    "/styles/tailwind-input.css",
    "/node_modules/.bin/playwright",
    "/src/../.git/config",
    "/src/%2e%2e/.git/config",
    "/src/%2e%2e/package.json",
    "/%2e%2e/secret.txt",
    "/%00",
  ]) {
    assert.equal(resolveRuntimePath(blocked), null, blocked);
  }

  // Well-formed but unserved paths are 404; malformed paths stay 400.
  assert.equal(requestPathStatus("/"), 200);
  assert.equal(requestPathStatus("/src/app.js"), 200);
  for (const missing of ["/package.json", "/.git/config", "/.git/HEAD", "/nope.txt", "/src/../.git/config", "/%2e%2e/secret.txt"]) {
    assert.equal(requestPathStatus(missing), 404, missing);
  }
  for (const malformed of ["/%00", "/%E0%A4%A"]) {
    assert.equal(requestPathStatus(malformed), 400, malformed);
  }
});

test("server entry detection follows realpaths and resolves extensionless script args", () => {
  const servePath = resolve(repositoryRoot, "scripts/serve.js");
  const serveUrl = pathToFileURL(servePath).href;
  assert.equal(isEntryPoint(servePath, serveUrl), true);
  assert.equal(isEntryPoint(resolve(repositoryRoot, "scripts/serve"), serveUrl), true);
  assert.equal(isEntryPoint(servePath, pathToFileURL(resolve(repositoryRoot, "scripts/prepare-pages.js")).href), false);
  assert.equal(isEntryPoint("", serveUrl), false);
});
