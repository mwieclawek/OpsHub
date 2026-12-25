import { requireAuth } from "@/lib/auth-helpers";
import { signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = await requireAuth();
  const [config, users, zones] = await Promise.all([
    getWorkspaceConfig(),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, colorHex: true, roleLabel: true },
    }),
    prisma.zone.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, isActive: true },
    }),
  ]);

  async function handleSignOut() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <AppShell
      config={config}
      currentUser={currentUser}
      users={users}
      zones={zones}
      signOutAction={handleSignOut}
    >
      {children}
    </AppShell>
  );
}
