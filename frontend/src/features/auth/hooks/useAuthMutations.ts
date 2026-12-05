import { useMutation } from "@tanstack/react-query";
import {
  loginUser,
  registerUser,
  resendVerificationEmail,
  verifyEmailToken,
} from "../api/auth.api";

export function useRegisterMutation() {
  return useMutation({
    mutationFn: registerUser,
  });
}

export function useLoginMutation() {
  return useMutation({
    mutationFn: loginUser,
  });
}

export function useVerifyEmailMutation() {
  return useMutation({
    mutationFn: verifyEmailToken,
  });
}

export function useResendVerificationMutation() {
  return useMutation({
    mutationFn: resendVerificationEmail,
  });
}
