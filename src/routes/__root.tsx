import { SITE_NAME } from "@/lib/public-site/brand";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AppShell } from "../components/app-shell";
import { DevBadge } from "../components/dev-badge";
import { APPLY_STORED_THEME } from "../lib/theme/theme";
import { getCurrentUser, getLocalDevInfo } from "../lib/auth/auth.functions";
import { guardRedirect, homePath, isPublicPath, readsSession } from "../lib/auth/route-guard";

// Asked once and kept: the answer comes from how the dev server was started, not
// from who is signed in, so it cannot differ between requests or users.
let localDevInfo: ReturnType<typeof getLocalDevInfo> | undefined;

function NotFoundComponent() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to={homePath(pathname)}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href={homePath(router.state.location.pathname)}
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Runs on the server during SSR and on the client for later navigations, so the
  // session is resolved before anything renders — no authenticated-looking flash.
  beforeLoad: async ({ location }) => {
    const user = readsSession(location.pathname) ? await getCurrentUser() : null;
    // Dev server only, so the hosted build makes no extra request and the dev
    // sign-in button and branch badge are compiled out of it entirely.
    const localDev = import.meta.env.DEV ? await (localDevInfo ??= getLocalDevInfo()) : null;

    const redirectTo = guardRedirect(location.pathname, user !== null);
    if (redirectTo) throw redirect({ to: redirectTo });

    return { user, localDev };
  },

  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { title: SITE_NAME },
      {
        name: "description",
        content: "A private, mobile-first workspace for observing your own activity and wellbeing.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      // The page background, so the browser's own bars match it in either scheme.
      { name: "theme-color", content: "#f5f6f8", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#070709", media: "(prefers-color-scheme: dark)" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: SITE_NAME },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
      },
      // The tab has a heavier cut of the icon than the phone does; the PNG is for
      // browsers that do not take an SVG icon.
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.png", type: "image/png", sizes: "64x64" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    // The script below may set data-theme before React starts, which the server's
    // markup does not have.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPLY_STORED_THEME }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient, localDev } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  // Public pages render bare: the shell's navigation belongs to the private app.
  const content = isPublicPath(pathname) ? (
    <Outlet />
  ) : (
    // The day view fills the width, as the public home page does.
    <AppShell wide={pathname === "/me" || pathname === "/me/"}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </AppShell>
  );

  return (
    <QueryClientProvider client={queryClient}>
      {content}
      {import.meta.env.DEV && localDev?.branch ? <DevBadge branch={localDev.branch} /> : null}
    </QueryClientProvider>
  );
}
