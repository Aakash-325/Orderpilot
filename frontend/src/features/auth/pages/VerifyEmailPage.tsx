import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { parseAuthApiError } from "../api/auth.api";
import { AuthLayout } from "../components/AuthLayout";
import {
  useResendVerificationMutation,
  useVerifyEmailMutation,
} from "../hooks/useAuthMutations";
import {
  resendVerificationSchema,
  type ResendVerificationValues,
} from "../schemas/auth.schemas";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const verifyMutation = useVerifyEmailMutation();
  const resendMutation = useResendVerificationMutation();
  const attemptedTokenRef = useRef<string | null>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResendVerificationValues>({
    resolver: zodResolver(resendVerificationSchema),
    defaultValues: { email: "" },
  });

  useEffect(() => {
    if (!token || attemptedTokenRef.current === token) {
      return;
    }
    attemptedTokenRef.current = token;

    verifyMutation
      .mutateAsync(token)
      .then((res) => {
        setStatusMessage(res.message);
      })
      .catch((error) => {
        const parsed = parseAuthApiError(error);
        setErrorMessage(parsed.message);
      });
  }, [token, verifyMutation]);

  async function onResend(values: ResendVerificationValues) {
    setResendError(null);
    setResendMessage(null);
    try {
      const response = await resendMutation.mutateAsync(values);
      setResendMessage(response.message);
    } catch (error) {
      const parsed = parseAuthApiError(error);
      setResendError(parsed.message);
    }
  }

  return (
    <AuthLayout>
      <section
        aria-labelledby="verify-email-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
      >
        {!token ? (
          <>
            <div className="space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1
                id="verify-email-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Verification link incomplete
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                This verification URL does not contain a token. Request a new
                verification link below or return to registration.
              </p>
            </div>

            {resendMessage && <Alert variant="success">{resendMessage}</Alert>}
            {resendError && <Alert variant="error">{resendError}</Alert>}

            <form onSubmit={handleSubmit(onResend)} noValidate className="space-y-4">
              <FormField
                id="verify-resend-email"
                label="Account email"
                required
                error={errors.email?.message}
              >
                <Input
                  id="verify-resend-email"
                  type="email"
                  placeholder="aarav@fashionhub.in"
                  autoComplete="email"
                  hasError={Boolean(errors.email)}
                  leftIcon={<Mail className="h-4 w-4" />}
                  {...register("email")}
                />
              </FormField>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={resendMutation.isPending}
                loadingText="Sending link..."
              >
                Send verification link
              </Button>
            </form>

            <div className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              <Link
                to="/register"
                className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4"
              >
                Back to registration
              </Link>
            </div>
          </>
        ) : verifyMutation.isPending || (!statusMessage && !errorMessage) ? (
          <div className="py-6 text-center space-y-4">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1
                id="verify-email-heading"
                className="font-display text-xl font-semibold text-slate-900"
              >
                Verifying your email...
              </h1>
              <p className="text-sm text-slate-600">
                Confirming your verification token and activating your workspace.
              </p>
            </div>
          </div>
        ) : statusMessage ? (
          <div className="space-y-5">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1
                id="verify-email-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Email verified
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {statusMessage}
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600/35"
            >
              <span>Sign in to your workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1
                id="verify-email-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Verification failed
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {errorMessage}
              </p>
            </div>

            {resendMessage && <Alert variant="success">{resendMessage}</Alert>}
            {resendError && <Alert variant="error">{resendError}</Alert>}

            <form onSubmit={handleSubmit(onResend)} noValidate className="space-y-4">
              <FormField
                id="verify-retry-email"
                label="Request a new link"
                required
                error={errors.email?.message}
              >
                <Input
                  id="verify-retry-email"
                  type="email"
                  placeholder="aarav@fashionhub.in"
                  autoComplete="email"
                  hasError={Boolean(errors.email)}
                  leftIcon={<Mail className="h-4 w-4" />}
                  {...register("email")}
                />
              </FormField>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={resendMutation.isPending}
                loadingText="Sending link..."
              >
                Resend verification email
              </Button>
            </form>

            <div className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              <Link
                to="/login"
                className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4"
              >
                Return to sign in
              </Link>
            </div>
          </div>
        )}
      </section>
    </AuthLayout>
  );
}
