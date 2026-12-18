import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { parseAuthApiError } from "../api/auth.api";
import { AuthLayout } from "../components/AuthLayout";
import {
  useLoginMutation,
  useResendVerificationMutation,
} from "../hooks/useAuthMutations";
import { loginSchema, type LoginFormValues } from "../schemas/auth.schemas";
import { setCredentials } from "@/store/authSlice";
import { useAppDispatch } from "@/store/hooks";

export function LoginPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendStatus, setResendStatus] = useState<string | null>(null);

  const loginMutation = useLoginMutation();
  const resendMutation = useResendVerificationMutation();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    setResendStatus(null);
    setUnverifiedEmail(null);

    try {
      const result = await loginMutation.mutateAsync(values);
      dispatch(
        setCredentials({
          token: result.token,
          user: result.user,
          tenant: result.tenant,
          membership: result.membership,
        }),
      );
      navigate("/");
    } catch (error) {
      const parsed = parseAuthApiError(error);

      if (parsed.fieldErrors) {
        if (parsed.fieldErrors.email?.[0]) {
          setError("email", {
            type: "server",
            message: parsed.fieldErrors.email[0],
          });
        }
        if (parsed.fieldErrors.password?.[0]) {
          setError("password", {
            type: "server",
            message: parsed.fieldErrors.password[0],
          });
        }
      }

      if (
        parsed.status === 403 &&
        parsed.message.toLowerCase().includes("verify your email")
      ) {
        setUnverifiedEmail(values.email);
      }

      setServerError(parsed.message);
    }
  }

  async function handleQuickResend() {
    if (!unverifiedEmail) return;
    setResendStatus(null);
    try {
      const res = await resendMutation.mutateAsync({ email: unverifiedEmail });
      setResendStatus(res.message);
    } catch (error) {
      const parsed = parseAuthApiError(error);
      setServerError(parsed.message);
    }
  }

  return (
    <AuthLayout>
      <section
        aria-labelledby="login-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
      >
        <header className="space-y-1.5">
          <h1
            id="login-heading"
            className="font-display text-2xl font-semibold tracking-tight text-slate-900"
          >
            Sign in to OrderPilot
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Access your business workspace and manage orders across channels.
          </p>
        </header>

        {serverError && (
          <Alert variant="error" title="Sign in failed">
            <div className="space-y-2">
              <p>{serverError}</p>
              {unverifiedEmail && (
                <button
                  type="button"
                  onClick={handleQuickResend}
                  disabled={resendMutation.isPending}
                  className="font-semibold underline underline-offset-4 hover:opacity-80 cursor-pointer disabled:opacity-50"
                >
                  {resendMutation.isPending
                    ? "Sending verification link..."
                    : "Resend verification email"}
                </button>
              )}
            </div>
          </Alert>
        )}

        {resendStatus && <Alert variant="success">{resendStatus}</Alert>}

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <FormField
            id="login-email"
            label="Work email"
            required
            error={errors.email?.message}
          >
            <Input
              id="login-email"
              type="email"
              placeholder="aarav@fashionhub.in"
              autoComplete="email"
              inputMode="email"
              disabled={loginMutation.isPending}
              hasError={Boolean(errors.email)}
              aria-describedby={errors.email ? "login-email-error" : undefined}
              leftIcon={<Mail className="h-4 w-4" />}
              {...register("email")}
            />
          </FormField>

          <FormField
            id="login-password"
            label="Password"
            labelRight={
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Forgot password?
              </Link>
            }
            required
            error={errors.password?.message}
          >
            <Input
              id="login-password"
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              disabled={loginMutation.isPending}
              hasError={Boolean(errors.password)}
              aria-describedby={
                errors.password ? "login-password-error" : undefined
              }
              leftIcon={<Lock className="h-4 w-4" />}
              rightAdornment={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  disabled={loginMutation.isPending}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
              {...register("password")}
            />
          </FormField>

          <div className="pt-2">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              isLoading={loginMutation.isPending}
              loadingText="Signing in..."
              rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            >
              Sign in
            </Button>
          </div>
        </form>

        <footer className="border-t border-slate-200 pt-5 text-center">
          <p className="text-sm text-slate-600">
            New to OrderPilot?{" "}
            <Link
              to="/register"
              className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              Create a workspace
            </Link>
          </p>
        </footer>
      </section>
    </AuthLayout>
  );
}
