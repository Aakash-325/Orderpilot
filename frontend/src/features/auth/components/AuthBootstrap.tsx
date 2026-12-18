import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { setUnauthorizedHandler } from "@/lib/api-client";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAuth,
  selectAuth,
  setVerifiedAuth,
} from "@/store/authSlice";
import { fetchCurrentUser } from "../api/auth.api";

export function AuthBootstrap({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const { token, user } = useAppSelector(selectAuth);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      dispatch(clearAuth());
      queryClient.clear();
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [dispatch, queryClient]);

  const meQuery = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: fetchCurrentUser,
    enabled: Boolean(token) && !user,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (meQuery.data) {
      dispatch(setVerifiedAuth(meQuery.data));
    }
  }, [meQuery.data, dispatch]);

  useEffect(() => {
    if (meQuery.isError) {
      dispatch(clearAuth());
      queryClient.clear();
    }
  }, [meQuery.isError, dispatch, queryClient]);

  return <>{children}</>;
}
