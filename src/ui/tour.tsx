'use client';
import { useEffect, useMemo, useRef, useState , type ReactNode } from 'react';
import * as C from '../domain/calc';
import { CONTENT } from '../content';
import { buildSeed, DEMO_NOW, DEMO_TODAY } from '../demo/seed';
import { TOUR_KK } from '../demo/tour-kk';
import { project, query } from '../domain/engine';
import { cardResult, currentCard } from '../domain/logic';
import { PERIODS, type Actor, type Role } from '../domain/types';
import type { Summary } from '../domain/summary';
import { fixed, fmtDate } from '../i18n';
import { hbars, line } from './charts';
import { Btn, Icon, Logo, Status, useApp } from './lib';

const actor = (role: Role, userId: string): Actor => ({ userId, role, roleId: 'r-' + userId, mode: 'demo', now: DEMO_NOW, today: DEMO_TODAY, surveyEnabled: true });
/** Управляемый показ. Читает неизменяемый исходный набор: ничего не создаёт и не меняет данные демоверсии посетителя. */
export function Tour({ onDemo, onReport, qr }: { onDemo: () => void; onReport: () => void; qr: string }) {
  const { t, l, go, setLocale } = useApp(); const [i, set] = useState(0); const root = useRef<HTMLDivElement>(null); const [w, setW] = useState(700);
  const D = useMemo(() => { const s = buildSeed(); const T = project(s, actor('teacher', 'u-t07')), M = project(s, actor('mentor', 'u-m07')); const sum = query(s, actor('head', 'u-head'), 'summary', {}) as Summary; return { T, M, sum, as: project(s, actor('head', 'u-head')).assignments['as-2'] }; }, []);
  const q = (x: string) => (l === 'kk' ? x.split('\n').map((y) => TOUR_KK[y] ?? y).join('\n') : x); const go2 = (n: number) => { set(Math.max(0, Math.min(5, n))); root.current?.scrollTo(0, 0); };
  useEffect(() => { const k = (e: KeyboardEvent) => { if (['ArrowRight', 'PageDown'].includes(e.key)) set((x) => Math.min(5, x + 1)); if (['ArrowLeft', 'PageUp'].includes(e.key)) set((x) => Math.max(0, x - 1)); }; addEventListener('keydown', k); const ro = new ResizeObserver(() => { const c = root.current?.clientWidth || 700; setW(c >= 1100 ? Math.round(((Math.min(1400, c) - 48 - 40) * 0.54) / 1.35) : Math.min(860, c - 48)); }); ro.observe(root.current!); return () => { removeEventListener('keydown', k); ro.disconnect(); }; }, []);
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.current?.requestFullscreen?.().catch(() => {}); };
  const nd = D.T.responses['needs-t07'], m = C.blockMeans('needs', nd.answers), bl = CONTENT[l].needs.blocks; const a = D.T.tasks['task-07-a'], a2 = D.M.tasks['task-07-a']; const di = D.T.diary['diary-07'], ini = D.T.initiatives['in-07']; const pts = PERIODS.map((p) => { const c = currentCard(D.T, 't07', p); return { p, c, r: cardResult(D.T, c)! }; }); const Ver = ({ x }: { x: any }) => <article className="ver"><h4>{t('c.version')} {x.v} <small>{fmtDate(x.at, l)}</small></h4><p className="pre">{q(x.text)}</p></article>;
  const Svg = ({ x }: { x: string }) => <div className="tchart" dangerouslySetInnerHTML={{ __html: x }} />;
  const body: [ReactNode, ReactNode][] = [
    [<><blockquote>{q(nd.open[2])}</blockquote><h3>{t('tour.from')}</h3><ul className="from">{[2, 1].map((b) => <li key={b}><b>{bl[b]}</b>: ({[1, 2, 3, 4, 5].map((k) => nd.answers[b * 5 + k]).join(' + ')}) : 5 = <b>{fixed(m[b], 1)}</b></li>)}</ul></>, <><Svg x={hbars(t('tour.means'), bl.map((b, k) => ({ label: b, value: m[k] })), Math.max(w, 370), l, '')} /></>],
    [<><h3>{q(a.title)}</h3><p>{q(a.description)}</p><ol className="flow"><li>{t('tour.proposed')}</li><li>{t('c.due')}: <b>{fmtDate(a.due, l, true)}</b></li><li>{t('tour.sent')}: <b>{fmtDate(a.versions[0].at, l, true)}</b></li></ol></>, <><Ver x={a.versions[0]} /></>],
    [<><p className="tag">{t('tour.asMentor')}</p><blockquote>{q(a2.comments[0].text)}<br /><small>{fmtDate(a2.comments[0].at, l, true)} · <Status k="rework" /></small></blockquote></>, <><h3>{t('tour.sample')}</h3><Ver x={a2.versions[1]} /><blockquote>{q(a2.comments[1].text)}<br /><small>{fmtDate(a2.comments[1].at, l, true)} · <Status k="accepted" /></small></blockquote></>],
    [<><h3>{CONTENT[l].diary[2].title}</h3><ul>{CONTENT[l].diary[2].fields.map((f, k) => di.data[k] && <li key={k}><small>{f}:</small> {q(di.data[k])}</li>)}</ul></>, <><h3>{t('tour.compare')}: «{q(ini.title)}»</h3><div className="grid2"><Ver x={ini.versions[0]} /><Ver x={ini.versions[1]} /></div></>],
    [<><ul className="from">{pts.map((x) => <li key={x.p}><b>{t('per.' + x.p)}</b>, {fmtDate(x.c!.date, l)}: {t('tour.sum', { s: C.sum(C.vector('expert', x.c!.scores) as number[]), m: fixed(x.r.overall, 1), i: fixed(x.r.index, 0) })}</li>)}</ul><p className="tag">{t('tour.expert')}</p></>, <><Svg x={line(t('diag.chartTitle'), pts.map((x) => ({ label: t('per.' + x.p), sub: fmtDate(x.c!.date, l), value: x.r.index })), w, '')} /></>],
    [<><p className="answer">{CONTENT[l].areas[2]}: {t('head.chose', { n: D.sum.needs.counts[2]!, m: D.sum.needs.n })}</p><section className="card"><h3>{t('tour.assignment')}: «{q(D.as.topic)}» <Status k="draft" /></h3><p>{q(D.as.expected)}</p><p>{t('c.due')}: {fmtDate(D.as.due, l, true)}</p></section></>, <><div className={qr ? 'withqr' : ''}><Svg x={hbars(t('sum.needs'), CONTENT[l].areas.map((x, k) => ({ label: x, value: D.sum.needs.counts[k] })), qr && w > 500 ? w - 145 : Math.max(w, 370), l, t('sum.masked', { k: 5 }))} />{qr && <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />}</div><div className="row finish"><Btn kind="accent" onClick={onDemo}>{t('land.demo')}</Btn><Btn icon="down" onClick={onReport}>{t('tour.report')}</Btn></div>{!qr && <p className="hint">{t('qr.none')}</p>}</>],
  ];
  return <div className="tour" ref={root}><header><Logo size={36} /><p className="tag">{t('demo.mark')}</p><span className="grow" /><Btn kind="ghost" onClick={() => setLocale(l === 'ru' ? 'kk' : 'ru')}>{l === 'ru' ? 'Қазақша' : 'Русский'}</Btn><Btn kind="ghost" icon="full" onClick={full}>{t('tour.full')}</Btn><Btn kind="ghost" icon="close" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); go('home'); }}>{t('c.close')}</Btn></header>
    <main><div className="tl"><p className="stepno">{t('tour.step', { a: i + 1, b: 6 })} · {['0–15', '15–30', '30–45', '45–60', '60–75', '75–90'][i]} {t('tour.sec')}</p><h1>{t(`tour.t${i + 1}`)}</h1><p className="big">{t(`tour.x${i + 1}`)}</p>{body[i][0]}</div><div className="tl">{body[i][1]}</div></main>
    <footer><Btn icon="back" disabled={!i} onClick={() => go2(i - 1)}>{t('c.prev')}</Btn><ol className="dots">{body.map((_, k) => <li key={k}><button type="button" aria-label={t('tour.step', { a: k + 1, b: 6 })} aria-current={k === i ? 'step' : undefined} onClick={() => go2(k)}>{k + 1}</button></li>)}</ol>{i < 5 ? <Btn kind="pri" onClick={() => go2(i + 1)}>{t('c.next')} <Icon n="next" size={18} /></Btn> : <Btn kind="pri" onClick={() => go2(0)}>{t('tour.again')}</Btn>}</footer></div>;
}
