import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";

const createNoteSchema = z.object({
  content: z.string().min(1, "Treść notatki nie może być pusta"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = createNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowa notatka" },
        { status: 400 }
      );
    }

    const [note] = await prisma.$transaction([
      prisma.internalNote.create({
        data: {
          taskId: id,
          authorId: authResult.user.id,
          content: parsed.data.content.trim(),
        },
        include: {
          author: { select: { id: true, name: true, colorHex: true } },
        },
      }),
      prisma.task.update({
        where: { id },
        data: { lastActivityAt: new Date() },
      }),
    ]);

    return NextResponse.json(
      {
        id: note.id,
        content: note.content,
        createdAt: note.createdAt.toISOString(),
        author: note.author,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create task note error:", err);
    return NextResponse.json({ error: "Błąd zapisu notatki" }, { status: 500 });
  }
}
