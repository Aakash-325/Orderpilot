import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn";

type AlertVariant = "error" | "success" | "warning" | "info";

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

const alertStyles: Record<
  AlertVariant,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  error: {
    container: "border-red-200 bg-red-50 text-red-900",
    iconColor: "text-red-600",
    Icon: AlertCircle,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-900",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  info: {
    container: "border-blue-200 bg-blue-50 text-blue-900",
    iconColor: "text-blue-600",
    Icon: Info,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
}: AlertProps) {
  const { container, iconColor, Icon } = alertStyles[variant];
  const role = variant === "error" || variant === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      aria-live={variant === "error" ? "assertive" : "polite"}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3.5 py-3 text-sm",
        container,
        className,
      )}
    >
      <Icon
        className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor)}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        <div className="text-sm leading-relaxed opacity-95">{children}</div>
      </div>
    </div>
  );
}
