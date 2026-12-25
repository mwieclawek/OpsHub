import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth-helpers";
import { hashPassword } from "@/lib/password";

const createUserSchema = z.object({
  name: z.string().min(1, "Imię jest wymagane"),
  email: z.string().email("Podaj poprawny adres e-mail"),
  password: z
    .string()
    .min(6, "Hasło musi mieć co najmniej 6 znaków")
    .optional()
    .or(z.literal("")),
  roleLabel: z.string().min(1).default("Zespół"),
  isAdmin: z.boolean().default(false),
  competenciesPrompt: z.string().default(""),
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#3b82f6"),
  isActive: z.boolean().default(true),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const users = await prisma.user.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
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

  return NextResponse.json(users);
}

export async function POST(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane użytkownika" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "Użytkownik z tym adresem e-mail już istnieje" },
        { status: 409 }
      );
    }

    const created = await prisma.user.create({
      data: {
        name: parsed.data.name.trim(),
        email,
        passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : null,
        roleLabel: parsed.data.roleLabel.trim(),
        isAdmin: parsed.data.isAdmin,
        competenciesPrompt: parsed.data.competenciesPrompt.trim(),
        colorHex: parsed.data.colorHex,
        isActive: parsed.data.isActive,
      },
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

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error("Create user error:", err);
    return NextResponse.json({ error: "Błąd tworzenia użytkownika" }, { status: 500 });
  }
}
