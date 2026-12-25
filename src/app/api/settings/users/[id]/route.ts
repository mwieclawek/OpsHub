import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { hashPassword } from "@/lib/password";

const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  password: z
    .string()
    .min(6, "Hasło musi mieć co najmniej 6 znaków")
    .optional()
    .or(z.literal("")),
  roleLabel: z.string().min(1).optional(),
  isAdmin: z.boolean().optional(),
  competenciesPrompt: z.string().optional(),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane użytkownika" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.email !== undefined) data.email = parsed.data.email.trim().toLowerCase();
    if (parsed.data.password) {
      data.passwordHash = hashPassword(parsed.data.password);
    }
    if (parsed.data.roleLabel !== undefined) data.roleLabel = parsed.data.roleLabel.trim();
    if (parsed.data.isAdmin !== undefined) data.isAdmin = parsed.data.isAdmin;
    if (parsed.data.competenciesPrompt !== undefined) {
      data.competenciesPrompt = parsed.data.competenciesPrompt.trim();
    }
    if (parsed.data.colorHex !== undefined) data.colorHex = parsed.data.colorHex;
    if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        roleLabel: true,
        isAdmin: true,
        competenciesPrompt: true,
        colorHex: true,
        avatarUrl: true,
        isActive: true,
      },
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("Update user error:", err);
    return NextResponse.json({ error: "Błąd aktualizacji użytkownika" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  if (id === authResult.user.id) {
    return NextResponse.json(
      { error: "Nie możesz usunąć aktualnie zalogowanego konta" },
      { status: 400 }
    );
  }

  try {
    // Prefer soft-deactivation if user owns records
    const [taskCount, leadCount] = await Promise.all([
      prisma.task.count({ where: { ownerId: id } }),
      prisma.lead.count({ where: { ownerId: id } }),
    ]);

    if (taskCount > 0 || leadCount > 0) {
      await prisma.user.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json({ ok: true, deactivated: true });
    }

    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true, deleted: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono użytkownika" }, { status: 404 });
  }
}
