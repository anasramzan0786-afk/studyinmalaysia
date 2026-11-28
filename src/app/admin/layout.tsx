import React from 'react';

// Phase 3B: the admin area no longer renders its own sidebar/header
// navigation. PortalLayout provides the one unified sidebar for the whole
// portal (with the full Administration section for ADMIN users), so this
// layout only preserves the admin pages' content spacing and width.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-6 md:p-10">
      <div className="max-w-6xl mx-auto">{children}</div>
    </div>
  );
}
