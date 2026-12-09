/**
 * MindFlow - Role labels
 */

// Display-only override for the role code shown to users — the underlying
// code (e.g. 'MANAGER') still drives permission checks everywhere else; this
// only changes what the label text reads.
const roleDisplayLabels: Record<string, string> = {
  MANAGER: 'Wings Manager',
};

export function formatRoleLabel(code: string): string {
  return roleDisplayLabels[code] ?? code.replace(/_/g, ' ');
}
