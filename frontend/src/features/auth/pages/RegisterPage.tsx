import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import {
  parseAuthApiError,
  type RegisterResponse,
} from "../api/auth.api";
import { AuthLayout } from "../components/AuthLayout";
import { PasswordStrengthIndicator } from "../components/PasswordStrengthIndicator";
import { VerificationPendingView } from "../components/VerificationPendingView";
import { useRegisterMutation } from "../hooks/useAuthMutations";
import {
  previewWorkspaceSlug,
  registerSchema,
  type RegisterFormValues,
} from "../schemas/auth.schemas";

const VALIDATABLE_FIELDS: Array<keyof RegisterFormValues> = [
  "name",
  "email",
  "businessName",
  "password",
];

export function RegisterPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [completedRegistration, setCompletedRegistration] =
    useState<RegisterResponse | null>(null);

  const registerMutation = useRegisterMutation();

  const {
    register,
    handleSubmit,
    control,
    setError,
    reset,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      email: "",
      businessName: "",
      password: "",
    },
  });

  const watchedBusinessName = useWatch({ control, name: "businessName" }) ?? "";
  const watchedPassword = useWatch({ control, name: "password" }) ?? "";

  const slugPreview = previewWorkspaceSlug(watchedBusinessName);
  const displayBusinessName = watchedBusinessName.trim() || "Your Business";

  async function onSubmit(values: RegisterFormValues) {
    setServerError(null);

    try {
      const result = await registerMutation.mutateAsync(values);
      setCompletedRegistration(result);
    } catch (error) {
      const parsed = parseAuthApiError(error);

      if (parsed.fieldErrors) {
        let appliedFieldError = false;
        for (const field of VALIDATABLE_FIELDS) {
          const messages = parsed.fieldErrors[field];
          if (messages && messages.length > 0) {
            setError(field, { type: "server", message: messages[0] });
            appliedFieldError = true;
          }
        }
        if (!appliedFieldError) {
          setServerError(parsed.message);
        } else if (parsed.message && parsed.message !== "Validation failed") {
          setServerError(parsed.message);
        }
        return;
      }

      setServerError(parsed.message);
    }
  }

  function handleResetRegistration() {
    setCompletedRegistration(null);
    setServerError(null);
    reset();
  }

  const workspacePreviewCard = (
    <div className="rounded-xl border border-slate-700/80 bg-slate-800/70 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <span>Workspace preview</span>
        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
          Owner role
        </span>
      </div>

      <div className="flex items-center gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-300"
          aria-hidden="true"
        >
          <Building2 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">
            {completedRegistration
              ? completedRegistration.tenant.name
              : displayBusinessName}
          </p>
          <p className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-300 truncate max-w-full">
            <Globe className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">
              slug:{" "}
              {completedRegistration
                ? completedRegistration.tenant.slug
                : slugPreview}
            </span>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <AuthLayout asideContext={workspacePreviewCard}>
      {completedRegistration ? (
        <VerificationPendingView
          registration={completedRegistration}
          onReset={handleResetRegistration}
        />
      ) : (
        <section
          aria-labelledby="register-heading"
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
        >
          <header className="space-y-1.5">
            <h1
              id="register-heading"
              className="font-display text-2xl font-semibold tracking-tight text-slate-900"
            >
              Create your business workspace
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Set up your OrderPilot owner account and isolated workspace in one step.
            </p>
          </header>

          {serverError && (
            <Alert variant="error" title="Could not create workspace">
              {serverError}
            </Alert>
          )}

          <form
            onSubmit={handleSubmit(onSubmit)}
            noValidate
            className="space-y-4"
          >
            <FormField
              id="register-name"
              label="Full name"
              required
              error={errors.name?.message}
            >
              <Input
                id="register-name"
                type="text"
                placeholder="Aarav Mehta"
                autoComplete="name"
                disabled={registerMutation.isPending}
                hasError={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? "register-name-error" : undefined
                }
                leftIcon={<User className="h-4 w-4" />}
                {...register("name")}
              />
            </FormField>

            <FormField
              id="register-email"
              label="Work email"
              required
              error={errors.email?.message}
            >
              <Input
                id="register-email"
                type="email"
                placeholder="aarav@fashionhub.in"
                autoComplete="email"
                inputMode="email"
                disabled={registerMutation.isPending}
                hasError={Boolean(errors.email)}
                aria-describedby={
                  errors.email ? "register-email-error" : undefined
                }
                leftIcon={<Mail className="h-4 w-4" />}
                {...register("email")}
              />
            </FormField>

            <FormField
              id="register-business"
              label="Business name"
              required
              error={errors.businessName?.message}
              hint={
                watchedBusinessName.trim().length >= 2
                  ? `Workspace slug: ${slugPreview}`
                  : "Creates your tenant workspace with owner permissions."
              }
            >
              <Input
                id="register-business"
                type="text"
                placeholder="FashionHub"
                autoComplete="organization"
                disabled={registerMutation.isPending}
                hasError={Boolean(errors.businessName)}
                aria-describedby={
                  errors.businessName
                    ? "register-business-error"
                    : "register-business-hint"
                }
                leftIcon={<Building2 className="h-4 w-4" />}
                {...register("businessName")}
              />
            </FormField>

            <FormField
              id="register-password"
              label="Password"
              required
              error={errors.password?.message}
            >
              <Input
                id="register-password"
                type={showPassword ? "text" : "password"}
                placeholder="Create a strong password"
                autoComplete="new-password"
                disabled={registerMutation.isPending}
                hasError={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? "register-password-error" : undefined
                }
                leftIcon={<Lock className="h-4 w-4" />}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    disabled={registerMutation.isPending}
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
              <PasswordStrengthIndicator password={watchedPassword} />
            </FormField>

            <div className="pt-2">
              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={registerMutation.isPending}
                loadingText="Creating workspace..."
                rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              >
                Create workspace
              </Button>
            </div>
          </form>

          <footer className="border-t border-slate-200 pt-5 space-y-3 text-center">
            <p className="text-sm text-slate-600">
              Already have a workspace?{" "}
              <Link
                to="/login"
                className="font-semibold text-blue-700 hover:text-blue-800 underline underline-offset-4 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
              >
                Sign in
              </Link>
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              By creating an account, you register a business workspace and will
              verify your email before signing in.
            </p>
          </footer>
        </section>
      )}
    </AuthLayout>
  );
}
