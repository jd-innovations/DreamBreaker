import type { ThemeRoles } from '@/theme';

/**
 * Colours for a facility's access badge (public / membership / private).
 * Light mode keeps the original hand-picked pairs exactly; dark mode uses the
 * status roles so the pills sit on the dark surface instead of glowing.
 */
const LIGHT: Record<string, { bg: string; color: string }> = {
  public:     { bg: '#DCFCE7', color: '#16A34A' },
  membership: { bg: '#FEF9C3', color: '#CA8A04' },
  private:    { bg: '#FEE2E2', color: '#DC2626' },
};

export function facilityAccessColors(
  access: string,
  th: ThemeRoles,
  scheme: 'light' | 'dark',
): { bg: string; color: string } {
  const key = access in LIGHT ? access : 'public';
  if (scheme === 'light') return LIGHT[key];
  if (key === 'membership') return { bg: th.warningBg, color: th.warning };
  if (key === 'private') return { bg: th.dangerBg, color: th.danger };
  return { bg: th.successBg, color: th.success };
}
