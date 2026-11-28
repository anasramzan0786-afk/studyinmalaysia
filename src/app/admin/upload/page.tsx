'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import Papa from 'papaparse';
import { 
  UploadCloud, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  Trash2, 
  ArrowRight,
  Database,
  ScanLine,
  Layers,
  RefreshCw,
  HelpCircle,
  Filter,
  Check,
  AlertTriangle,
  Info,
  ChevronDown,
  Search,
  Image as ImageIcon,
  Loader2,
  X,
  FileCheck
} from 'lucide-react';
import { formatMYR, normalizeDegreeLevel } from '@/lib/utils';

interface ParsedRow {
  id: string; // internal tracking id
  programDbId?: string; // actual database id if existing record
  title: string;
  universityName: string;
  universityId?: string;
  degreeLevel: string;
  faculty: string;
  duration: string;
  intakeMonths: string;
  tuitionMYR: number;
  firstYearFeeMYR?: number;
  secondYearFeeMYR?: number;
  thirdYearFeeMYR?: number;
  fourthYearFeeMYR?: number;
  emgsFeeMYR: number;
  miscFeesMYR: number;
  totalInitialMYR: number;
  scholarship?: string;
  academicReq?: string;
  englishReq?: string;
  pakistanNotes?: string;
  // Validation status
  status: 'valid' | 'warning' | 'error';
  issues: string[];
}

interface UniversityOption {
  id: string;
  name: string;
  shortName: string;
}

interface PreviewRowOutcome {
  row: number;
  title: string;
  action: 'create' | 'update' | 'skip';
  reason?: string;
}

interface SkippedRowReport {
  row: number;
  title: string;
  reason: string;
}

// Compact guidance shown on the CSV File and Paste tabs (Importer v2)
function CsvHelpBlock() {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs text-slate-600">
      <p className="font-bold text-slate-800 flex items-center gap-1.5">
        <Info className="w-3.5 h-3.5 text-blue-600" />
        <span>Required columns &amp; import rules</span>
      </p>
      <p>
        <strong className="text-slate-700">Required:</strong>{' '}
        <code className="font-mono text-[11px]">title</code>,{' '}
        <code className="font-mono text-[11px]">universityName</code>,{' '}
        <code className="font-mono text-[11px]">degreeLevel</code>.{' '}
        <strong className="text-slate-700">Optional:</strong>{' '}
        <code className="font-mono text-[11px]">
          faculty, duration, intakeMonths, tuitionMYR, firstYearFeeMYR, secondYearFeeMYR, thirdYearFeeMYR,
          fourthYearFeeMYR, emgsFeeMYR, miscFeesMYR, totalInitialMYR, scholarship, academicReq, englishReq,
          pakistanNotes
        </code>{' '}
        (plus <code className="font-mono text-[11px]">id</code> when re-importing an export).
      </p>
      <p className="font-mono text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-2 overflow-x-auto whitespace-nowrap">
        Bachelor of Computer Science (Hons),Lincoln University College (LUC),Bachelor&apos;s Degree,School of
        Computing,3 Years,&quot;January, May, September&quot;,60000,20000,20000,20000,0,3500,7500,11000,Merit
        Discount,Min 50% in FSc,IELTS 5.5,Payable on eVAL approval
      </p>
      <ul className="list-disc list-inside space-y-0.5">
        <li>
          <strong className="text-slate-700">No duplicates:</strong> a row whose university + title match an
          existing program <em>updates</em> that program instead of creating a copy.
        </li>
        <li>
          <strong className="text-slate-700">Blank = untouched:</strong> on update, empty cells leave the stored
          values unchanged — only the columns you fill in are written.
        </li>
        <li>
          <strong className="text-slate-700">University names must match exactly</strong> (see “Valid Universities
          List” above); unmatched rows are skipped and reported, never guessed.
        </li>
        <li>
          Use <strong className="text-slate-700">Preview Import</strong> before importing to see exactly which
          rows will be created, updated or skipped.
        </li>
      </ul>
    </div>
  );
}

export default function BulkUploadPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsedData, setParsedData] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [importResult, setImportResult] = useState<{
    success: boolean;
    importedCount: number;
    createdCount?: number;
    updatedCount?: number;
    skippedCount?: number;
    errors: string[];
    skipped?: SkippedRowReport[];
  } | null>(null);
  const [previewResult, setPreviewResult] = useState<{
    createCount: number;
    updateCount: number;
    skipCount: number;
    rows: PreviewRowOutcome[];
  } | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [activeTab, setActiveTab] = useState<'import' | 'export'>('import');
  const [uploadMode, setUploadMode] = useState<'ai' | 'file' | 'text'>('ai');

  // AI Document Upload State (PDF & Pictures)
  const docFileInputRef = useRef<HTMLInputElement>(null);
  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);
  const [analyzingStep, setAnalyzingStep] = useState('');
  const [aiTargetUniId, setAiTargetUniId] = useState<string>('');
  const [aiCustomInstructions, setAiCustomInstructions] = useState('');
  const [aiExtractError, setAiExtractError] = useState<string | null>(null);
  const [aiExtractSuccessMsg, setAiExtractSuccessMsg] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Universities list for resolution & dropdown selection
  const [universities, setUniversities] = useState<UniversityOption[]>([]);
  const [isLoadingUniversities, setIsLoadingUniversities] = useState(true);

  // Export State
  const [exportUniId, setExportUniId] = useState<string>('All');
  const [exportDegreeLevel, setExportDegreeLevel] = useState<string>('All');
  const [isExporting, setIsExporting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ParsedRow['status']>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const rowsPerPage = 15;

  useEffect(() => {
    if (!editingRowId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEditingRowId(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [editingRowId]);

  // Fetch universities on mount
  useEffect(() => {
    fetch('/api/universities')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.universities)) {
          setUniversities(data.universities);
        }
      })
      .catch((err) => console.error('Failed to load universities:', err))
      .finally(() => setIsLoadingUniversities(false));
  }, []);

  // Helper to match university against list
  const matchUniversity = (rawName: string): UniversityOption | undefined => {
    if (!rawName || !universities.length) return undefined;
    const target = rawName.trim().toLowerCase();
    const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanTarget = clean(target);

    // 1. Direct name or shortName
    let found = universities.find(
      (u) => u.name.toLowerCase() === target || u.shortName.toLowerCase() === target
    );
    if (found) return found;

    // 2. Clean alphanumeric match
    found = universities.find(
      (u) => clean(u.name) === cleanTarget || clean(u.shortName) === cleanTarget
    );
    if (found) return found;

    // 3. Substring match
    const candidates = universities.filter((u) => {
      const uNameClean = clean(u.name);
      const uShortClean = clean(u.shortName);
      return (
        uNameClean.includes(cleanTarget) ||
        cleanTarget.includes(uShortClean) ||
        (uShortClean.length >= 3 && cleanTarget.includes(uShortClean))
      );
    });

    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      return candidates.sort(
        (a, b) => Math.abs(a.name.length - target.length) - Math.abs(b.name.length - target.length)
      )[0];
    }

    return undefined;
  };

  // Validate a row
  const validateRow = (row: Omit<ParsedRow, 'status' | 'issues'>): { status: 'valid' | 'warning' | 'error'; issues: string[] } => {
    const issues: string[] = [];
    let isError = false;

    if (!row.title.trim()) {
      issues.push('Program title is required');
      isError = true;
    }

    const matched = matchUniversity(row.universityName);
    if (!matched) {
      issues.push(`Unknown university "${row.universityName || 'empty'}"`);
      isError = true;
    }

    if (!row.degreeLevel.trim()) {
      issues.push('Degree level is required');
      isError = true;
    }

    const feeFields: Array<[string, number | undefined]> = [
      ['Total tuition', row.tuitionMYR],
      ['1st year fee', row.firstYearFeeMYR],
      ['2nd year fee', row.secondYearFeeMYR],
      ['3rd year fee', row.thirdYearFeeMYR],
      ['4th year fee', row.fourthYearFeeMYR],
      ['EMGS fee', row.emgsFeeMYR],
      ['Other fees', row.miscFeesMYR],
      ['Total upfront', row.totalInitialMYR],
    ];
    for (const [label, value] of feeFields) {
      if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
        issues.push(`${label} must be a non-negative number`);
        isError = true;
      }
    }

    const yearlySum = (row.firstYearFeeMYR || 0) + (row.secondYearFeeMYR || 0) + (row.thirdYearFeeMYR || 0) + (row.fourthYearFeeMYR || 0);
    if (row.tuitionMYR <= 0 && yearlySum <= 0) {
      issues.push('Tuition fee is 0 or unspecified');
    }

    if (yearlySum > 0 && row.tuitionMYR > 0 && Math.abs(yearlySum - row.tuitionMYR) > 1) {
      issues.push(`Yearly sum (${yearlySum}) differs from total tuition (${row.tuitionMYR})`);
    }

    if (isError) return { status: 'error', issues };
    if (issues.length > 0) return { status: 'warning', issues };
    return { status: 'valid', issues: [] };
  };

  // Re-run validation whenever rows or universities change
  const revalidateRows = (rows: ParsedRow[]): ParsedRow[] => {
    return rows.map((r) => {
      const val = validateRow(r);
      const matched = matchUniversity(r.universityName);
      return {
        ...r,
        universityId: matched?.id,
        status: val.status,
        issues: val.issues,
      };
    });
  };

  // Sample CSV Template for user to download
  const downloadSampleTemplate = () => {
    const headers = [
      'title',
      'universityName',
      'degreeLevel',
      'faculty',
      'duration',
      'intakeMonths',
      'tuitionMYR',
      'firstYearFeeMYR',
      'secondYearFeeMYR',
      'thirdYearFeeMYR',
      'fourthYearFeeMYR',
      'emgsFeeMYR',
      'miscFeesMYR',
      'totalInitialMYR',
      'scholarship',
      'academicReq',
      'englishReq',
      'pakistanNotes',
    ];

    // Pick top universities as clean examples
    const sampleUni1 = universities[0]?.name || 'Lincoln University College (LUC)';
    const sampleUni2 = universities[1]?.name || 'Asia Pacific University (APU)';

    const sampleRows = [
      [
        'Bachelor of Computer Science (Hons) (Cyber Security)',
        sampleUni1,
        "Bachelor's Degree",
        'Faculty of Computer Science',
        '3 Years',
        'January, May, September',
        '60000',
        '20000',
        '20000',
        '20000',
        '0',
        '3500',
        '7500',
        '11000',
        'Merit Discount Available',
        'FSc (Pre-Eng/ICS) min 50% or C grade in Math',
        'IELTS 5.5 or English medium letter',
        'Payable upon eVAL approval: RM 11,000',
      ],
      [
        'Bachelor of Science (Hons) in Artificial Intelligence',
        sampleUni2,
        "Bachelor's Degree",
        'School of Computing',
        '3 Years',
        'February, May, September',
        '98000',
        '32000',
        '33000',
        '33000',
        '0',
        '3500',
        '6500',
        '10000',
        'Dual Degree with De Montfort UK',
        'FSc with minimum 55% in Mathematics',
        'IELTS 6.0',
        'Total initial non-tuition payment is RM 10,000',
      ],
      [
        'Master of Business Administration (Global Healthcare)',
        sampleUni1,
        "Master's (Postgraduate)",
        'Faculty of Business',
        '1.5 Years',
        'January, May, October',
        '36000',
        '24000',
        '12000',
        '0',
        '0',
        '3500',
        '7500',
        '11000',
        'Executive Weekend Track',
        'Recognized 16-Year Bachelor degree with min 2.50 CGPA',
        'IELTS 6.0 or exemption letter',
        'Fast eVAL approval for postgraduate track',
      ],
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...sampleRows.map((e) => e.map((val) => `"${val.replace(/"/g, '""')}"`).join(','))].join(
        '\r\n'
      );

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'meezab_courses_upload_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Download reference list of universities
  const downloadUniversitiesReference = () => {
    if (universities.length === 0) return;
    const headers = ['University Name', 'Short Name / Code'];
    const rows = universities.map((u) => [`"${u.name.replace(/"/g, '""')}"`, `"${u.shortName.replace(/"/g, '""')}"`]);
    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'registered_universities_reference.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Trigger Bulk Export
  const handleExportPrograms = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      if (exportUniId !== 'All') params.append('universityId', exportUniId);
      if (exportDegreeLevel !== 'All') params.append('degreeLevel', exportDegreeLevel);

      const response = await fetch(`/api/programs/export?${params.toString()}`);
      if (!response.ok) {
        throw new Error('Failed to export programs');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `meezab_programs_export_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      alert('Export failed: ' + err.message);
    } finally {
      setIsExporting(false);
    }
  };

  const parseNumberField = (row: any, keys: string[]): number | undefined => {
    for (const k of keys) {
      if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
        const cleaned = String(row[k]).replace(/[^0-9.]/g, '');
        const n = parseFloat(cleaned);
        if (!isNaN(n)) return n;
      }
    }
    return undefined;
  };

  const processParsedRows = (rawRows: any[]) => {
    const rawCleaned = rawRows
      .map((row: any, idx: number) => {
        const y1 = parseNumberField(row, [
          'firstYearFeeMYR',
          'firstYearFee',
          '1stYearFee',
          '1st Year Fee',
          '1st year fee',
          '1st Year',
          'Year 1 Fee',
          'year1FeeMYR',
          'year1Fee',
          'year1TuitionMYR',
          'Year 1 Tuition',
          'Year 1',
        ]);
        const y2 = parseNumberField(row, [
          'secondYearFeeMYR',
          'secondYearFee',
          '2ndYearFee',
          '2nd Year Fee',
          '2nd year fee',
          '2nd Year',
          'Year 2 Fee',
          'year2FeeMYR',
          'year2Fee',
          'year2TuitionMYR',
          'Year 2 Tuition',
          'Year 2',
        ]);
        const y3 = parseNumberField(row, [
          'thirdYearFeeMYR',
          'thirdYearFee',
          '3rdYearFee',
          '3rd Year Fee',
          '3rd year fee',
          '3rd Year',
          'Year 3 Fee',
          'year3FeeMYR',
          'year3Fee',
          'year3TuitionMYR',
          'Year 3 Tuition',
          'Year 3',
        ]);
        const y4 = parseNumberField(row, [
          'fourthYearFeeMYR',
          'fourthYearFee',
          '4thYearFee',
          '4th Year Fee',
          '4th year fee',
          '4th Year',
          'Year 4 Fee',
          'year4FeeMYR',
          'year4Fee',
          'year4TuitionMYR',
          'Year 4 Tuition',
          'Year 4',
        ]);

        let tuition = parseNumberField(row, [
          'tuitionMYR',
          'Tuition',
          'tuition',
          'Total Tuition',
          'totalTuitionMYR',
          'TotalTuition',
        ]) || 0;

        // Auto-sum if tuition is 0
        if (tuition === 0 && (y1 || y2 || y3 || y4)) {
          tuition = (y1 || 0) + (y2 || 0) + (y3 || 0) + (y4 || 0);
        }

        const emgs = parseNumberField(row, ['emgsFeeMYR', 'EMGS', 'emgs', 'EMGSFee']) || 3500;
        const misc = parseNumberField(row, ['miscFeesMYR', 'AdminFee', 'misc', 'MiscFees']) || 6000;
        const initial = parseNumberField(row, ['totalInitialMYR', 'Upfront', 'initial', 'TotalInitial']) || (emgs + misc);

        const rawId = String(row.id || row.Id || row.ID || '').trim();
        const uniName = String(
          row.universityName || row.University || row.university || row.UniversityName || row.Institute || ''
        ).trim();

        const programTitle = String(row.title || row.Title || row.Program || row.ProgramTitle || '').trim();
        const rawDegreeLevel = String(row.degreeLevel || row.Degree || row.Level || row.degree || row.level || '').trim();
        const canonicalDegreeLevel = normalizeDegreeLevel(rawDegreeLevel, programTitle);

        const baseRow = {
          id: `row-${idx}-${Date.now()}`,
          programDbId: rawId || undefined,
          title: programTitle,
          universityName: uniName,
          degreeLevel: canonicalDegreeLevel,
          faculty: String(row.faculty || row.Faculty || row.Department || 'General').trim(),
          duration: String(row.duration || row.Duration || '3 Years').trim(),
          intakeMonths: String(row.intakeMonths || row.Intakes || row.intakes || 'January, May, September').trim(),
          tuitionMYR: tuition,
          firstYearFeeMYR: y1,
          secondYearFeeMYR: y2,
          thirdYearFeeMYR: y3,
          fourthYearFeeMYR: y4,
          emgsFeeMYR: emgs,
          miscFeesMYR: misc,
          totalInitialMYR: initial,
          scholarship: row.scholarship || row.Scholarship,
          academicReq: row.academicReq || row.Requirements || row.academicRequirement,
          englishReq: row.englishReq || row.English || row.englishRequirement,
          pakistanNotes: row.pakistanNotes || row.Notes || row.pakistanNotes,
        };

        const validation = validateRow(baseRow);
        const matched = matchUniversity(uniName);

        return {
          ...baseRow,
          universityId: matched?.id,
          status: validation.status,
          issues: validation.issues,
        };
      })
      .filter((r) => r.title.length > 0);

    setParsedData(rawCleaned);
    setPreviewResult(null);
    setCurrentPage(1);
    setSearchTerm('');
    setStatusFilter('all');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setImportResult(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        processParsedRows(results.data);
      },
      error: (err) => {
        alert('Failed to parse CSV file: ' + err.message);
      },
    });
  };

  const handleRawTextParse = () => {
    if (!rawText.trim()) return;
    setImportResult(null);

    Papa.parse(rawText, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setFileName('pasted_data.csv');
        processParsedRows(results.data);
      },
    });
  };

  // AI Document (PDF / Image) handling
  const handleDocFileSelect = (file: File | undefined) => {
    if (!file) return;
    setSelectedDocFile(file);
    setAiExtractError(null);
    setAiExtractSuccessMsg(null);
    setImportResult(null);

    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setDocPreviewUrl(url);
    } else {
      setDocPreviewUrl(null);
    }
  };

  const clearSelectedDoc = () => {
    if (docPreviewUrl) {
      URL.revokeObjectURL(docPreviewUrl);
    }
    setSelectedDocFile(null);
    setDocPreviewUrl(null);
    setAiExtractError(null);
    setAiExtractSuccessMsg(null);
    if (docFileInputRef.current) {
      docFileInputRef.current.value = '';
    }
  };

  const handleDocAnalyze = async (overrideFile?: File) => {
    const file = overrideFile || selectedDocFile;
    if (!file) {
      setAiExtractError('Please select or drop a PDF or image file first.');
      return;
    }

    setIsAnalyzingDoc(true);
    setAiExtractError(null);
    setAiExtractSuccessMsg(null);
    setImportResult(null);
    setAnalyzingStep('Uploading document for digital ingestion...');

    try {
      const formData = new FormData();
      formData.append('file', file);

      const targetUni = universities.find((u) => u.id === aiTargetUniId);
      if (targetUni) {
        formData.append('universityName', targetUni.name);
      }
      if (aiCustomInstructions.trim()) {
        formData.append('customInstructions', aiCustomInstructions.trim());
      }

      setAnalyzingStep('Parsing multi-column layout, curriculum structures & tuition schedules...');

      const res = await fetch('/api/admin/programs/parse-document', {
        method: 'POST',
        body: formData,
      });

      let data: any = null;
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const rawText = await res.text();
        throw new Error(
          rawText.length > 250
            ? `Server returned ${res.status}: ${rawText.slice(0, 250)}...`
            : rawText || `Server returned error (${res.status})`
        );
      }

      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to extract programs from document (Status ${res.status})`);
      }

      setAnalyzingStep('Validating and populating programs into preview table...');

      if (!Array.isArray(data.programs) || data.programs.length === 0) {
        throw new Error('No programs were found in this document. Please ensure the document contains a clear fee structure.');
      }

      setFileName(file.name);
      processParsedRows(data.programs);

      setAiExtractSuccessMsg(
        `Extracted ${data.programs.length} programs from "${file.name}"! Verify the details and fees below, make any edits, and confirm upload to database.`
      );

      // Auto-scroll down to review table smoothly
      setTimeout(() => {
        const previewEl = document.getElementById('programs-preview-table');
        if (previewEl) {
          previewEl.scrollIntoView({ behavior: 'smooth' });
        }
      }, 350);
    } catch (err: any) {
      console.error('Document extract error:', err);
      setAiExtractError(err.message || 'An error occurred during document parsing.');
    } finally {
      setIsAnalyzingDoc(false);
      setAnalyzingStep('');
    }
  };

  // Update a single cell in the preview
  const updateRowField = <K extends keyof ParsedRow>(id: string, field: K, value: ParsedRow[K]) => {
    setPreviewResult(null); // any edit invalidates a previous dry-run preview
    setParsedData((prev) => {
      const updated = prev.map((row) => {
        if (row.id === id) {
          const newRow = { ...row, [field]: value };
          // If university changed, update universityName and match
          if (field === 'universityId') {
            const matched = universities.find((u) => u.id === value);
            if (matched) {
              newRow.universityName = matched.name;
            }
          }
          return newRow;
        }
        return row;
      });
      return revalidateRows(updated);
    });
  };

  // Remove single row from preview
  const removeRow = (id: string) => {
    setPreviewResult(null);
    setParsedData((prev) => prev.filter((r) => r.id !== id));
  };

  const buildPayload = (rows: ParsedRow[]) =>
    rows.map((r) => ({
      id: r.programDbId,
      title: r.title,
      universityName: r.universityName,
      universityId: r.universityId,
      degreeLevel: r.degreeLevel,
      faculty: r.faculty,
      duration: r.duration,
      intakeMonths: r.intakeMonths,
      tuitionMYR: r.tuitionMYR,
      firstYearFeeMYR: r.firstYearFeeMYR,
      secondYearFeeMYR: r.secondYearFeeMYR,
      thirdYearFeeMYR: r.thirdYearFeeMYR,
      fourthYearFeeMYR: r.fourthYearFeeMYR,
      emgsFeeMYR: r.emgsFeeMYR,
      miscFeesMYR: r.miscFeesMYR,
      totalInitialMYR: r.totalInitialMYR,
      scholarship: r.scholarship,
      academicReq: r.academicReq,
      englishReq: r.englishReq,
      pakistanNotes: r.pakistanNotes,
    }));

  // Dry-run preview: asks the server to run the exact same matching and
  // validation as the real import, without writing anything. Large files
  // are previewed in sequential batches of 500 rows (the per-request cap).
  const handlePreviewImport = async () => {
    if (parsedData.length === 0) return;

    setIsPreviewing(true);
    setImportResult(null);
    setPreviewResult(null);

    try {
      const CHUNK = 500;
      const rows: PreviewRowOutcome[] = [];
      let createCount = 0;
      let updateCount = 0;
      let skipCount = 0;

      for (let start = 0; start < parsedData.length; start += CHUNK) {
        const chunk = parsedData.slice(start, start + CHUNK);
        setImportProgress(
          `Previewing rows ${start + 1}–${start + chunk.length} of ${parsedData.length}...`
        );

        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ programs: buildPayload(chunk), dryRun: true }),
        });
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Preview failed');
        }

        createCount += data.createCount || 0;
        updateCount += data.updateCount || 0;
        skipCount += data.skipCount || 0;
        for (const r of (data.rows || []) as PreviewRowOutcome[]) {
          rows.push({ ...r, row: r.row + start });
        }
      }

      setPreviewResult({ createCount, updateCount, skipCount, rows });
    } catch (err: any) {
      setImportResult({
        success: false,
        importedCount: 0,
        errors: [err.message || 'Preview failed'],
      });
    } finally {
      setIsPreviewing(false);
      setImportProgress(null);
    }
  };

  // Commit data to database. Partial by default: valid rows are imported,
  // rows the server cannot match are skipped, reported, and left in the
  // editor. Files over 500 rows are sent as sequential batches so there is
  // no practical row ceiling.
  const handleCommitToDatabase = async () => {
    const rowsToUpload = parsedData;

    if (rowsToUpload.length === 0) {
      alert('No rows to import.');
      return;
    }

    const importableCount = previewResult
      ? previewResult.createCount + previewResult.updateCount
      : rowsToUpload.length;

    if (
      !window.confirm(
        `Import ${importableCount} program${importableCount === 1 ? '' : 's'} into the team database? Rows that cannot be matched will be skipped and reported.`
      )
    ) {
      return;
    }

    setIsUploading(true);
    setImportResult(null);

    try {
      const CHUNK = 500;
      let createdCount = 0;
      let updatedCount = 0;
      const skippedAll: SkippedRowReport[] = [];
      const skippedRowsKept: ParsedRow[] = [];

      for (let start = 0; start < rowsToUpload.length; start += CHUNK) {
        const chunk = rowsToUpload.slice(start, start + CHUNK);
        setImportProgress(
          `Importing rows ${start + 1}–${start + chunk.length} of ${rowsToUpload.length}...`
        );

        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ programs: buildPayload(chunk) }),
        });
        const data = await res.json();

        if (!res.ok) {
          // Whole batch failed (e.g. server error): keep its rows in the
          // editor and report the failure, but continue with other batches.
          chunk.forEach((r) => skippedRowsKept.push(r));
          const batchErrors: string[] =
            Array.isArray(data.errors) && data.errors.length > 0
              ? data.errors
              : [`Rows ${start + 1}–${start + chunk.length}: ${data.error || 'Import failed for this batch'}`];
          batchErrors.forEach((reason) => skippedAll.push({ row: 0, title: '', reason }));
          continue;
        }

        createdCount += data.createdCount || 0;
        updatedCount += data.updatedCount || 0;

        const skippedIndexes = new Set<number>();
        for (const s of (data.skipped || []) as SkippedRowReport[]) {
          skippedAll.push({ row: s.row + start, title: s.title, reason: s.reason });
          skippedIndexes.add(s.row - 1);
        }
        chunk.forEach((r, idx) => {
          if (skippedIndexes.has(idx)) skippedRowsKept.push(r);
        });
      }

      const errors = skippedAll.map((s) =>
        s.row > 0 ? `Row ${s.row} (${s.title}): ${s.reason} — skipped` : s.reason
      );

      setImportResult({
        success: createdCount + updatedCount > 0 || skippedAll.length === 0,
        importedCount: createdCount + updatedCount,
        createdCount,
        updatedCount,
        skippedCount: skippedAll.length,
        errors,
        skipped: skippedAll,
      });

      // Imported rows leave the editor; skipped rows stay for fixing.
      setParsedData(skippedRowsKept);
      if (skippedRowsKept.length === 0) {
        setFileName(null);
      }
      setPreviewResult(null);
    } catch (err: any) {
      setImportResult({
        success: false,
        importedCount: 0,
        errors: [err.message || 'Network error'],
      });
    } finally {
      setIsUploading(false);
      setImportProgress(null);
    }
  };

  const validRowsCount = parsedData.filter((r) => r.status === 'valid').length;
  const warningRowsCount = parsedData.filter((r) => r.status === 'warning').length;
  const errorRowsCount = parsedData.filter((r) => r.status === 'error').length;
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredRows = parsedData.filter((row) => {
    const matchesSearch =
      !normalizedSearch ||
      [row.title, row.universityName, row.faculty, row.degreeLevel]
        .some((value) => value.toLowerCase().includes(normalizedSearch));
    return matchesSearch && (statusFilter === 'all' || row.status === statusFilter);
  });
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / rowsPerPage));
  const visiblePage = Math.min(currentPage, pageCount);
  const visibleRows = filteredRows.slice((visiblePage - 1) * rowsPerPage, visiblePage * rowsPerPage);
  const editingRow = parsedData.find((row) => row.id === editingRowId);

  const renderTextField = (
    label: string,
    field: 'title' | 'faculty' | 'duration' | 'intakeMonths' | 'scholarship' | 'academicReq' | 'englishReq' | 'pakistanNotes',
    value: string | undefined,
    multiline = false
  ) => (
    <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      {multiline ? (
        <textarea
          rows={3}
          value={value || ''}
          onChange={(e) => editingRow && updateRowField(editingRow.id, field, e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-100"
        />
      ) : (
        <input
          type="text"
          value={value || ''}
          onChange={(e) => editingRow && updateRowField(editingRow.id, field, e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-100"
        />
      )}
    </label>
  );

  const renderNumberField = (
    label: string,
    field: 'tuitionMYR' | 'firstYearFeeMYR' | 'secondYearFeeMYR' | 'thirdYearFeeMYR' | 'fourthYearFeeMYR' | 'emgsFeeMYR' | 'miscFeesMYR' | 'totalInitialMYR',
    value: number | undefined
  ) => (
    <label className="block space-y-1.5 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      <input
        type="number"
        min="0"
        step="any"
        value={value ?? ''}
        onChange={(e) => {
          if (!editingRow) return;
          const nextValue = e.target.value === ''
            ? (field === 'tuitionMYR' ? 0 : undefined)
            : Number(e.target.value);
          updateRowField(editingRow.id, field, nextValue);
        }}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-100"
      />
    </label>
  );

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Bulk Data Manager
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Import, update, and export university programs.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 bg-slate-200/80 p-1 rounded-xl self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('import')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              activeTab === 'import'
                ? 'bg-white text-blue-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Import Data
          </button>
          <button
            onClick={() => setActiveTab('export')}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all ${
              activeTab === 'export'
                ? 'bg-white text-blue-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Export CSV
          </button>
        </div>
      </div>

      {activeTab === 'export' ? (
        /* EXPORT PANEL */
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="max-w-2xl">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Download className="w-5 h-5 text-blue-700" />
              <span>Export Records to CSV</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Download current database records as a CSV spreadsheet.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Filter by University
              </label>
              <select
                value={exportUniId}
                onChange={(e) => setExportUniId(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
              >
                <option value="All">All Universities (Complete Database)</option>
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.shortName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Filter by Degree Level
              </label>
              <select
                value={exportDegreeLevel}
                onChange={(e) => setExportDegreeLevel(e.target.value)}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
              >
                <option value="All">All Degree Levels</option>
                <option value="Bachelor's Degree">Bachelor's Degree</option>
                <option value="Master's (Postgraduate)">Master's (Postgraduate)</option>
                <option value="Foundation / Diploma">Foundation / Diploma</option>
                <option value="Ph.D & Doctorate">Ph.D & Doctorate</option>
              </select>
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={handleExportPrograms}
              disabled={isExporting}
              className="inline-flex items-center gap-2.5 bg-blue-700 hover:bg-blue-800 active:scale-95 text-white font-bold px-6 py-3 rounded-xl text-xs shadow-md transition-all disabled:opacity-50"
            >
              {isExporting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Preparing CSV Export...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download Filtered CSV</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* IMPORT PANEL */
        <div className="space-y-6">
          {/* Action Helper Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-blue-900 to-indigo-950 p-5 rounded-2xl text-white shadow-sm">
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-300" />
                <span>Program &amp; Fee Importer</span>
              </h2>
              <p className="text-xs text-blue-200">
                Upload CSV or document scan with live preview validation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={downloadSampleTemplate}
                className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/20 font-bold px-3.5 py-2 rounded-xl text-xs transition-all"
              >
                <Download className="w-3.5 h-3.5 text-blue-200" />
                <span>Download Sample CSV</span>
              </button>

              <button
                onClick={downloadUniversitiesReference}
                className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/20 font-bold px-3.5 py-2 rounded-xl text-xs transition-all"
              >
                <FileText className="w-3.5 h-3.5 text-blue-300" />
                <span>Valid Universities List</span>
              </button>
            </div>
          </div>

          {/* Upload Method Box */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-4">
              <button
                onClick={() => setUploadMode('ai')}
                className={`relative inline-flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl transition-all ${
                  uploadMode === 'ai'
                    ? 'bg-[#0B2553] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ScanLine className="w-3.5 h-3.5 text-blue-300" />
                <span>Automated Document OCR (PDF &amp; Scans)</span>
                <span className="bg-[#BA2E34] text-white font-bold text-[9px] px-1.5 py-0.5 rounded-md uppercase tracking-wider">
                  Fast OCR
                </span>
              </button>

              <button
                onClick={() => setUploadMode('file')}
                className={`text-xs font-bold px-4 py-2.5 rounded-xl transition-all ${
                  uploadMode === 'file'
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Upload CSV File
              </button>

              <button
                onClick={() => setUploadMode('text')}
                className={`text-xs font-bold px-4 py-2.5 rounded-xl transition-all ${
                  uploadMode === 'text'
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Paste Raw CSV Text
              </button>
            </div>

            {uploadMode === 'ai' && (
              <div className="space-y-5">
                {/* AI Configuration Options */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/80 p-4 rounded-xl border border-slate-200">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Target University <span className="text-slate-400 font-normal">(Optional - OCR will auto-detect institution if left blank)</span>
                    </label>
                    <select
                      value={aiTargetUniId}
                      onChange={(e) => setAiTargetUniId(e.target.value)}
                      disabled={isAnalyzingDoc}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    >
                      <option value="">Auto-Detect University from Document</option>
                      {universities.map((uni) => (
                        <option key={uni.id} value={uni.id}>
                          {uni.name} ({uni.shortName})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Custom Extraction Hint <span className="text-slate-400 font-normal">(e.g. &quot;Use International fees only&quot;)</span>
                    </label>
                    <input
                      type="text"
                      value={aiCustomInstructions}
                      onChange={(e) => setAiCustomInstructions(e.target.value)}
                      disabled={isAnalyzingDoc}
                      placeholder="e.g. Extract 2026 intake, prices in MYR Ringgit..."
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2.5 text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Drag and Drop Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) {
                      handleDocFileSelect(file);
                    }
                  }}
                  onClick={() => {
                    if (!isAnalyzingDoc && !selectedDocFile) {
                      docFileInputRef.current?.click();
                    }
                  }}
                  className={`border-2 border-dashed rounded-2xl p-6 sm:p-10 text-center transition-all ${
                    isDraggingOver
                      ? 'border-blue-600 bg-blue-50/50 scale-[1.01]'
                      : selectedDocFile
                      ? 'border-indigo-300 bg-indigo-50/30'
                      : 'border-slate-300 hover:border-blue-500 bg-slate-50/40 hover:bg-blue-50/20 cursor-pointer'
                  }`}
                >
                  <input
                    ref={docFileInputRef}
                    type="file"
                    accept=".pdf, image/png, image/jpeg, image/jpg, image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleDocFileSelect(file);
                    }}
                    className="hidden"
                  />

                  {selectedDocFile ? (
                    <div className="space-y-4 max-w-lg mx-auto">
                      <div className="flex items-center gap-3 p-3.5 bg-white rounded-xl border border-slate-200 shadow-xs text-left">
                        {docPreviewUrl ? (
                          <img
                            src={docPreviewUrl}
                            alt="Fee Structure Preview"
                            className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0 border border-red-100">
                            <FileText className="w-7 h-7" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {selectedDocFile.name}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {(selectedDocFile.size / (1024 * 1024)).toFixed(2)} MB •{' '}
                            {selectedDocFile.type.startsWith('image/') ? 'Picture / Screenshot' : 'PDF Document'}
                          </p>
                        </div>

                        {!isAnalyzingDoc && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              clearSelectedDoc();
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Remove file"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Action Button / Progress */}
                      {isAnalyzingDoc ? (
                        <div className="space-y-3 py-2">
                          <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            <span>{analyzingStep || 'Processing document...'}</span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div className="bg-[#0B2553] h-1.5 rounded-full animate-pulse w-3/4" />
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">
                            Extracting courses and fee schedules...
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDocAnalyze();
                            }}
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B2553] hover:bg-[#1E3A8A] text-white font-bold text-xs rounded-xl shadow-xs active:scale-95 transition-all"
                          >
                            <ScanLine className="w-4 h-4 text-blue-200" />
                            <span>Parse Document &amp; Ingest Programs</span>
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              docFileInputRef.current?.click();
                            }}
                            className="px-3.5 py-2.5 text-xs text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 font-bold rounded-xl transition-all"
                          >
                            Choose Different File
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center space-y-3">
                      <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-100 text-[#0B2553] flex items-center justify-center">
                        <UploadCloud className="w-8 h-8" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-bold text-slate-800 text-sm">
                          Click to browse or drop fee prospectus (PDF, PNG, JPG)
                        </p>
                        <p className="text-xs text-slate-500">
                          Supports multi-page catalogs, fee tables, and course schedules.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 pt-1">
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-slate-600 font-mono">
                          .pdf
                        </span>
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-slate-600 font-mono">
                          .png
                        </span>
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-slate-600 font-mono">
                          .jpg
                        </span>
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-slate-600 font-mono">
                          .webp
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* AI Error Alert */}
                {aiExtractError && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1">
                      <p className="font-bold">Extraction Issue</p>
                      <p className="text-red-700">{aiExtractError}</p>
                    </div>
                  </div>
                )}

                {/* AI Success Alert */}
                {aiExtractSuccessMsg && (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1">
                      <p className="font-bold">Extraction Successful</p>
                      <p className="text-emerald-700">{aiExtractSuccessMsg}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {uploadMode === 'file' && (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-8 sm:p-12 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-blue-50/20 flex flex-col items-center justify-center space-y-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <UploadCloud className="w-8 h-8" />
                </div>
                <div>
                  <p className="font-bold text-slate-800 text-sm">
                    Click to browse or drag &amp; drop your CSV file here
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Supports standard comma-separated spreadsheets (.csv)
                  </p>
                </div>
              </div>
            )}

            {uploadMode === 'text' && (
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste comma-separated CSV rows here (including header line)..."
                  className="w-full text-xs font-mono border border-slate-200 rounded-xl p-3 bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={handleRawTextParse}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs rounded-xl transition-all"
                >
                  Parse Pasted Text
                </button>
              </div>
            )}

            {(uploadMode === 'file' || uploadMode === 'text') && <CsvHelpBlock />}
          </div>

          {/* Feedback Result Banner */}
          {importResult && (
            <div
              className={`p-6 rounded-2xl border ${
                importResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-start gap-3">
                {importResult.success ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 w-full">
                  <h4 className="font-bold text-base">
                    {importResult.success
                      ? `Successfully Processed ${importResult.importedCount} Courses!${
                          importResult.updatedCount !== undefined
                            ? ` (${importResult.createdCount || 0} Created, ${importResult.updatedCount || 0} Updated)`
                            : ''
                        }`
                      : 'Import Failed'}
                  </h4>
                  <p className="text-xs">
                    {importResult.success
                      ? `Database sync completed cleanly without duplicates.${
                          importResult.skippedCount
                            ? ` (${importResult.skippedCount} rows with errors were skipped and remain in the editor below).`
                            : ''
                        }`
                      : 'Review the error details below, fix the fields in the preview table, and retry.'}
                  </p>

                  {importResult.errors.length > 0 && (
                    <div className="mt-3 bg-white/90 border border-red-100 p-3.5 rounded-xl text-xs space-y-1 max-h-48 overflow-y-auto">
                      <span className="font-bold block text-red-700">Encountered Issues:</span>
                      <ul className="list-disc list-inside space-y-0.5 text-slate-700 text-[11px]">
                        {importResult.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {importResult.success && (
                    <div className="pt-3">
                      <Link
                        href="/programs"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 underline"
                      >
                        <span>Review Newly Added Programs on Website</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Interactive Pre-Import Preview & Editor */}
          {parsedData.length > 0 && (
            <div id="programs-preview-table" className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
              {/* Toolbar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
                    <h3 className="font-bold text-base text-slate-900">
                      Live Preview &amp; Quick Editor ({parsedData.length} Rows)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Source: <strong className="text-slate-800">{fileName}</strong> • You can edit any cell directly in the table before writing to the database.
                  </p>
                  
                  {/* Status Pills */}
                  <div className="flex flex-wrap items-center gap-2 pt-2.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter(statusFilter === 'valid' ? 'all' : 'valid');
                        setCurrentPage(1);
                      }}
                      aria-pressed={statusFilter === 'valid'}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 border transition-colors ${
                        statusFilter === 'valid'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      <span>{validRowsCount} Ready</span>
                    </button>
                    {warningRowsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter(statusFilter === 'warning' ? 'all' : 'warning');
                          setCurrentPage(1);
                        }}
                        aria-pressed={statusFilter === 'warning'}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 border transition-colors ${
                          statusFilter === 'warning'
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>{warningRowsCount} Minor Warnings</span>
                      </button>
                    )}
                    {errorRowsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter(statusFilter === 'error' ? 'all' : 'error');
                          setCurrentPage(1);
                        }}
                        aria-pressed={statusFilter === 'error'}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 border transition-colors ${
                          statusFilter === 'error'
                            ? 'bg-red-100 text-red-800 border-red-300'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        <AlertCircle className="w-3 h-3" />
                        <span>{errorRowsCount} Needs Attention</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={() => {
                      setParsedData([]);
                      setPreviewResult(null);
                      setFileName(null);
                    }}
                    className="px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Discard</span>
                  </button>

                  <button
                    onClick={handlePreviewImport}
                    disabled={isPreviewing || isUploading}
                    className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl shadow-xs transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
                    title="Runs the server's matching and validation without writing anything to the database."
                  >
                    {isPreviewing ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Previewing...</span>
                      </>
                    ) : (
                      <>
                        <FileCheck className="w-3.5 h-3.5 text-blue-300" />
                        <span>Preview Import</span>
                      </>
                    )}
                  </button>

                  {previewResult && (
                    <button
                      onClick={handleCommitToDatabase}
                      disabled={
                        isUploading || previewResult.createCount + previewResult.updateCount === 0
                      }
                      className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs rounded-xl shadow-md transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50"
                    >
                      {isUploading ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Writing to Database...</span>
                        </>
                      ) : (
                        <>
                          <Database className="w-4 h-4" />
                          <span>
                            Import {previewResult.createCount + previewResult.updateCount} Program
                            {previewResult.createCount + previewResult.updateCount === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Progress indicator for chunked preview / import */}
              {importProgress && (
                <p className="flex items-center gap-2 text-xs font-semibold text-blue-700" aria-live="polite">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{importProgress}</span>
                </p>
              )}

              {/* Dry-run preview summary */}
              {previewResult && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="text-slate-800">Import preview — nothing has been written yet:</span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                      {previewResult.createCount} to create
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200">
                      {previewResult.updateCount} to update
                    </span>
                    {previewResult.skipCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-800 border border-red-200">
                        {previewResult.skipCount} to skip
                      </span>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-blue-100 bg-white p-3">
                    <ul className="space-y-1 text-[11px] text-slate-700">
                      {previewResult.rows.map((r) => (
                        <li key={r.row} className="flex gap-2">
                          <span className="font-mono text-slate-400 w-12 shrink-0">#{r.row}</span>
                          <span
                            className={`font-bold w-14 shrink-0 ${
                              r.action === 'create'
                                ? 'text-emerald-700'
                                : r.action === 'update'
                                ? 'text-blue-700'
                                : 'text-red-600'
                            }`}
                          >
                            {r.action.toUpperCase()}
                          </span>
                          <span className="flex-1">
                            {r.title}
                            {r.reason ? ` — ${r.reason}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Editing any row clears this preview — run Preview Import again before importing so the
                    summary matches the table.
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search program, university, faculty, or level..."
                    aria-label="Search imported programs"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-100"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <Filter className="w-4 h-4 text-slate-400" />
                  <span className="sr-only">Filter by status</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as 'all' | ParsedRow['status']);
                      setCurrentPage(1);
                    }}
                    className="min-w-40 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="all">All statuses</option>
                    <option value="valid">Ready</option>
                    <option value="warning">Warnings</option>
                    <option value="error">Needs attention</option>
                  </select>
                </label>
                {(searchTerm || statusFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setStatusFilter('all');
                      setCurrentPage(1);
                    }}
                    className="self-start sm:self-auto px-3 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-50 rounded-xl"
                  >
                    Clear filters
                  </button>
                )}
              </div>

              {/* Editable Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full min-w-[1200px] text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[10px] z-10 shadow-xs">
                    <tr className="border-b border-slate-200">
                      <th className="py-2.5 px-3 w-10">Status</th>
                      <th className="py-2.5 px-3 min-w-[360px]">Program Title</th>
                      <th className="py-2.5 px-3 min-w-[200px]">University</th>
                      <th className="py-2.5 px-3 min-w-[140px]">Level</th>
                      <th className="py-2.5 px-3 min-w-[100px]">Total Tuition</th>
                      <th className="py-2.5 px-3 min-w-[90px] text-blue-700 font-extrabold">1st Yr Fee</th>
                      <th className="py-2.5 px-3 min-w-[90px]">2nd Yr</th>
                      <th className="py-2.5 px-3 min-w-[90px]">3rd Yr</th>
                      <th className="py-2.5 px-3 min-w-[90px]">Upfront</th>
                      <th className="py-2.5 px-3 min-w-[90px]">Duration</th>
                      <th className="py-2.5 px-2 text-center min-w-[112px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.map((row) => {
                      return (
                        <tr
                          key={row.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            row.status === 'error'
                              ? 'bg-red-50/40'
                              : row.status === 'warning'
                              ? 'bg-amber-50/20'
                              : ''
                          }`}
                        >
                          {/* Status Indicator */}
                          <td className="py-2 px-3 text-center">
                            {row.status === 'valid' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 inline" />
                            ) : row.status === 'warning' ? (
                              <div className="relative group inline-block cursor-help">
                                <AlertTriangle className="w-4 h-4 text-amber-500" />
                                <div className="absolute left-6 top-0 hidden group-hover:block z-30 bg-slate-900 text-white text-[10px] p-2 rounded-lg shadow-lg whitespace-nowrap">
                                  {row.issues.join(', ')}
                                </div>
                              </div>
                            ) : (
                              <div className="relative group inline-block cursor-help">
                                <AlertCircle className="w-4 h-4 text-red-500 animate-pulse" />
                                <div className="absolute left-6 top-0 hidden group-hover:block z-30 bg-red-900 text-white text-[10px] p-2 rounded-lg shadow-lg whitespace-nowrap">
                                  {row.issues.join(', ')}
                                </div>
                              </div>
                            )}
                          </td>

                          {/* Editable Title */}
                          <td className="py-2 px-3">
                            <textarea
                              rows={Math.max(2, Math.ceil(row.title.length / 48))}
                              value={row.title}
                              onChange={(e) => updateRowField(row.id, 'title', e.target.value)}
                              aria-label={`Program title for ${row.title || 'unnamed program'}`}
                              className="w-full min-w-[340px] resize-y whitespace-normal break-words bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 font-semibold leading-5 text-slate-900 focus:outline-hidden"
                            />
                          </td>

                          {/* University Selector Dropdown */}
                          <td className="py-1.5 px-3">
                            <select
                              value={row.universityId || ''}
                              onChange={(e) => updateRowField(row.id, 'universityId', e.target.value)}
                              className={`w-full text-xs rounded px-1.5 py-1 font-medium focus:outline-hidden ${
                                !row.universityId
                                  ? 'bg-red-100 text-red-800 border border-red-300'
                                  : 'bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 text-slate-800'
                              }`}
                            >
                              <option value="">
                                ⚠️ Select University ({row.universityName || 'Not found'})
                              </option>
                              {universities.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({u.shortName})
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* Degree Level */}
                          <td className="py-1.5 px-3">
                            <select
                              value={row.degreeLevel}
                              onChange={(e) => updateRowField(row.id, 'degreeLevel', e.target.value)}
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 text-[11px] rounded px-1.5 py-1 font-bold text-blue-700 focus:outline-hidden"
                            >
                              <option value="Bachelor's Degree">Bachelor&apos;s Degree</option>
                              <option value="Master's (Postgraduate)">Master&apos;s (Postgraduate)</option>
                              <option value="Ph.D & Doctorate">Ph.D &amp; Doctorate</option>
                              <option value="Foundation / Diploma">Foundation / Diploma</option>
                            </select>
                          </td>

                          {/* Total Tuition */}
                          <td className="py-1.5 px-3">
                            <input
                              type="number"
                              value={row.tuitionMYR || ''}
                              onChange={(e) => updateRowField(row.id, 'tuitionMYR', parseFloat(e.target.value) || 0)}
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 font-bold text-slate-900 focus:outline-hidden"
                            />
                          </td>

                          {/* 1st Year Fee */}
                          <td className="py-1.5 px-3">
                            <input
                              type="number"
                              value={row.firstYearFeeMYR ?? ''}
                              placeholder="Auto"
                              onChange={(e) =>
                                updateRowField(
                                  row.id,
                                  'firstYearFeeMYR',
                                  e.target.value ? parseFloat(e.target.value) : undefined
                                )
                              }
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-blue-200 focus:border-blue-500 rounded px-1.5 py-1 font-bold text-blue-700 focus:outline-hidden"
                            />
                          </td>

                          {/* 2nd Year Fee */}
                          <td className="py-1.5 px-3">
                            <input
                              type="number"
                              value={row.secondYearFeeMYR ?? ''}
                              placeholder="-"
                              onChange={(e) =>
                                updateRowField(
                                  row.id,
                                  'secondYearFeeMYR',
                                  e.target.value ? parseFloat(e.target.value) : undefined
                                )
                              }
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 text-slate-700 focus:outline-hidden"
                            />
                          </td>

                          {/* 3rd Year Fee */}
                          <td className="py-1.5 px-3">
                            <input
                              type="number"
                              value={row.thirdYearFeeMYR ?? ''}
                              placeholder="-"
                              onChange={(e) =>
                                updateRowField(
                                  row.id,
                                  'thirdYearFeeMYR',
                                  e.target.value ? parseFloat(e.target.value) : undefined
                                )
                              }
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 text-slate-700 focus:outline-hidden"
                            />
                          </td>

                          {/* Upfront Initial */}
                          <td className="py-1.5 px-3 font-bold text-emerald-700">
                            {formatMYR(row.totalInitialMYR)}
                          </td>

                          {/* Duration */}
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              value={row.duration}
                              onChange={(e) => updateRowField(row.id, 'duration', e.target.value)}
                              className="w-full bg-transparent hover:bg-white focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded px-1.5 py-1 text-slate-600 focus:outline-hidden"
                            />
                          </td>

                          {/* Remove */}
                          <td className="py-1.5 px-2">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingRowId(row.id)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold text-blue-700 hover:bg-blue-50"
                                aria-label={`Edit details for ${row.title}`}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                Details
                              </button>
                            <button
                              type="button"
                              onClick={() => removeRow(row.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors"
                              title="Remove row from import"
                              aria-label={`Remove ${row.title} from import`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={11} className="px-4 py-12 text-center text-sm text-slate-500">
                          No programs match these filters. Try a different search or clear the filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500" aria-live="polite">
                  Showing {filteredRows.length === 0 ? 0 : (visiblePage - 1) * rowsPerPage + 1}
                  {'–'}{Math.min(visiblePage * rowsPerPage, filteredRows.length)} of {filteredRows.length} matching programs
                  {filteredRows.length !== parsedData.length && ` (${parsedData.length} total)`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={visiblePage <= 1}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="min-w-20 text-center text-xs font-semibold text-slate-600">
                    Page {visiblePage} of {pageCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
                    disabled={visiblePage >= pageCount}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>

              {editingRow && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
                  role="presentation"
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget) setEditingRowId(null);
                  }}
                >
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="program-details-title"
                    className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div>
                        <h4 id="program-details-title" className="text-lg font-extrabold text-slate-900">
                          Edit program details
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          Changes update the preview only. They are saved to the database when you commit the import.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingRowId(null)}
                        className="rounded-lg px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        Close
                      </button>
                    </div>

                    {editingRow.issues.length > 0 && (
                      <div className={`mt-4 rounded-xl border p-3 text-xs ${
                        editingRow.status === 'error'
                          ? 'border-red-200 bg-red-50 text-red-800'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}>
                        <p className="font-bold">Review this program</p>
                        <ul className="mt-1 list-inside list-disc space-y-0.5">
                          {editingRow.issues.map((issue) => <li key={issue}>{issue}</li>)}
                        </ul>
                      </div>
                    )}

                    <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {renderTextField('Full program title', 'title', editingRow.title)}
                      {renderTextField('Faculty / department', 'faculty', editingRow.faculty)}
                      {renderTextField('Duration', 'duration', editingRow.duration)}
                      {renderTextField('Intake months', 'intakeMonths', editingRow.intakeMonths)}
                      {renderNumberField('Total tuition (MYR)', 'tuitionMYR', editingRow.tuitionMYR)}
                      {renderNumberField('1st year fee (MYR)', 'firstYearFeeMYR', editingRow.firstYearFeeMYR)}
                      {renderNumberField('2nd year fee (MYR)', 'secondYearFeeMYR', editingRow.secondYearFeeMYR)}
                      {renderNumberField('3rd year fee (MYR)', 'thirdYearFeeMYR', editingRow.thirdYearFeeMYR)}
                      {renderNumberField('4th year fee (MYR)', 'fourthYearFeeMYR', editingRow.fourthYearFeeMYR)}
                      {renderNumberField('EMGS fee (MYR)', 'emgsFeeMYR', editingRow.emgsFeeMYR)}
                      {renderNumberField('Other fees (MYR)', 'miscFeesMYR', editingRow.miscFeesMYR)}
                      {renderNumberField('Total upfront (MYR)', 'totalInitialMYR', editingRow.totalInitialMYR)}
                      {renderTextField('Scholarship', 'scholarship', editingRow.scholarship)}
                      {renderTextField('Academic requirements', 'academicReq', editingRow.academicReq, true)}
                      {renderTextField('English requirements', 'englishReq', editingRow.englishReq, true)}
                      {renderTextField('Notes for Pakistan applicants', 'pakistanNotes', editingRow.pakistanNotes, true)}
                    </div>
                    <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                      <button
                        type="button"
                        onClick={() => setEditingRowId(null)}
                        className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
                      >
                        Done editing
                      </button>
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
