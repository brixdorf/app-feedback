import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Resend } from "resend";
import { z } from "zod";
import { apps } from "./apps.ts";
import { buildEmail, parseFeedback } from "./feedback.ts";
import { createLimits } from "./limits.ts";

export type Email = ReturnType<typeof buildEmail>;
type Env = { FEEDBACK_FROM: string; FEEDBACK_TO: string };

const maxBytes = 8 * 1024;

// Resolves to null as soon as the body grows past maxBytes.
function readBody(req: IncomingMessage): Promise<Buffer | null> {
  if (Number(req.headers["content-length"]) > maxBytes) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= maxBytes) return chunks.push(chunk);
      req.removeAllListeners("data");
      req.pause();
      resolve(null);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return null;
  }
}

export function createHandler(env: Env, send: (email: Email) => Promise<boolean>) {
  const take = createLimits();

  async function handle(req: IncomingMessage) {
    const slug = new URL(req.url ?? "/", "http://localhost").pathname.slice(1);
    if (req.method !== "POST" || !Object.hasOwn(apps, slug)) return 404;

    const body = await readBody(req);
    if (!body) return 413;
    const feedback = parseFeedback(parseJson(body));
    if (!feedback) return 400;

    const ip = req.headers["cf-connecting-ip"];
    if (!take(slug, typeof ip === "string" ? ip : String(req.socket.remoteAddress))) return 429;

    return (await send(buildEmail({ slug, name: apps[slug]! }, feedback, env))) ? 204 : 502;
  }

  return (req: IncomingMessage, res: ServerResponse) => {
    handle(req).then(
      (status) => res.writeHead(status, status === 413 ? { connection: "close" } : {}).end(),
      () => res.destroy(),
    );
  };
}

if (import.meta.main) {
  const env = z
    .object({
      RESEND_API_KEY: z.string().min(1),
      FEEDBACK_FROM: z.email(),
      FEEDBACK_TO: z.email(),
      PORT: z.coerce.number().int().min(0).default(3000),
    })
    .parse(process.env);
  const resend = new Resend(env.RESEND_API_KEY);

  const server = createServer(
    createHandler(env, async (email) => {
      const { error } = await resend.emails.send(email);
      if (error) console.error(`send failed: ${error.name}`);
      return !error;
    }),
  );
  server.listen(env.PORT, () => {
    const { port } = server.address() as { port: number };
    console.log(`listening on ${port}`);
  });
}
