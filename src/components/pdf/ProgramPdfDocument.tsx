import React from 'react';
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
  type DocumentProps,
} from '@react-pdf/renderer';
import { formatMYR, formatPKR, getFirstYearTuition, getTotalFirstYearBudget } from '@/lib/utils';
import { APP_CONFIG } from '@/config';

// Data shape the PDF needs for one program. Structurally compatible with the
// Prisma Program record fetched with { university, semesterSchedules } included.
export interface PdfProgram {
  id: string;
  title: string;
  degreeLevel: string;
  faculty?: string | null;
  duration?: string | null;
  durationYears?: number | null;
  intakeMonths?: string | null;
  scholarship?: string | null;
  tuitionMYR: number;
  firstYearFeeMYR?: number | null;
  secondYearFeeMYR?: number | null;
  thirdYearFeeMYR?: number | null;
  fourthYearFeeMYR?: number | null;
  emgsFeeMYR?: number | null;
  miscFeesMYR?: number | null;
  totalInitialMYR?: number | null;
  academicReq?: string | null;
  englishReq?: string | null;
  minGpa?: string | null;
  university: {
    name: string;
    shortName?: string | null;
    location?: string | null;
    city?: string | null;
  };
  semesterSchedules?: { semester: string; tuitionMYR: number; miscMYR: number }[] | null;
}

export interface ProgramPdfDocumentProps {
  programs: PdfProgram[];
  counselorName: string;
  studentName?: string;
  /** Pre-formatted date string, e.g. "28 November 2026" (kept prop-driven so renders are deterministic). */
  generatedOn: string;
  /** Data URI of the Meezab logo; when omitted the header falls back to a text monogram. */
  logoSrc?: string;
}

const NAVY = '#0B2553';
const BLUE = '#3A60A1';
const GOLD = '#E8A300';
const GOLD_DARK = '#9A6700';
const EMERALD = '#047857';
const SLATE_900 = '#0f172a';
const SLATE_600 = '#475569';
const SLATE_500 = '#64748b';
const SLATE_200 = '#e2e8f0';
const SLATE_50 = '#f8fafc';

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    color: SLATE_900,
    paddingTop: 36,
    paddingBottom: 56,
    paddingHorizontal: 42,
    backgroundColor: '#ffffff',
  },

  // Header band
  headerBand: {
    backgroundColor: NAVY,
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  logoImage: { width: 58, height: 58 },
  logoMonogram: { fontSize: 26, fontFamily: 'Helvetica-Bold', color: NAVY },
  headerTitle: { fontSize: 17.5, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  headerSubtitle: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: GOLD,
    marginTop: 3,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  headerTagline: { fontSize: 8.5, color: '#cbd5e1', marginTop: 3 },

  // Meta card
  metaCard: {
    marginTop: 12,
    backgroundColor: SLATE_50,
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  metaItem: { marginRight: 26, marginVertical: 2 },
  metaLabel: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: SLATE_500, textTransform: 'uppercase', letterSpacing: 0.5 },
  metaValue: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: NAVY, marginTop: 1 },

  // Program section
  programSection: { marginTop: 22 },
  programHead: { flexDirection: 'row', alignItems: 'flex-start' },
  numberChip: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginTop: 1,
  },
  numberChipText: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  programTitle: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: NAVY, lineHeight: 1.25 },
  universityLine: { fontSize: 9.5, color: SLATE_600, marginTop: 2 },
  universityName: { fontFamily: 'Helvetica-Bold', color: SLATE_900 },
  metaLine: { fontSize: 8.5, color: SLATE_500, marginTop: 4 },

  // Fees box
  feesBox: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  feesHeading: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    color: BLUE,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.5 },
  feeRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  feeLabel: { fontSize: 9, color: SLATE_600 },
  feeValue: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: SLATE_900 },
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3.5,
    marginTop: 2,
    borderTopWidth: 1,
    borderTopColor: SLATE_200,
  },
  subtotalLabel: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: SLATE_900 },
  subtotalValue: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: '#BA2E34' },

  totalFeesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#eff6ff',
    borderRadius: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginTop: 10,
  },
  totalFeesLabel: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', color: NAVY },
  totalFeesCaption: { fontSize: 7.5, color: SLATE_500, marginTop: 1 },
  totalFeesValue: { fontSize: 12, fontFamily: 'Helvetica-Bold', color: NAVY },

  totalBudgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: EMERALD,
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 6,
  },
  totalBudgetLabel: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  totalBudgetCaption: { fontSize: 7.5, color: '#d1fae5', marginTop: 1 },
  totalBudgetValue: { fontSize: 13, fontFamily: 'Helvetica-Bold', color: '#ffffff', textAlign: 'right' },
  totalBudgetPkr: { fontSize: 8, color: '#d1fae5', textAlign: 'right', marginTop: 1 },

  // Semester schedule
  scheduleHeading: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: NAVY, marginTop: 12, marginBottom: 4 },
  scheduleHeaderRow: {
    flexDirection: 'row',
    backgroundColor: SLATE_50,
    borderBottomWidth: 1,
    borderBottomColor: SLATE_200,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  scheduleRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    paddingVertical: 3.5,
    paddingHorizontal: 8,
  },
  scheduleColSemester: { width: '40%', fontSize: 8.5, color: SLATE_600 },
  scheduleColMoney: { width: '20%', fontSize: 8.5, color: SLATE_900, textAlign: 'right' },
  scheduleColHead: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: SLATE_500, textTransform: 'uppercase' },

  // Notes
  scholarshipBox: {
    marginTop: 10,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  scholarshipText: { fontSize: 8.5, color: GOLD_DARK, fontFamily: 'Helvetica-Bold' },
  reqHeading: { fontSize: 9, fontFamily: 'Helvetica-Bold', color: NAVY, marginTop: 12, marginBottom: 3 },
  reqText: { fontSize: 8.5, color: SLATE_600, lineHeight: 1.45, marginBottom: 2 },
  reqLabel: { fontFamily: 'Helvetica-Bold', color: SLATE_900 },

  // Closing box
  closingBox: {
    marginTop: 26,
    backgroundColor: SLATE_50,
    borderWidth: 1,
    borderColor: SLATE_200,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  closingTitle: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: NAVY, marginBottom: 3 },
  closingText: { fontSize: 8.5, color: SLATE_600, lineHeight: 1.5 },

  // Footer (fixed on every page)
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 42,
    right: 42,
    borderTopWidth: 1,
    borderTopColor: SLATE_200,
    paddingTop: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  footerText: { fontSize: 7.5, color: SLATE_500, lineHeight: 1.4 },
  footerBrand: { fontFamily: 'Helvetica-Bold', color: NAVY },
});

function formatWhatsappDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('92')) {
    return `+92 ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }
  return raw;
}

function truncate(text: string, max: number): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}...` : clean;
}

function ProgramSection({ program, index }: { program: PdfProgram; index: number }) {
  // Fee figures come from the shared portal utils — never recomputed here.
  // "Total First Year Fees" (first-year tuition) and "Total First Year Budget"
  // (tuition + upfront EMGS/Admin/Bond package) are different figures by design.
  const firstYearFees = getFirstYearTuition(program);
  const totalBudget = getTotalFirstYearBudget(program);
  const emgsFee = program.emgsFeeMYR || 3500;
  const miscFee = program.miscFeesMYR || 6000;
  const upfrontTotal = program.totalInitialMYR || 9500;

  const yearFees: { label: string; value?: number | null }[] = [
    { label: 'Tuition — Year 1', value: program.firstYearFeeMYR },
    { label: 'Tuition — Year 2', value: program.secondYearFeeMYR },
    { label: 'Tuition — Year 3', value: program.thirdYearFeeMYR },
    { label: 'Tuition — Year 4', value: program.fourthYearFeeMYR },
  ].filter((row) => row.value && row.value > 0);

  const schedules = program.semesterSchedules ?? [];
  const location = program.university.location || program.university.city || '';

  const metaParts = [
    program.degreeLevel,
    program.duration ? `Duration: ${program.duration}` : null,
    program.intakeMonths ? `Intakes: ${program.intakeMonths}` : null,
    program.faculty ? program.faculty : null,
  ].filter(Boolean) as string[];

  return (
    <View style={styles.programSection}>
      <View wrap={false}>
        <View style={styles.programHead}>
          <View style={styles.numberChip}>
            <Text style={styles.numberChipText}>{index + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.programTitle}>{program.title}</Text>
            <Text style={styles.universityLine}>
              <Text style={styles.universityName}>{program.university.name}</Text>
              {location ? <Text>{`  •  ${location}`}</Text> : null}
            </Text>
          </View>
        </View>
        <Text style={styles.metaLine}>{metaParts.join('   •   ')}</Text>

        {/* Fees */}
        <View style={styles.feesBox}>
          <Text style={styles.feesHeading}>Fees &amp; First-Year Budget</Text>

          <View style={[styles.feeRow, styles.feeRowBorder]}>
            <Text style={styles.feeLabel}>Total Tuition (full course)</Text>
            <Text style={styles.feeValue}>{formatMYR(program.tuitionMYR)}</Text>
          </View>
          {yearFees.map((row) => (
            <View key={row.label} style={[styles.feeRow, styles.feeRowBorder]}>
              <Text style={styles.feeLabel}>{row.label}</Text>
              <Text style={styles.feeValue}>{formatMYR(row.value)}</Text>
            </View>
          ))}

          <View style={[styles.feeRow, styles.feeRowBorder, { marginTop: 4 }]}>
            <Text style={styles.feeLabel}>EMGS Processing &amp; eVAL Fee (one-time)</Text>
            <Text style={styles.feeValue}>{formatMYR(emgsFee)}</Text>
          </View>
          <View style={[styles.feeRow, styles.feeRowBorder]}>
            <Text style={styles.feeLabel}>University Admin, Registration &amp; Security Bond (one-time)</Text>
            <Text style={styles.feeValue}>{formatMYR(miscFee)}</Text>
          </View>
          <View style={styles.subtotalRow}>
            <Text style={styles.subtotalLabel}>Total Upfront Package</Text>
            <Text style={styles.subtotalValue}>{formatMYR(upfrontTotal)}</Text>
          </View>

          <View style={styles.totalFeesRow}>
            <View>
              <Text style={styles.totalFeesLabel}>Total First Year Fees</Text>
              <Text style={styles.totalFeesCaption}>First-year tuition fees</Text>
            </View>
            <Text style={styles.totalFeesValue}>{formatMYR(firstYearFees)}</Text>
          </View>

          <View style={styles.totalBudgetRow}>
            <View>
              <Text style={styles.totalBudgetLabel}>Total First Year Budget</Text>
              <Text style={styles.totalBudgetCaption}>First-year tuition + upfront package (EMGS, admin &amp; bond)</Text>
            </View>
            <View>
              <Text style={styles.totalBudgetValue}>{formatMYR(totalBudget)}</Text>
              <Text style={styles.totalBudgetPkr}>approx. {formatPKR(totalBudget)}</Text>
            </View>
          </View>
        </View>
      </View>

      {schedules.length > 0 && (
        <View>
          <Text style={styles.scheduleHeading}>Semester Fee Schedule</Text>
          <View style={styles.scheduleHeaderRow}>
            <Text style={[styles.scheduleColSemester, styles.scheduleColHead]}>Semester</Text>
            <Text style={[styles.scheduleColMoney, styles.scheduleColHead]}>Tuition</Text>
            <Text style={[styles.scheduleColMoney, styles.scheduleColHead]}>Misc</Text>
            <Text style={[styles.scheduleColMoney, styles.scheduleColHead]}>Total</Text>
          </View>
          {schedules.map((s, i) => (
            <View key={`${s.semester}-${i}`} style={styles.scheduleRow}>
              <Text style={styles.scheduleColSemester}>{s.semester}</Text>
              <Text style={styles.scheduleColMoney}>{formatMYR(s.tuitionMYR)}</Text>
              <Text style={styles.scheduleColMoney}>{formatMYR(s.miscMYR)}</Text>
              <Text style={[styles.scheduleColMoney, { fontFamily: 'Helvetica-Bold' }]}>
                {formatMYR(s.tuitionMYR + s.miscMYR)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {program.scholarship && program.scholarship.trim() && (
        <View style={styles.scholarshipBox}>
          <Text style={styles.scholarshipText}>Scholarship / Rebate: {truncate(program.scholarship, 220)}</Text>
        </View>
      )}

      {(program.academicReq || program.englishReq || program.minGpa) && (
        <View>
          <Text style={styles.reqHeading}>Entry Requirements</Text>
          {program.academicReq && (
            <Text style={styles.reqText}>
              <Text style={styles.reqLabel}>Academic: </Text>
              {truncate(program.academicReq, 420)}
            </Text>
          )}
          {program.englishReq && (
            <Text style={styles.reqText}>
              <Text style={styles.reqLabel}>English: </Text>
              {truncate(program.englishReq, 300)}
            </Text>
          )}
          {program.minGpa && (
            <Text style={styles.reqText}>
              <Text style={styles.reqLabel}>Minimum GPA: </Text>
              {truncate(program.minGpa, 120)}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

export function ProgramPdfDocument({
  programs,
  counselorName,
  studentName,
  generatedOn,
  logoSrc,
}: ProgramPdfDocumentProps) {
  const whatsappDisplay = formatWhatsappDisplay(APP_CONFIG.whatsappNumber);

  return (
    <Document
      title={studentName ? `Meezab Program Options for ${studentName}` : 'Meezab Program Options'}
      author={APP_CONFIG.companyName}
      creator={APP_CONFIG.companyName}
    >
      <Page size="A4" style={styles.page}>
        {/* Header band */}
        <View style={styles.headerBand}>
          <View style={styles.logoBox}>
            {logoSrc ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not a DOM img
              <Image src={logoSrc} style={styles.logoImage} />
            ) : (
              <Text style={styles.logoMonogram}>M</Text>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{APP_CONFIG.companyName}</Text>
            <Text style={styles.headerSubtitle}>Study in Malaysia — Program Options</Text>
            <Text style={styles.headerTagline}>
              Verified programs and fees, prepared from the Meezab admissions portal.
            </Text>
          </View>
        </View>

        {/* Meta card */}
        <View style={styles.metaCard}>
          {studentName ? (
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Prepared for</Text>
              <Text style={styles.metaValue}>{studentName}</Text>
            </View>
          ) : null}
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Prepared by</Text>
            <Text style={styles.metaValue}>{counselorName}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Date</Text>
            <Text style={styles.metaValue}>{generatedOn}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Programs</Text>
            <Text style={styles.metaValue}>{programs.length}</Text>
          </View>
        </View>

        {programs.map((program, i) => (
          <ProgramSection key={program.id} program={program} index={i} />
        ))}

        {/* Closing */}
        <View style={styles.closingBox}>
          <Text style={styles.closingTitle}>Next steps</Text>
          <Text style={styles.closingText}>
            To apply, or to ask anything about these options, message your Meezab counselor on
            WhatsApp at {whatsappDisplay} or email {APP_CONFIG.contactEmail}. Your counselor will
            confirm seat availability, the exact intake deadline and the documents needed for your
            application.
          </Text>
        </View>

        {/* Footer on every page */}
        <View style={styles.footer} fixed>
          <View style={{ maxWidth: '78%' }}>
            <Text style={styles.footerText}>
              <Text style={styles.footerBrand}>{APP_CONFIG.companyName}</Text>
              {`  •  WhatsApp ${whatsappDisplay}  •  ${APP_CONFIG.officeLocation}`}
            </Text>
            <Text style={styles.footerText}>
              Fees are indicative, based on the latest university figures held by Meezab, and are
              confirmed at the time of application.
            </Text>
          </View>
          <Text
            style={styles.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}

/**
 * Builds the React element for renderToBuffer (its type expects a Document
 * element; the wrapper component returns exactly that).
 */
export function buildProgramPdfElement(
  props: ProgramPdfDocumentProps
): React.ReactElement<DocumentProps> {
  return React.createElement(ProgramPdfDocument, props) as React.ReactElement<DocumentProps>;
}
