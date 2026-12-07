'use client';

import TreeExplorer from '@/app/components/TreeExplorer';

/**
 * Transitional: the legacy layout editor, still fully functional for features
 * not yet ported to the graph editor (invitations, early access, claims).
 * Slated for removal in F3-05 tahap 2.
 */
export default function LegacyTreePage() {
  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 h-[calc(100vh-61px)]">
      <TreeExplorer />
    </div>
  );
}
