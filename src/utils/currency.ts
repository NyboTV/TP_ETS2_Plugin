import fs from 'fs-extra';
import path from 'path';
import { CONFIG_DIR, SNAPSHOT_ROOT } from './paths';
import { logger } from '../services/LoggerService';

export interface CurrencyConfig {
    currency: Record<string, string>;
    rates: Record<string, number>;
}

export interface ConvertedAmount {
    value: number;
    symbol: string;
    code: string;
    formatted: string;
}

const FALLBACK_SYMBOLS: Record<string, string> = {
    EUR: '€',
    USD: '$',
    GBP: '£',
};

let cachedCurrencyConfig: CurrencyConfig | null = null;
let loadAttempted = false;

export function reloadCurrencyConfig(): CurrencyConfig | null {
    loadAttempted = true;
    const candidates = [
        path.join(CONFIG_DIR, 'currency.json'),
        path.join(SNAPSHOT_ROOT, 'config', 'currency.json'),
    ];

    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                const parsed = fs.readJSONSync(candidate);
                if (parsed && typeof parsed === 'object') {
                    cachedCurrencyConfig = parsed as CurrencyConfig;
                    logger.debug(`[Currency] Loaded currency table from ${candidate}`);
                    return cachedCurrencyConfig;
                }
            }
        } catch (error) {
            logger.error(`[Currency] Failed to read currency table at ${candidate}: ${error}`);
        }
    }

    logger.warn('[Currency] Could not find currency.json; using 1:1 exchange rates.');
    return null;
}

function getCurrencyConfig(): CurrencyConfig | null {
    if (!loadAttempted) {
        return reloadCurrencyConfig();
    }
    return cachedCurrencyConfig;
}

export function toNumericAmount(amount: unknown): number {
    if (typeof amount === 'bigint') {
        return Number(amount);
    }
    if (typeof amount === 'number') {
        return Number.isFinite(amount) ? amount : 0;
    }
    if (typeof amount === 'string') {
        const cleaned = amount.replace(/[^\d.-]/g, '');
        if (!cleaned) return 0;
        const parsed = Number(cleaned);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}

export function getCurrencySymbol(currencyCode?: string): string {
    const code = (currencyCode || 'EUR').trim().toUpperCase();
    const cfg = getCurrencyConfig();
    const fromCfg = cfg?.currency?.[code];
    if (typeof fromCfg === 'string' && fromCfg.length > 0) {
        return fromCfg;
    }
    return FALLBACK_SYMBOLS[code] || code;
}

export function getExchangeRate(baseCurrency: 'EUR' | 'USD', targetCurrency: string): number {
    const target = (targetCurrency || baseCurrency).trim().toUpperCase();
    if (baseCurrency === target) return 1;

    const rates = getCurrencyConfig()?.rates;
    if (!rates) return 1;

    const directKey = `${baseCurrency}_${target}`;
    const directRate = rates[directKey];
    if (typeof directRate === 'number' && Number.isFinite(directRate) && directRate > 0) {
        return directRate;
    }

    const inverseKey = `${target}_${baseCurrency}`;
    const inverseRate = rates[inverseKey];
    if (typeof inverseRate === 'number' && Number.isFinite(inverseRate) && inverseRate > 0) {
        return 1 / inverseRate;
    }

    // Cross-rate fallback via EUR if USD_<target> is missing (or vice versa)
    const pivot: 'EUR' | 'USD' = baseCurrency === 'USD' ? 'EUR' : 'USD';
    const toPivot = rates[`${baseCurrency}_${pivot}`];
    const pivotToTarget = rates[`${pivot}_${target}`];
    if (
        typeof toPivot === 'number' &&
        Number.isFinite(toPivot) &&
        toPivot > 0 &&
        typeof pivotToTarget === 'number' &&
        Number.isFinite(pivotToTarget) &&
        pivotToTarget > 0
    ) {
        return toPivot * pivotToTarget;
    }

    return 1;
}

/**
 * Converts a monetary amount from the simulator's base currency (ETS2 = EUR, ATS = USD)
 * into the configured target currency. Handles `bigint`, `number`, and numeric strings.
 */
export function convertCurrency(
    amount: bigint | number | string | null | undefined,
    gameId: number | undefined,
    targetCurrencyCode: string | undefined
): ConvertedAmount {
    // SCS SDK game ID: 1 = ETS2 (EUR), 2 = ATS (USD)
    const baseCurrency: 'EUR' | 'USD' = gameId === 2 ? 'USD' : 'EUR';
    const code = (targetCurrencyCode || 'EUR').trim().toUpperCase();
    const rawNumeric = toNumericAmount(amount);
    const rate = getExchangeRate(baseCurrency, code);
    const value = Math.round(rawNumeric * rate);
    const symbol = getCurrencySymbol(code);

    return {
        value,
        symbol,
        code,
        formatted: `${value}${symbol}`,
    };
}
