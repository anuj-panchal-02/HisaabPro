import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot Password | HisaabPro",
  description: "Request a password reset link for your HisaabPro account.",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
