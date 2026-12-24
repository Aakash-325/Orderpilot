import { z } from "zod";

const roleEnum = z.enum(["owner", "manager", "employee"]);
const memberStatusEnum = z.enum(["active", "suspended"]);

function isValidTimezone(value: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const uuidSchema = z.string().uuid("Invalid ID format");

export const updateTenantSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Business name must be at least 2 characters")
      .max(120, "Business name must not exceed 120 characters")
      .optional(),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code")
      .optional(),
    timezone: z
      .string()
      .trim()
      .min(1, "Timezone is required")
      .max(64, "Timezone must not exceed 64 characters")
      .refine(isValidTimezone, "Invalid IANA timezone")
      .optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.currency !== undefined ||
      data.timezone !== undefined ||
      data.settings !== undefined,
    { message: "At least one field must be provided" },
  );

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  role: roleEnum,
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(1, "Invitation token is required"),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must not exceed 100 characters"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must not exceed 72 characters"),
});

export const updateMemberSchema = z
  .object({
    role: roleEnum.optional(),
    status: memberStatusEnum.optional(),
  })
  .refine((data) => data.role !== undefined || data.status !== undefined, {
    message: "At least one field (role or status) must be provided",
  });

export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
