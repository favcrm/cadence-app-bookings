import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { packageBookingsApp } from "../../scripts/package_app.mjs";
import {
  buildDevSyncCommands,
  classifyDevSyncError,
  parseCliArgs,
} from "../../scripts/dev_sandbox.mjs";

const root = path.resolve(import.meta.dirname, "../..");

describe("Bookings dev:sandbox CLI helpers and deterministic packager", () => {
  test("parseCliArgs validates org and install-id cleanly and supports CADENCE_APP_* env defaults", () => {
    expect(parseCliArgs([], {})).toEqual({
      org: "demo-company",
      installId: "install_bookings",
      once: false,
      dryRun: false,
    });
    expect(
      parseCliArgs([], {
        CADENCE_APP_SANDBOX_ORG: "demo-company",
        CADENCE_APP_INSTALL_ID: "install_from_env",
        CADENCE_APP_ONCE: "1",
        CADENCE_APP_DRY_RUN: "1",
      }),
    ).toEqual({
      org: "demo-company",
      installId: "install_from_env",
      once: true,
      dryRun: true,
    });
    expect(
      parseCliArgs(
        ["--org", "sandbox-1", "--install-id=install_custom", "--once", "--dry-run"],
        { CADENCE_APP_SANDBOX_ORG: "ignored-env" },
      ),
    ).toEqual({
      org: "sandbox-1",
      installId: "install_custom",
      once: true,
      dryRun: true,
    });
    expect(() => parseCliArgs(["--org", "INVALID_ORG"], {})).toThrow();
    expect(() => parseCliArgs(["--install-id", "not-an-install-id"], {})).toThrow();
  });

  test("buildDevSyncCommands emits exact artifact put and private_app_dev_sync payloads", () => {
    const digest = `sha256:${"a".repeat(64)}`;
    const zipSha = `sha256:${"b".repeat(64)}`;
    const cmds = buildDevSyncCommands({
      org: "demo-company",
      installId: "install_bookings",
      zipPath: "/tmp/bookings.zip",
      artifactId: `art-${"c".repeat(32)}`,
      zipSha256: zipSha,
      expectedDigest: digest,
      bundleDigest: digest,
    });

    expect(cmds.uploadArgs).toContain("private-app-zip");
    expect(cmds.syncArgs).toEqual([
      "--org",
      "demo-company",
      "platform",
      "call",
      "private_app_dev_sync",
      "--input",
      "-",
    ]);
    expect(cmds.syncPayload).toEqual({
      install_id: "install_bookings",
      artifact_id: `art-${"c".repeat(32)}`,
      zip_sha256: zipSha,
      expected_digest: digest,
    });
  });

  test("classifyDevSyncError surfaces review_required, sandbox_dev_disabled, and installation_stale", () => {
    const base = {
      org: "demo-company",
      installId: "install_bookings",
      artifactId: `art-${"d".repeat(32)}`,
      zipSha256: `sha256:${"e".repeat(64)}`,
      bundleDigest: `sha256:${"f".repeat(64)}`,
    };

    const review = classifyDevSyncError(
      JSON.stringify({ error: { code: "review_required", message: "manifest changed" } }),
      base,
    );
    expect(review.code).toBe("review_required");
    expect(review.fatal).toBe(false);
    expect(review.hint).toContain("private_app_review_request");

    const disabled = classifyDevSyncError(
      JSON.stringify({ error: { code: "sandbox_dev_disabled", message: "disabled" } }),
      base,
    );
    expect(disabled.code).toBe("sandbox_dev_disabled");
    expect(disabled.fatal).toBe(true);

    const stale = classifyDevSyncError(
      JSON.stringify({ error: { code: "installation_stale", message: "stale" } }),
      base,
    );
    expect(stale.code).toBe("installation_stale");
    expect(stale.fatal).toBe(false);
  });

  test("packageBookingsApp produces bit-identical stored ZIPs across runs", () => {
    const first = packageBookingsApp(root, { skipVerify: true });
    const second = packageBookingsApp(root, { skipVerify: true });

    expect(first.bundleDigest).toBe(second.bundleDigest);
    expect(first.zipSha256).toBe(second.zipSha256);
    expect(existsSync(first.zipPath)).toBe(true);
    expect(existsSync(first.latestPath)).toBe(true);
    expect(readFileSync(first.zipPath).equals(readFileSync(first.latestPath))).toBe(true);
  });
});
