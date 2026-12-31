import crypto from "node:crypto";
import { getConsistentMachineId } from "@/shared/utils/machineId";

export const CLI_TOKEN_HEADER = "x-9r-cli-token";
export const CLI_TOKEN_SALT = "9r-cli-auth";

// Constant-time CLI token check. A merely present (or forged) header must never
// authenticate a caller.
export async function hasValidCliToken(request) {
  const provided = request?.headers?.get?.(CLI_TOKEN_HEADER);
  if (typeof provided !== "string" || !provided) return false;
  try {
    const expected = await getConsistentMachineId(CLI_TOKEN_SALT);
    if (typeof expected !== "string" || !expected) return false;
    const providedBuf = Buffer.from(provided, "utf8");
    const expectedBuf = Buffer.from(expected, "utf8");
    if (providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  } catch {
    return false;
  }
}
