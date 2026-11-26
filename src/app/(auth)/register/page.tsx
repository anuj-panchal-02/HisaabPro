import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Create Account | HisaabPro",
  description: "Create your HisaabPro account for GST-ready INR invoicing.",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="h-[440px] animate-pulse rounded-xl border border-slate-200/80 bg-white shadow-sm" />
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
