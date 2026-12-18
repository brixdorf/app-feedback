import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vite-plus/test";
import { createHandler, type Email } from "../src/server.ts";

const env = { FEEDBACK_FROM: "feedback@romitraj.dev", FEEDBACK_TO: "me@example.com" };
const valid = JSON.stringify({ message: "hi", appVersion: "1.4.0", androidVersion: "15" });

let server: Server;
afterEach(() => server?.close());

async function start(send: (email: Email) => Promise<boolean> = async () => true) {
  const sent: Email[] = [];
  server = createServer(
    createHandler(env, async (email) => {
      sent.push(email);
      return send(email);
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, sent };
}

function post(url: string, body: BodyInit = valid, headers: Record<string, string> = {}) {
  return fetch(url, {
    method: "POST",
    body,
    headers,
    redirect: "manual",
    duplex: "half",
  } as RequestInit);
}

test("valid feedback is emailed: 204, no redirect", async () => {
  const { url, sent } = await start();
  const res = await post(`${url}/been-a-while`, valid, { "user-agent": "BeenAWhile" });
  expect(res.status).toBe(204);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.subject).toBe("Been a While feedback (app 1.4.0, Android 15)");
});

test.each([
  ["GET", "/been-a-while"],
  ["POST", "/"],
  ["POST", "/unknown"],
  ["POST", "/been-a-while/"],
  ["POST", "/constructor"],
  ["POST", "/__proto__"],
])("%s %s is 404", async (method, path) => {
  const { url, sent } = await start();
  const res = await fetch(url + path, { method, body: method === "POST" ? valid : undefined });
  expect(res.status).toBe(404);
  expect(sent).toHaveLength(0);
});

test.each([
  ["bad JSON", "{"],
  ["empty body", ""],
  ["empty message", JSON.stringify({ message: "  ", appVersion: "1" })],
])("%s is 400", async (_, body) => {
  const { url, sent } = await start();
  expect((await post(`${url}/been-a-while`, body)).status).toBe(400);
  expect(sent).toHaveLength(0);
});

test("8 KB body is accepted, one byte more is 413", async () => {
  const { url } = await start();
  const padded = (size: number) =>
    valid.slice(0, -1) + ',"pad":"' + "x".repeat(size - valid.length - 9) + '"}';
  expect(Buffer.byteLength(padded(8192))).toBe(8192);
  expect((await post(`${url}/been-a-while`, padded(8192))).status).toBe(204);
  expect((await post(`${url}/been-a-while`, padded(8193))).status).toBe(413);
});

test("oversized chunked body without Content-Length is 413", async () => {
  const { url, sent } = await start();
  const chunk = new TextEncoder().encode("x".repeat(4096));
  let n = 0;
  const stream = new ReadableStream({
    pull(c) {
      if (n++ < 100) c.enqueue(chunk);
      else c.close();
    },
  });
  expect((await post(`${url}/been-a-while`, stream)).status).toBe(413);
  expect(sent).toHaveLength(0);
});

test("6th request from one IP in an hour is 429, keyed on CF-Connecting-IP", async () => {
  const { url, sent } = await start();
  const ip = { "cf-connecting-ip": "203.0.113.7" };
  for (let i = 0; i < 5; i++)
    expect((await post(`${url}/been-a-while`, valid, ip)).status).toBe(204);
  expect((await post(`${url}/been-a-while`, valid, ip)).status).toBe(429);
  expect(
    (await post(`${url}/been-a-while`, valid, { "cf-connecting-ip": "203.0.113.8" })).status,
  ).toBe(204);
  expect(sent).toHaveLength(6);
});

test("bad input doesn't count toward the limit", async () => {
  const { url } = await start();
  for (let i = 0; i < 10; i++) await post(`${url}/been-a-while`, "{");
  expect((await post(`${url}/been-a-while`)).status).toBe(204);
});

test("email failure is 502", async () => {
  const { url } = await start(async () => false);
  expect((await post(`${url}/been-a-while`)).status).toBe(502);
});

test("start command from railpack.json runs the server", async () => {
  const config = JSON.parse(readFileSync("railpack.json", "utf8"));
  expect(config.deploy.startCommand).toBe("node src/server.ts");
  const [cmd, ...args] = config.deploy.startCommand.split(" ");
  const child = spawn(cmd, args, {
    env: { PATH: process.env.PATH, PORT: "0", RESEND_API_KEY: "re_test", ...env },
  });
  try {
    const port = await new Promise<string>((resolve, reject) => {
      child.stdout.on("data", (d: Buffer) => {
        const m = /listening on (\d+)/.exec(d.toString());
        if (m?.[1]) resolve(m[1]);
      });
      child.on("exit", (code) => reject(new Error(`exited with ${code}`)));
    });
    expect((await fetch(`http://127.0.0.1:${port}/nope`, { method: "POST" })).status).toBe(404);
  } finally {
    child.kill();
  }
});

test("server refuses to start without its env vars", async () => {
  const child = spawn("node", ["src/server.ts"], { env: { PATH: process.env.PATH } });
  const code = await new Promise((resolve) => child.on("exit", resolve));
  expect(code).not.toBe(0);
});
