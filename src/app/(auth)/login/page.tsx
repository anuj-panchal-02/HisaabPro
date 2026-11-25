import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Sign In | HisaabPro",
  description: "Sign in to your HisaabPro invoicing workspace.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="h-[380px] animate-pulse rounded-xl border border-slate-200/80 bg-white shadow-sm" />
      }
    >
      <LoginForm />
    </Suspense>
  );
}
