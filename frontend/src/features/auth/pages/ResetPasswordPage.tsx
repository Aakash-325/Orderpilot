import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { parseAuthApiError } from "../api/auth.api";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordStrengthIndicator } from "../components/PasswordStrengthIndicator";
import { useResetPasswordMutation } from "../hooks/useAuthMutations";
import {
  resetPasswordSchema,
  type ResetPasswordValues,
} from "../schemas/auth.schemas";

function PasswordVisibilityToggle({
  visible,
  label,
  disabled,
  onToggle,
}: {
  visible: boolean;
  label: string;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={visible}
      disabled={disabled}
      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
    >
      {visible ? (
        <EyeOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Eye className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [serverError, setServerError] = useState<{
    message: string;
    isTokenError: boolean;
  } | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const resetPasswordMutation = useResetPasswordMutation();

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    mode: "onTouched",
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  const watchedPassword = useWatch({ control, name: "password" }) ?? "";

  async function onSubmit(values: ResetPasswordValues) {
    if (!token) return;
    setServerError(null);

    try {
      const response = await resetPasswordMutation.mutateAsync({
        token,
        password: values.password,
      });
      setSuccessMessage(response.message);
    } catch (error) {
      const parsed = parseAuthApiError(error);

      if (parsed.fieldErrors?.password?.[0]) {
        setError("password", {
          type: "server",
          message: parsed.fieldErrors.password[0],
        });
      }

      setServerError({
        message: parsed.message,
        isTokenError: parsed.status === 400 && !parsed.fieldErrors,
      });
    }
  }

  return (
    <AuthLayout>
      <section
        aria-labelledby="reset-password-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
      >
        {!token ? (
          <div className="space-y-5">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1
                id="reset-password-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Reset link incomplete
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                This password reset URL is missing a valid token. Request a new
                reset link to continue.
              </p>
            </div>

            <Link
              to="/forgot-password"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600/35"
            >
              <span>Request a new reset link</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <div className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
              <Link
                to="/login"
                className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Return to sign in
              </Link>
            </div>
          </div>
        ) : successMessage ? (
          <div className="space-y-5">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1
                id="reset-password-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Password updated
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {successMessage}
              </p>
            </div>

            <Link
              to="/login"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600/35"
            >
              <span>Sign in with new password</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <header className="space-y-1.5">
              <h1
                id="reset-password-heading"
                className="font-display text-2xl font-semibold tracking-tight text-slate-900"
              >
                Choose a new password
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Enter a strong password for your OrderPilot workspace account.
              </p>
            </header>

            {serverError && (
              <Alert variant="error" title="Could not reset password">
                <div className="space-y-2">
                  <p>{serverError.message}</p>
                  {serverError.isTokenError && (
                    <Link
                      to="/forgot-password"
                      className="inline-block font-semibold underline underline-offset-4 hover:opacity-80"
                    >
                      Request a new reset link
                    </Link>
                  )}
                </div>
              </Alert>
            )}

            <form
              onSubmit={handleSubmit(onSubmit)}
              noValidate
              className="space-y-4"
            >
              <FormField
                id="reset-password"
                label="New password"
                required
                error={errors.password?.message}
              >
                <Input
                  id="reset-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  disabled={resetPasswordMutation.isPending}
                  hasError={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? "reset-password-error" : undefined
                  }
                  leftIcon={<Lock className="h-4 w-4" />}
                  rightAdornment={
                    <PasswordVisibilityToggle
                      visible={showPassword}
                      label={showPassword ? "Hide password" : "Show password"}
                      disabled={resetPasswordMutation.isPending}
                      onToggle={() => setShowPassword((prev) => !prev)}
                    />
                  }
                  {...register("password")}
                />
                <PasswordStrengthIndicator password={watchedPassword} />
              </FormField>

              <FormField
                id="reset-confirm-password"
                label="Confirm new password"
                required
                error={errors.confirmPassword?.message}
              >
                <Input
                  id="reset-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  disabled={resetPasswordMutation.isPending}
                  hasError={Boolean(errors.confirmPassword)}
                  aria-describedby={
                    errors.confirmPassword
                      ? "reset-confirm-password-error"
                      : undefined
                  }
                  leftIcon={<Lock className="h-4 w-4" />}
                  rightAdornment={
                    <PasswordVisibilityToggle
                      visible={showConfirmPassword}
                      label={
                        showConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      disabled={resetPasswordMutation.isPending}
                      onToggle={() => setShowConfirmPassword((prev) => !prev)}
                    />
                  }
                  {...register("confirmPassword")}
                />
              </FormField>

              <div className="pt-2">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={resetPasswordMutation.isPending}
                  loadingText="Updating password..."
                  rightIcon={
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  }
                >
                  Update password
                </Button>
              </div>
            </form>

            <footer className="border-t border-slate-200 pt-5 text-center">
              <p className="text-sm text-slate-600">
                Remembered your password?{" "}
                <Link
                  to="/login"
                  className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                >
                  Sign in
                </Link>
              </p>
            </footer>
          </>
        )}
      </section>
    </AuthLayout>
  );
}
