import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { adminInvite, Agent, APP, invite, pool, resetLimits, startWork } from '../support/work';
import { TABLES } from '../../src/server/schema';

let w: Awaited<ReturnType<typeof startWork>>; const A: Record<string, Agent> = {}; const id: Record<string, string> = {};
const code = async (p: Promise<any>) => p.then(() => 'ok', (e) => e.code as string); const vals = (o: any) => Object.values(o) as any[];
const join = async (k: string, email: string, c?: string) => { const a = (A[k] = new Agent()); await a.login(w.oidc, { sub: 's-' + k, email, name: 'Тестовый ' + k }); await a.cmd('consent.give'); if (c) await a.cmd('invite.accept', { code: c }); return a; };
const scores = (n: number, v: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, v]));
beforeAll(async () => {
  w = await startWork(); const c = await adminInvite('admin@example.org'); const ad = await join('admin', 'admin@example.org', c);
  id.org = (await ad.cmd('org.save', { name: 'Школа А', nameKk: 'А мектебі', tz: 'Asia/Almaty' })).result.id; id.org2 = (await ad.cmd('org.save', { name: 'Школа Б', nameKk: 'Б мектебі' })).result.id; id.year = (await ad.cmd('year.save', { label: '2026–2027', start: '2026-09-01', end: '2027-05-31' })).result.id;
  id.c1 = (await ad.cmd('cohort.save', { name: 'Набор 1', yearId: id.year, orgIds: [id.org] })).result.id; id.c2 = (await ad.cmd('cohort.save', { name: 'Набор 2', yearId: id.year, orgIds: [id.org2] })).result.id;
  const T = (co: string, org: string, teacherCode: string) => invite(ad, { role: 'teacher', orgId: org, cohortIds: [co], teacherCode });
  await join('t1', 't1@example.org', await T(id.c1, id.org, 'П-01')); await join('t2', 't2@example.org', await T(id.c1, id.org, 'П-02')); await join('t3', 't3@example.org', await T(id.c2, id.org2, 'П-01'));
  await join('m1', 'm1@example.org', await invite(ad, { role: 'mentor', orgId: id.org })); await join('m2', 'm2@example.org', await invite(ad, { role: 'mentor', orgId: id.org }));
  await join('e1', 'e1@example.org', await invite(ad, { role: 'methodist', orgId: id.org, cohortIds: [id.c1] })); await join('e2', 'e2@example.org', await invite(ad, { role: 'methodist', orgId: id.org2, cohortIds: [id.c2] })); await join('h1', 'h1@example.org', await invite(ad, { role: 'head', orgId: id.org })); await join('new', 'new@example.org');
  const st = await A.e1.state(); id.t1 = vals(st.teachers).find((x) => x.code === 'П-01').id; id.t2 = vals(st.teachers).find((x) => x.code === 'П-02').id; id.m1 = (await A.m1.api('/api/state')).me.userId; id.m2 = (await A.m2.api('/api/state')).me.userId;
  await A.e1.cmd('pair.assign', { teacherId: id.t1, mentorId: id.m1, from: '2026-09-01' }); await A.e1.cmd('pair.assign', { teacherId: id.t2, mentorId: id.m2, from: '2026-09-01' });
}, 120000);
afterAll(async () => { await w?.stop(); });

describe('схема', () => {
  it('столбцы базы совпадают с описанием, на всех таблицах включена защита строк', async () => {
    const cols = (await pool().query("select table_name t, column_name c from information_schema.columns where table_schema = 'public'")).rows; for (const x of vals(TABLES)) for (const c of ['id', 'rev', 'data', ...x.cols.map((q: any) => q.col)]) expect(cols.some((r) => r.t === x.table && r.c === c), `${x.table}.${c}`).toBe(true);
    expect((await pool().query("select tablename from pg_tables where schemaname = 'public' and not rowsecurity and tablename <> 'schema_migrations'")).rows).toEqual([]);
  });
  it('в новой рабочей базе нет демонстрационных участников', async () => { const r = await pool().query("select count(*)::int n from teachers where id like 't0%' or data->>'demo' = 'true'"); expect(r.rows[0].n).toBe(0); });
});
describe('вход и сеансы (учебный поставщик OpenID Connect)', () => {
  it('неподтверждённая почта, чужая аудитория и подмена nonce не дают сеанса', async () => { for (const [p, e] of [[{ verified: false }, 'email'], [{ aud: 'other' }, 'failed'], [{ nonce: 'bad' }, 'failed']] as const) { const a = new Agent(); const r = await a.login(w.oidc, { sub: 'x', email: 'x@example.org', name: 'X', ...p }); expect(r.headers.get('location')).toBe(`${APP}/?login=${e}`); expect(a.jar.has('__Host-pvp-session')).toBe(false); } });
  it('ответ с чужим state отклоняется', async () => { const a = new Agent(); await a.raw('/api/auth/google'); expect((await a.raw('/api/auth/callback?code=1&state=zzz')).headers.get('location')).toContain('login=expired'); });
  it('cookie недоступна скриптам, в базе лежит только хеш', async () => { const a = new Agent(); const r = await a.login(w.oidc, { sub: 's-new', email: 'new@example.org', name: 'X' }); const c = r.headers.getSetCookie().find((x) => x.includes('pvp-session='))!; expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Lax/); const raw = a.jar.get('__Host-pvp-session')!; expect((await pool().query('select 1 from sessions where token_hash = $1', [raw])).rowCount).toBe(0); });
  it('выход со всех устройств закрывает второй сеанс', async () => { const a = new Agent(), b = new Agent(); for (const x of [a, b]) await x.login(w.oidc, { sub: 's-two', email: 'two@example.org', name: 'Два' }); await b.state(); await a.api('/api/auth/logout', { all: true }); expect(await code(b.state())).toBe('session'); });
  it('запрос без сеанса и с чужим Origin отклоняется', async () => { expect(await code(new Agent().state())).toBe('session'); expect((await A.t1.raw('/api/command', { method: 'POST', body: { type: 'profile.save', locale: 'kk' }, headers: { origin: 'https://evil.test' } })).status).toBe(403); });
});
describe('роли и границы доступа', () => {
  it('неподтверждённый пользователь не получает роль руководителя', async () => {
    await A.new.cmd('role.request', { role: 'head', orgId: id.org }); const v = await A.new.api('/api/state'); expect(v.me.role).toBe(null); expect(vals(v.state.teachers)).toEqual([]); const req = vals(v.state.roles)[0]; expect(req.status).toBe('requested'); expect(await code(A.new.api('/api/query', { name: 'summary', p: {} }))).toBe('forbidden'); expect(await code(A.new.cmd('role.approve', { id: req.id }))).toBe('forbidden');
    A.new.role = vals((await A.h1.state()).roles).find((r) => r.role === 'head').id; expect((await A.new.api('/api/state')).me.role).toBe(null); A.new.role = '';
  });
  it('приглашение нельзя принять с другим адресом или повторно', async () => { const c = await invite(A.admin, { role: 'head', orgId: id.org, email: 'other@example.org' }); expect(await code(A.new.cmd('invite.accept', { code: c }))).toBe('invite_email'); const d = await invite(A.admin, { role: 'mentor', orgId: id.org2 }); await A.e2.cmd('invite.accept', { code: d }); expect(await code(A.new.cmd('invite.accept', { code: d }))).toBe('invite_invalid'); });
  it('переключение доступно только между своими подтверждёнными ролями', async () => { const me2 = (await A.e2.api('/api/state')).me.userId; const rs = vals((await A.e2.state()).roles).filter((r) => r.userId === me2); const mentor = rs.find((r) => r.role === 'mentor' && r.orgId === id.org2); A.e2.role = mentor.id; expect((await A.e2.api('/api/state')).me.role).toBe('mentor'); A.e2.role = rs.find((r) => r.role === 'methodist').id; expect((await A.e2.api('/api/state')).me.role).toBe('methodist'); });
  it('наставник другой пары и методист другого набора не видят карту', async () => {
    await A.m1.cmd('rating.submit', { teacherId: id.t1, period: 'in', scores: scores(20, 2), notes: {} }); await A.t1.cmd('route.save', { goal: 'Цель П-01', tasksText: '' });
    expect(vals((await A.m1.state()).teachers).map((x) => x.id)).toEqual([id.t1]); expect(vals((await A.m2.state()).routes)).toEqual([]); expect(JSON.stringify(await A.m2.state())).not.toContain('Цель П-01'); expect(JSON.stringify(await A.e2.state())).not.toContain('Цель П-01'); expect(JSON.stringify(await A.h1.state())).not.toContain('Цель П-01'); expect(JSON.stringify(await A.admin.state())).not.toContain('Цель П-01');
    expect(await code(A.m2.cmd('task.create', { teacherId: id.t1, title: 'Чужая', stage: 1, due: '2027-01-01' }))).toBe('forbidden');
  });
  it('дневник виден автору; наставнику — только открытая запись; администратору и методисту никогда', async () => {
    const e = (await A.t1.cmd('diary.save', { template: 0, data: { 0: 'СЕКРЕТНАЯ ЗАПИСЬ' }, date: '2026-12-01' })).result; const has = async (k: string) => JSON.stringify(await A[k].state()).includes('СЕКРЕТНАЯ'); for (const k of ['m1', 'm2', 'e1', 'h1', 'admin', 't2']) expect(await has(k), k).toBe(false);
    await A.t1.cmd('diary.share', { id: e.id }); expect(await has('m1')).toBe(true); for (const k of ['m2', 'e1', 'h1', 'admin']) expect(await has(k), k).toBe(false); await A.t1.cmd('diary.unshare', { id: e.id }); expect(await has('m1')).toBe(false); expect(vals((await A.m1.state()).notifications).some((n) => n.kind === 'diary_shared')).toBe(false); expect((await pool().query("select 1 from audit_log where data::text like '%СЕКРЕТНАЯ%'")).rowCount).toBe(0);
  });
  it('смена наставника закрывает доступ прежнему, история сохраняется', async () => { await A.e1.cmd('pair.assign', { teacherId: id.t2, mentorId: id.m1, from: '2026-12-01', reason: 'Замена' }); expect(vals((await A.m2.state()).teachers)).toEqual([]); expect(vals((await A.e1.state()).pairs).filter((p) => p.teacherId === id.t2)).toHaveLength(2); });
  it('отзыв роли действует со следующего запроса', async () => { const r = vals((await A.admin.state()).roles).find((x) => x.role === 'mentor' && x.userId === id.m2); await A.admin.cmd('role.revoke', { id: r.id, reason: 'Проверка' }); expect((await A.m2.api('/api/state')).me.role).toBe(null); expect(await code(A.admin.cmd('role.revoke', { id: vals((await A.admin.state()).roles).find((x) => x.role === 'admin').id, reason: 'x' }))).toBe('last_admin'); });
  it('без согласия рабочие действия закрыты', async () => { const a = new Agent(); await a.login(w.oidc, { sub: 's-nc', email: 'nc@example.org', name: 'N' }); expect(await code(a.cmd('profile.save', { locale: 'kk' }))).toBe('consent_required'); });
});
describe('работа с версиями и файлами', () => {
  const PDF = new Blob(['%PDF-1.4\n%учебный образец\n'], { type: 'application/pdf' }); const up = async (a: Agent, b: Blob, n: string) => { const d = new FormData(); d.append('file', b, n); const r = await a.raw('/api/files', { method: 'POST', body: d }); return [r.status, await r.json()] as const; };
  it('отправка, доработка, новая версия и принятие сохраняются в базе', async () => {
    const k = (await A.t1.cmd('task.create', { teacherId: id.t1, title: 'Составить дескрипторы', stage: 1, due: '2027-01-20' })).result.id; const [st, f] = await up(A.t1, PDF, 'работа.pdf'); expect(st).toBe(200); id.file = f.id;
    await A.t1.cmd('task.submit', { id: k, text: 'Версия один', files: [f.id] }); await A.m1.cmd('task.review', { id: k, text: 'Добавьте пример' }); await A.t1.cmd('task.submit', { id: k, text: 'Версия два' }); await A.m1.cmd('task.review', { id: k, accept: true, text: 'Принято' });
    const x = (await A.t1.state()).tasks[k]; expect(x.status).toBe('accepted'); expect(x.versions.map((v: any) => v.text)).toEqual(['Версия один', 'Версия два']); expect(x.comments[0].text).toBe('Добавьте пример');
  });
  it('файл открывается только по подписанной ссылке своему получателю', async () => {
    const { url } = await A.m1.api('/api/files/link', { id: id.file }); const r = await A.m1.raw(url); expect(r.status).toBe(200); expect(r.headers.get('content-disposition')).toMatch(/^attachment/); expect(await r.text()).toContain('%PDF'); expect((await A.t2.raw(url)).status).toBe(403); expect((await new Agent().raw(url)).status).toBe(401); expect((await A.m1.raw(url.replace(/e=\d+/, 'e=1'))).status).toBe(403); expect((await A.m1.raw('/api/files/' + id.file)).status).toBe(403); for (const k of ['t2', 'e2', 'h1', 'admin']) expect(await code(A[k].api('/api/files/link', { id: id.file })), k).toBe('not_found');
  });
  it('поддельный формат отклоняется', async () => { expect((await up(A.t1, new Blob(['<script>']), 'a.pdf'))[1].error.code).toBe('file_format'); expect((await up(A.t1, PDF, 'a.exe'))[1].error.code).toBe('file_type'); expect(await code(A.t1.cmd('file.add', { name: 'x.pdf', mime: 'application/pdf', size: 1 }))).toBe('unknown_command'); });
  it('повтор с тем же opId не создаёт дубликат', async () => { const c = { teacherId: id.t1, title: 'Один раз', stage: 1, due: '2027-01-20', opId: 'op-1' }; const [a, b] = await Promise.all([A.t1.cmd('task.create', c), A.t1.cmd('task.create', c)]); expect(a.result.id).toBe(b.result.id); expect(vals((await A.t1.state()).tasks).filter((k) => k.title === 'Один раз')).toHaveLength(1); });
  it('при параллельной правке второй получает сохранённую версию', async () => { const r = vals((await A.t1.state()).routes)[0]; await A.t1.cmd('route.save', { goal: 'Правка А', rev: r.rev }); const e = await A.m1.cmd('route.save', { teacherId: id.t1, goal: 'Правка Б', rev: r.rev }).catch((x) => x); expect(e.code).toBe('conflict'); expect(e.params.current.goal).toBe('Правка А'); });
});
describe('согласование и импорт', () => {
  it('согласованная карта одна, исправление хранит прошлую версию', async () => {
    const k = { teacherId: id.t1, period: 'in' }; const me = vals((await A.e1.state()).ratings).filter((r) => r.teacherId === id.t1); expect(me.length).toBeGreaterThan(0); await A.e1.cmd('rating.submit', { ...k, scores: scores(20, 2), notes: {} });
    await A.e1.cmd('card.approve', { ...k, scores: scores(20, 2), notes: {} }); await A.e1.cmd('card.approve', { ...k, scores: { ...scores(20, 2), 1: 3 }, notes: {}, basis: 'Уточнение по наблюдению' }); const r = (await pool().query('select ver, current from approved_cards where teacher_id = $1 order by ver', [id.t1])).rows; expect(r).toEqual([{ ver: 1, current: false }, { ver: 2, current: true }]);
    expect((await pool().query("select sum(value)::int s from answer_items where source = 'card' and teacher_id = $1", [id.t1])).rows[0].s).toBe(41);
  });
  const imp = async (a: Agent, p: string, cohort = id.c1) => { const d = new FormData(); d.append('file', new Blob([readFileSync(p)]), 'j.xlsx'); d.append('cohortId', cohort); const r = await a.raw('/api/import', { method: 'POST', body: d }); return [r.status, await r.json()] as const; };
  it('демонстрационный журнал в рабочую базу не попадает', async () => { const [, j] = await imp(A.e1, 'samples/DEMO_Zhurnal_2027-05-14_ru.xlsx'); expect(j.error.code).toBe('import_demo'); });
  it('рабочий журнал загружается, повтор ничего не удваивает, отмена возвращает исходное', async () => {
    const n = async () => (await pool().query('select (select count(*) from teachers)::int t, (select count(*) from approved_cards where current)::int c')).rows[0]; const before = await n(); const F = 'tests/fixtures/journal.xlsx'; const [st, j] = await imp(A.e1, F); expect(st, JSON.stringify(j)).toBe(200); expect(await n()).toEqual(before);
    const orgMap = Object.fromEntries(j.view.state.importBatches[j.id].orgs.map((o: any) => [o.name, id.org])); const r = await A.e1.cmd('import.commit', { id: j.id, orgMap }); expect(r.result.protocol.created).toBe(3); const mid = await n(); expect(mid.t).toBe(before.t + 3);
    const [, j2] = await imp(A.e1, F); const r2 = await A.e1.cmd('import.commit', { id: j2.id, orgMap }); expect(r2.result.protocol).toMatchObject({ created: 0, added: 0, changed: 0 }); expect(await n()).toEqual(mid); await A.e1.cmd('import.undo', { id: j2.id }); await A.e1.cmd('import.undo', { id: j.id }); expect(await n()).toEqual(before);
  });
  it('педагог и методист другого набора импортировать не могут', async () => { resetLimits(); expect((await imp(A.t1, 'tests/fixtures/journal.xlsx'))[1].error.code).toBe('forbidden'); expect((await imp(A.e2, 'tests/fixtures/journal.xlsx'))[1].error.code).toBe('forbidden'); });
});
describe('прочее', () => {
  it('опрос в рабочем режиме закрыт', async () => { expect((await A.t1.api('/api/state')).config.survey).toBe(false); expect(await code(A.t1.cmd('survey.submit', { answers: scores(8, 5) }))).toBe('survey_disabled'); });
  it('руководитель получает малую группу скрытой', async () => { const r = (await A.h1.api('/api/query', { name: 'summary', p: {} })).result; expect(r.suppressed).toBe(true); });
  it('без ключа помощник отключён', async () => { expect(await code(A.t1.api('/api/ai', { op: 'goal', topic: 2, text: 'x', locale: 'ru' }))).toBe('ai_off'); });
});
