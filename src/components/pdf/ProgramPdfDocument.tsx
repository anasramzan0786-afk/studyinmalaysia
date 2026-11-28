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
import {
  formatMYR,
  formatPKR,
  getFirstYearTuition,
  getTotalFirstYearBudget,
  DEFAULT_MYR_TO_PKR_RATE,
} from '@/lib/utils';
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
const GOLD = '#E8A300';
const GOLD_DARK = '#9A6700';
const INK = '#0f172a';
const SLATE_600 = '#475569';
const SLATE_500 = '#64748b';
const LINE = '#e2e8f0';

const styles = StyleSheet.create({
  page: {
    fontFamily: 'Helvetica',
    fontSize: 9.5,
    color: INK,
    paddingTop: 34,
    paddingBottom: 54,
    paddingHorizontal: 42,
    backgroundColor: '#ffffff',
  },

  // Header — clean white header, logo embedded with its own background
  header: { flexDirection: 'row', alignItems: 'center' },
  logoTile: { width: 62, height: 62, borderRadius: 10, overflow: 'hidden', marginRight: 12 },
  logoImage: { width: 62, height: 62 },
  logoMonogramBox: {
    width: 62,
    height: 62,
    borderRadius: 10,
    backgroundColor: NAVY,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  logoMonogram: { fontSize: 26, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  headerName: { fontSize: 15.5, fontFamily: 'Helvetica-Bold', color: NAVY },
  headerSub: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    color: GOLD_DARK,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  headerCorner: { alignItems: 'flex-end', marginLeft: 12 },
  cornerLabel: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: SLATE_500,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cornerValue: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: INK,
    marginTop: 1,
    marginBottom: 6,
    textAlign: 'right',
  },

  // Divider with a gold segment
  divider: { flexDirection: 'row', marginTop: 14 },
  dividerGold: { width: 72, height: 3, backgroundColor: GOLD },
  dividerRest: { flex: 1, height: 3, backgroundColor: INK },

  // Greeting
  introLine: { fontSize: 10.5, color: INK, marginTop: 14, lineHeight: 1.5 },
  introName: { fontFamily: 'Helvetica-Bold', color: NAVY },

  // Program section
  programSection: { marginTop: 26 },
  levelPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#fef3c7',
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 9,
    marginBottom: 7,
  },
  levelPillText: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: GOLD_DARK,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  programTitle: { fontSize: 16.5, fontFamily: 'Helvetica-Bold', color: INK, lineHeight: 1.25 },
  universityLine: { fontSize: 9.5, color: SLATE_600, marginTop: 4 },
  universityName: { fontFamily: 'Helvetica-Bold', color: INK },

  metaStrip: { flexDirection: 'row', marginTop: 14 },
  metaCol: { marginRight: 34 },
  metaLabel: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: SLATE_500,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  metaValue: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: INK, marginTop: 2 },

  // Fee rows
  sectionLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: SLATE_500,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 2,
  },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  feeLabel: { fontSize: 9.5, color: INK },
  feeSub: { fontSize: 7.5, color: SLATE_500, marginTop: 1 },
  feeValue: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: INK },
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  subtotalLabel: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: INK },
  subtotalValue: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: INK },

  // Single summary box — mirrors the portal program card's budget module:
  // one bordered box, a green header with the complete budget, then the
  // two figures it is made of.
  summaryBox: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    padding: 10,
  },
  summaryHeader: {
    backgroundColor: '#047857',
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  summaryHeaderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  summaryPill: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
    backgroundColor: '#065f46',
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 7,
  },
  summaryAmountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 5,
  },
  summaryAmount: { fontSize: 17, fontFamily: 'Helvetica-Bold', color: '#ffffff' },
  summaryPkr: { fontSize: 9.5, fontFamily: 'Helvetica-Bold', color: '#fde68a', textAlign: 'right' },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingTop: 8,
    paddingHorizontal: 2,
  },
  summaryRowLabel: { fontSize: 9.5, color: SLATE_600 },
  summaryRowValue: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: NAVY, textAlign: 'right' },
  summaryRowPkr: { fontSize: 8, color: SLATE_500, textAlign: 'right', marginTop: 1 },

  // Scholarship note
  scholarshipNote: {
    marginTop: 10,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  scholarshipText: { fontSize: 8.5, color: GOLD_DARK, fontFamily: 'Helvetica-Bold' },

  // Closing
  finePrint: { fontSize: 8, color: SLATE_500, lineHeight: 1.55, marginTop: 26 },
  nextSteps: { fontSize: 8.5, color: SLATE_600, lineHeight: 1.55, marginTop: 8 },
  preparedByLine: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: SLATE_500,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginTop: 14,
  },

  // Footer (fixed on every page)
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 42,
    right: 42,
    borderTopWidth: 1,
    borderTopColor: LINE,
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

function pkrLine(amountMYR: number): string {
  return `IN PKR approx. ${formatPKR(amountMYR)} — at 1 MYR = Rs. ${DEFAULT_MYR_TO_PKR_RATE.toFixed(2)}`;
}

function ProgramSection({ program, index }: { program: PdfProgram; index: number }) {
  // Fee figures come from the shared portal utils — never recomputed here.
  // "First Year Fees" (first-year tuition) and "First Year Budget"
  // (tuition + upfront EMGS/Admin/Bond package) are different figures by design.
  const firstYearFees = getFirstYearTuition(program);
  const totalBudget = getTotalFirstYearBudget(program);
  const emgsFee = program.emgsFeeMYR || 3500;
  const miscFee = program.miscFeesMYR || 6000;
  const upfrontTotal = program.totalInitialMYR || 9500;

  const laterYears: { label: string; value?: number | null }[] = [
    { label: 'Tuition — Year 2', value: program.secondYearFeeMYR },
    { label: 'Tuition — Year 3', value: program.thirdYearFeeMYR },
    { label: 'Tuition — Year 4', value: program.fourthYearFeeMYR },
  ].filter((row) => row.value && row.value > 0);

  const location = program.university.location || program.university.city || '';

  const metaCols: { label: string; value: string }[] = [
    program.degreeLevel ? { label: 'Level', value: program.degreeLevel } : null,
    program.faculty ? { label: 'Field', value: program.faculty } : null,
    program.duration ? { label: 'Duration', value: program.duration } : null,
    { label: 'Currency', value: 'MYR' },
  ].filter(Boolean) as { label: string; value: string }[];

  const scholarshipText = (program.scholarship ?? '').trim().toLowerCase();
  const showScholarship =
    scholarshipText.length > 0 &&
    ![
      'no',
      'none',
      'n/a',
      'na',
      '-',
      'nil',
      '0',
      'not available',
      'no scholarship',
      'no scholarship available',
    ].includes(scholarshipText) &&
    !scholarshipText.startsWith('no ');

  return (
    <View style={styles.programSection}>
      <View wrap={false}>
        {program.degreeLevel ? (
          <View style={styles.levelPill}>
            <Text style={styles.levelPillText}>{program.degreeLevel}</Text>
          </View>
        ) : null}
        <Text style={styles.programTitle}>
          {index + 1}. {program.title}
        </Text>
        <Text style={styles.universityLine}>
          <Text style={styles.universityName}>{program.university.name}</Text>
          {location ? <Text>{`  •  ${location}`}</Text> : null}
        </Text>

        <View style={styles.metaStrip}>
          {metaCols.map((col) => (
            <View key={col.label} style={styles.metaCol}>
              <Text style={styles.metaLabel}>{col.label}</Text>
              <Text style={styles.metaValue}>{col.value}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionLabel}>Programme Fees</Text>
        <View style={styles.feeRow}>
          <Text style={styles.feeLabel}>Full course tuition (all years)</Text>
          <Text style={styles.feeValue}>{formatMYR(program.tuitionMYR)}</Text>
        </View>
        <View style={styles.feeRow}>
          <Text style={styles.feeLabel}>Tuition — Year 1</Text>
          <Text style={styles.feeValue}>{formatMYR(firstYearFees)}</Text>
        </View>
        {laterYears.map((row) => (
          <View key={row.label} style={styles.feeRow}>
            <Text style={styles.feeLabel}>{row.label}</Text>
            <Text style={styles.feeValue}>{formatMYR(row.value)}</Text>
          </View>
        ))}

        <Text style={styles.sectionLabel}>One-Time Charges — First Year</Text>
        <View style={styles.feeRow}>
          <View>
            <Text style={styles.feeLabel}>EMGS processing &amp; eVAL fee</Text>
            <Text style={styles.feeSub}>Before visa approval • Non-refundable</Text>
          </View>
          <Text style={styles.feeValue}>{formatMYR(emgsFee)}</Text>
        </View>
        <View style={styles.feeRow}>
          <View>
            <Text style={styles.feeLabel}>University admin, registration &amp; security bond</Text>
            <Text style={styles.feeSub}>One-time, set by the university</Text>
          </View>
          <Text style={styles.feeValue}>{formatMYR(miscFee)}</Text>
        </View>
        {/* Single summary box — the same shape as the portal program card */}
        <View style={styles.summaryBox}>
          <View style={styles.summaryHeader}>
            <View style={styles.summaryHeaderTop}>
              <Text style={styles.summaryLabel}>First Year Complete Budget</Text>
              <Text style={styles.summaryPill}>Tuition + One-time</Text>
            </View>
            <View style={styles.summaryAmountRow}>
              <Text style={styles.summaryAmount}>{formatMYR(totalBudget)}</Text>
              <Text style={styles.summaryPkr}>{pkrLine(totalBudget)}</Text>
            </View>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryRowLabel}>First Year Tuition Fees</Text>
            <View>
              <Text style={styles.summaryRowValue}>{formatMYR(firstYearFees)}</Text>
              <Text style={styles.summaryRowPkr}>{pkrLine(firstYearFees)}</Text>
            </View>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryRowLabel}>One-time package (EMGS, admin &amp; bond)</Text>
            <Text style={styles.summaryRowValue}>{formatMYR(upfrontTotal)}</Text>
          </View>

          {showScholarship ? (
            <View style={[styles.scholarshipNote, { marginTop: 8 }]}>
              <Text style={styles.scholarshipText}>
                Scholarship / Rebate: {truncate(program.scholarship as string, 220)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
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
        {/* Header */}
        <View style={styles.header}>
          {logoSrc ? (
            <View style={styles.logoTile}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not a DOM img */}
              <Image src={logoSrc} style={styles.logoImage} />
            </View>
          ) : (
            <View style={styles.logoMonogramBox}>
              <Text style={styles.logoMonogram}>M</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.headerName}>{APP_CONFIG.companyName}</Text>
            <Text style={styles.headerSub}>Study in Malaysia — Program Options</Text>
          </View>
          <View style={styles.headerCorner}>
            <Text style={styles.cornerLabel}>Counselor</Text>
            <Text style={styles.cornerValue}>{counselorName}</Text>
            <Text style={styles.cornerLabel}>Date</Text>
            <Text style={[styles.cornerValue, { marginBottom: 0 }]}>{generatedOn}</Text>
          </View>
        </View>
        <View style={styles.divider}>
          <View style={styles.dividerGold} />
          <View style={styles.dividerRest} />
        </View>

        {/* Greeting */}
        <Text style={styles.introLine}>
          <Text style={styles.introName}>
            Dear {studentName?.trim() ? studentName.trim() : 'Student'},
          </Text>
          {'  '}these are options based on your profile.
        </Text>

        {programs.map((program, i) => (
          <ProgramSection key={program.id} program={program} index={i} />
        ))}

        {/* Closing */}
        <Text style={styles.finePrint}>
          These figures are based on the latest information provided by the universities and may
          change between intakes. The confirmed fees will appear on the student&apos;s official
          offer letter. Living costs are not included.
        </Text>
        <Text style={styles.nextSteps}>
          To apply, or to ask anything about these options, message your Meezab counselor on
          WhatsApp at {whatsappDisplay} or email {APP_CONFIG.contactEmail}. Your counselor will
          confirm seat availability and the documents needed for your application.
        </Text>
        <Text style={styles.preparedByLine}>Prepared by {APP_CONFIG.companyName}</Text>

        {/* Footer on every page */}
        <View style={styles.footer} fixed>
          <View style={{ maxWidth: '78%' }}>
            <Text style={styles.footerText}>
              <Text style={styles.footerBrand}>{APP_CONFIG.companyName}</Text>
              {`  •  WhatsApp ${whatsappDisplay}  •  ${APP_CONFIG.officeLocation}`}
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
