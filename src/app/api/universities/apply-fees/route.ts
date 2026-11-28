import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';

// Applies a university's saved upfront fee package (EMGS + Misc/Bond +
// totalInitial) to ALL of its programs in one action, so an admin no longer
// has to edit every program individually after a university fee change.
// Only runs when an admin explicitly calls it from the university edit screen.
export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required to apply university fees' }, { status: 403 });
    }
    const userName = session.username || 'Meezab Admin';

    const body = await request.json();
    const { universityId } = body;

    if (!universityId) {
      return NextResponse.json({ error: 'University ID is required' }, { status: 400 });
    }

    const university = await db.university.findUnique({ where: { id: universityId } });
    if (!university) {
      return NextResponse.json({ error: 'University not found' }, { status: 404 });
    }

    const result = await db.program.updateMany({
      where: { universityId },
      data: {
        emgsFeeMYR: university.emgsFeeMYR,
        miscFeesMYR: university.miscFeesMYR,
        totalInitialMYR: university.totalInitialMYR,
      },
    });

    await db.auditLog.create({
      data: {
        title: `Applied Fees to Programs: ${university.name}`,
        action: 'UPDATE',
        target: university.name,
        user: userName,
        details: `Applied university upfront package (EMGS ${university.emgsFeeMYR ?? 'not set'} + Misc/Bond ${university.miscFeesMYR ?? 'not set'} = Total ${university.totalInitialMYR ?? 'not set'}) to ${result.count} programs`,
      },
    });

    return NextResponse.json({ success: true, updatedCount: result.count });
  } catch (error: any) {
    console.error('Failed to apply university fees to programs:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to apply university fees to programs.' },
      { status: 500 }
    );
  }
}
