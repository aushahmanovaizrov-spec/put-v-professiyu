import type { Locale } from '../content';
import type { Filters, Summary } from '../domain/summary';
import type { State } from '../domain/types';
export interface ExportCtx { state: State; me: { userId: string; code: string; role: string | null }; today: string; l: Locale; demo: boolean; filters: Filters; filterText: string; summary: Summary | null; shareOnly?: boolean }
export { xlsxFile } from './xlsx';
export { pdfFile } from './pdf';
