import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { formatCloudControlError, LusorApiError, LusorCloudClient, validateDirectActions } from "../lusor-client.ts";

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

  it("mints watch-only v3 stream tickets, fails closed on missing or non-watchOnly fields, blocks redirects, and formats 409 cleanly", async () => {
    let seenUrl = "";
    let seenMethod = "";
    let seenBody: unknown;
    let seenHeader: string | null = null;
    const client = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async (input, init) => {
        seenUrl = typeof input === "string" ? input : input.toString();
        seenMethod = init?.method ?? "GET";
        seenHeader = new Headers(init?.headers).get("x-api-key");
        seenBody = typeof init?.body === "string" ? JSON.parse(init.body) : null;
        return jsonResponse({
          data: {
            ticket: "watch-ticket-v3-secret",
            wsUrl: "wss://stream.lusor.ai",
            workspaceId: "ws-cloud-1",
            watchOnly: true,
            expiresAt: 1_800_000_000,
            expiresIn: 60,
          },
        });
      },
    });

    const minted = await client.mintCloudWatchStreamTicket("dev/cloud 1", "pi-roam-viewer-1");
    assert.equal(seenMethod, "POST");
    assert.equal(seenUrl, "https://api.example.test/v1/devices/dev%2Fcloud%201/stream/ticket");
    assert.equal(seenHeader, TEST_KEY);
    assert.deepEqual(seenBody, { viewer_id: "pi-roam-viewer-1" });
    assert.deepEqual(minted, {
      ticket: "watch-ticket-v3-secret",
      wsUrl: "wss://stream.lusor.ai",
      workspaceId: "ws-cloud-1",
      watchOnly: true,
      expiresAt: 1_800_000_000,
      expiresIn: 60,
    });

    const nonWatchClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      fetchFn: async () =>
        jsonResponse({
          data: {
            ticket: "v1-personal-ticket-secret",
            wsUrl: "wss://stream.lusor.ai",
            workspaceId: "ws-1",
            watchOnly: false,
          },
        }),
    });
    await assert.rejects(
      () => nonWatchClient.mintCloudWatchStreamTicket("dev-1", "viewer-1"),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes("Watch-only live streaming is not available") &&
        !error.message.includes("v1-personal-ticket-secret"),
    );

    const incompleteClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      fetchFn: async () =>
        jsonResponse({
          data: { ticket: "secret-ticket", wsUrl: "", workspaceId: "ws-1", watchOnly: true },
        }),
    });
    await assert.rejects(
      () => incompleteClient.mintCloudWatchStreamTicket("dev-1", "viewer-1"),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes("incomplete payload") &&
        !error.message.includes("secret-ticket"),
    );

    let pausedAttempts = 0;
    const pausedClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        pausedAttempts += 1;
        return jsonResponse(
          {
            error: "device_paused",
            message: `This timed Cloud Android phone is paused (${TEST_KEY}).`,
          },
          409,
        );
      },
    });
    let pausedErr: unknown;
    try {
      await pausedClient.mintCloudWatchStreamTicket("dev-paused", "viewer-1");
    } catch (error) {
      pausedErr = error;
    }
    assert.equal(pausedAttempts, 1);
    assert.ok(pausedErr instanceof LusorApiError);
    assert.equal(pausedErr.statusCode, 409);
    assert.equal(pausedErr.code, "device_paused");
    assert.equal(pausedErr.message.includes(TEST_KEY), false);
    const formattedPaused = formatCloudControlError(pausedErr, [TEST_KEY]);
    assert.ok(formattedPaused.toLowerCase().includes("paused"));
    assert.equal(formattedPaused.includes(TEST_KEY), false);

    let redirectAttempts = 0;
    const redirectClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      fetchFn: async () => {
        redirectAttempts += 1;
        return new Response("", { status: 307, headers: { location: "https://evil.example/steal" } });
      },
    });
    await assert.rejects(
      () => redirectClient.mintCloudWatchStreamTicket("dev-1", "viewer-1"),
      (error: unknown) => error instanceof LusorApiError && error.code === "redirect_not_allowed",
    );
    assert.equal(redirectAttempts, 1);
  });

  it("sends metered Cloud tap, Back, and Home as single-attempt POSTs and formats 402 credits_exhausted cleanly", async () => {
    const requests: { method: string; url: string; body: unknown; key: string | null }[] = [];
    const client = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async (input, init) => {
        requests.push({
          method: init?.method ?? "GET",
          url: typeof input === "string" ? input : input.toString(),
          body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
          key: new Headers(init?.headers).get("x-api-key"),
        });
        return jsonResponse({ ok: true });
      },
    });

    await client.tapCloudDevice("ws/1", "dev 1", 539.6, 1200.4);
    await client.pressCloudDeviceKey("ws/1", "dev 1", "back");
    await client.pressCloudDeviceKey("ws/1", "dev 1", "home");

    assert.deepEqual(requests, [
      {
        method: "POST",
        url: "https://api.example.test/v1/workspaces/ws%2F1/devices/dev%201/tap",
        body: { x: 540, y: 1200 },
        key: TEST_KEY,
      },
      {
        method: "POST",
        url: "https://api.example.test/v1/workspaces/ws%2F1/devices/dev%201/back",
        body: {},
        key: TEST_KEY,
      },
      {
        method: "POST",
        url: "https://api.example.test/v1/workspaces/ws%2F1/devices/dev%201/home",
        body: {},
        key: TEST_KEY,
      },
    ]);

    await assert.rejects(() => client.tapCloudDevice("ws-1", "dev-1", -1, 10), /non-negative/);
    await assert.rejects(() => client.tapCloudDevice("ws-1", "dev-1", Number.NaN, 10), /non-negative/);
    await assert.rejects(() => client.tapCloudDevice("", "dev-1", 10, 10), /required/);

    let exhaustedAttempts = 0;
    const exhaustedClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        exhaustedAttempts += 1;
        return jsonResponse(
          {
            error: "credits_exhausted",
            message: `Workspace is out of phone minutes (${TEST_KEY}).`,
          },
          402,
        );
      },
    });
    let exhaustedErr: unknown;
    try {
      await exhaustedClient.tapCloudDevice("ws-1", "dev-1", 100, 200);
    } catch (error) {
      exhaustedErr = error;
    }
    assert.equal(exhaustedAttempts, 1);
    assert.ok(exhaustedErr instanceof LusorApiError);
    assert.equal(exhaustedErr.statusCode, 402);
    assert.equal(exhaustedErr.code, "credits_exhausted");
    assert.equal(exhaustedErr.message.includes(TEST_KEY), false);
    const formattedCredits = formatCloudControlError(exhaustedErr, [TEST_KEY]);
    assert.ok(formattedCredits.includes("Out of Lusor Cloud phone credits"));
    assert.equal(formattedCredits.includes(TEST_KEY), false);

    let post500Attempts = 0;
    const failingKeyClient = new LusorCloudClient({
      apiKey: TEST_KEY,
      baseUrl: "https://api.example.test",
      retryDelayMs: 1,
      fetchFn: async () => {
        post500Attempts += 1;
        return jsonResponse({ error: "server_error", message: "boom" }, 500);
      },
    });
    await assert.rejects(() => failingKeyClient.pressCloudDeviceKey("ws-1", "dev-1", "back"), /500/);
    assert.equal(post500Attempts, 1);

    const deletingErr = new LusorApiError(
      409,
      { error: "device_deleting", message: `Deleting with Bearer secret_tok and ${TEST_KEY}` },
      TEST_KEY,
    );
    const formattedDeleting = formatCloudControlError(deletingErr, [TEST_KEY]);
    assert.ok(formattedDeleting.includes("being deleted"));
    assert.equal(formattedDeleting.includes(TEST_KEY), false);
  });

  it("throws a redacted LusorApiError without retrying when HTTP 200 tap, Back, or Home returns ok: false or an error", async () => {
    const scenarios: {
      readonly label: string;
      readonly body: unknown;
      readonly invoke: (client: LusorCloudClient) => Promise<void>;
      readonly expectedCode: string;
      readonly expectedMatch: RegExp;
    }[] = [
      {
        label: "tap ok:false with secret in message",
        body: {
          ok: false,
          exit_code: 1,
          status: "failed",
          message: `Input rejected for Bearer raw_tok_abc and lus_leak_123 and ${TEST_KEY}`,
        },
        invoke: (c) => c.tapCloudDevice("ws-1", "dev-1", 100, 200),
        expectedCode: "device_action_failed",
        expectedMatch: /Input rejected/,
      },
      {
        label: "back ok:false with status only",
        body: { ok: false, exit_code: 1, status: "dispatch_failed" },
        invoke: (c) => c.pressCloudDeviceKey("ws-1", "dev-1", "back"),
        expectedCode: "device_action_failed",
        expectedMatch: /Back failed \(dispatch_failed\)/,
      },
      {
        label: "home ok:false with exit_code only",
        body: { ok: false, exit_code: 2 },
        invoke: (c) => c.pressCloudDeviceKey("ws-1", "dev-1", "home"),
        expectedCode: "device_action_failed",
        expectedMatch: /Home failed \(exit code 2\)/,
      },
      {
        label: "tap explicit error field on HTTP 200",
        body: { ok: true, error: "device_timeout", message: `Timed out with ${TEST_KEY}` },
        invoke: (c) => c.tapCloudDevice("ws-1", "dev-1", 10, 20),
        expectedCode: "device_timeout",
        expectedMatch: /Timed out/,
      },
      {
        label: "home missing ok field on HTTP 200",
        body: {},
        invoke: (c) => c.pressCloudDeviceKey("ws-1", "dev-1", "home"),
        expectedCode: "device_action_failed",
        expectedMatch: /Home failed/,
      },
    ];

    for (const scenario of scenarios) {
      let attempts = 0;
      const client = new LusorCloudClient({
        apiKey: TEST_KEY,
        baseUrl: "https://api.example.test",
        retryDelayMs: 1,
        fetchFn: async () => {
          attempts += 1;
          return jsonResponse(scenario.body, 200);
        },
      });
      let caught: unknown;
      try {
        await scenario.invoke(client);
      } catch (error) {
        caught = error;
      }
      assert.equal(attempts, 1, `${scenario.label}: must not retry POST`);
      assert.ok(caught instanceof LusorApiError, `${scenario.label}: must throw LusorApiError`);
      assert.equal(caught.statusCode, 200, `${scenario.label}: statusCode`);
      assert.equal(caught.code, scenario.expectedCode, `${scenario.label}: code`);
      assert.match(caught.message, scenario.expectedMatch, `${scenario.label}: message`);
      assert.equal(caught.message.includes(TEST_KEY), false, `${scenario.label}: must redact api key`);
      assert.equal(caught.message.includes("raw_tok_abc"), false, `${scenario.label}: must redact bearer token`);
      assert.equal(caught.message.includes("lus_leak_123"), false, `${scenario.label}: must redact lus_ token`);
      const formatted = formatCloudControlError(caught, [TEST_KEY]);
      assert.equal(formatted.includes(TEST_KEY), false);
      assert.equal(formatted.includes("raw_tok_abc"), false);
      assert.equal(formatted.includes("lus_leak_123"), false);
    }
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
