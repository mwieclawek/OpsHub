import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";

const updateReservationSchema = z.object({
  status: z.enum(["PENDING_POS", "ENTERED_POS", "CANCELLED"]).optional(),
  guestName: z.string().min(1).optional(),
  guestPhone: z.string().min(3).optional(),
  guestEmail: z.string().email().nullable().optional().or(z.literal("")),
  reservationDate: z.string().datetime().optional(),
  guestCount: z.coerce.number().int().min(1).max(500).optional(),
  notes: z.string().nullable().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = updateReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.guestName !== undefined) data.guestName = parsed.data.guestName.trim();
    if (parsed.data.guestPhone !== undefined) data.guestPhone = parsed.data.guestPhone.trim();
    if (parsed.data.guestEmail !== undefined) {
      data.guestEmail = parsed.data.guestEmail ? parsed.data.guestEmail.trim() : null;
    }
    if (parsed.data.reservationDate !== undefined) {
      data.reservationDate = new Date(parsed.data.reservationDate);
    }
    if (parsed.data.guestCount !== undefined) data.guestCount = parsed.data.guestCount;
    if (parsed.data.notes !== undefined) data.notes = parsed.data.notes?.trim() || null;

    if (parsed.data.status !== undefined) {
      data.status = parsed.data.status;
      if (parsed.data.status === "ENTERED_POS") {
        data.enteredByUserId = authResult.user.id;
        data.enteredAt = new Date();
      } else if (parsed.data.status === "PENDING_POS") {
        data.enteredByUserId = null;
        data.enteredAt = null;
      }
    }

    const updated = await prisma.reservationQueue.update({
      where: { id },
      data,
      include: { enteredBy: { select: { name: true } } },
    });

    return NextResponse.json({
      id: updated.id,
      guestName: updated.guestName,
      guestPhone: updated.guestPhone,
      guestEmail: updated.guestEmail,
      reservationDate: updated.reservationDate.toISOString(),
      guestCount: updated.guestCount,
      notes: updated.notes,
      status: updated.status,
      enteredByUserId: updated.enteredByUserId,
      enteredByName: updated.enteredBy?.name ?? null,
      enteredAt: updated.enteredAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
    });
  } catch (err) {
    console.error("Update reservation error:", err);
    return NextResponse.json({ error: "Nie udało się zaktualizować rezerwacji" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    await prisma.reservationQueue.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono rezerwacji" }, { status: 404 });
  }
}
