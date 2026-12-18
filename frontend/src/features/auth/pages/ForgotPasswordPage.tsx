import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, KeyRound, Mail } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { parseAuthApiError } from "../api/auth.api";
import { AuthLayout } from "../components/AuthLayout";
import { useForgotPasswordMutation } from "../hooks/useAuthMutations";
import {
  forgotPasswordSchema,
  type ForgotPasswordValues,
} from "../schemas/auth.schemas";

const RESEND_COOLDOWN_SECONDS = 60;

export function ForgotPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const forgotPasswordMutation = useForgotPasswordMutation();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onTouched",
    defaultValues: {
      email: "",
    },
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function onSubmit(values: ForgotPasswordValues) {
    setServerError(null);

    try {
      const response = await forgotPasswordMutation.mutateAsync(values);
      setSuccessMessage(response.message);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      const parsed = parseAuthApiError(error);

      if (parsed.fieldErrors?.email?.[0]) {
        setError("email", {
          type: "server",
          message: parsed.fieldErrors.email[0],
        });
      }

      setServerError(parsed.message);
    }
  }

  return (
    <AuthLayout>
      <section
        aria-labelledby="forgot-password-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
      >
        <header className="space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h1
              id="forgot-password-heading"
              className="font-display text-2xl font-semibold tracking-tight text-slate-900"
            >
              Reset your password
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Enter your account email and we will send you a one-time link to
              choose a new password.
            </p>
          </div>
        </header>

        {serverError && (
          <Alert variant="error" title="Request failed">
            {serverError}
          </Alert>
        )}

        {successMessage && (
          <Alert variant="success" title="Check your inbox">
            {successMessage}
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField
            id="forgot-email"
            label="Work email"
            required
            error={errors.email?.message}
          >
            <Input
              id="forgot-email"
              type="email"
              placeholder="aarav@fashionhub.in"
              autoComplete="email"
              inputMode="email"
              disabled={forgotPasswordMutation.isPending}
              hasError={Boolean(errors.email)}
              aria-describedby={errors.email ? "forgot-email-error" : undefined}
              leftIcon={<Mail className="h-4 w-4" />}
              {...register("email")}
            />
          </FormField>

          <div className="pt-2">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={cooldown > 0}
              isLoading={forgotPasswordMutation.isPending}
              loadingText="Sending reset link..."
              rightIcon={
                cooldown > 0 ? undefined : (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )
              }
            >
              {cooldown > 0 ? (
                <span className="tabular-nums">
                  Resend reset link ({cooldown}s)
                </span>
              ) : successMessage ? (
                "Send another reset link"
              ) : (
                "Send reset link"
              )}
            </Button>
          </div>
        </form>

        <footer className="border-t border-slate-200 pt-5 text-center">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to sign in</span>
          </Link>
        </footer>
      </section>
    </AuthLayout>
  );
}
