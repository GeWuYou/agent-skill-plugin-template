import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { runGit } from "./git.ts";

const root = process.cwd();
const forbiddenExtensions = new Set([".js", ".mjs", ".cjs", ".jsx"]);
const files = (await runGit(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]))
  .split("\0")
  .filter(Boolean);
const forbidden = files.filter((path) => existsSync(join(root, path)) && forbiddenExtensions.has(extname(path)) && !path.startsWith("generator/dist/") && !path.startsWith("template/dist/") && !path.startsWith("dist/"));
if (forbidden.length) throw new Error(`Hand-authored JavaScript is not allowed: ${forbidden.join(", ")}`);

for (const path of [
  "generator/src/index.ts",
  "template/cli/index.ts",
  "template/package.json",
  ".github/workflows/quality.yml",
  ".github/workflows/release.yml",
]) {
  if (!existsSync(join(root, path))) throw new Error(`Missing required project path: ${path}`);
}

const packageJson = await readFile(join(root, "package.json"), "utf8");
if (/\b(?:npm|npx|node)\b/.test(packageJson)) throw new Error("Root package scripts must use Bun entrypoints only");

for (const path of [".github/workflows/quality.yml", ".github/workflows/release.yml"]) {
  const workflow = parseYaml(await readFile(join(root, path), "utf8")) as unknown;
  if (!workflow || typeof workflow !== "object" || !("on" in workflow) || !("jobs" in workflow)) throw new Error(`Invalid GitHub workflow: ${path}`);
}

const canonicalMitBody = [
  "MIT License",
  "",
  "",
  "Permission is hereby granted, free of charge, to any person obtaining a copy",
  'of this software and associated documentation files (the "Software"), to deal',
  "in the Software without restriction, including without limitation the rights",
  "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell",
  "copies of the Software, and to permit persons to whom the Software is",
  "furnished to do so, subject to the following conditions:",
  "",
  "The above copyright notice and this permission notice shall be included in all",
  "copies or substantial portions of the Software.",
  "",
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
  "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
  "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
  "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,",
  "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE",
  "SOFTWARE.",
].join("\n");

const forbiddenLicenseMarkers = ["agent foundry", "[year]", "[fullname]"];
const copyrightLinePattern = /^Copyright \(c\) \d{4}(?:-\d{4})? \S.+$/;

for (const licensePath of ["LICENSE", "template/LICENSE"]) {
  const content = (await readFile(join(root, licensePath), "utf8")).replace(/\r\n?/g, "\n");
  const lines = content.trimEnd().split("\n");
  const copyrightLines = lines.filter((line) => line.startsWith("Copyright"));
  if (copyrightLines.length !== 1 || !copyrightLinePattern.test(copyrightLines[0])) {
    throw new Error(`${licensePath}: missing or malformed Copyright line`);
  }
  const lower = content.toLowerCase();
  for (const marker of forbiddenLicenseMarkers) {
    if (lower.includes(marker)) throw new Error(`${licensePath}: forbidden stale/placeholder marker "${marker}"`);
  }
  const bodyWithoutCopyright = lines.filter((line) => !line.startsWith("Copyright")).join("\n");
  if (bodyWithoutCopyright !== canonicalMitBody) {
    throw new Error(`${licensePath}: MIT license text deviates from canonical SPDX MIT template`);
  }
}

for (const pkgPath of ["package.json", "generator/package.json", "template/package.json"]) {
  const pkg = JSON.parse(await readFile(join(root, pkgPath), "utf8")) as { license?: unknown };
  if (pkg.license !== "MIT") throw new Error(`${pkgPath}: license must be "MIT", found ${String(pkg.license)}`);
}

console.log("repository checks passed");
