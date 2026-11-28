import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import path from 'path';
import { renderToBuffer } from '@react-pdf/renderer';

import {
  buildProgramPdfElement,
  type PdfProgram,
} from '@/components/pdf/ProgramPdfDocument';
import { getFirstYearTuition, getTotalFirstYearBudget } from '@/lib/utils';

// Fixture data only — no database involved. One rich program (year fees,
// semester schedules, scholarship, requirements) and one minimal program
// (fee figures must be derived by the shared utils, like the live pages do).
const richProgram: PdfProgram = {
  id: 'fixture-rich',
  title: 'Bachelor of Computer Science (Hons)',
  degreeLevel: "Bachelor's Degree",
  faculty: 'School of Computing',
  duration: '3 Years',
  durationYears: 3,
  intakeMonths: 'January, May, September',
  scholarship: '10% merit rebate for Pakistani students',
  tuitionMYR: 60000,
  firstYearFeeMYR: 22000,
  secondYearFeeMYR: 19000,
  thirdYearFeeMYR: 19000,
  emgsFeeMYR: 3500,
  miscFeesMYR: 6000,
  totalInitialMYR: 9500,
  academicReq: 'Intermediate / A-Levels with at least 50% marks',
  englishReq: 'IELTS 5.5 or university English placement test',
  minGpa: '2.0',
  university: { name: 'Example University Malaysia', shortName: 'EUM', location: 'Kuala Lumpur' },
  semesterSchedules: [
    { semester: 'Year 1 Sem 1', tuitionMYR: 11000, miscMYR: 800 },
    { semester: 'Year 1 Sem 2', tuitionMYR: 11000, miscMYR: 800 },
    { semester: 'Year 2 Sem 1', tuitionMYR: 9500, miscMYR: 800 },
    { semester: 'Year 2 Sem 2', tuitionMYR: 9500, miscMYR: 800 },
  ],
};

const minimalProgram: PdfProgram = {
  id: 'fixture-minimal',
  title: 'MBA (Master of Business Administration)',
  degreeLevel: "Master's (Postgraduate)",
  faculty: 'Graduate School of Business',
  duration: '1.5 Years',
  durationYears: 1.5,
  intakeMonths: 'March, August',
  tuitionMYR: 45000,
  university: { name: 'Example University Malaysia', shortName: 'EUM', location: 'Kuala Lumpur' },
  semesterSchedules: [],
};

test('fee utils keep First Year Fees and First Year Budget as different figures', () => {
  // Rich program: explicit first-year fee; budget = fees + upfront package.
  assert.equal(getFirstYearTuition(richProgram), 22000);
  assert.equal(getTotalFirstYearBudget(richProgram), 22000 + 9500);

  // Minimal program: derived from tuition / duration; budget adds the
  // default upfront package (RM 9,500) — the two figures must never match.
  assert.equal(getFirstYearTuition(minimalProgram), 30000);
  assert.equal(getTotalFirstYearBudget(minimalProgram), 30000 + 9500);
});

test('program PDF renders to a valid non-empty PDF buffer', async () => {
  const logoBuffer = readFileSync(path.join(process.cwd(), 'public', 'meezab-square-logo.jpg'));
  const logoSrc = `data:image/jpeg;base64,${logoBuffer.toString('base64')}`;

  const buffer = await renderToBuffer(
    buildProgramPdfElement({
      programs: [richProgram, minimalProgram],
      counselorName: 'Test Counselor',
      studentName: 'Ahmed Raza',
      generatedOn: '28 November 2026',
      logoSrc,
    })
  );

  assert.ok(Buffer.isBuffer(buffer));
  assert.ok(buffer.length > 3000, `expected a substantial PDF, got ${buffer.length} bytes`);
  assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(buffer.subarray(-1024).toString('latin1').includes('%%EOF'));
});

test('program PDF renders without a logo and without a student name', async () => {
  const buffer = await renderToBuffer(
    buildProgramPdfElement({
      programs: [minimalProgram],
      counselorName: 'Test Counselor',
      generatedOn: '28 November 2026',
    })
  );

  assert.ok(buffer.length > 2000, `expected a valid PDF, got ${buffer.length} bytes`);
  assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
});
