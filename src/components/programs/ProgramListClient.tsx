'use client';

import React, { useState, useMemo, useEffect, useDeferredValue } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  Search, 
  RotateCcw, 
  SlidersHorizontal, 
  ChevronRight, 
  ChevronDown, 
  GraduationCap, 
  Clock, 
  Calendar, 
  Building2, 
  CheckCircle2, 
  ArrowUpDown, 
  BookOpen,
  Award,
  BadgePercent,
  ShieldCheck,
  ArrowUpRight
} from 'lucide-react';
import { 
  formatMYR, 
  formatPKR, 
  formatUSD, 
  getYearlyVisaRenewalFee, 
  getFirstYearTuition, 
  getTotalFirstYearBudget,
  DEFAULT_MYR_TO_PKR_RATE,
  DEFAULT_USD_TO_MYR_RATE
} from '@/lib/utils';
import { useCounseling } from '@/components/CounselingContext';
import { ProgramPdfDownload, PDF_MAX_PROGRAMS } from '@/components/pdf/ProgramPdfDownload';

interface ProgramWithUniversity {
  id: string;
  slug: string;
  title: string;
  degreeLevel: string;
  faculty: string;
  duration: string;
  intakeMonths: string;
  tuitionMYR: number;
  firstYearFeeMYR?: number | null;
  secondYearFeeMYR?: number | null;
  thirdYearFeeMYR?: number | null;
  fourthYearFeeMYR?: number | null;
  emgsFeeMYR: number | null;
  miscFeesMYR: number | null;
  totalInitialMYR: number | null;
  yearlyVisaRenewalMYR?: number | null;
  scholarship: string | null;
  academicReq: string | null;
  englishReq: string | null;
  badgeText: string | null;
  pakistanNotes: string | null;
  durationYears?: number | null;
  semesterSchedules?: { semester: string; tuitionMYR: number; miscMYR: number }[];
  university: {
    id: string;
    name: string;
    shortName: string;
    logo: string | null;
    location: string;
    city: string | null;
  };
}


interface ProgramListClientProps {
  initialPrograms: ProgramWithUniversity[];
  universities: { id: string; name: string; shortName: string; city: string | null }[];
}

const DEGREE_KEYWORD_MAP: Record<string, string[]> = {
  "Bachelor's Degree": ['bachelor'],
  "Master's (Postgraduate)": ['master', 'postgraduate diploma', 'postgraduate certificate'],
  "Ph.D & Doctorate": ['phd', 'ph.d', 'doctorate'],
};

// Foundation and Diploma are separate levels. Some older records carry the
// combined "Foundation / Diploma" level, so the title decides for those.
// Certificates and other sub-degree programmes sit with Diploma;
// pre-university and English preparatory programmes sit with Foundation.
function isFoundationProgram(level: string, title: string): boolean {
  if (level.includes('postgraduate')) return false;
  return (
    level === 'foundation' ||
    level.includes('pre-university') ||
    level.includes('a level') ||
    level.includes('english language') ||
    title.startsWith('foundation') ||
    title.includes('foundation year') ||
    title.includes('matriculation') ||
    title.includes('a-level') ||
    title.includes('advanced level') ||
    title.includes('american degree transfer') ||
    title.includes('english proficiency') ||
    title.includes('intensive english') ||
    title.includes('pre-sessional')
  );
}

function isDiplomaProgram(level: string, title: string): boolean {
  if (level.includes('postgraduate')) return false;
  if (isFoundationProgram(level, title)) return false;
  return (
    level.includes('diploma') ||
    level.includes('certificate') ||
    level.includes('post basic') ||
    level.includes('professional') ||
    title.startsWith('diploma') ||
    title.startsWith('advanced diploma') ||
    title.startsWith('certificate') ||
    title.startsWith('post basic') ||
    title.startsWith('post-basic')
  );
}

export function ProgramListClient({ initialPrograms, universities }: ProgramListClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openModal } = useCounseling();

  // URL state
  const queryParam = searchParams.get('search') || '';
  const degreeParam = searchParams.get('degree') || 'All';
  const uniParam = searchParams.get('university') || 'All';
  const cityParam = searchParams.get('city') || 'all';
  const tuitionCapParam = searchParams.get('tuitionCap') || 'all';
  const disciplineParam = searchParams.get('discipline') || 'all';
  const sortParam = searchParams.get('sort') || 'tuition-asc';
  const durationParam = searchParams.get('duration') || 'all';

  // Local state
  const [search, setSearch] = useState(queryParam);
  const [degree, setDegree] = useState(degreeParam);
  const [selectedUni, setSelectedUni] = useState(uniParam);
  const [city, setCity] = useState(cityParam);
  const [tuitionCap, setTuitionCap] = useState(tuitionCapParam);
  const [discipline, setDiscipline] = useState(disciplineParam);
  const [sortBy, setSortBy] = useState(sortParam);
  const [duration, setDuration] = useState(durationParam);
  const deferredSearch = useDeferredValue(search);
  const [currency, setCurrency] = useState<'MYR' | 'PKR' | 'USD'>('MYR');
  const [expandedProgramId, setExpandedProgramId] = useState<string | null>(null);

  // Branded PDF selection (Phase 4): ID-based, so it survives "Show More"
  // batching and filter changes — it is not tied to the rendered cards.
  const [pdfSelectedIds, setPdfSelectedIds] = useState<Set<string>>(new Set());

  const togglePdfSelect = (id: string) => {
    setPdfSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < PDF_MAX_PROGRAMS) {
        next.add(id);
      }
      return next;
    });
  };

  // Render cards in parts: only the first batch is in the DOM initially
  const CARDS_PER_BATCH = 24;
  const [visibleCount, setVisibleCount] = useState(CARDS_PER_BATCH);

  // Live exchange rates state (daily updated)
  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_MYR_TO_PKR_RATE);
  const [usdRate, setUsdRate] = useState<number>(DEFAULT_USD_TO_MYR_RATE);

  useEffect(() => {
    fetch('/api/exchange-rates')
      .then((res) => res.json())
      .then((data) => {
        if (data?.MYR_PKR && Number(data.MYR_PKR) > 0) {
          setExchangeRate(Number(data.MYR_PKR));
        }
        if (data?.USD_MYR && Number(data.USD_MYR) > 0) {
          setUsdRate(Number(data.USD_MYR));
        }
      })
      .catch(() => {});
  }, []);

  // Sync state if URL changes
  useEffect(() => {
    setSearch(queryParam);
    setDegree(degreeParam);
    setSelectedUni(uniParam);
    setCity(cityParam);
    setTuitionCap(tuitionCapParam);
    setDiscipline(disciplineParam);
    setSortBy(sortParam);
    setDuration(durationParam);
  }, [queryParam, degreeParam, uniParam, cityParam, tuitionCapParam, disciplineParam, sortParam, durationParam]);

  // Persist search in sessionStorage so user can effortlessly return to search results
  useEffect(() => {
    try {
      const qs = searchParams.toString();
      if (qs) {
        sessionStorage.setItem('meezab_last_search_url', `/programs?${qs}`);
        const summary = search
          ? `"${search}"`
          : degree !== 'All'
          ? degree
          : selectedUni !== 'All'
          ? 'Filtered'
          : 'Search Results';
        sessionStorage.setItem('meezab_last_search_summary', summary);
      }
    } catch {
      // sessionStorage unavailable
    }
  }, [searchParams, search, degree, selectedUni]);

  const updateURL = (newParams: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(newParams).forEach(([k, v]) => {
      if (!v || v === 'All' || v === 'all') {
        params.delete(k);
      } else {
        params.set(k, v);
      }
    });
    const queryString = params.toString();
    router.push(queryString ? `/programs?${queryString}` : '/programs', { scroll: false });
  };

  const handleReset = () => {
    setSearch('');
    setDegree('All');
    setSelectedUni('All');
    setCity('all');
    setTuitionCap('all');
    setDiscipline('all');
    setSortBy('tuition-asc');
    setDuration('all');
    try {
      sessionStorage.removeItem('meezab_last_search_url');
      sessionStorage.removeItem('meezab_last_search_summary');
    } catch {
      // ignore
    }
    router.push('/programs');
  };

  // Helper to construct detail breakdown URL carrying the search context
  const currentQueryString = searchParams.toString();
  const getDetailUrl = (slug: string) => {
    if (!currentQueryString) return `/programs/${slug}`;
    return `/programs/${slug}?from=${encodeURIComponent(`/programs?${currentQueryString}`)}`;
  };

  const filteredPrograms = useMemo(() => {
    return initialPrograms.filter((p) => {
      // Search
      if (deferredSearch.trim()) {
        const q = deferredSearch.toLowerCase();
        const matchTitle = p.title.toLowerCase().includes(q);
        const matchUni = p.university.name.toLowerCase().includes(q);
        const matchFaculty = p.faculty.toLowerCase().includes(q);
        if (!matchTitle && !matchUni && !matchFaculty) return false;
      }

      // Degree filter
      if (degree !== 'All') {
        const level = p.degreeLevel.toLowerCase();
        const title = p.title.toLowerCase();
        if (degree === 'Foundation') {
          if (!isFoundationProgram(level, title)) return false;
        } else if (degree === 'Diploma') {
          if (!isDiplomaProgram(level, title)) return false;
        } else if (degree === 'Foundation / Diploma') {
          // Old shared links: keep showing both, as before.
          if (!isFoundationProgram(level, title) && !isDiplomaProgram(level, title)) return false;
        } else {
          const keywords = DEGREE_KEYWORD_MAP[degree];
          if (keywords) {
            const matched = keywords.some((kw) => level.includes(kw));
            if (!matched) return false;
          } else if (p.degreeLevel !== degree) {
            return false;
          }
        }
      }

      // University
      if (selectedUni !== 'All') {
        if (p.university.id !== selectedUni && p.university.name !== selectedUni) return false;
      }

      // City
      if (city !== 'all' && p.university.city !== city) return false;

      // Total course tuition budget cap
      if (tuitionCap !== 'all') {
        const cap = Number(tuitionCap);
        if (p.tuitionMYR > cap) return false;
      }

      // Discipline / Field of Study filter
      if (discipline !== 'all') {
        const text = `${p.faculty} ${p.title}`.toLowerCase();
        if (discipline === 'computing' && !text.includes('comput') && !text.includes('software') && !text.includes('ai') && !text.includes('data') && !text.includes('tech') && !text.includes('cyber') && !text.includes('information')) return false;
        if (discipline === 'business' && !text.includes('business') && !text.includes('management') && !text.includes('finance') && !text.includes('accounting') && !text.includes('marketing') && !text.includes('mba') && !text.includes('economics')) return false;
        if (discipline === 'health' && !text.includes('medic') && !text.includes('health') && !text.includes('pharm') && !text.includes('nurs') && !text.includes('dental') && !text.includes('biomed') && !text.includes('physio')) return false;
        if (discipline === 'engineering' && !text.includes('engineer') && !text.includes('robot') && !text.includes('electrical') && !text.includes('mechanical') && !text.includes('civil') && !text.includes('chemical')) return false;
        if (discipline === 'hospitality' && !text.includes('hospitality') && !text.includes('tourism') && !text.includes('culinary') && !text.includes('hotel') && !text.includes('events')) return false;
        if (discipline === 'media' && !text.includes('design') && !text.includes('media') && !text.includes('art') && !text.includes('communicat') && !text.includes('animat') && !text.includes('graphic')) return false;
      }

      // Duration
      if (duration !== 'all') {
        const durationLimit = Number(duration);
        const programDuration = p.durationYears || Number(p.duration.match(/([\d.]+)\s*(?:year|yr)/i)?.[1]);
        if (!programDuration || (duration === '4+' ? programDuration < 4 : Math.abs(programDuration - durationLimit) > 0.25)) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      // Extensive precise sorting
      if (sortBy === 'budget-asc') return getTotalFirstYearBudget(a) - getTotalFirstYearBudget(b);
      if (sortBy === 'budget-desc') return getTotalFirstYearBudget(b) - getTotalFirstYearBudget(a);
      if (sortBy === 'firstyear-asc') return getFirstYearTuition(a) - getFirstYearTuition(b);
      if (sortBy === 'firstyear-desc') return getFirstYearTuition(b) - getFirstYearTuition(a);
      if (sortBy === 'tuition-asc') return a.tuitionMYR - b.tuitionMYR;
      if (sortBy === 'tuition-desc') return b.tuitionMYR - a.tuitionMYR;
      if (sortBy === 'initial-asc') return (a.totalInitialMYR || 9500) - (b.totalInitialMYR || 9500);
      if (sortBy === 'initial-desc') return (b.totalInitialMYR || 9500) - (a.totalInitialMYR || 9500);
      if (sortBy === 'duration-asc') {
        const da = a.durationYears || Number(a.duration.match(/([\d.]+)/)?.[1]) || 3;
        const db = b.durationYears || Number(b.duration.match(/([\d.]+)/)?.[1]) || 3;
        return da - db;
      }
      if (sortBy === 'duration-desc') {
        const da = a.durationYears || Number(a.duration.match(/([\d.]+)/)?.[1]) || 3;
        const db = b.durationYears || Number(b.duration.match(/([\d.]+)/)?.[1]) || 3;
        return db - da;
      }
      if (sortBy === 'title-asc') return a.title.localeCompare(b.title);
      if (sortBy === 'uni-asc') return a.university.name.localeCompare(b.university.name);
      if (sortBy === 'scholarship-first') {
        const hasA = Boolean(a.scholarship && a.scholarship.trim().length > 0);
        const hasB = Boolean(b.scholarship && b.scholarship.trim().length > 0);
        if (hasA && !hasB) return -1;
        if (!hasA && hasB) return 1;
        return a.tuitionMYR - b.tuitionMYR;
      }
      return 0;
    });
  }, [initialPrograms, deferredSearch, degree, selectedUni, city, tuitionCap, discipline, sortBy, duration]);

  // Reset the visible batch whenever the filtered result set changes
  useEffect(() => {
    setVisibleCount(CARDS_PER_BATCH);
  }, [filteredPrograms]);

  const visiblePrograms = filteredPrograms.slice(0, visibleCount);

  const formatPrice = (amountMYR: number | null | undefined) => {
    if (currency === 'USD') return formatUSD(amountMYR, usdRate);
    if (currency === 'PKR') return formatPKR(amountMYR, exchangeRate);
    return formatMYR(amountMYR);
  };

  const degreeOptions = [
    'All',
    "Bachelor's Degree",
    "Master's (Postgraduate)",
    "Ph.D & Doctorate",
    'Foundation',
    'Diploma',
  ];

  // City options derived from the universities list (distinct, A–Z, with counts)
  const cityOptions = useMemo(() => {
    const counts = new Map<string, number>();
    universities.forEach((u) => {
      if (u.city) counts.set(u.city, (counts.get(u.city) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [universities]);

  return (
    <div className="space-y-8">
      {/* Top Controls Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        {/* Search row & Currency toggle */}
        <div className="flex flex-col md:flex-row gap-4 justify-between items-center">
          <div className="relative w-full md:max-w-lg">
            <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                updateURL({ search: e.target.value });
              }}
              placeholder="Search by degree title, university, or subject..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#0B2553] focus:bg-white transition-all font-medium"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 self-end md:self-auto">
            <span className="text-xs font-semibold text-slate-500">Display Currency:</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                <button
                  onClick={() => setCurrency('MYR')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    currency === 'MYR' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  RM (MYR)
                </button>
                <button
                  onClick={() => setCurrency('PKR')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    currency === 'PKR' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Rs (PKR)
                </button>
                <button
                  onClick={() => setCurrency('USD')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    currency === 'USD' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  $ (USD)
                </button>
              </div>

              {/* Live Exchange Rate Pill */}
              <div 
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[11px] font-bold shadow-2xs" 
                title="Live interbank exchange rate updated daily"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>1 RM = Rs. {exchangeRate.toFixed(2)}</span>
                <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-200/70 text-emerald-900 px-1 py-0.5 rounded">Live</span>
              </div>
            </div>
          </div>
        </div>

        {/* Degree Level Filter Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-bold text-slate-500 mr-2">Level:</span>
          {degreeOptions.map((opt) => (
            <button
              key={opt}
              onClick={() => {
                setDegree(opt);
                updateURL({ degree: opt });
              }}
              className={`text-xs px-3.5 py-1.5 rounded-xl font-semibold transition-all cursor-pointer ${
                degree === opt
                  ? 'bg-[#0B2553] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>

        {/* Detailed Secondary Dropdown Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100">
          {/* 1. University Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Campus / University
            </label>
            <select
              value={selectedUni}
              onChange={(e) => {
                setSelectedUni(e.target.value);
                updateURL({ university: e.target.value });
              }}
              className="w-full text-xs font-medium border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-2 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
            >
              <option value="All">All Universities ({universities.length || '20+'})</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          {/* 2. City Filter */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              City
            </label>
            <select
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                updateURL({ city: e.target.value });
              }}
              className="w-full text-xs font-medium border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-2 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
            >
              <option value="all">All Cities</option>
              {cityOptions.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
          </div>

          {/* 3. Discipline / Field */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Field of Study
            </label>
            <select
              value={discipline}
              onChange={(e) => {
                setDiscipline(e.target.value);
                updateURL({ discipline: e.target.value });
              }}
              className="w-full text-xs font-medium border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-2 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
            >
              <option value="all">All Fields / Faculties</option>
              <option value="computing">Computing, IT &amp; AI</option>
              <option value="business">Business, MBA &amp; Finance</option>
              <option value="engineering">Engineering &amp; Robotics</option>
              <option value="health">Medicine &amp; Health Sciences</option>
              <option value="hospitality">Hospitality &amp; Tourism</option>
              <option value="media">Design, Media &amp; Arts</option>
            </select>
          </div>

          {/* 4. Sort Dropdown (Rich options) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center justify-between">
              <span>Sort Results</span>
              <ArrowUpDown className="w-3 h-3 text-slate-400" />
            </label>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                updateURL({ sort: e.target.value });
              }}
              className="w-full text-xs font-semibold border border-blue-200 bg-blue-50/50 rounded-xl px-2.5 py-2 text-[#0B2553] focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
            >
              <option value="budget-asc">1st Year Total Budget: Low to High</option>
              <option value="budget-desc">1st Year Total Budget: High to Low</option>
              <option value="firstyear-asc">1st Year Tuition: Low to High</option>
              <option value="firstyear-desc">1st Year Tuition: High to Low</option>
              <option value="initial-asc">Initial Upfront (eVAL): Low to High</option>
              <option value="initial-desc">Initial Upfront (eVAL): High to Low</option>
              <option value="tuition-asc">Total Tuition: Low to High</option>
              <option value="tuition-desc">Total Tuition: High to Low</option>
              <option value="duration-asc">Duration: Shortest First</option>
              <option value="duration-desc">Duration: Longest First</option>
              <option value="title-asc">Degree Title: A to Z</option>
              <option value="uni-asc">University: A to Z</option>
              <option value="scholarship-first">Scholarships / Rebates First</option>
            </select>
          </div>

          {/* 5. Total Course Tuition Budget */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Total Tuition Budget
            </label>
            <select
              value={tuitionCap}
              onChange={(e) => {
                setTuitionCap(e.target.value);
                updateURL({ tuitionCap: e.target.value });
              }}
              className="w-full text-xs font-medium border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-2 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
            >
              <option value="all">Any Total Tuition</option>
              <option value="40000">Under RM 40,000</option>
              <option value="60000">Under RM 60,000</option>
              <option value="80000">Under RM 80,000</option>
              <option value="110000">Under RM 110,000</option>
            </select>
          </div>

        </div>

        {/* Results summary & reset */}
        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span aria-live="polite">
            Found <strong className="text-slate-900 font-extrabold">{filteredPrograms.length}</strong> matching programs
          </span>
          {(search || degree !== 'All' || selectedUni !== 'All' || city !== 'all' || tuitionCap !== 'all' || discipline !== 'all' || duration !== 'all' || sortBy !== 'tuition-asc') && (
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[#BA2E34] hover:text-red-800 font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Program Cards Grid */}
      {filteredPrograms.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-2xl border border-slate-200 p-8 space-y-4">
          <BookOpen className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-lg font-bold text-slate-800">No programs match your current filters</h3>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            Try adjusting your search query, choosing &quot;All Universities&quot;, or clearing the tuition budget cap.
          </p>
          <button
            onClick={handleReset}
            className="px-5 py-2.5 bg-[#0B2553] text-white text-xs font-bold rounded-xl hover:bg-[#3A60A1] shadow-xs cursor-pointer"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visiblePrograms.map((program) => {
            const yearlyRenewalFee = getYearlyVisaRenewalFee(program);
            const detailUrl = getDetailUrl(program.slug);
            const totalFirstYear = getTotalFirstYearBudget(program);
            const firstYearTuition = getFirstYearTuition(program);

            return (
              <div
                key={program.id}
                className={`relative bg-white rounded-3xl border p-6 flex flex-col justify-between shadow-[0_4px_20px_-4px_rgba(11,37,83,0.06)] hover:shadow-[0_22px_45px_-12px_rgba(11,37,83,0.18)] transition-all duration-300 group hover:-translate-y-2 overflow-hidden ${
                  pdfSelectedIds.has(program.id)
                    ? 'border-[#0B2553] ring-2 ring-[#0B2553]/50'
                    : 'border-slate-200/90 hover:border-[#3A60A1]/60'
                }`}
              >
                {/* Glowing Top Accent Bar on Hover */}
                <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-emerald-500 via-[#3A60A1] to-[#E8A300] opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                
                {/* Subtle Ambient Light Corner Glow */}
                <div className="absolute -top-16 -right-16 w-36 h-36 bg-blue-100/40 rounded-full blur-2xl group-hover:bg-[#3A60A1]/15 transition-all duration-500 pointer-events-none" />

                <div>
                  {/* Top Badges Header */}
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div className="relative z-10 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pdfSelectedIds.has(program.id)}
                        disabled={!pdfSelectedIds.has(program.id) && pdfSelectedIds.size >= PDF_MAX_PROGRAMS}
                        onChange={() => togglePdfSelect(program.id)}
                        aria-label={`Select ${program.title} for the student PDF`}
                        title="Select for student PDF"
                        className="w-4 h-4 accent-[#0B2553] cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0B2553] bg-gradient-to-r from-blue-50 to-indigo-50/80 px-3 py-1 rounded-full border border-blue-200/70 shadow-2xs">
                        <GraduationCap className="w-3.5 h-3.5 text-[#3A60A1]" />
                        <span>{program.degreeLevel}</span>
                      </span>
                    </div>

                    {program.badgeText ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#9A6700] bg-gradient-to-r from-amber-50 to-amber-100/70 px-2.5 py-1 rounded-full border border-amber-300/80 shadow-2xs">
                        <Award className="w-3.5 h-3.5 text-[#E8A300]" />
                        <span>{program.badgeText}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                        <span>MQA Accredited</span>
                      </span>
                    )}
                  </div>

                  {/* Degree Title with Hover Accent & Arrow. The link is
                      "stretched" over the whole card (after:inset-0 against
                      the card's relative root) so clicking the title — or
                      anywhere else on the card — reaches the detail page.
                      The card's own interactive elements (PDF checkbox,
                      breakdown toggle, action buttons) carry relative z-10
                      so their clicks stay theirs and never navigate. */}
                  <h3 className="font-extrabold text-base text-[#0B2553] leading-snug line-clamp-2 group-hover:text-[#2563EB] transition-colors">
                    <Link href={detailUrl} className="flex items-start justify-between gap-1 group/title after:absolute after:inset-0 after:content-['']">
                      <span>{program.title}</span>
                      <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover/title:text-[#2563EB] group-hover/title:translate-x-0.5 group-hover/title:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                    </Link>
                  </h3>

                  {/* University Row with Icon Container */}
                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200/80 flex items-center justify-center shrink-0 shadow-2xs group-hover:scale-105 transition-transform">
                      <Building2 className="w-4 h-4 text-[#E8A300]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate group-hover:text-[#0B2553] transition-colors">
                        {program.university.name}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {program.faculty}
                      </p>
                    </div>
                  </div>

                  {/* Duration & Intake Meta Bar */}
                  <div className="grid grid-cols-2 gap-2 text-xs mt-3.5 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 bg-slate-50/80 px-2.5 py-1.5 rounded-xl border border-slate-100 shadow-2xs">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-slate-600 font-semibold text-[11px] truncate">{program.duration}</span>
                    </div>
                    <div className="flex items-center gap-1.5 bg-slate-50/80 px-2.5 py-1.5 rounded-xl border border-slate-100 shadow-2xs">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-slate-600 font-semibold text-[11px] truncate" title={program.intakeMonths}>
                        {program.intakeMonths}
                      </span>
                    </div>
                  </div>

                  {/* Fintech-Grade 1st Year Total Budget Module */}
                  <div className="mt-4 bg-gradient-to-b from-slate-50/90 to-slate-100/40 rounded-2xl p-3.5 border border-slate-200/90 shadow-2xs relative overflow-hidden group/pricing transition-all">
                    {/* Primary Highlight: 1st Year Total Budget Header */}
                    <div className="relative bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white -mx-1.5 -mt-1.5 p-3 rounded-xl shadow-sm mb-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-100">
                            1st Year Total Budget
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold bg-white/20 backdrop-blur-xs px-2 py-0.5 rounded-full text-white">
                          Tuition + Upfront
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-1">
                        <span className="text-xl font-black text-white tracking-tight drop-shadow-xs">
                          {formatPrice(totalFirstYear)}
                        </span>
                        {currency === 'MYR' && (
                          <span className="text-[11px] font-medium text-emerald-100 bg-emerald-800/50 px-2 py-0.5 rounded-md">
                            ≈ {formatPKR(totalFirstYear, exchangeRate)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Itemized Fee Breakdown */}
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between items-center text-slate-600">
                        <span className="font-medium text-slate-500">1st Year Tuition:</span>
                        <span className="font-black text-[#0B2553]">{formatPrice(firstYearTuition)}</span>
                      </div>

                      <div className="flex justify-between items-center text-slate-600">
                        <span className="font-medium text-slate-500">Initial Upfront (eVAL + Admin):</span>
                        <span className="font-bold text-[#BA2E34]">{formatPrice(program.totalInitialMYR || 9500)}</span>
                      </div>

                      <div className="flex justify-between items-center pt-2 border-t border-slate-200/70 text-slate-600">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>Visa Renewal (Yr 2+):</span>
                        </span>
                        <span className="text-[11px] font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                          {formatPrice(yearlyRenewalFee)} / yr
                        </span>
                      </div>
                    </div>

                    {/* Scholarship / Rebate Banner */}
                    {program.scholarship && (
                      <div className="mt-2.5 pt-2 border-t border-amber-200/50 flex items-center gap-1.5 text-[11px] text-[#9A6700] font-semibold bg-amber-50/80 -mx-1 p-1.5 rounded-lg border border-amber-200/70">
                        <BadgePercent className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="truncate">{program.scholarship}</span>
                      </div>
                    )}
                  </div>

                  {/* Counselor Drawer Toggle */}
                  <button
                    type="button"
                    onClick={() => setExpandedProgramId((current) => current === program.id ? null : program.id)}
                    aria-expanded={expandedProgramId === program.id}
                    className="relative z-10 mt-3.5 w-full flex items-center justify-between rounded-xl border border-slate-200/80 bg-white/70 hover:bg-slate-50 px-3.5 py-2 text-left text-[11px] font-bold text-[#0B2553] transition-all cursor-pointer shadow-2xs group/btn"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                      <span>{expandedProgramId === program.id ? 'Hide 4-Year Breakdown' : 'Show 4-Year Fee Breakdown'}</span>
                    </span>
                    <ChevronDown className={`w-4 h-4 text-slate-400 group-hover/btn:text-[#0B2553] transition-transform duration-200 ${expandedProgramId === program.id ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Counselor Drawer Body */}
                  {expandedProgramId === program.id && (
                    <div className="relative z-10 mt-2.5 rounded-2xl border border-blue-100 bg-gradient-to-b from-blue-50/60 to-indigo-50/30 p-3.5 space-y-2 text-[11px] shadow-inner">
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {[
                          ['1st Year', program.firstYearFeeMYR],
                          ['2nd Year', program.secondYearFeeMYR],
                          ['3rd Year', program.thirdYearFeeMYR],
                          ['4th Year', program.fourthYearFeeMYR],
                        ].map(([label, value]) => (
                          <div key={label as string} className="flex justify-between items-center gap-1 text-slate-600 bg-white/60 px-2 py-1 rounded-md border border-blue-50">
                            <span className="text-slate-500">{label}:</span>
                            <strong className="text-slate-900 font-bold">{value ? formatPrice(value as number) : 'Not set'}</strong>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-between items-center gap-2 border-t border-blue-100/80 pt-2 text-slate-600">
                        <span>Annual Visa Renewal:</span>
                        <strong className="text-blue-900 bg-white/80 px-2 py-0.5 rounded-md border border-blue-100">{formatPrice(yearlyRenewalFee)} / yr</strong>
                      </div>

                      {program.academicReq && (
                        <p className="border-t border-blue-100/80 pt-2 text-slate-600">
                          <strong className="text-[#0B2553]">Academic:</strong> {program.academicReq}
                        </p>
                      )}
                      {program.englishReq && (
                        <p className="text-slate-600">
                          <strong className="text-[#0B2553]">English:</strong> {program.englishReq}
                        </p>
                      )}
                      {program.pakistanNotes && (
                        <p className="text-slate-600">
                          <strong className="text-[#0B2553]">Counselor note:</strong> {program.pakistanNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Action Buttons */}
                <div className="relative z-10 mt-5 pt-4 border-t border-slate-100 flex items-center gap-2.5">
                  <Link
                    href={detailUrl}
                    className="flex-1 text-center py-2.5 px-3.5 bg-slate-100/90 hover:bg-[#0B2553] text-slate-700 hover:text-white text-xs font-bold rounded-xl transition-all duration-200 shadow-2xs hover:shadow-md flex items-center justify-center gap-1 group/breakdown"
                  >
                    <span>Full Breakdown</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover/breakdown:text-white transition-colors" />
                  </Link>
                  <button
                    onClick={() => openModal(program.title, program.id)}
                    className="btn-meezab-gold py-2.5 px-4 text-xs font-bold rounded-xl transition-all duration-200 shadow-md hover:shadow-lg flex items-center gap-1.5 cursor-pointer group/apply"
                  >
                    <span>Apply Now</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#07172B] group-hover/apply:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Show more cards */}
      {visibleCount < filteredPrograms.length && (
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + CARDS_PER_BATCH)}
            className="px-6 py-3 bg-[#0B2553] text-white text-xs font-bold rounded-xl hover:bg-[#3A60A1] shadow-xs cursor-pointer"
          >
            Show More Programs
          </button>
          <p className="text-xs text-slate-500 mt-2">
            Showing {visiblePrograms.length} of {filteredPrograms.length} programs
          </p>
        </div>
      )}

      {/* Sticky PDF selection bar (Phase 4) */}
      {pdfSelectedIds.size > 0 && (
        <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:right-6 z-50 flex flex-wrap items-center gap-x-3 gap-y-2 bg-[#0B2553] text-white rounded-2xl shadow-2xl px-4 py-3 border border-white/10">
          <span className="text-xs font-bold">
            {pdfSelectedIds.size} program{pdfSelectedIds.size === 1 ? '' : 's'} selected for PDF
            {pdfSelectedIds.size >= PDF_MAX_PROGRAMS && (
              <span className="text-amber-300 font-semibold"> (max {PDF_MAX_PROGRAMS})</span>
            )}
          </span>
          <button
            type="button"
            onClick={() => setPdfSelectedIds(new Set())}
            className="text-[11px] font-bold text-slate-300 hover:text-white underline cursor-pointer"
          >
            Clear
          </button>
          <ProgramPdfDownload
            selectedIds={Array.from(pdfSelectedIds)}
            triggerClassName="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E8A300] hover:bg-amber-400 text-[#07172B] text-xs font-extrabold rounded-xl shadow-xs active:scale-95 transition-all cursor-pointer"
          />
        </div>
      )}
    </div>
  );
}
