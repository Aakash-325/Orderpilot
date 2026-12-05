import axios from "axios";
import { apiClient } from "@/lib/api-client";
import type {
  LoginFormValues,
  RegisterFormValues,
  ResendVerificationValues,
} from "../schemas/auth.schemas";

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

export interface RegisterResponse {
  message: string;
  requiresVerification: boolean;
  user: AuthUser;
  tenant: AuthTenant;
  membership: AuthMembership;
}

export interface LoginResponse {
  message: string;
  token: string;
  user: AuthUser;
  tenant: AuthTenant;
  membership: AuthMembership;
}

export interface MessageResponse {
  message: string;
}

export interface ApiValidationErrors {
  [field: string]: string[] | undefined;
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

export async function registerUser(
  payload: RegisterFormValues,
): Promise<RegisterResponse> {
  const response = await apiClient.post<RegisterResponse>(
    "/api/auth/register",
    payload,
  );
  return response.data;
}

export async function loginUser(
  payload: LoginFormValues,
): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>(
    "/api/auth/login",
    payload,
  );
  return response.data;
}

export async function verifyEmailToken(token: string): Promise<MessageResponse> {
  const response = await apiClient.post<MessageResponse>(
    "/api/auth/verify-email",
    { token },
  );
  return response.data;
}

export async function resendVerificationEmail(
  payload: ResendVerificationValues,
): Promise<MessageResponse> {
  const response = await apiClient.post<MessageResponse>(
    "/api/auth/resend-verification",
    payload,
  );
  return response.data;
}
