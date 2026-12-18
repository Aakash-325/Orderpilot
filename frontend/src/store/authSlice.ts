import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  AuthMembership,
  AuthTenant,
  AuthUser,
} from "@/features/auth/api/auth.api";
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
} from "@/lib/auth-token";

export interface AuthState {
  token: string | null;
  user: AuthUser | null;
  tenant: AuthTenant | null;
  membership: AuthMembership | null;
  isHydrating: boolean;
}

const initialToken = getAccessToken();

const initialState: AuthState = {
  token: initialToken,
  user: null,
  tenant: null,
  membership: null,
  // Only show loading gate on boot when a persisted token needs /auth/me verification
  isHydrating: Boolean(initialToken),
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{
        token: string;
        user: AuthUser;
        tenant: AuthTenant;
        membership: AuthMembership;
      }>,
    ) {
      setAccessToken(action.payload.token);
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.tenant = action.payload.tenant;
      state.membership = action.payload.membership;
      state.isHydrating = false;
    },
    setVerifiedAuth(
      state,
      action: PayloadAction<{
        user: AuthUser;
        tenant: AuthTenant | null;
        membership: AuthMembership | null;
      }>,
    ) {
      state.user = action.payload.user;
      state.tenant = action.payload.tenant;
      state.membership = action.payload.membership;
      state.isHydrating = false;
    },
    clearAuth(state) {
      clearAccessToken();
      state.token = null;
      state.user = null;
      state.tenant = null;
      state.membership = null;
      state.isHydrating = false;
    },
  },
});

export const { setCredentials, setVerifiedAuth, clearAuth } = authSlice.actions;

export const selectAuth = (state: { auth: AuthState }) => state.auth;
export const selectAuthToken = (state: { auth: AuthState }) => state.auth.token;
export const selectIsAuthenticated = (state: { auth: AuthState }) =>
  Boolean(state.auth.token && state.auth.user);
export const selectIsAuthHydrating = (state: { auth: AuthState }) =>
  Boolean(state.auth.token && !state.auth.user && state.auth.isHydrating);

export default authSlice.reducer;
