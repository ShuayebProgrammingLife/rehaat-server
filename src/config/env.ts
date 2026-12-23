import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(5001),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().min(1).default("rehaat"),
  CLIENT_URL: z.string().min(1, "CLIENT_URL is required"),
  AUTH_BASE_URL: z.string().min(1, "AUTH_BASE_URL is required"),
  // A blank value in .env counts as "not configured" instead of crashing the server.
  IMGBB_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  STRIPE_SECRET_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  SSLCOMMERZ_STORE_ID: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  SSLCOMMERZ_STORE_PASSWORD: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  SSLCOMMERZ_IS_LIVE: z.enum(["true", "false"]).default("false"),
  SERVER_URL: z
    .string()
    .optional()
    .transform((value) => value?.trim().replace(/\/$/, "") || undefined),
  PAYMENT_CURRENCY: z.string().trim().toLowerCase().default("bdt"),
  BDT_PER_USD: z.coerce.number().positive().default(120),
  GEMINI_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  GEMINI_MODEL: z.string().trim().default("gemini-3.5-flash-lite"),
  RESEND_API_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  EMAIL_FROM: z.string().trim().default("ReHaat <onboarding@resend.dev>"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  console.error("Invalid environment variables:\n" + problems.join("\n"));
  throw new Error("Invalid environment variables");
}

export const env = parsed.data;