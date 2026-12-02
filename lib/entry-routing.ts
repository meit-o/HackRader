import type { UserRole } from "@/lib/types";

export const EVENT_PICKER_PATH = "/?flow=events";

const entryIntentKeys = ["flow", "role", "code", "room", "auth_error"] as const;

/** Explicit event selection, invitations and authentication errors take precedence over resuming. */
export function hasEntryIntent(params: Record<string, string | string[] | undefined>): boolean {
  return entryIntentKeys.some((key) => Boolean(params[key]));
}

export function isEventRole(value: unknown): value is UserRole {
  return value === "participant" || value === "mentor" || value === "admin" || value === "judge";
}
