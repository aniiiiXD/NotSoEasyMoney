import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { isManagedUserId } from "./user-id.ts";

// Google accounts require both OAuth credentials and persistent storage.
export function googleSignInAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.DATABASE_URL?.trim() && env.AUTH_GOOGLE_ID?.trim() && env.AUTH_GOOGLE_SECRET?.trim());
}

// Email + password accounts need only hosted storage and a signing secret.
export function passwordSignInAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.DATABASE_URL?.trim() && env.AUTH_SECRET?.trim());
}

// Browsers share cookies across ports. Namespace development cookies so an
// unrelated Auth.js app on localhost cannot replace this app's session/state.
// Auth.js still supplies its normal request-specific security options.
export const localAuthCookies = {
  sessionToken: { name: "mystery-match-dev.session-token" },
  callbackUrl: { name: "mystery-match-dev.callback-url" },
  csrfToken: { name: "mystery-match-dev.csrf-token" },
  pkceCodeVerifier: { name: "mystery-match-dev.pkce.code_verifier" },
  state: { name: "mystery-match-dev.state" },
  nonce: { name: "mystery-match-dev.nonce" },
} satisfies NextAuthConfig["cookies"];

// Google requires openid plus either profile or email. We do not request email
// and discard the profile fields: only the stable Google subject is used.
export function googleProvider(clientId: string, clientSecret: string) {
  return Google({
    clientId,
    clientSecret,
    authorization: { params: { scope: "openid profile email" } },
    checks: ["pkce", "state", "nonce"],
    profile(profile) {
      if (typeof profile.sub !== "string" || !profile.sub) {
        throw new Error("Google did not provide a subject");
      }
      // The email is kept only to send match and like notices; it never reaches the session or other members.
      const email = typeof profile.email === "string" && profile.email.trim() ? profile.email.trim() : null;
      return { id: profile.sub, name: null, email, image: null };
    },
  });
}

export const authCallbacks = {
  jwt({ token, user, account }) {
    if (account?.provider === "google") {
      // Auth.js gives OAuth users a temporary internal ID without an adapter.
      // Never fall back to that ID if the stable Google subject is missing.
      if (!account.providerAccountId) return null;
      token.userId = `google:${account.providerAccountId}`;
    } else if (user?.id) {
      token.userId = user.id;
    }
    delete token.name;
    delete token.email;
    delete token.picture;
    delete token.sub;
    return token;
  },
  session({ session, token }) {
    return {
      expires: session.expires,
      ...(typeof token.userId === "string" ? { user: { id: token.userId } } : {}),
    };
  },
} satisfies NonNullable<NextAuthConfig["callbacks"]>;

type GoogleRegistrationDependencies = {
  readPendingReferral: () => Promise<string | null>;
  registerGoogleAccount: (userId: string, referralCode: string | null) => Promise<unknown>;
  accountVersion: (userId: string) => Promise<string | null>;
};

/** Register the verified Google identity before Auth.js issues its session. */
export function createAuthCallbacks({ readPendingReferral, registerGoogleAccount, accountVersion }: GoogleRegistrationDependencies) {
  return {
    ...authCallbacks,
    async jwt(params) {
      const token = authCallbacks.jwt(params);
      if (!token || (typeof token.userId === "string" && !isManagedUserId(token.userId))) return null;
      if (params.account?.provider === "google" && typeof token.userId === "string") {
        try {
          const code = await readPendingReferral();
          await registerGoogleAccount(token.userId, code);
          token.accountVersion = await accountVersion(token.userId);
          if (!token.accountVersion) throw new Error("Account unavailable");
        } catch {
          // Auth.js may log callback errors; never include database or cookie
          // details, and never issue a session after registration fails.
          throw new Error("Account registration could not be completed.");
        }
      }
      if (params.account?.provider === "credentials" && typeof token.userId === "string") {
        // The account row was created at signup; bind the session to its current version.
        try {
          token.accountVersion = await accountVersion(token.userId);
          if (!token.accountVersion) return null;
        } catch { return null; }
      }
      if (typeof token.userId === "string" && !params.account) {
        try {
          if (typeof token.accountVersion !== "string" || token.accountVersion !== await accountVersion(token.userId)) return null;
        } catch { return null; }
      }
      return token;
    },
  } satisfies NonNullable<NextAuthConfig["callbacks"]>;
}
