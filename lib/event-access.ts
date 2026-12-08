import { getCurrentIdentity } from "@/lib/session";
import { getEvent, isEventAdmin, isEventOwner } from "@/lib/store";

/** 現在のイベントを所有する主催者だけに許可する（イベント削除・運営招待の発行など）。 */
export async function getActiveEventOwner() {
  const identity = await getCurrentIdentity();
  if (!identity || identity.role !== "admin" || !identity.eventId) return null;
  if (!(await isEventOwner({ eventId: identity.eventId, githubUsername: identity.login }))) {
    return null;
  }
  const event = await getEvent(identity.eventId);
  return event ? { identity, event } : null;
}

/** 主催者と共同主催者（運営招待で登録された admin）に、日々の運営操作を許可する。 */
export async function getActiveEventAdmin() {
  const identity = await getCurrentIdentity();
  if (!identity || identity.role !== "admin" || !identity.eventId) return null;
  if (!(await isEventAdmin({ eventId: identity.eventId, githubUsername: identity.login }))) {
    return null;
  }
  const event = await getEvent(identity.eventId);
  return event ? { identity, event } : null;
}
