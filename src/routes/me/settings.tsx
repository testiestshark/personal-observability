import { SITE_NAME } from "@/lib/public-site/brand";
import { createFileRoute, useRouter } from "@tanstack/react-router";

import { AuthenticatorSetup } from "@/components/authenticator-setup";
import { PageHeader, Placeholder, PlaceholderRow } from "@/components/app-shell";
import { SignOutControls } from "@/components/sign-out-controls";
import { confirmAuthenticator, signOut, startAuthenticator } from "@/lib/auth/auth.functions";
import type { SignOutScope } from "@/lib/auth/end-session";

export const Route = createFileRoute("/me/settings")({
  head: () => ({
    meta: [
      { title: `Settings — ${SITE_NAME}` },
      {
        name: "description",
        content: "Preferences, privacy choices and data handling for your personal workspace.",
      },
      { property: "og:title", content: `Settings — ${SITE_NAME}` },
      {
        property: "og:description",
        content: "Preferences, privacy choices and data handling for your workspace.",
      },
    ],
  }),
  component: Settings,
});

function Settings() {
  const router = useRouter();
  const { user } = Route.useRouteContext();

  async function handleSignOut(scope: SignOutScope) {
    const result = await signOut({ data: { scope } });
    if (!result.error) {
      await router.invalidate();
      await router.navigate({ to: "/login" });
    }
    return result;
  }

  async function handleConfirm(code: string) {
    const result = await confirmAuthenticator({ data: { code } });
    // Not router.invalidate(): if that failed, a setup that worked would look refused.
    if (!result.error) window.location.reload();
    return result;
  }

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="How this behaves"
        subtitle="Your account and how you sign in. The rest is still placeholders."
      />

      <div className="grid gap-4">
        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="text-sm font-medium">Account</h2>
          <div className="mt-2">
            <PlaceholderRow label="Signed in as" value={user?.email ?? "—"} />
          </div>
          <SignOutControls onSignOut={handleSignOut} />
        </section>

        <AuthenticatorSetup
          isSetUp={user?.hasAuthenticator ?? false}
          onStart={() => startAuthenticator()}
          onConfirm={handleConfirm}
        />

        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="text-sm font-medium">Preferences</h2>
          <div className="mt-2">
            <PlaceholderRow label="Display name" value="—" />
            <PlaceholderRow label="Time zone" value="—" />
            <PlaceholderRow label="Week starts on" value="—" />
            <PlaceholderRow label="Units" value="—" />
          </div>
        </section>

        <Placeholder label="Privacy" note="This workspace is private by design." height="h-20" />
        <Placeholder label="Data export" note="Download or delete everything." height="h-20" />
      </div>
    </>
  );
}
