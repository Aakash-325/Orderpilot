import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  leftIcon?: ReactNode;
  rightAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { hasError = false, leftIcon, rightAdornment, className, disabled, ...props },
  ref,
) {
  return (
    <div className="relative flex items-center">
      {leftIcon && (
        <span
          className={cn(
            "pointer-events-none absolute left-3.5 flex items-center text-slate-400 transition-colors",
            hasError && "text-red-500",
          )}
          aria-hidden="true"
        >
          {leftIcon}
        </span>
      )}
      <input
        ref={ref}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        className={cn(
          "h-11 w-full rounded-lg border bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow,background-color] duration-150",
          "focus:outline-none focus:ring-4",
          leftIcon ? "pl-10" : "pl-3.5",
          rightAdornment ? "pr-11" : "pr-3.5",
          hasError
            ? "border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-red-500/15"
            : "border-slate-200 hover:border-slate-300 focus:border-blue-600 focus:ring-blue-600/15",
          disabled && "cursor-not-allowed bg-slate-50 text-slate-500",
          className,
        )}
        {...props}
      />
      {rightAdornment && (
        <div className="absolute right-2 flex items-center">{rightAdornment}</div>
      )}
    </div>
  );
});
