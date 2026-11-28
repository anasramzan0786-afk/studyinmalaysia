import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';

// Bulk-edits fee/intake fields on many programs in one admin action.
// Only the fields actually provided are changed (blank = leave unchanged).
// When EMGS or Misc/Bond changes, totalInitialMYR is recomputed per program
// from its resulting EMGS + Misc values (using the program's stored value
// for whichever fee was not part of this edit).
export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required for bulk updates' }, { status: 403 });
    }
    const userName = session.username || 'Meezab Admin';

    const body = await request.json();
    const { ids } = body as { ids?: unknown };

    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string' && id.trim())) {
      return NextResponse.json({ error: 'A non-empty list of program IDs is required' }, { status: 400 });
    }
    if (ids.length > 2000) {
      return NextResponse.json({ error: 'Too many programs in one bulk update (max 2000).' }, { status: 400 });
    }

    const hasEmgs = body.emgsFeeMYR !== undefined && body.emgsFeeMYR !== null && body.emgsFeeMYR !== '';
    const hasMisc = body.miscFeesMYR !== undefined && body.miscFeesMYR !== null && body.miscFeesMYR !== '';
    const hasIntakes = typeof body.intakeMonths === 'string' && body.intakeMonths.trim() !== '';
    const hasScholarship = typeof body.scholarship === 'string' && body.scholarship.trim() !== '';

    if (!hasEmgs && !hasMisc && !hasIntakes && !hasScholarship) {
      return NextResponse.json(
        { error: 'Nothing to update: provide at least one of EMGS fee, Misc/Bond fee, Intakes or Scholarship.' },
        { status: 400 }
      );
    }

    const emgsFeeMYR = hasEmgs ? Number(body.emgsFeeMYR) : undefined;
    const miscFeesMYR = hasMisc ? Number(body.miscFeesMYR) : undefined;

    if (
      (emgsFeeMYR !== undefined && (!Number.isFinite(emgsFeeMYR) || emgsFeeMYR < 0)) ||
      (miscFeesMYR !== undefined && (!Number.isFinite(miscFeesMYR) || miscFeesMYR < 0))
    ) {
      return NextResponse.json({ error: 'Fee values must be non-negative numbers.' }, { status: 400 });
    }

    const programs = await db.program.findMany({
      where: { id: { in: ids } },
      select: { id: true, emgsFeeMYR: true, miscFeesMYR: true },
    });

    if (programs.length === 0) {
      return NextResponse.json({ error: 'None of the selected programs were found.' }, { status: 404 });
    }

    const changedFields: string[] = [];
    if (hasEmgs) changedFields.push(`EMGS fee → RM ${emgsFeeMYR}`);
    if (hasMisc) changedFields.push(`Misc/Bond fee → RM ${miscFeesMYR}`);
    if (hasIntakes) changedFields.push(`Intakes → ${body.intakeMonths.trim()}`);
    if (hasScholarship) changedFields.push(`Scholarship → ${body.scholarship.trim()}`);

    await db.$transaction(
      programs.map((program) => {
        const data: Record<string, unknown> = {};

        if (hasEmgs) data.emgsFeeMYR = emgsFeeMYR;
        if (hasMisc) data.miscFeesMYR = miscFeesMYR;
        if (hasEmgs || hasMisc) {
          const resultingEmgs = hasEmgs ? emgsFeeMYR! : program.emgsFeeMYR ?? 3500;
          const resultingMisc = hasMisc ? miscFeesMYR! : program.miscFeesMYR ?? 6000;
          data.totalInitialMYR = resultingEmgs + resultingMisc;
        }
        if (hasIntakes) data.intakeMonths = (body.intakeMonths as string).trim();
        if (hasScholarship) data.scholarship = (body.scholarship as string).trim();

        return db.program.update({ where: { id: program.id }, data });
      })
    );

    await db.auditLog.create({
      data: {
        title: `Bulk Edit: ${programs.length} Programs`,
        action: 'UPDATE',
        target: `${programs.length} Program Records`,
        user: userName,
        details: `Bulk edit applied to ${programs.length} programs. Changed: ${changedFields.join('; ')}.`,
      },
    });

    return NextResponse.json({ success: true, updatedCount: programs.length });
  } catch (error: any) {
    console.error('Failed to bulk update programs:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to bulk update programs.' },
      { status: 500 }
    );
  }
}
