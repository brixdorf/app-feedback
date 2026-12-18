import * as fc from "fast-check";
import { describe, expect, test } from "vite-plus/test";
import { buildEmail, parseFeedback } from "../src/feedback.ts";

const env = { FEEDBACK_FROM: "feedback@romitraj.dev", FEEDBACK_TO: "me@example.com" };
const app = { slug: "been-a-while", name: "Been a While" };

describe("parseFeedback", () => {
  test("accepts the Been a While body and trims the message", () => {
    expect(parseFeedback({ message: "  hi  ", appVersion: "1.4.0", androidVersion: "15" })).toEqual(
      {
        message: "hi",
        appVersion: "1.4.0",
        androidVersion: "15",
      },
    );
  });

  test("message is 1 to 2,000 characters after trimming", async () => {
    await fc.assert(
      fc.property(fc.string({ maxLength: 2100 }), (message) => {
        const length = message.trim().length;
        const ok = parseFeedback({ message, appVersion: "1" }) !== null;
        expect(ok).toBe(length >= 1 && length <= 2000);
      }),
    );
    expect(parseFeedback({ message: "x".repeat(2000), appVersion: "1" })).not.toBeNull();
    expect(parseFeedback({ message: "x".repeat(2001), appVersion: "1" })).toBeNull();
  });

  test.each([
    ["not an object", "hello"],
    ["null", null],
    ["missing appVersion", { message: "hi" }],
    ["empty appVersion", { message: "hi", appVersion: " " }],
    ["number appVersion", { message: "hi", appVersion: 14 }],
    ["missing message", { appVersion: "1" }],
    ["newline in appVersion", { message: "hi", appVersion: "1\nBcc: x" }],
    ["long androidVersion", { message: "hi", appVersion: "1", androidVersion: "9".repeat(101) }],
    ["number email", { message: "hi", appVersion: "1", email: 5 }],
  ])("rejects %s", (_, body) => {
    expect(parseFeedback(body)).toBeNull();
  });

  test("ignores unknown fields", () => {
    expect(parseFeedback({ message: "hi", appVersion: "1", admin: true })).toEqual({
      message: "hi",
      appVersion: "1",
    });
  });

  test("keeps an invalid email so it can be shown in the body", () => {
    expect(parseFeedback({ message: "hi", appVersion: "1", email: "nope" })?.email).toBe("nope");
  });
});

describe("buildEmail", () => {
  test("Android feedback with a valid email", () => {
    const f = {
      message: "Love it",
      appVersion: "1.4.0",
      androidVersion: "15",
      email: "u@example.com",
    };
    expect(buildEmail(app, f, env)).toEqual({
      from: "Been a While feedback <feedback@romitraj.dev>",
      to: "me@example.com",
      replyTo: "u@example.com",
      subject: "Been a While feedback (app 1.4.0, Android 15)",
      text: "Love it\n\n--\nApp: 1.4.0\nAndroid: 15\nEmail: u@example.com\n",
      tags: [{ name: "app", value: "been-a-while" }],
    });
  });

  test("iOS feedback without device or email fields", () => {
    const ios = buildEmail(app, { message: "a", appVersion: "2", iosVersion: "18.2" }, env);
    expect(ios.subject).toBe("Been a While feedback (app 2, iOS 18.2)");
    const bare = buildEmail(app, { message: "a", appVersion: "2" }, env);
    expect(bare.subject).toBe("Been a While feedback (app 2)");
    expect(bare.replyTo).toBeUndefined();
    expect(bare.text).toBe("a\n\n--\nApp: 2\n");
  });

  test("invalid or empty email: no Reply-To, invalid one shown in the body", () => {
    const bad = buildEmail(app, { message: "a", appVersion: "2", email: "nope" }, env);
    expect(bad.replyTo).toBeUndefined();
    expect(bad.text).toContain("Email (not valid): nope\n");
    const empty = buildEmail(
      app,
      parseFeedback({ message: "a", appVersion: "2", email: " " })!,
      env,
    );
    expect(empty.replyTo).toBeUndefined();
    expect(empty.text).not.toContain("Email");
  });
});
