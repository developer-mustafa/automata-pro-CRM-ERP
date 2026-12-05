import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { and, eq, isNull } from "drizzle-orm";
import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getDb } from "@/db";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  SESSION_MAX_AGE_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from "@/lib/auth/session-constants";
import { authenticateWithCredentials } from "@/modules/auth/login-service";

export { SESSION_MAX_AGE_SECONDS, SESSION_UPDATE_AGE_SECONDS };

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      sessionVersion: number;
    } & DefaultSession["user"];
  }

  interface User {
    sessionVersion?: number;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth((req) => {
  const ipAddress =
    req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req?.headers.get("x-real-ip") ??
    null;
  const userAgent = req?.headers.get("user-agent") ?? null;

  const useSecureCookies =
    process.env.VERCEL === "1" ||
    Boolean(process.env.AUTH_URL?.startsWith("https://")) ||
    Boolean(process.env.NEXTAUTH_URL?.startsWith("https://"));

  return {
    trustHost: true,
    adapter: DrizzleAdapter(getDb(), {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    pages: {
      signIn: "/login",
    },
    session: {
      strategy: "jwt",
      maxAge: SESSION_MAX_AGE_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    cookies: {
      sessionToken: {
        name: useSecureCookies
          ? "__Secure-authjs.session-token"
          : "authjs.session-token",
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: useSecureCookies,
        },
      },
    },
    providers: [
      Credentials({
        name: "Credentials",
        credentials: {
          email: { label: "Email", type: "email" },
          password: { label: "Password", type: "password" },
        },
        async authorize(credentials) {
          return authenticateWithCredentials({
            email: credentials?.email,
            password: credentials?.password,
            ipAddress,
            userAgent,
          });
        },
      }),
    ],
    callbacks: {
      async jwt({ token, user }) {
        if (user && user.id) {
          token.sub = user.id;
          token.sessionVersion = user.sessionVersion ?? 1;
          return token;
        }

        if (!token.sub) {
          return null;
        }

        const db = getDb();
        const [dbUser] = await db
          .select({
            id: users.id,
            isActive: users.isActive,
            sessionVersion: users.sessionVersion,
            deletedAt: users.deletedAt,
          })
          .from(users)
          .where(and(eq(users.id, token.sub), isNull(users.deletedAt)))
          .limit(1);

        if (
          !dbUser ||
          !dbUser.isActive ||
          dbUser.sessionVersion !== token.sessionVersion
        ) {
          return null;
        }

        return token;
      },
      async session({ session, token }) {
        if (!token?.sub || typeof token.sessionVersion !== "number") {
          return { ...session, user: undefined as never };
        }

        if (session.user) {
          session.user.id = token.sub;
          session.user.sessionVersion = token.sessionVersion;
        }

        return session;
      },
    },
    events: {
      async signOut(message) {
        const actorUserId =
          "token" in message && message.token?.sub ? message.token.sub : null;
        if (actorUserId) {
          await recordAuditLog({
            actorUserId,
            action: "AUTH_LOGOUT",
            entityType: "user",
            entityId: actorUserId,
            metadata: { ip: ipAddress },
          }).catch(() => undefined);
        }
      },
    },
  };
});
