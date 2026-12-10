#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  constants,
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32 } from "node:zlib";

const MAX_FILES = 128;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;

function fail(message) {
  throw new Error(`package: ${message}`);
}

function u64be(size) {
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(BigInt(size));
  return out;
}

function collectAppFiles(appRoot) {
  const found = [];
  function walk(dir, prefix = "") {
    if (lstatSync(dir).isSymbolicLink()) fail(`symlink refused: ${prefix || "app"}`);
    for (const name of readdirSync(dir).sort()) {
      if (!prefix && name === ".git") continue;
      if (name.startsWith(".")) fail(`hidden file refused: ${prefix ? `${prefix}/${name}` : name}`);
      const rel = prefix ? `${prefix}/${name}` : name;
      const abs = path.join(dir, name);
      const info = lstatSync(abs);
      if (info.isSymbolicLink()) fail(`symlink refused: ${rel}`);
      if (info.isDirectory()) {
        walk(abs, rel);
      } else if (info.isFile()) {
        found.push(rel);
      } else {
        fail(`not a regular file: ${rel}`);
      }
    }
  }
  walk(appRoot);
  found.sort();
  if (found.length < 1 || found.length > MAX_FILES) {
    fail(`file count ${found.length} must be between 1 and ${MAX_FILES}`);
  }
  return found;
}

/**
 * Verify built screen bundle and write a deterministic stored ZIP archive +
 * canonical Cadence bundle digest for private upload or sandbox dev-sync.
 */
export function packageBookingsApp(root, { skipVerify = false } = {}) {
  const appRoot = path.join(root, "app");
  if (!existsSync(appRoot)) fail(`missing app directory: ${appRoot}`);

  if (!skipVerify) {
    const verifyScript = path.join(root, "scripts", "verify_screen.mjs");
    const checked = spawnSync(process.execPath, [verifyScript], {
      cwd: root,
      encoding: "utf8",
    });
    if (checked.error) fail(`could not run verify_screen.mjs: ${checked.error.message}`);
    if (checked.status !== 0) {
      fail(`verify_screen.mjs failed: ${(checked.stderr || checked.stdout).trim()}`);
    }
  }

  const names = collectAppFiles(appRoot);
  const digestHash = createHash("sha256");
  const members = [];
  let totalBytes = 0;

  for (const name of names) {
    const fd = openSync(
      path.join(appRoot, ...name.split("/")),
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    let data;
    try {
      const info = fstatSync(fd);
      if (!info.isFile()) fail(`not a regular file: ${name}`);
      data = readFileSync(fd);
    } finally {
      closeSync(fd);
    }
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      fail(`not UTF-8: ${name}`);
    }
    totalBytes += data.length;
    if (totalBytes > MAX_BYTES) fail("app exceeds 2 MiB unpacked bundle limit");

    const encodedName = Buffer.from(name, "utf8");
    digestHash.update(u64be(encodedName.length)).update(encodedName).update(u64be(data.length)).update(data);
    members.push({ name: encodedName, data, crc: crc32(data) >>> 0 });
  }

  const bundleDigest = `sha256:${digestHash.digest("hex")}`;

  // Stored ZIP entries with fixed DOS timestamp + stable order guarantee bit-exact archives.
  const chunks = [];
  const directory = [];
  let offset = 0;
  for (const member of members) {
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(0x21, 12);
    header.writeUInt32LE(member.crc, 14);
    header.writeUInt32LE(member.data.length, 18);
    header.writeUInt32LE(member.data.length, 22);
    header.writeUInt16LE(member.name.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(member.crc, 16);
    central.writeUInt32LE(member.data.length, 20);
    central.writeUInt32LE(member.data.length, 24);
    central.writeUInt16LE(member.name.length, 28);
    central.writeUInt32LE(offset, 42);

    chunks.push(header, member.name, member.data);
    directory.push(central, member.name);
    offset += header.length + member.name.length + member.data.length;
  }

  const centralDir = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);

  const archive = Buffer.concat([...chunks, centralDir, end]);
  if (archive.length > MAX_ARCHIVE_BYTES) fail("ZIP exceeds 8 MiB upload limit");
  const zipSha256 = `sha256:${createHash("sha256").update(archive).digest("hex")}`;

  const distDir = path.join(root, "dist");
  mkdirSync(distDir, { recursive: true });
  const distInfo = lstatSync(distDir);
  if (!distInfo.isDirectory() || distInfo.isSymbolicLink()) fail("dist must be a directory");

  const zipPath = path.join(distDir, `bookings-${bundleDigest.slice(7, 19)}.zip`);
  const latestPath = path.join(distDir, "bookings-latest.zip");
  writeFileSync(zipPath, archive);
  writeFileSync(latestPath, archive);

  return {
    zipPath,
    latestPath,
    zipSha256,
    bundleDigest,
    bytes: archive.length,
    unpackedBytes: totalBytes,
    fileCount: members.length,
  };
}

const isCliEntry =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntry) {
  const jsonFlag = process.argv.includes("--json");
  const skipVerify = process.argv.includes("--skip-verify");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const result = packageBookingsApp(root, { skipVerify });
  if (jsonFlag) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `Bookings package: ${result.zipPath}\nLatest symlink/copy: ${result.latestPath}\nBundle digest: ${result.bundleDigest}\nZIP SHA-256: ${result.zipSha256} (${result.bytes} bytes, ${result.fileCount} files)`,
    );
  }
}
