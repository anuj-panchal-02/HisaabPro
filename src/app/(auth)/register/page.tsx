import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Create Account | HisaabPro",
  description: "Create your HisaabPro account for GST-ready INR invoicing.",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <Skeleton className="h-[440px] rounded-xl border border-border bg-card shadow-xs" />
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
