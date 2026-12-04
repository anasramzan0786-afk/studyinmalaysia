import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { readFile } from 'fs/promises';
import path from 'path';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { slugify } from '@/lib/utils';
import { buildProgramPdfElement, type PdfProgram } from '@/components/pdf/ProgramPdfDocument';

// PDF generation runs on the Node runtime (fs access for the logo + react-pdf).
export const runtime = 'nodejs';

// One PDF is a student handout, not a catalogue dump — keep it focused.
export const MAX_PDF_PROGRAMS = 10;

// Branded, personalised program PDF for students (Phase 4).
// READ-ONLY: this route never writes to the database and writes no audit log.
// Any logged-in staff member (counselor or admin) may use it. The counselor
// name defaults to the session user; the client may pass an edited display
// name (the plan allows the pre-filled name to be edited before download).
export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: 'Please sign in to download a program PDF.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const { programIds, studentName, counselorName } = (body ?? {}) as {
      programIds?: unknown;
      studentName?: unknown;
      counselorName?: unknown;
    };

    if (
      !Array.isArray(programIds) ||
      programIds.length === 0 ||
      !programIds.every((id) => typeof id === 'string' && id.trim())
    ) {
      return NextResponse.json({ error: 'Select at least one program for the PDF.' }, { status: 400 });
    }

    const uniqueIds = Array.from(new Set(programIds.map((id) => (id as string).trim())));
    if (uniqueIds.length > MAX_PDF_PROGRAMS) {
      return NextResponse.json(
        { error: `A student PDF can include at most ${MAX_PDF_PROGRAMS} programs. Please narrow your selection.` },
        { status: 400 }
      );
    }

    const cleanStudentName =
      typeof studentName === 'string' ? studentName.trim().slice(0, 80) : '';
    const cleanCounselorName =
      (typeof counselorName === 'string' && counselorName.trim().slice(0, 80)) ||
      session.username ||
      'Meezab Admissions Team';

    const records = await db.program.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        university: { select: { name: true, shortName: true, location: true, city: true, qsRank: true } },
        semesterSchedules: true,
      },
    });

    if (records.length === 0) {
      return NextResponse.json({ error: 'None of the selected programs were found.' }, { status: 404 });
    }

    // Keep the counselor's selection order, not the database's return order.
    const byId = new Map(records.map((r) => [r.id, r]));
    const programs = uniqueIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r)) as unknown as PdfProgram[];

    // Embed the Meezab logo; if the file cannot be read the PDF falls back to
    // a text monogram header, so generation never fails over branding.
    let logoSrc: string | undefined;
    try {
      const logoBuffer = await readFile(path.join(process.cwd(), 'public', 'meezab-square-logo.jpg'));
      logoSrc = `data:image/jpeg;base64,${logoBuffer.toString('base64')}`;
    } catch {
      logoSrc = undefined;
    }

    const now = new Date();
    const generatedOn = now.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const pdfBuffer = await renderToBuffer(
      buildProgramPdfElement({
        programs,
        counselorName: cleanCounselorName,
        studentName: cleanStudentName || undefined,
        generatedOn,
        logoSrc,
      })
    );

    const dateSlug = now.toISOString().slice(0, 10);
    const studentSlug = cleanStudentName ? slugify(cleanStudentName) : '';
    const filename = studentSlug
      ? `Meezab-Programs-for-${studentSlug}-${dateSlug}.pdf`
      : `Meezab-Programs-${dateSlug}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(pdfBuffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error: any) {
    console.error('Failed to generate program PDF:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate the PDF. Please try again.' },
      { status: 500 }
    );
  }
}
