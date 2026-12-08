import { Nav } from "@/components/nav";
import { getAuthStatus } from "@/lib/session";
import { getEvent } from "@/lib/store";

export async function Shell({ children }: { children: React.ReactNode }) {
  const { isConfigured, identity } = await getAuthStatus();
  const event = identity?.eventId ? await getEvent(identity.eventId) : null;

  return (
    <main className="min-h-screen bg-paper">
      <Nav
        authConfigured={isConfigured}
        viewer={
          identity
            ? {
                login: identity.login,
                displayName: identity.displayName,
                avatarUrl: identity.avatarUrl,
                role: identity.role
              }
            : null
        }
        eventBrand={
          event?.logo_data_url
            ? { logoDataUrl: event.logo_data_url, eventName: event.name }
            : null
        }
      />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</div>
    </main>
  );
}
