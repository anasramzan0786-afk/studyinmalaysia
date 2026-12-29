import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';

// Used by middleware to confirm the session's account still exists and is
// active. getAuthSession() checks the database, so a deleted or
// deactivated team account fails here even with an unexpired token.
export async function GET() {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return NextResponse.json({ ok: true, role: session.role });
}
