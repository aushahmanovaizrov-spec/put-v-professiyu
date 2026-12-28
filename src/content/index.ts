import { content as ru } from './ru';
import { content as kk } from './kk';
import type { Content } from './ru';
export type Locale = 'ru' | 'kk';
export const LOCALES: Locale[] = ['ru', 'kk'];
export const CONTENT: Record<Locale, Content> = { ru, kk };

export type InstrumentId = 'tses' | 'needs' | 'expert' | 'observation' | 'selfAnalysis' | 'surveyTeacher' | 'surveyMentor' | 'initiative' | 'leadership';
/** [число вопросов, вопросов в блоке, максимум шкалы] */
export const SHAPE: Record<InstrumentId, { n: number; per: number; max: number }> = {
  tses: { n: 24, per: 8, max: 5 }, needs: { n: 30, per: 5, max: 5 }, expert: { n: 20, per: 4, max: 3 },
  observation: { n: 10, per: 10, max: 3 }, selfAnalysis: { n: 8, per: 8, max: 3 },
  surveyTeacher: { n: 8, per: 8, max: 5 }, surveyMentor: { n: 6, per: 6, max: 5 },
  initiative: { n: 7, per: 7, max: 3 }, leadership: { n: 8, per: 8, max: 3 },
};
/** Устойчивый ключ пункта: tses.01, needs.13 … */
export const itemKey = (inst: InstrumentId, i: number) => `${inst}.${String(i + 1).padStart(2, '0')}`;

/** Предметы хранятся по коду; свободный текст (из импорта) показывается как есть. */
export const SUBJECTS: Record<string, [string, string]> = {
  history: ['История', 'Тарих'], math: ['Математика', 'Математика'], kazakh: ['Казахский язык и литература', 'Қазақ тілі мен әдебиеті'],
  russian: ['Русский язык и литература', 'Орыс тілі мен әдебиеті'], english: ['Английский язык', 'Ағылшын тілі'], physics: ['Физика', 'Физика'],
  informatics: ['Информатика', 'Информатика'], biology: ['Биология', 'Биология'], primary: ['Начальные классы', 'Бастауыш сыныптар'],
};
export const subjectName = (s: string, l: Locale) => (SUBJECTS[s] ? SUBJECTS[s][l === 'ru' ? 0 : 1] : s);
