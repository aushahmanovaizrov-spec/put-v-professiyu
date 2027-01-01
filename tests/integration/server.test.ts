import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { account, Agent, APP, newAdmin, pool, resetLimits, startWork } from '../support/work';
import { TABLES } from '../../src/server/schema';

let w: Awaited<ReturnType<typeof startWork>>; const A: Record<string, Agent> = {}; const id: Record<string, string> = {};
const code = async (p: Promise<any>) => p.then(() => 'ok', (e) => e.code as string); const vals = (o: any) => Object.values(o) as any[];
const join = async (k: string, x: { login: string; password: string }) => (A[k] = await new Agent().first(x));
const scores = (n: number, v: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, v]));
beforeAll(async () => {
  w = await startWork(); const ad = await join('admin', await newAdmin());
  id.org = (await ad.cmd('org.save', { name: 'Школа А', nameKk: 'А мектебі', tz: 'Asia/Almaty' })).result.id; id.org2 = (await ad.cmd('org.save', { name: 'Школа Б', nameKk: 'Б мектебі' })).result.id; id.year = (await ad.cmd('year.save', { label: '2026–2027', start: '2026-09-01', end: '2027-05-31' })).result.id;
  id.c1 = (await ad.cmd('cohort.save', { name: 'Набор 1', yearId: id.year, orgIds: [id.org] })).result.id; id.c2 = (await ad.cmd('cohort.save', { name: 'Набор 2', yearId: id.year, orgIds: [id.org2] })).result.id;
  const T = (co: string, org: string, teacherCode: string) => account(ad, { role: 'teacher', orgId: org, cohortIds: [co], teacherCode });
  await join('t1', await T(id.c1, id.org, 'П-01')); await join('t2', await T(id.c1, id.org, 'П-02')); await join('t3', await T(id.c2, id.org2, 'П-01'));
  await join('m1', await account(ad, { role: 'mentor', orgId: id.org })); await join('m2', await account(ad, { role: 'mentor', orgId: id.org }));
  await join('e1', await account(ad, { role: 'methodist', orgId: id.org, cohortIds: [id.c1] })); await join('e2', await account(ad, { role: 'methodist', orgId: id.org2, cohortIds: [id.c2] })); await join('h1', await account(ad, { role: 'head', orgId: id.org })); const n = await account(ad, { role: 'head', orgId: id.org2 }); await join('new', n); await ad.cmd('role.revoke', { id: vals((await ad.state()).roles).find((r) => r.userId === n.userId).id, reason: 'Проверка' }); resetLimits();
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
describe('вход по логину и паролю, сеансы', () => {
  it('неверный пароль, неизвестный логин и перебор не дают сеанса, ответ одинаковый', async () => {
    resetLimits(); const a = new Agent(); const { login, password } = A.t1.access; for (const [l, p] of [[login, 'не тот пароль'], ['ped-zzzzz', password], ["' or 1=1 --", 'x'], [login, '']]) expect(await code(a.login(l, p))).toBe('login_bad'); expect(a.jar.size).toBe(0);
    for (let i = 0; i < 8; i++) await a.login(login, 'x' + i).catch(() => 0); expect(await code(a.login(login, password))).toBe('login_wait'); for (let i = 0; i < 10; i++) await a.login('ped-yyyyy', 'x').catch(() => 0); expect(await code(a.login('ped-yyyyy', 'x'))).toBe('login_wait'); resetLimits(); await a.login('  ' + login.toUpperCase() + ' ', password); expect((await a.api('/api/state')).me.role).toBe('teacher');
  });
  it('временный пароль ничего не открывает, пока не задан свой; слабый пароль отклоняется', async () => {
    const x = await account(A.admin, { role: 'mentor', orgId: id.org2 }); const a = new Agent(); expect((await a.login(x.login, x.password)).mustChange).toBe(true); expect(await code(a.state())).toBe('pass_change'); expect(await code(a.cmd('consent.give'))).toBe('pass_change'); const set = (old: string, next: string) => code(a.api('/api/auth/password', { old, next }));
    expect(await set('чужой', 'Длинный-пароль-1')).toBe('pass_old'); for (const n of ['короткий', x.password, 'мой ' + x.login + ' 1', 'аааааааааааа']) expect(await set(x.password, n), n).toBe('pass_weak'); expect(await set(x.password, 'Длинный-пароль-1')).toBe('ok'); expect((await a.api('/api/state')).me.code).toBe(x.code); expect(await code(new Agent().login(x.login, x.password))).toBe('login_bad');
  });
  it('просроченный временный пароль не действует', async () => { const x = await account(A.admin, { role: 'mentor', orgId: id.org2 }); await pool().query("update accounts set temp_until = now() - interval '1 minute' where login = $1", [x.login]); expect(await code(new Agent().login(x.login, x.password))).toBe('login_temp'); });
  it('новый пароль выдаёт только администратор, не себе; прежний пароль и сеансы закрываются, человек видит уведомление', async () => {
    const x = await account(A.admin, { role: 'mentor', orgId: id.org2 }); const a = await new Agent().first(x); expect(await code(A.e1.cmd('account.reset', { userId: x.userId }))).toBe('forbidden'); expect(await code(A.admin.cmd('account.reset', { userId: (await A.admin.api('/api/state')).me.userId }))).toBe('forbidden');
    const r = (await A.admin.cmd('account.reset', { userId: x.userId })).result; expect(r.login).toBe(x.login); expect(await code(a.state())).toBe('session'); expect(await code(a.login(a.access.login, a.access.password))).toBe('login_bad'); const b = await new Agent().first(r); expect(vals((await b.state()).notifications).some((n) => n.kind === 'password_reset')).toBe(true);
  });
  it('в базе нет паролей, имён и почты; чужой логин виден только администратору', async () => {
    const x = await account(A.admin, { role: 'mentor', orgId: id.org2 }); const dump = async (q: string) => JSON.stringify((await pool().query(q)).rows); for (const q of ['select * from accounts', 'select * from processed_ops', 'select * from audit_log', 'select * from users']) expect(await dump(q), q).not.toContain(x.password); expect(await dump('select pass_hash from accounts')).toContain('s1.');
    for (const u of (await pool().query('select data from users')).rows) expect(Object.keys(u.data)).not.toEqual(expect.arrayContaining(['name'])); expect((await pool().query("select 1 from information_schema.columns where table_schema = 'public' and column_name in ('email', 'phone', 'name') and table_name in ('users', 'accounts')")).rowCount).toBe(0);
    expect(JSON.stringify(await A.admin.state())).toContain(x.login); for (const k of ['e1', 'e2', 'm1', 'h1', 't1']) expect(JSON.stringify(await A[k].state()), k).not.toContain(x.login);
  });
  it('повтор создания не даёт второй записи и не показывает пароль снова', async () => { const c = { role: 'mentor', orgId: id.org2, opId: 'acc-1' }; const a = (await A.admin.cmd('account.create', c)).result, b = (await A.admin.cmd('account.create', c)).result; expect(a.password).toBeTruthy(); expect(b.userId).toBe(a.userId); expect(b.password).toBeUndefined(); });
  it('у педагога обязательны школа из набора и стаж', async () => { const c = (p: any) => code(A.admin.cmd('account.create', { role: 'teacher', orgId: id.org, cohortIds: [id.c1], experience: 2, ...p })); expect(await c({ experience: '' })).toBe('required'); expect(await c({ experience: 9 })).toBe('experience_range'); expect(await c({ orgId: '' })).toBe('required'); expect(await c({ orgId: id.org2 })).toBe('bad_value'); expect(await c({ cohortIds: [] })).toBe('required'); });
  it('cookie недоступна скриптам, в базе лежит только хеш', async () => { resetLimits(); const a = new Agent(); const r = await a.raw('/api/auth/login', { method: 'POST', body: { ...A.t1.access } }); const c = r.headers.getSetCookie().find((x) => x.includes('pvp-session='))!; expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/Secure/); expect(c).toMatch(/SameSite=Lax/); const raw = a.jar.get('__Host-pvp-session')!; expect((await pool().query('select 1 from sessions where token_hash = $1', [raw])).rowCount).toBe(0); });
  it('выход со всех устройств закрывает второй сеанс', async () => { const x = (await new Agent().first(await account(A.admin, { role: 'mentor', orgId: id.org2 }))).access; const a = new Agent(), b = new Agent(); for (const q of [a, b]) await q.login(x.login, x.password); await b.state(); await a.api('/api/auth/logout', { all: true }); expect(await code(b.state())).toBe('session'); });
  it('запрос без сеанса и с чужим Origin отклоняется', async () => { expect(await code(new Agent().state())).toBe('session'); expect((await A.t1.raw('/api/command', { method: 'POST', body: { type: 'profile.save', locale: 'kk' }, headers: { origin: 'https://evil.test' } })).status).toBe(403); });
});
describe('роли и границы доступа', () => {
  it('неподтверждённый пользователь не получает роль руководителя', async () => {
    await A.new.cmd('role.request', { role: 'head', orgId: id.org }); const v = await A.new.api('/api/state'); expect(v.me.role).toBe(null); expect(vals(v.state.teachers)).toEqual([]); const req = vals(v.state.roles).find((r) => r.status === 'requested'); expect(req.status).toBe('requested'); expect(await code(A.new.api('/api/query', { name: 'summary', p: {} }))).toBe('forbidden'); expect(await code(A.new.cmd('role.approve', { id: req.id }))).toBe('forbidden');
    A.new.role = vals((await A.h1.state()).roles).find((r) => r.role === 'head').id; expect((await A.new.api('/api/state')).me.role).toBe(null); A.new.role = '';
  });
  it('вторую роль добавляет только администратор, повтор отклоняется', async () => { const p = { userId: (await A.e2.api('/api/state')).me.userId, role: 'mentor', orgId: id.org2 }; expect(await code(A.e1.cmd('role.add', p))).toBe('forbidden'); await A.admin.cmd('role.add', p); expect(await code(A.admin.cmd('role.add', p))).toBe('duplicate'); });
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
  it('без согласия рабочие действия закрыты', async () => { const x = await account(A.admin, { role: 'mentor', orgId: id.org2 }); const a = new Agent(); await a.login(x.login, x.password); await a.api('/api/auth/password', { old: x.password, next: 'Длинный-пароль-2' }); expect(await code(a.cmd('profile.save', { locale: 'kk' }))).toBe('consent_required'); });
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
  it('загрузку файлов можно отключить настройкой', async () => { process.env.FILES = '0'; expect((await up(A.t1, PDF, 'работа.pdf'))[1].error.code).toBe('files_off'); expect((await A.t1.api('/api/state')).config.files).toBe(false); delete process.env.FILES; });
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
