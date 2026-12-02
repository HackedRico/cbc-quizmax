import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const SOURCE_ROOTS = ["web/src", "scripts", "tests"];
const IMPORT = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;
const FEATURE_INTERNAL = /features\/([^/]+)\/(?!index\.ts$)[^/]+/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function featureOf(file: string): string | null {
  const parts = file.split(sep);
  const at = parts.indexOf("features");
  return at >= 0 ? (parts[at + 1] ?? null) : null;
}

const violations = SOURCE_ROOTS.flatMap(sourceFiles).flatMap((file) =>
  [...readFileSync(file, "utf8").matchAll(IMPORT)].flatMap(([, target]) => {
    if (!target) return [];
    const resolved = target.startsWith(".") ? relative(".", resolve(dirname(file), target)).split(sep).join("/") : target;
    const match = resolved.match(FEATURE_INTERNAL);
    if (!match || match[1] === featureOf(file)) return [];
    return [`${relative(".", file)}: import from features/${match[1]}/index.ts, not ${target}`];
  }),
);

if (violations.length > 0) {
  console.error(violations.join("\n"));
  process.exit(1);
}
console.log("boundaries ok");
