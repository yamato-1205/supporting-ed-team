/**
 * Smart App Control は署名のない astro.win32-x64-msvc.node を拒否する。
 * ネイティブが読めないとき、コンパイラは @astrojs/compiler-binding-wasm32-wasi に落ちる。
 * そのパッケージは cpu: wasm32 のため、通常の npm install では入らない。
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") {
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const dest = path.join(
  root,
  "node_modules",
  "@astrojs",
  "compiler-binding-wasm32-wasi",
);
const marker = path.join(dest, "astro.wasi.cjs");
const npmCli = path.join(
  path.dirname(process.execPath),
  "node_modules",
  "npm",
  "bin",
  "npm-cli.js",
);

function runNpm(args, cwd) {
  execFileSync(process.execPath, [npmCli, ...args], { cwd, stdio: "inherit" });
}

const bindingPkg = require("@astrojs/compiler-binding/package.json");
const version = bindingPkg.version;

if (!fs.existsSync(marker)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "astro-wasi-"));
  try {
    runNpm(
      ["pack", `@astrojs/compiler-binding-wasm32-wasi@${version}`, "--silent"],
      tmp,
    );
    const tgz = fs.readdirSync(tmp).find((name) => name.endsWith(".tgz"));
    if (!tgz) throw new Error("wasm パッケージの tarball がありません");
    execFileSync("tar", ["-xf", tgz, "-C", tmp], { cwd: tmp, stdio: "inherit" });
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(path.join(tmp, "package"), dest);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`astro wasm compiler ${version} を入れました`);
}

try {
  require.resolve("@napi-rs/wasm-runtime");
} catch {
  runNpm(["install", "--no-save", "@napi-rs/wasm-runtime@^1.1.6"], root);
}
