import { z } from "zod";

// Optional device fields an app may send, with their label in the subject.
const devices = { androidVersion: "Android", iosVersion: "iOS" } as const;

const short = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^\P{Cc}*$/u);

const schema = z.object({
  message: z.string().trim().min(1).max(2000),
  email: z.string().trim().max(254).optional(),
  appVersion: short,
  androidVersion: short.optional(),
  iosVersion: short.optional(),
});

export type Feedback = z.infer<typeof schema>;

export function parseFeedback(body: unknown): Feedback | null {
  const result = schema.safeParse(body);
  return result.success ? result.data : null;
}

export function buildEmail(
  app: { slug: string; name: string },
  f: Feedback,
  env: { FEEDBACK_FROM: string; FEEDBACK_TO: string },
) {
  const device = Object.entries(devices).flatMap(([field, label]) => {
    const value = f[field as keyof typeof devices];
    return value ? [{ label, value }] : [];
  });
  const validEmail = f.email && z.email().safeParse(f.email).success ? f.email : undefined;

  let text = `${f.message}\n\n--\nApp: ${f.appVersion}\n`;
  for (const d of device) text += `${d.label}: ${d.value}\n`;
  if (validEmail) text += `Email: ${validEmail}\n`;
  else if (f.email) text += `Email (not valid): ${f.email}\n`;

  return {
    from: `${app.name} feedback <${env.FEEDBACK_FROM}>`,
    to: env.FEEDBACK_TO,
    replyTo: validEmail,
    subject: `${app.name} feedback (${[`app ${f.appVersion}`, ...device.map((d) => `${d.label} ${d.value}`)].join(", ")})`,
    text,
    tags: [{ name: "app", value: app.slug }],
  };
}
