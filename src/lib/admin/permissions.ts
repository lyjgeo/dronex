export function hasDronexAdminRole(
  rows: Array<{ role?: string }> | null | undefined,
): boolean {
  return (rows ?? []).some(
    (row) => row.role === 'admin' || row.role === 'super_admin',
  );
}
