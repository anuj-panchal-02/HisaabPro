import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Sign In | HisaabPro",
  description: "Sign in to your HisaabPro invoicing workspace.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Skeleton className="h-[380px] rounded-xl border border-border bg-card shadow-xs" />
      }
    >
      <LoginForm />
    </Suspense>
  );
}
