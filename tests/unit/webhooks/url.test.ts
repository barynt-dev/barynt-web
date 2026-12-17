import { describe, expect, it } from "bun:test";
import {
  checkWebhookUrl,
  type WebhookUrlProblem,
} from "@/features/webhooks/url";

describe("checkWebhookUrl()", () => {
  it.each([
    ["https://hooks.example.com/barynt", "https://hooks.example.com/barynt"],
    ["  https://test.de/webhook  ", "https://test.de/webhook"],
    ["https://localhost:3000/hook", "https://localhost:3000/hook"],
    ["https://[::1]/hook", "https://[::1]/hook"],
    ["https://bücher.de/a?b=1#c", "https://bücher.de/a?b=1#c"],
  ])("accepts %p", (input, url) => {
    expect(checkWebhookUrl(input)).toEqual({ ok: true, url });
  });

  it.each<[string, WebhookUrlProblem]>([
    ["", "empty"],
    ["   ", "empty"],
    [`https://${"a".repeat(2100)}.de`, "tooLong"],
    ["notaurl", "invalid"],
    ["https://exa mple.com", "invalid"],
    ["https://999.1.1.1/", "invalid"],
    ["https://example.com:99999/", "invalid"],
    ["ftp://example.com/", "protocol"],
    ["javascript:alert(1)", "protocol"],
    ["https://test", "host"],
    ["http://hooks.example.com", "protocol"],
    ["https://user:secret@example.com/", "credentials"],
  ])("rejects %p as %p", (input, problem) => {
    expect(checkWebhookUrl(input)).toEqual({ ok: false, problem });
  });
});
