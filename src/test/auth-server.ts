// Stand-ins for a browser and Supabase Auth, for tests that run the real Supabase client.

export const OWNER = { id: "owner", email: "me@example.com" };

export type CookieOptions = {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  path?: string;
};

export class Device {
  private jar = new Map<string, { value: string; expiresAt: number; options: CookieOptions }>();

  set(name: string, value: string, options: CookieOptions) {
    const expiresAt = Date.now() + (options.maxAge ?? Infinity) * 1000;
    this.jar.set(name, { value, expiresAt, options });
  }

  private live() {
    return [...this.jar].filter(([, cookie]) => cookie.expiresAt > Date.now());
  }

  cookies() {
    return Object.fromEntries(this.live().map(([name, { value }]) => [name, value]));
  }

  cookieOptions() {
    return this.live().map(([, { options }]) => options);
  }
}

type Level = "aal1" | "aal2";
type StoredFactor = { id: string; factor_type: "totp"; status: "verified" | "unverified" };

/** The code every authenticator shows. Anything else is wrong. */
export const RIGHT_CODE = "123456";

const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
// Without the version header, the client looks for the code under an older name.
const refuse = (status: number, code: string) =>
  Response.json(
    { code, message: code },
    { status, headers: { "X-Supabase-Api-Version": "2024-01-01" } },
  );

/** Hourly access tokens and refresh tokens with no expiry of their own, as Supabase has. */
export class AuthServer {
  private sessions = new Map<string, Level>();
  private issued = 0;
  logoutFails = false;
  user: object = OWNER;
  factors: StoredFactor[] = [];

  private currentUser() {
    return { ...this.user, factors: this.factors };
  }

  private grant(session: string) {
    return Response.json({
      access_token: [
        encode({ alg: "HS256", typ: "JWT" }),
        encode({ session_id: session, aal: this.sessions.get(session), issued: ++this.issued }),
        encode({ signature: "unchecked" }),
      ].join("."),
      refresh_token: session,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: this.currentUser(),
    });
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const bearer = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "");
    const claims = bearer?.split(".")[1];
    const session: string = claims
      ? JSON.parse(Buffer.from(claims, "base64url").toString()).session_id
      : "";

    if (url.pathname === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "password") {
        const started = `session-${++this.issued}`;
        this.sessions.set(started, "aal1");
        return this.grant(started);
      }
      const { refresh_token } = JSON.parse(String(init?.body)) as { refresh_token: string };
      if (this.sessions.has(refresh_token)) return this.grant(refresh_token);
      return refuse(400, "refresh_token_not_found");
    }

    if (!this.sessions.has(session)) return refuse(403, "session_not_found");
    if (url.pathname === "/auth/v1/user") return Response.json(this.currentUser());
    if (url.pathname === "/auth/v1/logout") {
      if (this.logoutFails) return Response.json({ message: "broken" }, { status: 500 });
      if (url.searchParams.get("scope") === "local") this.sessions.delete(session);
      else this.sessions.clear();
      return new Response(null, { status: 204 });
    }

    const [, factorId, action] =
      /^\/auth\/v1\/factors(?:\/([^/]+))?(?:\/(\w+))?$/.exec(url.pathname) ?? [];
    if (url.pathname === "/auth/v1/factors") {
      const id = `factor-${++this.issued}`;
      this.factors.push({ id, factor_type: "totp", status: "unverified" });
      return Response.json({ id, type: "totp", totp: { qr_code: "<svg/>", secret: `key-${id}` } });
    }
    const factor = this.factors.find(({ id }) => id === factorId);
    if (factor && action === "challenge") return Response.json({ id: "challenge", type: "totp" });
    if (factor && action === "verify") {
      const { code } = JSON.parse(String(init?.body)) as { code: string };
      if (code !== RIGHT_CODE) return refuse(422, "mfa_verification_failed");
      factor.status = "verified";
      this.sessions.set(session, "aal2");
      // As Supabase does: the account's password-only sessions end.
      for (const [id, level] of this.sessions) if (level === "aal1") this.sessions.delete(id);
      return this.grant(session);
    }
    if (factor && init?.method === "DELETE") {
      this.factors = this.factors.filter((each) => each !== factor);
      return Response.json({ id: factor.id });
    }
    throw new Error(`Unexpected request to ${url.href}`);
  };
}
