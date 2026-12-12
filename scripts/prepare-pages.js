import { cp, copyFile, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDirectory = resolve(repositoryRoot, "_site");

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });

await copyFile(resolve(repositoryRoot, "index.html"), resolve(outputDirectory, "index.html"));
await cp(resolve(repositoryRoot, "src"), resolve(outputDirectory, "src"), { recursive: true });
await cp(resolve(repositoryRoot, "vendor"), resolve(outputDirectory, "vendor"), { recursive: true });

console.log(`Prepared GitHub Pages artifact at ${outputDirectory}`);
