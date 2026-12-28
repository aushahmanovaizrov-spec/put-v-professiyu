'use client';
import dynamic from 'next/dynamic';
/** Приложение целиком работает в браузере: демоверсия не обращается к рабочей базе. */
export const Client = dynamic(() => import('../ui/App'), { ssr: false, loading: () => <div className="boot"><p>Загружаем… / Жүктелуде…</p></div> });
