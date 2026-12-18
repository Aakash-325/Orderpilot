import { Loader2 } from "lucide-react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import {
  selectIsAuthenticated,
  selectIsAuthHydrating,
} from "@/store/authSlice";
import { useAppSelector } from "@/store/hooks";

export function ProtectedRoute() {
  const location = useLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const isHydrating = useAppSelector(selectIsAuthHydrating);

  if (isHydrating) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center gap-3 text-center"
        >
          <Loader2
            className="h-7 w-7 animate-spin text-blue-700"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-slate-600">
            Verifying workspace access...
          </p>
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

export function GuestOnlyRoute() {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const isHydrating = useAppSelector(selectIsAuthHydrating);

  if (isHydrating) {
    return null;
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
