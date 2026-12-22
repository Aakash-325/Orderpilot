import axios from "axios";
import {
  apiClient,
  type ApiSuccessEnvelope,
  type ApiValidationErrors,
} from "@/lib/api-client";
import type {
  ForgotPasswordValues,
  LoginFormValues,
  RegisterFormValues,
  ResendVerificationValues,
} from "../schemas/auth.schemas";

export type { ApiValidationErrors };

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  accountType: string;
  status: string;
  emailVerifiedAt: string | null;
}

export interface AuthTenant {
  id: string;
  name: string;
  slug: string;
}

export interface AuthMembership {
  id: string;
  role: string;
  status: string;
}

export interface RegisterData {
  requiresVerification: boolean;
  user: AuthUser;
  tenant: AuthTenant;
  membership: AuthMembership;
}

export interface RegisterResponse extends RegisterData {
  message: string;
}

export interface LoginData {
  token: string;
  user: AuthUser;
  tenant: AuthTenant;
  membership: AuthMembership;
}

export interface LoginResponse extends LoginData {
  message: string;
}

export interface CurrentUserResponse {
  user: AuthUser;
  tenant: AuthTenant | null;
  membership: AuthMembership | null;
}

export interface MessageResponse {
  message: string;
}

export interface ParsedApiError {
  status: number | null;
  message: string;
  fieldErrors?: ApiValidationErrors;
  isNetworkError: boolean;
}

export function parseAuthApiError(error: unknown): ParsedApiError {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null;
    const data = error.response?.data as
      | { message?: unknown; errors?: unknown }
      | undefined;

    if (!error.response) {
      return {
        status: null,
        message:
          "Unable to reach the OrderPilot server. Verify that the API is running and try again.",
        isNetworkError: true,
      };
    }

    const message =
      typeof data?.message === "string" && data.message.trim().length > 0
        ? data.message
        : status === 429
          ? "Too many attempts. Please wait a few minutes before trying again."
          : "Something went wrong while processing your request.";

    const fieldErrors =
      data?.errors && typeof data.errors === "object" && !Array.isArray(data.errors)
        ? (data.errors as ApiValidationErrors)
        : undefined;

    return {
      status,
      message,
      fieldErrors,
      isNetworkError: false,
    };
  }

  return {
    status: null,
    message:
      error instanceof Error
        ? error.message
        : "An unexpected error occurred. Please try again.",
    isNetworkError: false,
  };
}

function unwrapData<T>(envelope: ApiSuccessEnvelope<T>, errorMessage: string): T {
  if (!envelope.data) {
    throw new Error(errorMessage);
  }
  return envelope.data;
}

export async function registerUser(
  payload: RegisterFormValues,
): Promise<RegisterResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope<RegisterData>>(
    "/api/v1/auth/register",
    payload,
  );
  const data = unwrapData(
    response.data,
    "Unexpected registration response from server",
  );
  return { message: response.data.message, ...data };
}

export async function loginUser(
  payload: LoginFormValues,
): Promise<LoginResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope<LoginData>>(
    "/api/v1/auth/login",
    payload,
  );
  const data = unwrapData(
    response.data,
    "Unexpected login response from server",
  );
  return { message: response.data.message, ...data };
}

export async function fetchCurrentUser(): Promise<CurrentUserResponse> {
  const response = await apiClient.get<ApiSuccessEnvelope<CurrentUserResponse>>(
    "/api/v1/auth/me",
  );
  return unwrapData(
    response.data,
    "Unexpected user profile response from server",
  );
}

export async function verifyEmailToken(token: string): Promise<MessageResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope>(
    "/api/v1/auth/verify-email",
    { token },
  );
  return { message: response.data.message };
}

export async function resendVerificationEmail(
  payload: ResendVerificationValues,
): Promise<MessageResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope>(
    "/api/v1/auth/resend-verification",
    payload,
  );
  return { message: response.data.message };
}

export interface ResetPasswordPayload {
  token: string;
  password: string;
}

export async function requestPasswordReset(
  payload: ForgotPasswordValues,
): Promise<MessageResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope>(
    "/api/v1/auth/forgot-password",
    payload,
  );
  return { message: response.data.message };
}

export async function resetUserPassword(
  payload: ResetPasswordPayload,
): Promise<MessageResponse> {
  const response = await apiClient.post<ApiSuccessEnvelope>(
    "/api/v1/auth/reset-password",
    payload,
  );
  return { message: response.data.message };
}
