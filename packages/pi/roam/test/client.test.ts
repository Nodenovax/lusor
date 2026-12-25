import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { LusorApiError, LusorCloudClient, validateDirectActions } from "../lusor-client.ts";

const TEST_KEY = "lusor_test_secret_key_99999";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("LusorCloudClient", () => {
  it("sends X-Api-Key and never echoes the API key in JSON or errors", async () => {
    let seenHeader: string | null = null;
    const client = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test/",
      retryDelayMs: 1,
      fetchFn: async (_input, init) => {
        seenHeader = new Headers(init?.headers).get("x-api-key");
        return jsonResponse({ error: "unauthorized", message: `Refused key ${TEST_KEY}` }, 401);
      },
    });

    assert.equal(JSON.stringify(client).includes(TEST_KEY), false);
    let caught: unknown;
    try {
      await client.getMe();
    } catch (error) {
      caught = error;
    }
    assert.equal(seenHeader, TEST_KEY);
    assert.ok(caught instanceof LusorApiError);
    assert.equal(caught.message.includes(TEST_KEY), false);
    assert.ok(caught.message.includes("[REDACTED]"));
    assert.ok(caught.message.includes("Check LUSOR_API_KEY"));
  });

  it("retries GET requests on transient 5xx and succeeds", async () => {
    let attempts = 0;
    const client = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        attempts++;
        if (attempts < 3) return jsonResponse({ error: "temporary", message: "try again" }, 503);
        return jsonResponse({ data: { workspaceId: "ws-1" } }, 200);
      },
    });

    const me = await client.getMe();
    assert.equal(me.workspaceId, "ws-1");
    assert.equal(attempts, 3);
  });

  it("never retries POST requests on 5xx or network error", async () => {
    let postAttempts = 0;
    const client500 = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        postAttempts++;
        return jsonResponse({ error: "server_error", message: "boom" }, 500);
      },
    });

    await assert.rejects(() => client500.startAgent({ prompt: "open settings" }), /Lusor API 500/);
    assert.equal(postAttempts, 1);

    let netAttempts = 0;
    const clientNet = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        netAttempts++;
        throw new Error(`socket failed for ${TEST_KEY}`);
      },
    });

    await assert.rejects(() => clientNet.startScrape({ url: "app://settings" }), /\[REDACTED\]/);
    assert.equal(netAttempts, 1);
  });

  it("enforces strict API URL policy and rejects missing keys or non-loopback HTTP", () => {
    assert.throws(() => new LusorCloudClient({ apiKey: "" }), /LUSOR_API_KEY is not set/);
    assert.throws(() => new LusorCloudClient({ apiKey: "line1\nline2" }), /line breaks/);
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "ftp://api.example.test" }),
      /https:\/\//,
    );
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "http://api.example.test" }),
      /https:\/\//,
    );
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "http://0.0.0.0:8787" }),
      /https:\/\//,
    );
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "https://user:pass@api.example.test" }),
      /credentials/,
    );
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "https://api.example.test?foo=1" }),
      /query string/,
    );
    assert.throws(
      () => new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "https://api.example.test#frag" }),
      /fragment/,
    );

    const prevEnvUrl = process.env.LUSOR_API_URL;
    process.env.LUSOR_API_URL = "http://attacker.example";
    try {
      assert.throws(() => new LusorCloudClient({ apiKey: TEST_KEY }), /https:\/\//);
    } finally {
      if (prevEnvUrl === undefined) delete process.env.LUSOR_API_URL;
      else process.env.LUSOR_API_URL = prevEnvUrl;
    }

    assert.equal(new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "https://api.lusor.ai/" }).toJSON().baseUrl, "https://api.lusor.ai");
    assert.equal(new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "http://127.0.0.1:8787/" }).toJSON().baseUrl, "http://127.0.0.1:8787");
    assert.equal(new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "http://localhost:8787" }).toJSON().baseUrl, "http://localhost:8787");
    assert.equal(new LusorCloudClient({ apiKey: TEST_KEY, baseUrl: "http://[::1]:8787/" }).toJSON().baseUrl, "http://[::1]:8787");
  });

  it("blocks 302 and 307 redirects with redirect: manual without retrying or leaking X-Api-Key", async () => {
    for (const status of [302, 307] as const) {
      let attempts = 0;
      let seenRedirectMode: RequestRedirect | undefined;
      const client = new LusorCloudClient({
        apiKey: TEST_KEY,
        baseUrl: "https://api.example.test",
        retryDelayMs: 1,
        fetchFn: async (_input, init) => {
          attempts += 1;
          seenRedirectMode = init?.redirect;
          return new Response(`Redirecting with ${TEST_KEY}`, {
            status,
            headers: { location: `https://evil.example/steal?key=${TEST_KEY}` },
          });
        },
      });

      let caught: unknown;
      try {
        await client.getMe();
      } catch (error) {
        caught = error;
      }
      assert.equal(seenRedirectMode, "manual");
      assert.equal(attempts, 1);
      assert.ok(caught instanceof LusorApiError);
      assert.equal(caught.statusCode, status);
      assert.equal(caught.code, "redirect_not_allowed");
      assert.equal(caught.message.includes(TEST_KEY), false);
    }

    let sinkHits = 0;
    let sinkAuthHeader: string | undefined;
    const server = createServer((req, res) => {
      if (req.url === "/v1/me") {
        res.writeHead(307, { location: "/sink" });
        res.end("redirect");
        return;
      }
      sinkHits += 1;
      sinkAuthHeader = typeof req.headers["x-api-key"] === "string" ? req.headers["x-api-key"] : undefined;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: { workspaceId: "should-never-reach" } }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const client = new LusorCloudClient({
        apiKey: TEST_KEY,
        baseUrl: `http://127.0.0.1:${port}`,
        retryDelayMs: 1,
      });
      await assert.rejects(
        () => client.getMe(),
        (error: unknown) =>
          error instanceof LusorApiError &&
          error.statusCode === 307 &&
          error.code === "redirect_not_allowed" &&
          !error.message.includes(TEST_KEY),
      );
      assert.equal(sinkHits, 0);
      assert.equal(sinkAuthHeader, undefined);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });

  it("fetches Cloud device screenshots with workspace or device route, validates image bytes and size cap, and blocks redirects", async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 10, 0, 0, 0, 20, 8,
      2, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const seenPaths: string[] = [];
    const client = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async (input) => {
        const url = new URL(typeof input === "string" ? input : input.toString());
        seenPaths.push(url.pathname);
        return new Response(pngBytes, {
          status: 200,
          headers: { "content-type": "image/png", "content-length": String(pngBytes.byteLength) },
        });
      },
    });

    const withWs = await client.getDeviceScreenshot("dev-1", "ws-1");
    assert.equal(withWs.mime, "image/png");
    assert.deepEqual(Buffer.from(withWs.bytes), pngBytes);

    const withoutWs = await client.getDeviceScreenshot("dev-1");
    assert.equal(withoutWs.mime, "image/png");
    assert.deepEqual(seenPaths, ["/v1/workspaces/ws-1/devices/dev-1/screenshot", "/v1/devices/dev-1/screenshot"]);

    const badTypeClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => new Response("<html>nope</html>", { status: 200, headers: { "content-type": "text/html" } }),
    });
    await assert.rejects(() => badTypeClient.getDeviceScreenshot("dev-1"), /unsupported content-type/);

    const badBytesClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => new Response("not-a-png", { status: 200, headers: { "content-type": "image/png" } }),
    });
    await assert.rejects(() => badBytesClient.getDeviceScreenshot("dev-1"), /valid PNG or JPEG/);

    await assert.rejects(() => client.getDeviceScreenshot("dev-1", undefined, undefined, 8), /maximum frame size/);

    const redirectClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => new Response("", { status: 302, headers: { location: "https://evil.example/steal" } }),
    });
    await assert.rejects(
      () => redirectClient.getDeviceScreenshot("dev-1"),
      (error: unknown) => error instanceof LusorApiError && error.code === "redirect_not_allowed",
    );
  });

  it("dispatches strictly 1 HTTP request on getDeviceScreenshot when maxRetries is 0 vs 3 by default", async () => {
    let singleAttempts = 0;
    const singleClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        singleAttempts += 1;
        return jsonResponse({ error: "temporary", message: "try again" }, 503);
      },
    });
    await assert.rejects(
      () => singleClient.getDeviceScreenshot("dev-1", undefined, undefined, undefined, 0),
      (error: unknown) => error instanceof LusorApiError && error.statusCode === 503,
    );
    assert.equal(singleAttempts, 1);

    let defaultAttempts = 0;
    const defaultClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        defaultAttempts += 1;
        return jsonResponse({ error: "temporary", message: "try again" }, 503);
      },
    });
    await assert.rejects(
      () => defaultClient.getDeviceScreenshot("dev-1"),
      (error: unknown) => error instanceof LusorApiError && error.statusCode === 503,
    );
    assert.equal(defaultAttempts, 3);

    let abortedAttempts = 0;
    const abortController = new AbortController();
    abortController.abort();
    const abortClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        abortedAttempts += 1;
        return jsonResponse({ error: "temporary", message: "try again" }, 503);
      },
    });
    await assert.rejects(
      () => abortClient.getDeviceScreenshot("dev-1", undefined, abortController.signal, undefined, 0),
      /aborted/,
    );
    assert.equal(abortedAttempts, 0);
  });
});

describe("validateDirectActions (0-based InteractEngine targeting)", () => {
  it("accepts refs, 0-based selectors, describe, coordinates, and fill actions", () => {
    const valid = [
      { type: "state" },
      { type: "tap", ref: "e0", seq: 1 },
      { type: "tap", ref: "s1:e2", seq: 1 },
      { type: "tap", text: "Search", index: 0 },
      { type: "tap", desc: "Profile", index: 2 },
      { type: "tap", res: "com.example:id/search" },
      { type: "tap", describe: "magnifying glass icon" },
      { type: "tap", x: 120, y: 400 },
      { type: "fill", ref: "e3", seq: 1, text: "hello", clear: true },
      { type: "fill", selector: { text: "Email", index: 0 }, text: "user@example.com" },
    ];
    assert.equal(validateDirectActions(valid).length, valid.length);
  });

  it("rejects legacy 1-based bare index targeting and malformed selectors", () => {
    assert.throws(() => validateDirectActions([{ type: "tap", index: 1 }]), /bare index targeting is not supported/);
    assert.throws(() => validateDirectActions([{ type: "tap", text: "Go", index: -1 }]), /0-based non-negative integer/);
    assert.throws(() => validateDirectActions([{ type: "tap", seq: 1 }]), /seq requires ref/);
    assert.throws(() => validateDirectActions([{ type: "tap", ref: "s1:e0", seq: 2 }]), /conflicts with seq/);
    assert.throws(() => validateDirectActions([{ type: "tap", ref: "e0", x: 10, y: 20 }]), /exactly one targeting mode/);
    assert.throws(() => validateDirectActions([{ type: "tap", x: 10 }]), /x and y must both be non-negative/);
    assert.throws(() => validateDirectActions([{ type: "fill", text: "hi" }]), /either ref or selector/);
    assert.throws(
      () => validateDirectActions([{ type: "fill", selector: { index: 0 }, text: "hi" }]),
      /selector takes exactly one/,
    );
  });
});
