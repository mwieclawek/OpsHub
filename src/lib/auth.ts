import NextAuth, { type DefaultSession } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      isAdmin: boolean;
      roleLabel: string;
      colorHex: string;
    } & DefaultSession["user"];
  }
}

export function isGoogleIdentityAuthConfigured(): boolean {
  return Boolean(
    process.env.AUTH_GOOGLE_ID?.trim() && process.env.AUTH_GOOGLE_SECRET?.trim()
  );
}

function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS || "";
  return new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
  },
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      name: "E-mail i hasło",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Hasło", type: "password" },
      },
      async authorize(credentials) {
        const email =
          typeof credentials?.email === "string"
            ? credentials.email.trim().toLowerCase()
            : "";
        const password =
          typeof credentials?.password === "string" ? credentials.password : "";

        if (!email || !password) return null;

        const user = await prisma.user.findUnique({
          where: { email },
        });

        if (!user || !user.isActive || !user.passwordHash) return null;
        if (!verifyPassword(password, user.passwordHash)) return null;

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.avatarUrl || user.image || null,
        };
      },
    }),
    // Optional Google OAuth — IDENTITY ONLY (openid email profile).
    // Gmail & Calendar access is strictly separated into WorkspaceIntegration OAuth.
    ...(isGoogleIdentityAuthConfigured()
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID!.trim(),
            clientSecret: process.env.AUTH_GOOGLE_SECRET!.trim(),
            allowDangerousEmailAccountLinking: true,
            authorization: {
              params: {
                scope: "openid email profile",
              },
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "credentials") {
        return true;
      }

      const email = user.email?.trim().toLowerCase();
      if (!email) return false;

      const existing = await prisma.user.findUnique({
        where: { email },
      });

      if (existing) {
        return existing.isActive;
      }

      const allowed = getAllowedEmails();
      if (allowed.has(email)) {
        // Bootstrap first admin user automatically from ALLOWED_EMAILS
        await prisma.user.create({
          data: {
            email,
            name: user.name?.trim() || email.split("@")[0],
            image: user.image,
            avatarUrl: user.image,
            roleLabel: "Administrator",
            isAdmin: true,
            isActive: true,
            colorHex: "#0f172a",
          },
        });
        return true;
      }

      return false;
    },
    async jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      const userId = (token.id as string | undefined) ?? token.sub;
      if (session.user && userId) {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            isAdmin: true,
            roleLabel: true,
            colorHex: true,
            isActive: true,
          },
        });
        if (dbUser && dbUser.isActive) {
          session.user.id = dbUser.id;
          session.user.isAdmin = dbUser.isAdmin;
          session.user.roleLabel = dbUser.roleLabel;
          session.user.colorHex = dbUser.colorHex;
        } else {
          session.user.id = "";
        }
      }
      return session;
    },
  },
});
