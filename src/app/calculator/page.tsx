import React from 'react';
import { db } from '@/lib/db';
import { CalculatorClient, type CalculatorUniversity } from '@/components/calculator/CalculatorClient';

export const metadata = {
  title: 'EMGS & Initial University Cost Calculator | Study Malaysia Portal',
  description:
    'Calculate the exact upfront EMGS, visa and university initial package for Pakistani students at Malaysian universities, with MYR, PKR and USD conversions.',
};

export const revalidate = 60; // Match the other directory pages' ISR cadence

// The calculator reads the live University table (the same server-side
// Prisma path as /universities and /programs), so fee packages edited in
// Admin > Manage Universities show up here automatically. It previously
// rendered from the static src/data/universitiesData.ts snapshot, which
// silently drifted away from the admin data.
export default async function CalculatorPage() {
  let universities: CalculatorUniversity[] = [];

  try {
    universities = await db.university.findMany({
      select: {
        id: true,
        name: true,
        shortName: true,
        type: true,
        qsRank: true,
        location: true,
        logo: true,
        emgsFeeMYR: true,
        miscFeesMYR: true,
        registrationDeposit: true,
        totalInitialMYR: true,
        initialBreakdownNotes: true,
      },
      orderBy: { name: 'asc' },
    });
  } catch (e) {
    console.warn('Prisma DB not available during build – calculator rendered without university data.', e);
  }

  return <CalculatorClient universities={universities} />;
}
