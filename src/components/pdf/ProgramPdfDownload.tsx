'use client';

import React, { useEffect, useState } from 'react';
import { FileDown, X, AlertCircle } from 'lucide-react';

// Client-side mirror of the server cap in /api/programs/pdf.
export const PDF_MAX_PROGRAMS = 10;

interface ProgramPdfDownloadProps {
  selectedIds: string[];
  triggerClassName?: string;
  triggerLabel?: string;
  onDownloaded?: () => void;
}

/**
 * "Download PDF" action for a set of selected programs (Phase 4).
 * Opens a small dialog for the optional student name ("Prepared for") and an
 * editable counselor name (pre-filled from the signed-in account), then POSTs
 * to /api/programs/pdf and saves the returned PDF via a blob download.
 */
export function ProgramPdfDownload({
  selectedIds,
  triggerClassName,
  triggerLabel,
  onDownloaded,
}: ProgramPdfDownloadProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [counselorName, setCounselorName] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const count = selectedIds.length;
  const overLimit = count > PDF_MAX_PROGRAMS;

  // Pre-fill the counselor name from the signed-in account (fetch early, on
  // mount, so it is already there when the dialog opens).
  useEffect(() => {
    if (counselorName) return;
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        const u = data?.user ?? {};
        const fromEmail = typeof u.email === 'string' ? u.email.split('@')[0] : '';
        const name = u.username || u.name || fromEmail;
        if (name) setCounselorName(name);
      })
      .catch(() => {});
  }, [counselorName]);

  const handleOpen = () => {
    setError(null);
    setIsOpen(true);
  };

  const handleGenerate = async () => {
    if (count === 0 || overLimit) return;
    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/programs/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programIds: selectedIds,
          studentName: studentName.trim() || undefined,
          counselorName: counselorName.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to generate the PDF. Please try again.');
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : 'Meezab-Programs.pdf';

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setIsOpen(false);
      setStudentName('');
      onDownloaded?.();
    } catch {
      setError('Failed to generate the PDF. Please check your connection and try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        disabled={count === 0}
        className={
          triggerClassName ||
          'inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50 active:scale-95 transition-all cursor-pointer'
        }
      >
        <FileDown className="w-3.5 h-3.5" />
        <span>{triggerLabel || 'Download PDF'}</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#0B2553]">Download Program PDF</h3>
                <p className="text-[13px] leading-snug text-slate-600 mt-0.5">
                  A branded Meezab PDF for {count} selected program{count === 1 ? '' : 's'}, ready
                  to send to the student on WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {overLimit && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-px" />
                <span>
                  A student PDF can include at most {PDF_MAX_PROGRAMS} programs. Please narrow
                  your selection (currently {count}).
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Student Name <span className="font-semibold text-slate-500">(optional — the PDF starts with “Dear …”)</span>
              </label>
              <input
                type="text"
                name="meezab-student-name"
                autoComplete="off"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Ahmed Raza"
                maxLength={80}
                className="w-full text-sm font-medium text-slate-900 bg-white placeholder:text-slate-400 border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Prepared By <span className="font-semibold text-slate-500">(your name, from your account)</span>
              </label>
              <input
                type="text"
                name="meezab-counselor-name"
                autoComplete="off"
                value={counselorName}
                onChange={(e) => setCounselorName(e.target.value)}
                placeholder="Counselor name"
                maxLength={80}
                className="w-full text-sm font-medium text-slate-900 bg-white placeholder:text-slate-400 border border-slate-300 rounded-xl px-3 py-2.5 focus:outline-hidden focus:ring-2 focus:ring-[#0B2553]"
              />
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-px" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating || count === 0 || overLimit}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0B2553] hover:bg-[#3A60A1] text-white text-xs font-bold rounded-xl shadow-xs disabled:opacity-50 active:scale-95 transition-all cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>{isGenerating ? 'Generating...' : 'Generate PDF'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
