/** Содержимое портфолио: одинаковое на экране и в PDF. */
import type { Locale } from '../content';
import { fmtDate } from '../i18n';
export interface PortfolioItem { kind: string; id: string; title: string; meta: string; body: string; files: string[] }
export function portfolioItem(s: any, kind: string, id: string, l: Locale, t: any): PortfolioItem | null {
  if (kind === 'task') { const k = s.tasks[id]; if (!k) return null; const q = k.versions[k.versions.length - 1]; return { kind, id, title: k.title, meta: `${t('pf.task')} · ${fmtDate(k.acceptedAt || q?.at, l)}`, body: q?.text || '', files: q?.files || [] }; }
  if (kind === 'initiative') { const i = s.initiatives[id]; if (!i) return null; const q = i.versions[i.versions.length - 1]; return { kind, id, title: i.title, meta: `${t('pf.initiative')} · ${t('st.' + i.status)}`, body: [`${t('init.f.problem')}: ${i.problem}`, `${t('init.f.goal')}: ${i.goal}`, q?.text || '', i.analysis ? `${t('init.f.analysis')}: ${i.analysis}` : ''].filter(Boolean).join('\n'), files: q?.files || [] }; }
  if (kind === 'observation') { const o = s.observations[id]; if (!o) return null; return { kind, id, title: o.topic, meta: `${t('pf.observation')} · ${fmtDate(o.date, l)}`, body: [`${t('obs.strength')}: ${o.strength}`, ...o.changes, `${t('obs.agreement')}: ${o.agreement}`].join('\n'), files: [] }; }
  if (kind === 'self') { const o = s.selfAnalyses[id]; if (!o) return null; return { kind, id, title: o.topic, meta: `${t('pf.self')} · ${fmtDate(o.date, l)}`, body: Object.values(o.answers).join('\n'), files: [] }; }
  const r = s.routes[id]; if (!r?.conclusion) return null; return { kind, id, title: t('route.conclusion'), meta: fmtDate(r.conclusion.at, l), body: [r.conclusion.dynamics, r.conclusion.strengths, r.conclusion.recommendations].join('\n'), files: [] };
}
