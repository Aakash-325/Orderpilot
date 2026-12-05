import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

interface PasswordStrengthIndicatorProps {
  password: string;
}

interface StrengthEvaluation {
  score: number;
  label: string;
  barColor: string;
  labelColor: string;
  hasMinLength: boolean;
  hasMaxLength: boolean;
  hasMixedCase: boolean;
  hasNumberOrSymbol: boolean;
}

function evaluatePassword(password: string): StrengthEvaluation {
  const hasMinLength = password.length >= 8;
  const hasMaxLength = password.length <= 72;
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasNumberOrSymbol = /[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password);

  if (!password) {
    return {
      score: 0,
      label: "At least 8 characters",
      barColor: "bg-slate-200",
      labelColor: "text-slate-500",
      hasMinLength,
      hasMaxLength,
      hasMixedCase,
      hasNumberOrSymbol,
    };
  }

  let score = 1;
  if (hasMinLength) score += 1;
  if (hasMixedCase) score += 1;
  if (hasNumberOrSymbol && password.length >= 10) score += 1;

  if (!hasMinLength) {
    return {
      score: 1,
      label: "Too short (minimum 8 characters)",
      barColor: "bg-red-500",
      labelColor: "text-red-600",
      hasMinLength,
      hasMaxLength,
      hasMixedCase,
      hasNumberOrSymbol,
    };
  }

  if (score === 2) {
    return {
      score: 2,
      label: "Fair — add uppercase, numbers, or symbols",
      barColor: "bg-amber-500",
      labelColor: "text-amber-700",
      hasMinLength,
      hasMaxLength,
      hasMixedCase,
      hasNumberOrSymbol,
    };
  }

  if (score === 3) {
    return {
      score: 3,
      label: "Good password",
      barColor: "bg-blue-600",
      labelColor: "text-blue-700",
      hasMinLength,
      hasMaxLength,
      hasMixedCase,
      hasNumberOrSymbol,
    };
  }

  return {
    score: 4,
    label: "Strong password",
    barColor: "bg-emerald-600",
    labelColor: "text-emerald-700",
    hasMinLength,
    hasMaxLength,
    hasMixedCase,
    hasNumberOrSymbol,
  };
}

export function PasswordStrengthIndicator({
  password,
}: PasswordStrengthIndicatorProps) {
  const evalResult = evaluatePassword(password);

  return (
    <div className="space-y-2 pt-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={cn(
              "h-1 rounded-full transition-colors duration-200",
              segment <= evalResult.score ? evalResult.barColor : "bg-slate-200",
            )}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <span className={cn("font-medium", evalResult.labelColor)}>
          {evalResult.label}
        </span>

        <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
          <span
            className={cn(
              "inline-flex items-center gap-1",
              evalResult.hasMinLength && "text-emerald-700 font-medium",
            )}
          >
            <Check
              className={cn(
                "h-3 w-3",
                evalResult.hasMinLength ? "opacity-100" : "opacity-35",
              )}
              aria-hidden="true"
            />
            8+ chars
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1",
              evalResult.hasNumberOrSymbol && "text-emerald-700 font-medium",
            )}
          >
            <Check
              className={cn(
                "h-3 w-3",
                evalResult.hasNumberOrSymbol ? "opacity-100" : "opacity-35",
              )}
              aria-hidden="true"
            />
            Number/symbol
          </span>
        </div>
      </div>
    </div>
  );
}
