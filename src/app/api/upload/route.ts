import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { slugify, normalizeDegreeLevel } from '@/lib/utils';
import { getAuthSession } from '@/lib/auth';

interface BulkProgramInput {
  id?: string;
  title: string;
  universityName?: string;
  universityId?: string;
  degreeLevel: string;
  faculty?: string;
  duration?: string;
  intakeMonths?: string;
  tuitionMYR?: number;
  firstYearFeeMYR?: number;
  secondYearFeeMYR?: number;
  thirdYearFeeMYR?: number;
  fourthYearFeeMYR?: number;
  emgsFeeMYR?: number;
  miscFeesMYR?: number;
  totalInitialMYR?: number;
  scholarship?: string;
  academicReq?: string;
  englishReq?: string;
  pakistanNotes?: string;
}

type RowAction = 'create' | 'update' | 'skip';

interface RowOutcome {
  row: number;
  title: string;
  action: RowAction;
  reason?: string;
}

interface ExistingProgramRecord {
  id: string;
  universityId: string;
  title: string;
  slug: string;
  firstYearFeeMYR: number | null;
  secondYearFeeMYR: number | null;
  thirdYearFeeMYR: number | null;
  fourthYearFeeMYR: number | null;
  emgsFeeMYR: number | null;
  miscFeesMYR: number | null;
  totalInitialMYR: number | null;
}

interface PreparedRow {
  item: BulkProgramInput;
  universityId: string;
  rowNumber: number;
  title: string;
  existingProgramId?: string;
  degreeLevel: string;
  degreeLevelProvided: boolean;
  statedTuition?: number; // undefined = tuition column absent/blank in the row
}

// "Present" checks: a field only counts as provided when it carries a real
// value. Blank CSV cells must never overwrite stored data on update.
const hasStr = (v?: string) => typeof v === 'string' && v.trim() !== '';
const hasNum = (v?: number) =>
  v !== undefined && v !== null && (v as unknown) !== '' && Number.isFinite(Number(v));
const numOrUndef = (v?: number) => (hasNum(v) ? Number(v) : undefined);

export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required for bulk upload' }, { status: 403 });
    }

    const body = await request.json();
    const {
      programs,
      allowPartial = true,
      dryRun = false,
    } = body as {
      programs: BulkProgramInput[];
      allowPartial?: boolean;
      dryRun?: boolean;
    };

    if (!Array.isArray(programs) || programs.length === 0) {
      return NextResponse.json({ error: 'No programs provided for upload' }, { status: 400 });
    }

    if (programs.length > 500) {
      return NextResponse.json({ error: 'Bulk upload supports up to 500 program rows per request.' }, { status: 400 });
    }

    // 1. Fetch all existing universities for matching
    const existingUniversities = await db.university.findMany({
      select: { id: true, name: true, shortName: true },
    });

    if (existingUniversities.length === 0) {
      return NextResponse.json(
        { error: 'No universities exist in the database. Please add universities first.' },
        { status: 400 }
      );
    }

    // 2. Fetch existing programs for upsert matching (by ID or by
    // [universityId + normalized title]) plus the stored fee values needed to
    // merge partial updates without wiping fields the CSV left blank.
    const existingPrograms = await db.program.findMany({
      select: {
        id: true,
        universityId: true,
        title: true,
        slug: true,
        firstYearFeeMYR: true,
        secondYearFeeMYR: true,
        thirdYearFeeMYR: true,
        fourthYearFeeMYR: true,
        emgsFeeMYR: true,
        miscFeesMYR: true,
        totalInitialMYR: true,
      },
    });

    const existingById = new Map<string, ExistingProgramRecord>();
    const existingByUniAndTitle = new Map<string, ExistingProgramRecord>();

    for (const p of existingPrograms) {
      existingById.set(p.id, p);
      const key = `${p.universityId}_${p.title.trim().toLowerCase()}`;
      existingByUniAndTitle.set(key, p);
    }

    // Helper to normalize strings for comparison
    const cleanStr = (s?: string) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    const outcomes: RowOutcome[] = [];
    const preparedPrograms: PreparedRow[] = [];

    // ── Prepare phase: validate + match every row (shared by dry-run and
    // the real import, so the preview always matches what import will do) ──
    for (let i = 0; i < programs.length; i++) {
      const item = programs[i];
      const rowNum = i + 1;
      const title = (item.title || '').trim();

      if (!title) {
        outcomes.push({ row: rowNum, title: title || '(untitled)', action: 'skip', reason: 'Title is required.' });
        continue;
      }

      // Check numeric fields
      const numericFields = [
        ['tuitionMYR', item.tuitionMYR],
        ['firstYearFeeMYR', item.firstYearFeeMYR],
        ['secondYearFeeMYR', item.secondYearFeeMYR],
        ['thirdYearFeeMYR', item.thirdYearFeeMYR],
        ['fourthYearFeeMYR', item.fourthYearFeeMYR],
        ['emgsFeeMYR', item.emgsFeeMYR],
        ['miscFeesMYR', item.miscFeesMYR],
        ['totalInitialMYR', item.totalInitialMYR],
      ] as const;

      const invalidNumber = numericFields.find(([, value]) => {
        if (value === undefined || value === null || value === ('' as any)) return false;
        const numericValue = Number(value);
        return !Number.isFinite(numericValue) || numericValue < 0;
      });

      if (invalidNumber) {
        outcomes.push({
          row: rowNum,
          title,
          action: 'skip',
          reason: `"${invalidNumber[0]}" must be a non-negative number.`,
        });
        continue;
      }

      // Resolve University — exact matching only (by id, then by name /
      // shortName, then by normalized alphanumeric name). No substring
      // guessing: an unmatched university skips the row with a clear reason
      // instead of silently landing in the wrong university.
      let matchedUni: { id: string; name: string; shortName: string } | undefined;

      if (item.universityId) {
        matchedUni = existingUniversities.find((u) => u.id === item.universityId);
      }

      if (!matchedUni && item.universityName) {
        const rawTarget = item.universityName.trim();
        const normTarget = cleanStr(rawTarget);

        matchedUni =
          existingUniversities.find(
            (u) =>
              u.name.toLowerCase() === rawTarget.toLowerCase() ||
              u.shortName.toLowerCase() === rawTarget.toLowerCase()
          ) ||
          existingUniversities.find(
            (u) => cleanStr(u.name) === normTarget || cleanStr(u.shortName) === normTarget
          );
      }

      if (!matchedUni) {
        outcomes.push({
          row: rowNum,
          title,
          action: 'skip',
          reason: `University "${item.universityName || 'unspecified'}" not matched.`,
        });
        continue;
      }

      // Detect if this program already exists:
      // Check 1: direct ID match (from exported CSV)
      // Check 2: same university + same title match
      let existingProgramId: string | undefined;
      if (item.id && existingById.has(item.id.trim())) {
        existingProgramId = item.id.trim();
      } else {
        const lookupKey = `${matchedUni.id}_${title.toLowerCase()}`;
        const found = existingByUniAndTitle.get(lookupKey);
        if (found) {
          existingProgramId = found.id;
        }
      }

      // Degree level: respect the level stated in the row. Only when the row
      // leaves it blank do we infer it from the title.
      const rawLevel = (item.degreeLevel || '').trim();
      const degreeLevel = rawLevel || normalizeDegreeLevel(undefined, title);

      const statedTuition = numOrUndef(item.tuitionMYR);

      preparedPrograms.push({
        item,
        universityId: matchedUni.id,
        rowNumber: rowNum,
        title,
        existingProgramId,
        degreeLevel,
        degreeLevelProvided: rawLevel !== '',
        statedTuition,
      });

      outcomes.push({
        row: rowNum,
        title,
        action: existingProgramId ? 'update' : 'create',
      });
    }

    const skippedOutcomes = outcomes.filter((o) => o.action === 'skip');
    const errors = skippedOutcomes.map(
      (o) => `Row ${o.row} (${o.title}): ${o.reason || 'Skipped.'}`
    );
    const createCount = outcomes.filter((o) => o.action === 'create').length;
    const updateCount = outcomes.filter((o) => o.action === 'update').length;

    // ── Dry-run preview: report exactly what an import would do, write
    // nothing, and create no audit entries ──
    if (dryRun) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        totalCount: programs.length,
        createCount,
        updateCount,
        skipCount: skippedOutcomes.length,
        rows: outcomes,
      });
    }

    // Partial import is the default. Only an explicit allowPartial=false
    // keeps the old all-or-nothing behaviour.
    if (skippedOutcomes.length > 0 && !allowPartial) {
      return NextResponse.json(
        {
          error: `Import validation failed with ${skippedOutcomes.length} issue(s). No records were modified. Fix issues or allow partial import.`,
          errors,
          validCount: preparedPrograms.length,
          totalCount: programs.length,
        },
        { status: 400 }
      );
    }

    if (preparedPrograms.length === 0) {
      return NextResponse.json(
        { error: 'No valid programs to process.', errors },
        { status: 400 }
      );
    }

    const transactionOptions = {
      timeout: 60000,
      maxWait: 30000,
    };

    const batchSize = 25;
    const result = { createdCount: 0, updatedCount: 0 };

    for (let batchStart = 0; batchStart < preparedPrograms.length; batchStart += batchSize) {
      const batch = preparedPrograms.slice(batchStart, batchStart + batchSize);
      const batchResult = await db.$transaction(async (transaction) => {
        let createdCount = 0;
        let updatedCount = 0;

        for (const prepared of batch) {
          const { item, universityId, existingProgramId } = prepared;

          const y1 = numOrUndef(item.firstYearFeeMYR);
          const y2 = numOrUndef(item.secondYearFeeMYR);
          const y3 = numOrUndef(item.thirdYearFeeMYR);
          const y4 = numOrUndef(item.fourthYearFeeMYR);
          const anyYearlyProvided = y1 !== undefined || y2 !== undefined || y3 !== undefined || y4 !== undefined;
          const yearlyProvidedTotal = (y1 || 0) + (y2 || 0) + (y3 || 0) + (y4 || 0);

          if (existingProgramId) {
            // ── UPDATE: only fields actually present in the row are written.
            // Blank cells leave the stored values untouched — no boilerplate
            // defaults are ever substituted on update. ──
            const existing = existingById.get(existingProgramId);

            // Merge yearly fees with stored values so a partial fee update
            // (and the rebuilt semester schedule) keeps the other years.
            const mY1 = y1 !== undefined ? y1 : existing?.firstYearFeeMYR ?? undefined;
            const mY2 = y2 !== undefined ? y2 : existing?.secondYearFeeMYR ?? undefined;
            const mY3 = y3 !== undefined ? y3 : existing?.thirdYearFeeMYR ?? undefined;
            const mY4 = y4 !== undefined ? y4 : existing?.fourthYearFeeMYR ?? undefined;

            const data: Record<string, unknown> = {
              title: prepared.title,
              universityId,
            };

            if (prepared.degreeLevelProvided) {
              data.degreeLevel = prepared.degreeLevel;
            }
            if (hasStr(item.faculty)) data.faculty = item.faculty!.trim();
            if (hasStr(item.duration)) {
              data.duration = item.duration!.trim();
              const match = item.duration!.match(/([\d.]+)\s*(?:year|yr)/i);
              if (match) data.durationYears = parseFloat(match[1]);
            }
            if (hasStr(item.intakeMonths)) data.intakeMonths = item.intakeMonths!.trim();
            if (hasStr(item.scholarship)) data.scholarship = item.scholarship!.trim();
            if (hasStr(item.academicReq)) data.academicReq = item.academicReq!.trim();
            if (hasStr(item.englishReq)) data.englishReq = item.englishReq!.trim();
            if (hasStr(item.pakistanNotes)) data.pakistanNotes = item.pakistanNotes!.trim();

            // Tuition: only when the row states a positive value. (The old
            // "0 means recompute from yearly fees" auto-fix is create-only
            // now — on update it could shrink tuition to a partial sum.)
            if (prepared.statedTuition !== undefined && prepared.statedTuition > 0) {
              data.tuitionMYR = prepared.statedTuition;
              data.tuitionUSD = Math.round(prepared.statedTuition / 4.45);
            }

            if (anyYearlyProvided) {
              data.firstYearFeeMYR = mY1 || null;
              data.secondYearFeeMYR = mY2 || null;
              data.thirdYearFeeMYR = mY3 || null;
              data.fourthYearFeeMYR = mY4 || null;
            }

            // Upfront package: recompute the total only when one of its parts
            // (or an explicit total) is part of this row, merging with the
            // stored values for the parts the row leaves blank.
            const emgsProvided = numOrUndef(item.emgsFeeMYR);
            const miscProvided = numOrUndef(item.miscFeesMYR);
            const totalProvided = numOrUndef(item.totalInitialMYR);
            if (emgsProvided !== undefined) data.emgsFeeMYR = emgsProvided;
            if (miscProvided !== undefined) data.miscFeesMYR = miscProvided;
            if (totalProvided !== undefined) {
              data.totalInitialMYR = totalProvided;
            } else if (emgsProvided !== undefined || miscProvided !== undefined) {
              const effEmgs = emgsProvided !== undefined ? emgsProvided : existing?.emgsFeeMYR ?? 3500;
              const effMisc = miscProvided !== undefined ? miscProvided : existing?.miscFeesMYR ?? 6000;
              data.totalInitialMYR = effEmgs + effMisc;
            }

            await transaction.program.update({
              where: { id: existingProgramId },
              data,
            });

            // Rebuild the semester schedule only when yearly fees were part
            // of this row (same rule as the single-program PUT), using the
            // merged yearly values so untouched years survive.
            if (anyYearlyProvided) {
              await transaction.semesterSchedule.deleteMany({
                where: { programId: existingProgramId },
              });

              const effMisc =
                miscProvided !== undefined ? miscProvided : existing?.miscFeesMYR ?? 6000;
              const scheduleList: { programId: string; semester: string; tuitionMYR: number; miscMYR: number }[] = [];
              if (mY1 && mY1 > 0) scheduleList.push({ programId: existingProgramId, semester: 'Year 1', tuitionMYR: mY1, miscMYR: effMisc });
              if (mY2 && mY2 > 0) scheduleList.push({ programId: existingProgramId, semester: 'Year 2', tuitionMYR: mY2, miscMYR: 1600 });
              if (mY3 && mY3 > 0) scheduleList.push({ programId: existingProgramId, semester: 'Year 3', tuitionMYR: mY3, miscMYR: 1600 });
              if (mY4 && mY4 > 0) scheduleList.push({ programId: existingProgramId, semester: 'Year 4', tuitionMYR: mY4, miscMYR: 1600 });

              if (scheduleList.length > 0) {
                await transaction.semesterSchedule.createMany({ data: scheduleList });
              }
            }

            updatedCount++;
          } else {
            // ── CREATE: defaults for blank fields are fine here — there is
            // no stored data to protect. ──
            let tuition = prepared.statedTuition || 0;
            if (tuition === 0 && yearlyProvidedTotal > 0) {
              tuition = yearlyProvidedTotal;
            }

            const emgs = numOrUndef(item.emgsFeeMYR) ?? 3500;
            const misc = numOrUndef(item.miscFeesMYR) ?? 6000;
            const initial = numOrUndef(item.totalInitialMYR) ?? emgs + misc;

            let parsedYears = 3;
            if (item.duration) {
              const match = item.duration.match(/([\d.]+)\s*(?:year|yr)/i);
              if (match) parsedYears = parseFloat(match[1]);
            }

            const scheduleList: { semester: string; tuitionMYR: number; miscMYR: number }[] = [];
            if (y1 && y1 > 0) scheduleList.push({ semester: 'Year 1', tuitionMYR: y1, miscMYR: misc });
            if (y2 && y2 > 0) scheduleList.push({ semester: 'Year 2', tuitionMYR: y2, miscMYR: 1600 });
            if (y3 && y3 > 0) scheduleList.push({ semester: 'Year 3', tuitionMYR: y3, miscMYR: 1600 });
            if (y4 && y4 > 0) scheduleList.push({ semester: 'Year 4', tuitionMYR: y4, miscMYR: 1600 });

            const uniqueSlug = `${slugify(prepared.title)}-${Date.now().toString().slice(-4)}-${prepared.rowNumber}`;
            await transaction.program.create({
              data: {
                slug: uniqueSlug,
                title: prepared.title,
                universityId,
                degreeLevel: prepared.degreeLevel,
                faculty: hasStr(item.faculty) ? item.faculty!.trim() : 'General Studies',
                duration: hasStr(item.duration) ? item.duration!.trim() : '3 Years (Full-time)',
                durationYears: parsedYears,
                intakeMonths: hasStr(item.intakeMonths) ? item.intakeMonths!.trim() : 'January, May, September',
                scholarship: hasStr(item.scholarship) ? item.scholarship!.trim() : 'Standard Pricing',
                tuitionMYR: tuition,
                firstYearFeeMYR: y1 || null,
                secondYearFeeMYR: y2 || null,
                thirdYearFeeMYR: y3 || null,
                fourthYearFeeMYR: y4 || null,
                tuitionUSD: Math.round(tuition / 4.45),
                emgsFeeMYR: emgs,
                miscFeesMYR: misc,
                totalInitialMYR: initial,
                academicReq: hasStr(item.academicReq) ? item.academicReq!.trim() : 'Standard academic entry requirements apply.',
                englishReq: hasStr(item.englishReq) ? item.englishReq!.trim() : 'IELTS 5.5 - 6.0 or English placement certificate.',
                pakistanNotes: hasStr(item.pakistanNotes)
                  ? item.pakistanNotes!.trim()
                  : `Upfront initial package: RM ${initial.toLocaleString()}.`,
                ...(scheduleList.length > 0
                  ? {
                      semesterSchedules: {
                        create: scheduleList,
                      },
                    }
                  : {}),
              },
            });
            createdCount++;
          }
        }

        await transaction.auditLog.create({
          data: {
            title: `Bulk Sync: ${createdCount} Created, ${updatedCount} Updated`,
            action: 'BATCH_IMPORT',
            target: `${createdCount + updatedCount} Program Records`,
            details: `Smart Upsert executed via Bulk Uploader. Created: ${createdCount}, Updated: ${updatedCount}.`,
          },
        });

        return { createdCount, updatedCount };
      }, transactionOptions);

      result.createdCount += batchResult.createdCount;
      result.updatedCount += batchResult.updatedCount;
    }

    return NextResponse.json({
      success: true,
      importedCount: result.createdCount + result.updatedCount,
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
      skippedCount: skippedOutcomes.length,
      skipped: skippedOutcomes.map((o) => ({ row: o.row, title: o.title, reason: o.reason || 'Skipped.' })),
      errors,
    });
  } catch (error: any) {
    console.error('Bulk upload server error:', error);
    return NextResponse.json({ error: error.message || 'Server error processing bulk upload' }, { status: 500 });
  }
}
