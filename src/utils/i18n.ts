export type SupportedLanguage = 'EN' | 'DE';

export interface TranslationBundle {
    daysFull: readonly [string, string, string, string, string, string, string];
    daysShort: readonly [string, string, string, string, string, string, string];
    sleepRestNow: string;
    sleepUrgent: string;
    sleepTired: string;
    sleepRested: string;
    mandatoryBreakNow: string;
    mandatoryBreakUrgent: string;
    mandatoryBreakSoon: string;
    mandatoryBreakOk: string;
    unknown: string;
    now: string;
    overdue: string;
    pedals: {
        throttle: string;
        brake: string;
        clutch: string;
    };
}

const BUNDLES: Record<SupportedLanguage, TranslationBundle> = {
    EN: {
        // SCS `timeAbs` starts at Monday (day 1 = index 0)
        daysFull: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        daysShort: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        sleepRestNow: 'Take a break now!',
        sleepUrgent: 'Rest needed soon!',
        sleepTired: 'Tired',
        sleepRested: 'Rested',
        mandatoryBreakNow: 'Mandatory break now!',
        mandatoryBreakUrgent: 'Break needed soon!',
        mandatoryBreakSoon: 'Break approaching',
        mandatoryBreakOk: 'OK',
        unknown: 'Unknown',
        now: 'Now',
        overdue: 'Overdue',
        pedals: {
            throttle: 'Throttle',
            brake: 'Brake',
            clutch: 'Clutch',
        },
    },
    DE: {
        // SCS `timeAbs` starts at Monday (day 1 = index 0)
        daysFull: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
        daysShort: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
        sleepRestNow: 'Sofort Pause machen!',
        sleepUrgent: 'Dringend Pause!',
        sleepTired: 'Müde',
        sleepRested: 'Ausgeruht',
        mandatoryBreakNow: 'Pflichtpause jetzt!',
        mandatoryBreakUrgent: 'Pflichtpause bald!',
        mandatoryBreakSoon: 'Pause naht',
        mandatoryBreakOk: 'OK',
        unknown: 'Unbekannt',
        now: 'Jetzt',
        overdue: 'Überfällig',
        pedals: {
            throttle: 'Gas',
            brake: 'Bremse',
            clutch: 'Kuppl.',
        },
    },
};

export function normalizeLanguage(lang?: string | null): SupportedLanguage {
    if (typeof lang === 'string' && lang.trim().toUpperCase() === 'DE') {
        return 'DE';
    }
    return 'EN';
}

export function t(lang?: string | null): TranslationBundle {
    return BUNDLES[normalizeLanguage(lang)];
}
