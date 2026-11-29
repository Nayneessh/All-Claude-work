import type { Page } from '@playwright/test';
export interface ContrastFinding { ratio: number; need: number; text: string; where: string; fg: string; bg: string }
/** Every visible text element whose contrast against the real backdrop is below its WCAG threshold (default 4.5:1; large text 3:1). */
export function contrastViolations(page: Page, opts?: { min?: number }): Promise<ContrastFinding[]>;
export function summarize(list: ContrastFinding[]): (ContrastFinding & { count: number })[];
