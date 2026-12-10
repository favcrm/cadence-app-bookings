#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { watch } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { packageBookingsApp } from "./package_app.mjs";

const GENERATED_SEGMENT = `${path.sep}app${path.sep}screens${path.sep}bookings`;

export function parseCliArgs(argv, env = process.env) {
  const args = {
    org: env.CADENCE_APP_SANDBOX_ORG || "demo-company",
    installId: env.CADENCE_APP_INSTALL_ID || "install_bookings",
    once: env.CADENCE_APP_ONCE === "1",
    dryRun: env.CADENCE_APP_DRY_RUN === "1",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") continue;
    if (token === "--once") {
      args.once = true;
    } else if (token === "--dry-run") {
      args.dryRun = true;
    } else if (token === "--org") {
      args.org = argv[++i] ?? "";
    } else if (token?.startsWith("--org=")) {
      args.org = token.slice("--org=".length);
    } else if (token === "--install-id") {
      args.installId = argv[++i] ?? "";
    } else if (token?.startsWith("--install-id=")) {
      args.installId = token.slice("--install-id=".length);
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(args.org)) {
    throw new Error(`Invalid --org slug: "${args.org}"`);
  }
  if (!/^install_[A-Za-z0-9_-]{1,120}$/.test(args.installId)) {
    throw new Error(`Invalid --install-id: "${args.installId}"`);
  }
  return args;
}

/**
 * Build exact Cadence CLI commands/payloads for Shopify-style detached dev sync:
 * 1. `cadence --org <org> artifact put --kind private-app-zip ...`
 * 2. `cadence --org <org> platform call private_app_dev_sync --input -`
 */
export function buildDevSyncCommands({
  org,
  installId,
  zipPath,
  artifactId,
  zipSha256,
  expectedDigest,
  bundleDigest,
}) {
  return {
    uploadArgs: [
      "--org",
      org,
      "artifact",
      "put",
      "--kind",
      "private-app-zip",
      "--title",
      `bookings dev-sync (${bundleDigest.slice(7, 19)})`,
      "--file",
      zipPath,
    ],
    syncArgs: ["--org", org, "platform", "call", "private_app_dev_sync", "--input", "-"],
    syncPayload: {
      install_id: installId,
      artifact_id: artifactId,
      zip_sha256: zipSha256,
      ...(expectedDigest ? { expected_digest: expectedDigest } : {}),
    },
    reviewFallbackArgs: ["--org", org, "platform", "call", "private_app_review_request", "--input", "-"],
    reviewFallbackPayload: {
      artifact_id: artifactId,
      zip_sha256: zipSha256,
      install_id: installId,
      request_id: `bookings-review-${bundleDigest.slice(7, 19)}`,
      ...(expectedDigest ? { expected_digest: expectedDigest } : {}),
    },
  };
}

export function classifyDevSyncError(rawOutput, { org, installId, artifactId, zipSha256, bundleDigest }) {
  let code = "";
  let message = rawOutput.trim();
  try {
    const parsed = JSON.parse(rawOutput);
    code = String(parsed?.error?.code ?? parsed?.code ?? "");
    message = String(parsed?.error?.message ?? parsed?.message ?? message);
  } catch {
    const match = /"code"\s*:\s*"([^"]+)"/.exec(rawOutput);
    if (match) code = match[1];
  }

  if (code === "review_required") {
    const fallback = buildDevSyncCommands({
      org,
      installId,
      zipPath: "dist/bookings-latest.zip",
      artifactId: artifactId || "<artifact_id>",
      zipSha256: zipSha256 || "<zip_sha256>",
      bundleDigest: bundleDigest || "sha256:000000000000",
    });
    return {
      code,
      fatal: false,
      hint: `Manifest, permission, workflow, or storage changed — request explicit owner approval:\ncat <<'EOF' | cadence ${fallback.reviewFallbackArgs.join(" ")}\n${JSON.stringify(fallback.reviewFallbackPayload, null, 2)}\nEOF`,
      message,
    };
  }
  if (code === "sandbox_dev_disabled") {
    return {
      code,
      fatal: true,
      hint: `Workspace "${org}" does not have sandbox app dev enabled (demo-company or SANDBOX_APP_DEV_ENABLED="1" required).`,
      message,
    };
  }
  if (code === "installation_stale") {
    return {
      code,
      fatal: false,
      hint: `Installed app on "${org}" changed remotely or has not been installed yet. Clear local digest pin and retry, or install dist/bookings-latest.zip via Apps -> Upload private app first.`,
      message,
    };
  }
  return {
    code: code || "unknown_error",
    fatal: false,
    hint: message || "Check `cadence org list` authentication and retry.",
    message,
  };
}

function runCycle(root, state) {
  console.log(`\n[dev:sandbox] Building Bookings screen bundle...`);
  const built = spawnSync(process.execPath, [path.join(root, "scripts", "build_screen.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
  if (built.status !== 0) {
    throw new Error("Screen build failed.");
  }

  const pkg = packageBookingsApp(root);
  if (state.lastBundleDigest === pkg.bundleDigest && !state.dryRun) {
    console.log(`[dev:sandbox] Bundle unchanged (${pkg.bundleDigest.slice(0, 19)}). Skipping upload.`);
    return;
  }

  const cadenceBin = process.env.CADENCE_BIN || "cadence";
  const previewCmds = buildDevSyncCommands({
    org: state.org,
    installId: state.installId,
    zipPath: pkg.zipPath,
    artifactId: "<artifact_id>",
    zipSha256: pkg.zipSha256,
    expectedDigest: state.remoteDigest,
    bundleDigest: pkg.bundleDigest,
  });

  if (state.dryRun) {
    console.log(
      JSON.stringify(
        {
          dry_run: true,
          org: state.org,
          install_id: state.installId,
          package: pkg,
          commands: previewCmds,
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log(`[dev:sandbox] Uploading ${path.basename(pkg.zipPath)} (${pkg.bytes} B) to ${state.org}...`);
  const upload = spawnSync(cadenceBin, previewCmds.uploadArgs, { cwd: root, encoding: "utf8" });
  if (upload.status !== 0) {
    throw new Error(`artifact put failed: ${(upload.stderr || upload.stdout).trim()}`);
  }
  let uploaded;
  try {
    const start = upload.stdout.indexOf("{");
    uploaded = JSON.parse(start >= 0 ? upload.stdout.slice(start) : upload.stdout);
  } catch {
    throw new Error(`Could not parse artifact put JSON output:\n${upload.stdout}`);
  }
  const artifactId = uploaded?.file?.id;
  const zipSha256 = uploaded?.file?.digest ? `sha256:${uploaded.file.digest}` : pkg.zipSha256;
  if (!artifactId) {
    throw new Error(`artifact put did not return file.id:\n${upload.stdout}`);
  }

  const cmds = buildDevSyncCommands({
    org: state.org,
    installId: state.installId,
    zipPath: pkg.zipPath,
    artifactId,
    zipSha256,
    expectedDigest: state.remoteDigest,
    bundleDigest: pkg.bundleDigest,
  });

  const synced = spawnSync(cadenceBin, cmds.syncArgs, {
    cwd: root,
    input: JSON.stringify(cmds.syncPayload),
    encoding: "utf8",
  });
  if (synced.status !== 0) {
    const classified = classifyDevSyncError(synced.stderr || synced.stdout, {
      org: state.org,
      installId: state.installId,
      artifactId,
      zipSha256,
      bundleDigest: pkg.bundleDigest,
    });
    console.error(`[dev:sandbox] Sync refused (${classified.code}):\n${classified.hint}`);
    if (classified.fatal) process.exit(1);
    if (classified.code === "installation_stale") state.remoteDigest = undefined;
    return;
  }

  state.lastBundleDigest = pkg.bundleDigest;
  try {
    const start = synced.stdout.indexOf("{");
    const parsed = JSON.parse(start >= 0 ? synced.stdout.slice(start) : synced.stdout);
    const data = parsed?.data ?? parsed;
    if (typeof data?.digest === "string") state.remoteDigest = data.digest;
    console.log(
      `[dev:sandbox] Synced -> ${data?.app_url ?? `https://${state.org}.cadencecloud.app/apps/bookings`} (${data?.unchanged ? "unchanged" : "updated"}, bindings preserved: ${Boolean(data?.preserved_bindings)})`,
    );
  } catch {
    console.log(`[dev:sandbox] Synced to ${state.org}:\n${synced.stdout.trim()}`);
  }
}

const isCliEntry =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntry) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = parseCliArgs(process.argv.slice(2));
  const state = {
    org: args.org,
    installId: args.installId,
    dryRun: args.dryRun,
    lastBundleDigest: undefined,
    remoteDigest: undefined,
  };

  runCycle(root, state);

  if (!args.once && !args.dryRun) {
    console.log(`\n[dev:sandbox] Watching src/ and app/ for live sync to ${state.org}... (Ctrl+C to stop)`);
    let timer = null;
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          runCycle(root, state);
        } catch (err) {
          console.error(`[dev:sandbox] ${(err instanceof Error ? err.message : String(err))}`);
        }
      }, 400);
    };

    const watchers = [
      watch(path.join(root, "src"), { recursive: true }, () => scheduleSync()),
      watch(path.join(root, "app"), { recursive: true }, (_event, filename) => {
        if (!filename) return;
        const full = path.join(root, "app", filename.toString());
        if (full.includes(GENERATED_SEGMENT)) return;
        scheduleSync();
      }),
    ];

    const shutdown = () => {
      for (const w of watchers) w.close();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}
