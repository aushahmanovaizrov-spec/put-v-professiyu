/** Обезличивание текста перед отправкой помощнику: коды, почта, телефоны, ИИН, похожие на Ф. И. О. слова. */
export const AI_OPS = ['goal', 'plan', 'feedback', 'questions', 'trial'] as const;
export type AiOp = (typeof AI_OPS)[number];
export function scrub(text: string, names: string[] = []): string {
  let s = text; for (const n of names.filter((x) => x && x.length > 2)) s = s.split(n).join('[имя]');
  return s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[почта]').replace(/(?<!\d)\d{12}(?!\d)/g, '[номер]').replace(/(?:\+?7|8)[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/g, '[телефон]')
    .replace(/(?<![\p{L}\d])[ПНМРАPHN]-?\d{2,4}(?!\d)/gu, '[код]')
    .replace(/(?<!\p{L})\p{Lu}\p{Ll}+(?:ов|ев|ин|ова|ева|ина|ский|ская|енко|баев|баева|беков|бекова)?\s+\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+(?:вич|вна|ұлы|қызы|улы|кызы))(?!\p{L})/gu, '[имя]')
    .replace(/(?<!\p{L})\p{Lu}\p{Ll}+\s+\p{Lu}\.\s?(?:\p{Lu}\.)?/gu, '[имя]').replace(/(?<!\p{L})\p{Lu}\.\s?\p{Lu}\.\s?\p{Lu}\p{Ll}+/gu, '[имя]').replace(/https?:\/\/\S+/g, '[ссылка]').slice(0, 4000);
}
