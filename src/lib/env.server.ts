import { z } from "zod";
import { publicEnvSchema } from "./env";

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, "SUPABASE_SERVICE_ROLE_KEY is required"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Returns validated server-only environment variables including SUPABASE_SERVICE_ROLE_KEY.
 * Must only be imported and executed on the server.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must not be called in client bundles");
  }

  return serverEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
}

const razorpayEnvSchema = z.object({
  RAZORPAY_KEY_ID: z.string().min(1, "RAZORPAY_KEY_ID is required"),
  RAZORPAY_KEY_SECRET: z.string().min(1, "RAZORPAY_KEY_SECRET is required"),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1, "RAZORPAY_WEBHOOK_SECRET is required"),
  RAZORPAY_PLAN_PRO_MONTHLY: z.string().min(1, "RAZORPAY_PLAN_PRO_MONTHLY is required"),
  RAZORPAY_PLAN_PRO_YEARLY: z.string().min(1, "RAZORPAY_PLAN_PRO_YEARLY is required"),
});

export type RazorpayEnv = z.infer<typeof razorpayEnvSchema>;

/**
 * Returns validated server-only Razorpay environment variables lazily.
 * Validates only when called so non-billing pages, builds, and unit tests run without Razorpay keys.
 */
export function getRazorpayEnv(): RazorpayEnv {
  if (typeof window !== "undefined") {
    throw new Error("getRazorpayEnv() must not be called in client bundles");
  }

  return razorpayEnvSchema.parse({
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    RAZORPAY_PLAN_PRO_MONTHLY: process.env.RAZORPAY_PLAN_PRO_MONTHLY,
    RAZORPAY_PLAN_PRO_YEARLY: process.env.RAZORPAY_PLAN_PRO_YEARLY,
  });
}
