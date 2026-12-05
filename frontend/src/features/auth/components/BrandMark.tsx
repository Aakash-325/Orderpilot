import { cn } from "@/lib/cn";

interface BrandMarkProps {
  className?: string;
  tone?: "dark" | "light";
}

export function BrandMark({ className, tone = "light" }: BrandMarkProps) {
  const textColor = tone === "light" ? "text-white" : "text-slate-900";

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#1D4ED8" />
        <path
          d="M9 11.5L16 7.5L23 11.5V20.5L16 24.5L9 20.5V11.5Z"
          stroke="white"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9 11.5L16 15.5L23 11.5M16 15.5V24.5"
          stroke="white"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={cn(
          "font-display text-lg font-bold tracking-tight",
          textColor,
        )}
      >
        OrderPilot
      </span>
    </div>
  );
}
