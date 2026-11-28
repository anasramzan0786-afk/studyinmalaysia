import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { slugify } from '@/lib/utils';
import { getAuthSession } from '@/lib/auth';

// Duplicates a program (all fields + semester schedules) so an admin can use
// an existing program as the starting point for a new one. The copy is titled
// "<Title> (Copy)", gets a fresh unique slug, and is NOT featured, so it
// never silently appears in featured spots before it has been edited.
export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required to duplicate programs' }, { status: 403 });
    }
    const userName = session.username || 'Meezab Admin';

    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Program ID is required' }, { status: 400 });
    }

    const original = await db.program.findUnique({
      where: { id },
      include: { semesterSchedules: true },
    });

    if (!original) {
      return NextResponse.json({ error: 'Program not found' }, { status: 404 });
    }

    const copyTitle = `${original.title} (Copy)`;
    const uniqueSlug = `${slugify(copyTitle)}-${Date.now().toString().slice(-4)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const copy = await db.program.create({
      data: {
        slug: uniqueSlug,
        title: copyTitle,
        universityId: original.universityId,
        degreeLevel: original.degreeLevel,
        faculty: original.faculty,
        badgeType: original.badgeType,
        badgeText: original.badgeText,
        duration: original.duration,
        durationYears: original.durationYears,
        intakeMonths: original.intakeMonths,
        scholarship: original.scholarship,
        tuitionMYR: original.tuitionMYR,
        firstYearFeeMYR: original.firstYearFeeMYR,
        secondYearFeeMYR: original.secondYearFeeMYR,
        thirdYearFeeMYR: original.thirdYearFeeMYR,
        fourthYearFeeMYR: original.fourthYearFeeMYR,
        tuitionUSD: original.tuitionUSD,
        emgsFeeMYR: original.emgsFeeMYR,
        miscFeesMYR: original.miscFeesMYR,
        totalInitialMYR: original.totalInitialMYR,
        miscBreakdown: original.miscBreakdown,
        pakistanNotes: original.pakistanNotes,
        description: original.description,
        academicReq: original.academicReq,
        englishReq: original.englishReq,
        minGpa: original.minGpa,
        documentsReq: original.documentsReq,
        featured: false,
        ...(original.semesterSchedules.length > 0
          ? {
              semesterSchedules: {
                create: original.semesterSchedules.map((s) => ({
                  semester: s.semester,
                  tuitionMYR: s.tuitionMYR,
                  miscMYR: s.miscMYR,
                })),
              },
            }
          : {}),
      },
      include: { university: { select: { id: true, name: true } } },
    });

    await db.auditLog.create({
      data: {
        title: `Duplicated Course: ${original.title}`,
        action: 'CREATE',
        target: copy.title,
        user: userName,
        details: `Created copy "${copy.title}" from program ${original.id}.`,
      },
    });

    return NextResponse.json({ success: true, program: copy }, { status: 201 });
  } catch (error: any) {
    console.error('Failed to duplicate program:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to duplicate program.' },
      { status: 500 }
    );
  }
}
