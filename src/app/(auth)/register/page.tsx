import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Create Account | HisaabPro",
  description: "Create your HisaabPro account for GST-ready INR invoicing.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
