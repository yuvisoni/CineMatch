import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const headers = {
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
  };

  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    return NextResponse.json({ signedOut: true }, { status: 200, headers });
  } catch {
    return NextResponse.json({ signedOut: true }, { status: 200, headers });
  }
}
