import type { CSSProperties } from 'react';
import { COLORS } from '../theme';

/** The dark red ribbon of the posters, behind a key word. */
export const RIBBON: CSSProperties = {
  background: COLORS.ribbon,
  border: `4px solid ${COLORS.gold}`,
  padding: '0.18em 0.4em 0.24em',
};
