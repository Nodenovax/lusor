import { describe, expect, test } from "bun:test";
import {
  classifyModelUpstreamFailure,
  recoverableModelError,
} from "../src/extensions/mobile-use/recovery.js";

describe("classifyModelUpstreamFailure", () => {
  test("classifies nested JSON 402 with higher rate limits prose as model_upstream_billing", () => {
    const nestedError = JSON.stringify({
      error: {
        message: `${JSON.stringify(
          {
            error: {
              code: 402,
              message:
                "Your prepayment credits are depleted. To continue using the API, please add more credits or upgrade to pay-as-you-go for higher rate limits.",
              status: "RESOURCE_EXHAUSTED",
            },
          },
          null,
          2,
        )}\n`,
        code: 402,
        status: "Payment Required",
      },
    });

    expect(classifyModelUpstreamFailure(nestedError)).toBe("model_upstream_billing");
    expect(recoverableModelError(nestedError)).toBe(false);
  });

  test("classifies nested-only escaped JSON 402 and truncated JSON 402 as model_upstream_billing", () => {
    const innerOnly = JSON.stringify({
      error: {
        message: JSON.stringify({
          error: {
            code: 402,
            message: "Upgrade your plan for higher rate limits.",
          },
        }),
      },
    });
    const truncated =
      '{"error":{"message":"{\\n  \\"error\\": {\\n    \\"code\\": 402, \\"message\\": \\"higher rate limits... [truncated]';

    expect(classifyModelUpstreamFailure(innerOnly)).toBe("model_upstream_billing");
    expect(classifyModelUpstreamFailure(truncated)).toBe("model_upstream_billing");
    expect(recoverableModelError(innerOnly)).toBe(false);
  });

  test("classifies flat JSON 402 and billing messages as model_upstream_billing", () => {
    const flat402 = JSON.stringify({
      error: {
        code: 402,
        message: "Account billing required",
      },
    });

    expect(classifyModelUpstreamFailure(flat402)).toBe("model_upstream_billing");
    expect(classifyModelUpstreamFailure("402 Payment Required")).toBe("model_upstream_billing");
    expect(classifyModelUpstreamFailure("HTTP 402: account out of funds")).toBe(
      "model_upstream_billing",
    );
    expect(classifyModelUpstreamFailure("status: 402")).toBe("model_upstream_billing");
    expect(
      classifyModelUpstreamFailure(
        "Your prepayment credits are depleted. Upgrade for higher rate limits.",
      ),
    ).toBe("model_upstream_billing");
    expect(classifyModelUpstreamFailure("Payment Required")).toBe("model_upstream_billing");
    expect(classifyModelUpstreamFailure("error: credit_limit exceeded")).toBe(
      "model_upstream_billing",
    );
    expect(classifyModelUpstreamFailure("Insufficient balance for request")).toBe(
      "model_upstream_billing",
    );
    expect(recoverableModelError(flat402)).toBe(false);
    expect(recoverableModelError("402 Payment Required")).toBe(false);
  });

  test("keeps 429 and rate-limit errors as model_upstream_rate_limit", () => {
    const json429 = JSON.stringify({
      error: {
        code: 429,
        message: "Too many requests",
        status: "RESOURCE_EXHAUSTED",
      },
    });

    expect(classifyModelUpstreamFailure("429 Too Many Requests")).toBe("model_upstream_rate_limit");
    expect(classifyModelUpstreamFailure("HTTP 429 rate_limit_exceeded")).toBe(
      "model_upstream_rate_limit",
    );
    expect(classifyModelUpstreamFailure(json429)).toBe("model_upstream_rate_limit");
    expect(classifyModelUpstreamFailure("Request hit rate limit, slow down")).toBe(
      "model_upstream_rate_limit",
    );
    expect(recoverableModelError("429 Too Many Requests")).toBe(false);
    expect(recoverableModelError(json429)).toBe(false);
  });

  test("keeps 401 and 403 errors as model_upstream_auth", () => {
    const json401 = JSON.stringify({ error: { code: 401, message: "Invalid credentials" } });
    const json403 = JSON.stringify({ error: { code: 403, message: "Permission denied" } });

    expect(classifyModelUpstreamFailure("401 Unauthorized")).toBe("model_upstream_auth");
    expect(classifyModelUpstreamFailure("HTTP 403 Forbidden")).toBe("model_upstream_auth");
    expect(classifyModelUpstreamFailure(json401)).toBe("model_upstream_auth");
    expect(classifyModelUpstreamFailure(json403)).toBe("model_upstream_auth");
    expect(recoverableModelError("401 Unauthorized")).toBe(false);
    expect(recoverableModelError("403 Forbidden")).toBe(false);
  });

  test("keeps generic 500 errors as model_upstream and recoverable when retryable", () => {
    const json500 = JSON.stringify({
      error: {
        code: 500,
        message: "Internal server error",
      },
    });

    expect(classifyModelUpstreamFailure("500 Internal Server Error")).toBe("model_upstream");
    expect(classifyModelUpstreamFailure(json500)).toBe("model_upstream");
    expect(classifyModelUpstreamFailure("Unexpected upstream socket hang up")).toBe(
      "model_upstream",
    );
    expect(recoverableModelError("500 Internal Server Error")).toBe(true);
    expect(recoverableModelError(json500)).toBe(true);
    expect(recoverableModelError("HTTP 500: maximum context length exceeded")).toBe(false);
    expect(recoverableModelError(undefined)).toBe(false);
  });
});
