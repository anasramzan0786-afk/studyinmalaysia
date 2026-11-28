import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

// Lightweight program count for chrome that needs the true catalog size
// (e.g. the sidebar "Explore Degrees" badge). A single COUNT query — the
// full program list is never shipped just to render a number.
export async function GET() {
  try {
    const count = await db.program.count();
    return NextResponse.json(
      { count },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (error) {
    console.error('Failed to count programs:', error);
    return NextResponse.json({ error: 'Failed to count programs' }, { status: 500 });
  }
}
