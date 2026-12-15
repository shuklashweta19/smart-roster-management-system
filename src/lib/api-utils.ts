import { NextResponse } from "next/server";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function handleApiError(err: unknown, fallbackMessage: string) {
  console.error(fallbackMessage, err);
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: string }).code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "A record with this unique value already exists." },
        { status: 409 }
      );
    }
    if (code === "P2025") {
      return NextResponse.json(
        { error: "The requested record was not found." },
        { status: 404 }
      );
    }
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
