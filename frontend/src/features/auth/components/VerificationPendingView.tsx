import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, MailCheck, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import {
  parseAuthApiError,
  type RegisterResponse,
} from "../api/auth.api";
import { useResendVerificationMutation } from "../hooks/useAuthMutations";

interface VerificationPendingViewProps {
  registration: RegisterResponse;
  onReset: () => void;
}

const RESEND_COOLDOWN_SECONDS = 60;

export function VerificationPendingView({
  registration,
  onReset,
}: VerificationPendingViewProps) {
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);

  const resendMutation = useResendVerificationMutation();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleResend() {
    setFeedback(null);
    try {
      const response = await resendMutation.mutateAsync({
        email: registration.user.email,
      });
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setFeedback({
        variant: "success",
        text: response.message,
      });
    } catch (error) {
      const parsed = parseAuthApiError(error);
      setFeedback({
        variant: "error",
        text: parsed.message,
      });
    }
  }

  return (
    <section
      aria-labelledby="verification-heading"
      className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
    >
      <div className="space-y-4">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1
            id="verification-heading"
            className="font-display text-2xl font-semibold tracking-tight text-slate-900"
          >
            Check your email to activate
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            We sent a verification link to{" "}
            <span className="font-medium text-slate-900 break-all">
              {registration.user.email}
            </span>
            . Open the link to verify your account and sign in to your workspace.
          </p>
        </div>
      </div>

      {/* Created tenant workspace summary */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-700"
              aria-hidden="true"
            >
              <Building2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {registration.tenant.name}
              </p>
              <p className="font-mono text-xs text-slate-500 truncate">
                {registration.tenant.slug}
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200 capitalize">
            {registration.membership.role}
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed border-t border-slate-200/80 pt-2.5">
          {registration.message}
        </p>
      </div>

      {feedback && (
        <Alert variant={feedback.variant}>{feedback.text}</Alert>
      )}

      <div className="space-y-3">
        <Link
          to="/login"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600/35"
        >
          <span>Continue to sign in</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>

        <Button
          variant="outline"
          size="lg"
          className="w-full"
          disabled={cooldown > 0}
          isLoading={resendMutation.isPending}
          loadingText="Sending verification link..."
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={handleResend}
        >
          {cooldown > 0 ? (
            <span className="tabular-nums">
              Resend verification email ({cooldown}s)
            </span>
          ) : (
            "Resend verification email"
          )}
        </Button>
      </div>

      <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>Entered the wrong email?</span>
        <button
          type="button"
          onClick={onReset}
          className="font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Register a different account
        </button>
      </div>
    </section>
  );
}
