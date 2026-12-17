import { sql } from "../src/db/index.js";

let ipSequence = 10;

/**
 * Generates a unique client IP per test so in-memory/Redis rate limiters
 * do not leak across unrelated test cases.
 */
export function nextTestIp(): string {
  ipSequence += 1;
  const thirdOctet = Math.floor(ipSequence / 250);
  const fourthOctet = (ipSequence % 250) + 1;
  return `10.0.${thirdOctet}.${fourthOctet}`;
}

/**
 * Clears tenant and user data between tests while keeping seeded RBAC roles/permissions intact.
 */
export async function resetTenantAndUserData(): Promise<void> {
  await sql`TRUNCATE TABLE tenants, users RESTART IDENTITY CASCADE`;
}
