import React from 'react';
import { existsSync } from 'fs';
import path from 'path';
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
  Font,
  Svg,
  Path,
  Circle,
  type DocumentProps,
} from '@react-pdf/renderer';
import { formatMYR, formatPKR, getFirstYearTuition, getTotalFirstYearBudget } from '@/lib/utils';
import { APP_CONFIG } from '@/config';

// Brand font: Poppins — the clean geometric sans used on www.meezabfuture.com.
// Registered from the TTFs in public/fonts (Google Fonts). If the files cannot
// be found, the document falls back to Helvetica so PDF generation never
// fails over branding.
const POPPINS_DIR = path.join(process.cwd(), 'public', 'fonts');
const POPPINS_FILES = {
  regular: path.join(POPPINS_DIR, 'Poppins-Regular.ttf'),
  medium: path.join(POPPINS_DIR, 'Poppins-Medium.ttf'),
  semibold: path.join(POPPINS_DIR, 'Poppins-SemiBold.ttf'),
  bold: path.join(POPPINS_DIR, 'Poppins-Bold.ttf'),
};
let hasPoppins = Object.values(POPPINS_FILES).every((file) => {
  try {
    return existsSync(file);
  } catch {
    return false;
  }
});
if (hasPoppins) {
  try {
    Font.register({
      family: 'Poppins',
      fonts: [
        { src: POPPINS_FILES.regular, fontWeight: 400 },
        { src: POPPINS_FILES.medium, fontWeight: 500 },
        { src: POPPINS_FILES.semibold, fontWeight: 600 },
        { src: POPPINS_FILES.bold, fontWeight: 700 },
      ],
    });
    // Alias so existing "bold family" styles map to the real Poppins Bold face.
    Font.register({ family: 'Poppins-Bold', src: POPPINS_FILES.bold });
  } catch {
    hasPoppins = false;
  }
}
const SANS = hasPoppins ? 'Poppins' : 'Helvetica';
const SANS_BOLD = hasPoppins ? 'Poppins-Bold' : 'Helvetica-Bold';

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
    qsRank?: string | null;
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

// Brand palette sampled from www.meezabfuture.com (2026-12-03).
const NAVY = '#283F95'; // website primary royal blue
const MED_BLUE = '#3A60A1'; // website secondary blue
const FOOTER_NAVY = '#2A476F'; // website footer navy
const RED = '#B8262F'; // website CTA red
const RED_BAR = '#BA2E34'; // website top information bar
const GOLD = '#E8A300';
const GOLD_DARK = '#9A6700';
const INK = '#0f172a';
const SLATE_600 = '#475569';
const SLATE_500 = '#64748b';
const LINE = '#e2e8f0';

const styles = StyleSheet.create({
  page: {
    fontFamily: SANS,
    fontSize: 9.5,
    color: INK,
    paddingTop: 34,
    paddingBottom: 54,
    paddingHorizontal: 42,
    backgroundColor: '#ffffff',
  },

  // Thin red top bar, echoing the website's top information bar
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    backgroundColor: RED_BAR,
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
  logoMonogram: { fontSize: 26, fontFamily: SANS_BOLD, color: '#ffffff' },
  headerName: { fontSize: 15.5, fontFamily: SANS_BOLD, color: NAVY },
  headerSub: {
    fontSize: 8,
    fontFamily: SANS_BOLD,
    color: GOLD_DARK,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  headerCorner: { alignItems: 'flex-end', marginLeft: 12 },
  cornerLabel: {
    fontSize: 6.5,
    fontFamily: SANS_BOLD,
    color: SLATE_500,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  cornerValue: {
    fontSize: 9,
    fontFamily: SANS_BOLD,
    color: INK,
    marginTop: 1,
    marginBottom: 6,
    textAlign: 'right',
  },

  // Divider with a gold segment
  divider: { flexDirection: 'row', marginTop: 14 },
  dividerGold: { width: 72, height: 3, backgroundColor: GOLD },
  dividerRest: { flex: 1, height: 3, backgroundColor: NAVY },

  // Greeting
  introLine: { fontSize: 10.5, color: INK, marginTop: 14, lineHeight: 1.5 },
  introName: { fontFamily: SANS_BOLD, color: NAVY },

  // Program section
  programSection: { marginTop: 26 },
  levelPill: {
    alignSelf: 'flex-start',
    backgroundColor: RED,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 9,
    marginBottom: 7,
  },
  levelPillText: {
    fontSize: 7.5,
    fontFamily: SANS_BOLD,
    color: '#ffffff',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  programTitle: { fontSize: 16.5, fontFamily: SANS_BOLD, color: NAVY, lineHeight: 1.25 },
  universityLine: { fontSize: 9.5, color: SLATE_600, marginTop: 4 },
  universityName: { fontFamily: SANS_BOLD, color: INK },
  qsLine: { fontSize: 8, color: SLATE_600, marginTop: 3 },
  qsLabel: {
    fontFamily: SANS_BOLD,
    color: GOLD_DARK,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },

  metaStrip: { flexDirection: 'row', marginTop: 14 },
  metaCol: { marginRight: 34 },
  metaLabel: {
    fontSize: 6.5,
    fontFamily: SANS_BOLD,
    color: SLATE_500,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  metaValue: { fontSize: 9.5, fontFamily: SANS_BOLD, color: INK, marginTop: 2 },

  // Fee rows
  sectionLabel: {
    fontSize: 7.5,
    fontFamily: SANS_BOLD,
    color: GOLD_DARK,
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
  feeValue: { fontSize: 9.5, fontFamily: SANS_BOLD, color: INK },
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  subtotalLabel: { fontSize: 9.5, fontFamily: SANS_BOLD, color: INK },
  subtotalValue: { fontSize: 9.5, fontFamily: SANS_BOLD, color: INK },

  // Single summary box — mirrors the portal program card's budget module:
  // one bordered box, a royal-blue header with the complete budget, then the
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
    backgroundColor: NAVY,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  summaryHeaderTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: {
    fontSize: 8.5,
    fontFamily: SANS_BOLD,
    color: '#ffffff',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  summaryPill: {
    fontSize: 7,
    fontFamily: SANS_BOLD,
    color: '#ffffff',
    backgroundColor: MED_BLUE,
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
  summaryAmount: { fontSize: 17, fontFamily: SANS_BOLD, color: '#ffffff' },
  summaryPkr: { fontSize: 9.5, fontFamily: SANS_BOLD, color: '#fde68a', textAlign: 'right' },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingTop: 8,
    paddingHorizontal: 2,
  },
  summaryRowLabel: { fontSize: 9.5, color: SLATE_600 },
  summaryRowValue: { fontSize: 10, fontFamily: SANS_BOLD, color: NAVY, textAlign: 'right' },
  summaryRowPkr: { fontSize: 8, color: SLATE_500, textAlign: 'right', marginTop: 1 },

  // Scholarship band — full-width highlight above the summary box, so the
  // scholarship reads as a headline part of the offer, not a footnote.
  scholarshipBand: {
    marginTop: 12,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: GOLD,
    borderLeftWidth: 4,
    borderLeftColor: GOLD,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  scholarshipBandText: { fontSize: 10.5, fontFamily: SANS_BOLD, color: INK, lineHeight: 1.4 },
  scholarshipBandLabel: { fontSize: 10.5, fontFamily: SANS_BOLD, color: GOLD_DARK },

  // Closing
  finePrint: { fontSize: 8, color: SLATE_500, lineHeight: 1.55, marginTop: 26 },
  nextSteps: { fontSize: 8.5, color: SLATE_600, lineHeight: 1.55, marginTop: 8 },
  preparedByLine: {
    fontSize: 7.5,
    fontFamily: SANS_BOLD,
    color: SLATE_500,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginTop: 14,
  },

  // Footer (fixed on every page) — dark navy band echoing the website footer
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 42,
    right: 42,
    height: 34,
    paddingHorizontal: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  // Navy background layer inside the fixed footer (explicit footer height):
  // a backgroundColor on the fixed element itself makes @react-pdf paint it
  // across the whole page, so the colour sits on this inset layer instead.
  footerBandBg: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: FOOTER_NAVY,
    borderRadius: 8,
  },
  footerText: { fontSize: 7.5, color: '#ffffff', lineHeight: 1.4 },
  footerBrand: { fontFamily: SANS_BOLD, color: '#ffffff' },
  footerLeft: { flexDirection: 'row', alignItems: 'center', maxWidth: '78%' },
  footerPin: { marginRight: 3 },
});

// Footer head-office line for the PDF only: Anas asked for the Lahore head
// office here, so this string lives in the PDF component — APP_CONFIG and the
// portal pages keep their own officeLocation untouched.
const PDF_FOOTER_HEAD_OFFICE = 'Head Office: 29-J3, Johar Town, Lahore';

/**
 * Small red location pin for the footer, drawn as vector shapes (the PDF
 * fonts carry no pin glyph). The centre hole is filled with the footer navy
 * so it reads as punched out of the pin on the dark band.
 */
function LocationPin() {
  return (
    <Svg width={8} height={8} viewBox="0 0 24 24" style={styles.footerPin}>
      <Path
        fill={RED}
        d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
      />
      <Circle cx={12} cy={9} r={2.5} fill={FOOTER_NAVY} />
    </Svg>
  );
}

function truncate(text: string, max: number): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}...` : clean;
}

function pkrLine(amountMYR: number): string {
  return `IN PKR approx. ${formatPKR(amountMYR)}`;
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
        {program.university.qsRank?.trim() ? (
          <Text style={styles.qsLine}>
            <Text style={styles.qsLabel}>QS Ranking: </Text>
            {program.university.qsRank.trim()}
          </Text>
        ) : null}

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
          <Text style={styles.feeLabel}>Tuition — Year 1</Text>
          <Text style={styles.feeValue}>{formatMYR(firstYearFees)}</Text>
        </View>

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
        {showScholarship ? (
          <View style={styles.scholarshipBand}>
            <Text style={styles.scholarshipBandText}>
              <Text style={styles.scholarshipBandLabel}>SCHOLARSHIP: </Text>
              {truncate(program.scholarship as string, 220)}
            </Text>
          </View>
        ) : null}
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
  return (
    <Document
      title={studentName ? `Meezab Program Options for ${studentName}` : 'Meezab Program Options'}
      author={APP_CONFIG.companyName}
      creator={APP_CONFIG.companyName}
    >
      <Page size="A4" style={styles.page}>
        {/* Red top bar, echoing the website's top information bar */}
        <View style={styles.topBar} fixed />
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
          To apply, or to ask anything about these options, message your Meezab counselor. Your
          counselor will confirm seat availability and the documents needed for your application.
        </Text>
        <Text style={styles.preparedByLine}>Prepared by {APP_CONFIG.companyName}</Text>

        {/* Footer on every page */}
        <View style={styles.footer} fixed>
          <View style={styles.footerBandBg} />
          <View style={styles.footerLeft}>
            <Text style={styles.footerText}>
              <Text style={styles.footerBrand}>{APP_CONFIG.companyName}</Text>
              {'  •  '}
            </Text>
            <LocationPin />
            <Text style={styles.footerText}>{PDF_FOOTER_HEAD_OFFICE}</Text>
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
