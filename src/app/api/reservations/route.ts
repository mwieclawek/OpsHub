import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";

const createReservationSchema = z.object({
  guestName: z.string().min(1, "Imię i nazwisko gościa jest wymagane"),
  guestPhone: z.string().min(3, "Telefon jest wymagany"),
  guestEmail: z.string().email().nullable().optional().or(z.literal("")),
  reservationDate: z.string().datetime(),
  guestCount: z.coerce.number().int().min(1).max(500),
  notes: z.string().nullable().optional(),
});

export async function GET(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { searchParams } = new URL(req.url);
  const statusParam = searchParams.get("status");

  const reservations = await prisma.reservationQueue.findMany({
    where:
      statusParam && ["PENDING_POS", "ENTERED_POS", "CANCELLED"].includes(statusParam)
        ? { status: statusParam as "PENDING_POS" | "ENTERED_POS" | "CANCELLED" }
        : undefined,
    include: {
      enteredBy: { select: { name: true } },
    },
    orderBy: [{ status: "asc" }, { reservationDate: "asc" }],
    take: 100,
  });

  return NextResponse.json(
    reservations.map((r) => ({
      id: r.id,
      guestName: r.guestName,
      guestPhone: r.guestPhone,
      guestEmail: r.guestEmail,
      reservationDate: r.reservationDate.toISOString(),
      guestCount: r.guestCount,
      notes: r.notes,
      status: r.status,
      enteredByUserId: r.enteredByUserId,
      enteredByName: r.enteredBy?.name ?? null,
      enteredAt: r.enteredAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane rezerwacji" },
        { status: 400 }
      );
    }

    const created = await prisma.reservationQueue.create({
      data: {
        guestName: parsed.data.guestName.trim(),
        guestPhone: parsed.data.guestPhone.trim(),
        guestEmail: parsed.data.guestEmail ? parsed.data.guestEmail.trim() : null,
        reservationDate: new Date(parsed.data.reservationDate),
        guestCount: parsed.data.guestCount,
        notes: parsed.data.notes?.trim() || null,
        status: "PENDING_POS",
      },
    });

    return NextResponse.json(
      {
        ...created,
        reservationDate: created.reservationDate.toISOString(),
        enteredAt: null,
        enteredByName: null,
        createdAt: created.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create reservation error:", err);
    return NextResponse.json({ error: "Błąd zapisu rezerwacji" }, { status: 500 });
  }
}
