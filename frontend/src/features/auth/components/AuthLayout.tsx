import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, Lock, ShieldCheck } from "lucide-react";
import { BrandMark } from "./BrandMark";

export interface AuthLayoutProps {
  children: ReactNode;
  asideContext?: ReactNode;
}

const DEFAULT_CAPABILITIES = [
  "Unify Instagram, WhatsApp, website, and offline orders",
  "Atomic stock reservation, payments, and courier tracking",
  "Tenant-isolated PostgreSQL workspace with role permissions",
];

export function AuthLayout({ children, asideContext }: AuthLayoutProps) {
  return (
    <div className="min-h-screen bg-canvas text-slate-900 lg:grid lg:grid-cols-[440px_1fr] xl:grid-cols-[480px_1fr]">
      {/* Desktop brand & workspace context rail */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between bg-slate-900 text-slate-100 p-10 xl:p-12 border-r border-slate-800 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 15% 15%, rgba(59, 130, 246, 0.35), transparent 45%)",
          }}
        />

        <div className="relative z-10 space-y-10">
          <Link
            to="/"
            className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <BrandMark tone="light" />
          </Link>

          <div className="space-y-4">
            <h2 className="font-display text-2xl xl:text-[28px] font-semibold tracking-tight text-white leading-snug text-balance">
              One workspace for every order channel.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed max-w-sm">
              Replace scattered chats, spreadsheets, and manual stock checks
              with a single multi-tenant operations hub built for growing commerce teams.
            </p>
          </div>

          {asideContext}

          <ul className="space-y-3 pt-2">
            {DEFAULT_CAPABILITIES.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-sm text-slate-300"
              >
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500/15 text-blue-400"
                  aria-hidden="true"
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span className="leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <footer className="relative z-10 pt-8 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Row-level tenant isolation
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            Bcrypt &amp; signed JWT
          </span>
        </footer>
      </aside>

      {/* Main workspace column */}
      <div className="flex min-h-screen flex-col">
        {/* Compact mobile top bar */}
        <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200/80 bg-white lg:hidden">
          <Link
            to="/"
            className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <BrandMark tone="dark" />
          </Link>
          <span className="text-xs font-medium text-slate-500">
            Business Operations
          </span>
        </header>

        <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 sm:py-12">
          <div className="w-full max-w-[440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
