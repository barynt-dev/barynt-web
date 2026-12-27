import { beforeEach, describe, expect, it, mock } from "bun:test";

const mockMailConfig = mock();
mock.module("@/lib/mail/config", () => ({
  mailConfig: mockMailConfig,
  isMailConfigured: () => mockMailConfig() !== null,
}));

const mockSendMail = mock();
const mockGetTransport = mock();
mock.module("@/lib/mail/transport", () => ({
  getTransport: mockGetTransport,
}));

import {
  MAIL_REACHABLE_TTL_MS,
  mailReachable,
  resetMailReachable,
  sendMail,
} from "@/lib/mail/send";

const MESSAGE = {
  to: "person@example.com",
  subject: "Hallo",
  html: "<p>Hallo</p>",
  text: "Hallo",
};

function reset() {
  mockMailConfig.mockReset();
  mockGetTransport.mockReset();
  mockSendMail.mockReset();
  resetMailReachable();
}

beforeEach(reset);

describe("sendMail()", () => {
  it("sends nothing when SMTP is not configured", async () => {
    mockMailConfig.mockReturnValue(null);
    mockGetTransport.mockReturnValue(null);

    await sendMail(MESSAGE);

    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("passes sender and message to the transport", async () => {
    mockMailConfig.mockReturnValue({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      from: "Barynt <no-reply@smtp.example.com>",
    });
    mockGetTransport.mockReturnValue({ sendMail: mockSendMail });
    mockSendMail.mockResolvedValue(undefined);

    await sendMail(MESSAGE);

    expect(mockSendMail).toHaveBeenCalledWith({
      from: "Barynt <no-reply@smtp.example.com>",
      to: MESSAGE.to,
      subject: MESSAGE.subject,
      html: MESSAGE.html,
      text: MESSAGE.text,
    });
  });

  it("swallows a send error instead of propagating it", async () => {
    mockMailConfig.mockReturnValue({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      from: "Barynt <no-reply@smtp.example.com>",
    });
    mockGetTransport.mockReturnValue({ sendMail: mockSendMail });
    mockSendMail.mockRejectedValue(new Error("connection refused"));

    await expect(sendMail(MESSAGE)).resolves.toBeUndefined();
  });

  it("throws a send error in strict mode", async () => {
    mockMailConfig.mockReturnValue({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      from: "Barynt <no-reply@smtp.example.com>",
    });
    mockGetTransport.mockReturnValue({ sendMail: mockSendMail });
    mockSendMail.mockRejectedValue(new Error("535 auth failed"));

    await expect(sendMail(MESSAGE, { strict: true })).rejects.toThrow(
      "535 auth failed",
    );
  });

  it("throws without SMTP in strict mode", async () => {
    mockMailConfig.mockReturnValue(null);
    mockGetTransport.mockReturnValue(null);

    await expect(sendMail(MESSAGE, { strict: true })).rejects.toThrow();
  });
});

describe("mailReachable() (BARY-327)", () => {
  it("asks the SMTP server once a minute, not on every call", async () => {
    const verify = mock(async () => true);
    mockGetTransport.mockReturnValue({ verify });
    const realNow = Date.now;
    let now = 1_000_000;
    Date.now = () => now;
    try {
      expect(await Promise.all([mailReachable(), mailReachable()])).toEqual([
        true,
        true,
      ]);
      expect(await mailReachable()).toBe(true);
      expect(verify).toHaveBeenCalledTimes(1);

      now += MAIL_REACHABLE_TTL_MS;
      verify.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      expect(await mailReachable()).toBe(false);
      expect(await mailReachable()).toBe(false);
      expect(verify).toHaveBeenCalledTimes(2);
    } finally {
      Date.now = realNow;
    }
  });

  it("is false without SMTP", async () => {
    mockGetTransport.mockReturnValue(null);
    expect(await mailReachable()).toBe(false);
  });
});
