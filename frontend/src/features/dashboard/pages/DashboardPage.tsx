import { useQueryClient } from "@tanstack/react-query";
import { Building2, LogOut, ShieldCheck, UserCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { BrandMark } from "@/features/auth/components/BrandMark";
import { clearAuth, selectAuth } from "@/store/authSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { useApiHealth } from "../hooks/useHealth";

export function DashboardPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { user, tenant, membership } = useAppSelector(selectAuth);
  const healthQuery = useApiHealth();

  function handleLogout() {
    dispatch(clearAuth());
    queryClient.clear();
    navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-screen bg-canvas text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-4">
            <BrandMark tone="dark" />
            {tenant && (
              <div className="hidden border-l border-slate-200 pl-4 sm:block">
                <p className="text-sm font-semibold text-slate-900">
                  {tenant.name}
                </p>
                <p className="font-mono text-xs text-slate-500">
                  {tenant.slug}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900">
                  {user.name}
                </p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
            )}
            {membership && (
              <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold capitalize text-blue-700">
                {membership.role}
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              onClick={handleLogout}
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-8">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Workspace Overview
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Authenticated multi-tenant order operations hub.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Building2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Active Workspace</span>
            </div>
            <p className="text-lg font-semibold text-slate-900">
              {tenant?.name ?? "—"}
            </p>
            <p className="font-mono text-xs text-slate-500">
              slug: {tenant?.slug ?? "—"}
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <UserCheck
                className="h-4 w-4 text-emerald-600"
                aria-hidden="true"
              />
              <span>Account &amp; Role</span>
            </div>
            <p className="text-lg font-semibold capitalize text-slate-900">
              {membership?.role ?? "—"}
            </p>
            <p className="text-xs text-slate-500">
              Status: {user?.status ?? "—"}
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <ShieldCheck
                className="h-4 w-4 text-blue-700"
                aria-hidden="true"
              />
              <span>API Status</span>
            </div>
            {healthQuery.isPending && (
              <p className="text-sm text-slate-500">Checking API...</p>
            )}
            {healthQuery.isError && (
              <p className="text-sm font-medium text-red-600">
                API unavailable. Check your Express server.
              </p>
            )}
            {healthQuery.data && (
              <>
                <p className="text-lg font-semibold capitalize text-emerald-700">
                  {healthQuery.data.status}
                </p>
                <p className="text-xs text-slate-500">
                  {healthQuery.data.application}
                </p>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
