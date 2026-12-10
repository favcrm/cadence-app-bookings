import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const screenDir = resolve(root, "app/screens/bookings");

const sha256 = (buf) => `sha256:${createHash("sha256").update(buf).digest("hex")}`;

const FORBIDDEN_CHAT_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "script",
  "scripts",
  "code",
  "html",
  "innerHTML",
  "css",
  "style",
  "javascript",
  "eval",
  "import",
  "module",
  "url",
  "uri",
  "href",
  "src",
  "link",
  "action",
]);

function checkSafeObjectKeys(node, path = "$") {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((item, idx) => checkSafeObjectKeys(item, `${path}[${idx}]`));
    return;
  }
  for (const [key, val] of Object.entries(node)) {
    if (FORBIDDEN_CHAT_KEYS.has(key)) {
      throw new Error(`Forbidden key ${key} in app-chat.json at ${path}`);
    }
    checkSafeObjectKeys(val, `${path}.${key}`);
  }
}

describe("bookings built screen bundle contract", () => {
  test("screens.json hashes, startup order, app.md, app-chat.json, and offline safety hold", () => {
    expect(existsSync(resolve(screenDir, "screens.json"))).toBe(true);
    const decl = JSON.parse(readFileSync(resolve(screenDir, "screens.json"), "utf8"));

    expect(decl.contract).toBe("app-screens/v2");
    expect(decl.app).toBe("bookings");
    expect(decl.host_contract).toBe("screen-records.v1");
    expect(decl.entry).toBe("client.js");
    expect(decl.startup).toEqual(["runtime.js", "client.js"]);
    expect(decl.operations).toEqual([
      "mcp.connections.list",
      "mcp.connect",
      "mcp.call",
      "mcp.write",
      "screen.route.patch",
    ]);

    let total = 0;
    for (const asset of decl.assets) {
      const body = readFileSync(resolve(screenDir, asset.name));
      expect(body.length).toBe(asset.size);
      expect(sha256(body)).toBe(asset.sha256);
      total += body.length;
    }
    expect(total).toBeLessThanOrEqual(2 * 1024 * 1024);

    const clientJs = readFileSync(resolve(screenDir, "client.js"), "utf8");
    const runtimeJs = readFileSync(resolve(screenDir, "runtime.js"), "utf8");
    const combined = `${runtimeJs}\n${clientJs}`;

    const urls = [...combined.matchAll(/https?:\/\/[^\s"'`)\\]+/g)]
      .map((m) => m[0])
      .filter(
        (u) =>
          !u.startsWith("http://www.w3.org/") &&
          !u.startsWith("https://react.dev/errors") &&
          u !== "https://api.favcrm.io/mcp/oauth",
      );
    expect(urls).toEqual([]);

    for (const forbidden of [
      "localStorage",
      "sessionStorage",
      "document.cookie",
      "XMLHttpRequest",
      "WebSocket",
      "eval(",
    ]) {
      expect(clientJs.includes(forbidden)).toBe(false);
    }

    const messagesSource = readFileSync(resolve(root, "src/i18n/messages.ts"), "utf8");
    expect(messagesSource).not.toMatch(/favcrm/i);

    const appMd = readFileSync(resolve(root, "app/app.md"), "utf8");
    expect(appMd).toContain("contracts: {app-screens: [1], screen-records: [1], screen-startup: [1]}");
    expect(appMd).toContain("Powered by FavCRM");

    const chatRaw = readFileSync(resolve(root, "app/app-chat.json"), "utf8");
    expect(Buffer.byteLength(chatRaw)).toBeLessThanOrEqual(16 * 1024);
    const chat = JSON.parse(chatRaw);
    expect(chat.contract).toBe("app-chat/v1");
    expect(chat.app).toBe("bookings");
    expect(chat.contexts.length).toBeLessThanOrEqual(12);
    checkSafeObjectKeys(chat);
  });
});
