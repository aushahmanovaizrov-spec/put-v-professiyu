import type { InstrumentId } from '../content';
export type Rec = { id: string; rev: number } & Record<string, any>;
/** Коллекции домена. Каждой соответствует таблица PostgreSQL (src/server/schema.ts). */
export const COLLECTIONS = [
  'orgs', 'units', 'years', 'cohorts', 'instruments', 'users', 'roles', 'invites', 'consents',
  'teachers', 'pairs', 'responses', 'ratings', 'cards', 'routes', 'routeVersions', 'tasks', 'events',
  'observations', 'selfAnalyses', 'diary', 'surveyBallots', 'surveyAnswers', 'initiatives', 'leadership',
  'portfolios', 'materials', 'savedMaterials', 'assignments', 'notifications', 'files', 'importBatches',
  'importedActivity', 'completions', 'audit',
] as const;
export type Coll = (typeof COLLECTIONS)[number];
export type State = Record<Coll, Record<string, Rec>>;
export type Role = 'teacher' | 'mentor' | 'methodist' | 'head' | 'admin';
export const ROLES: Role[] = ['teacher', 'mentor', 'methodist', 'head', 'admin'];
export type Period = 'in' | 'mid' | 'final';
export const PERIODS: Period[] = ['in', 'mid', 'final'];
export type { InstrumentId };

export interface Actor { userId: string; role: Role | null; roleId: string | null; mode: 'demo' | 'work'; now: string; today: string; surveyEnabled: boolean }
export interface Command { type: string; opId?: string; [k: string]: any }

export class DomainError extends Error {
  constructor(public code: string, public params: Record<string, any> = {}, public status = 400) { super(code); }
}
export const deny = () => new DomainError('forbidden', {}, 403);

export const emptyState = (): State => Object.fromEntries(COLLECTIONS.map((c) => [c, {}])) as State;
export const list = (s: State, c: Coll) => Object.values(s[c]);

export const TASK_STATUS = ['planned', 'in_progress', 'review', 'rework', 'accepted'] as const;
export const EVENT_TYPES = ['meeting', 'visit', 'practicum', 'consultation', 'open_lesson', 'seminar', 'masterclass', 'session'] as const;
export const EVENT_STATUS = ['requested', 'planned', 'moved', 'cancelled', 'held'] as const;
export const INITIATIVE_STATUS = ['draft', 'sent', 'rework', 'pilot', 'reviewed', 'presented'] as const;
export const PRODUCT_TYPES = ['lessons', 'didactic', 'digital', 'program', 'diagnostic', 'other'] as const;
export const DIRECTIONS = ['theme', 'community', 'talk', 'mentoring', 'contest', 'reserve'] as const;
export const ASSIGN_STATUS = ['draft', 'sent', 'in_progress', 'done'] as const;
