/** Структура исходного журнала: имена листов, столбцы и диапазоны. Общая для выгрузки и загрузки. */
export const col = (n: number): string => (n > 26 ? col(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
export const FIRST = 4;
export const SHEETS = { help: 'Инструкция', sum: 'Сводка', par: 'Параметры', list: 'Список', in: 'Вход', mid: 'Промежуточный', final: 'Итог', tsesIn: 'TSES_вход', tsesOut: 'TSES_итог', needs: 'Затруднения', act: 'Мероприятия', dyn: 'Динамика' } as const;
export const MEASURE_SHEETS = [['in', 20, 3], ['mid', 20, 3], ['final', 20, 3], ['tsesIn', 24, 5], ['tsesOut', 24, 5], ['needs', 30, 5]] as const;
export const FLAGS = [0, 1, 5, 8, 9]; // столбцы листа «Мероприятия» со значениями 1/0
export const DEMO_RE = /демо|demo|условн\S* (?:\(\S+\) )?данн|данны\S* условн|шартты деректер/i;
