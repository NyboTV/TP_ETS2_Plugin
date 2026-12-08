export type SpeedLimitWarningMode = 'Off' | 'Red Number' | 'Icon + Red Number' | 'Sign + Red Number';
export type SpeedLimitSignStyle = 'Auto (EU/US)' | 'EU' | 'US';
export type PressureUnit = 'Bar' | 'PSI';

export interface SpeedingEvaluation {
    speed: number;
    limit: number;
    tolerance: number;
    isSpeeding: boolean;
}

/**
 * Evaluates whether current speed exceeds the active road speed limit plus tolerance.
 * When speed limit is 0 (unlimited or off-road), speeding is always false.
 */
export function evaluateSpeeding(
    speedMps: number,
    speedLimitMps: number,
    unit: 'Kilometer' | 'Miles',
    tolKmh: number,
    tolMph: number
): SpeedingEvaluation {
    const isMiles = unit === 'Miles';
    const factor = isMiles ? 2.236936 : 3.6;
    const speed = Math.abs(speedMps || 0) * factor;
    const limit = Math.round(Math.max(0, speedLimitMps || 0) * factor);
    const tolerance = isMiles ? Math.max(0, Number(tolMph) || 0) : Math.max(0, Number(tolKmh) || 0);
    const isSpeeding = limit > 0 && speed >= (limit + tolerance);
    return { speed, limit, tolerance, isSpeeding };
}

/**
 * Resolves the traffic sign style for ETS2 (1 -> EU) vs ATS (2 -> US) unless overridden.
 */
export function resolveSignStyle(setting: SpeedLimitSignStyle | string | undefined, gameId: number): 'EU' | 'US' {
    if (setting === 'EU') return 'EU';
    if (setting === 'US') return 'US';
    return gameId === 2 ? 'US' : 'EU';
}

/**
 * Computes rounded RPM dial upper bound and tick step count so major labels sit cleanly on 500 or 1000 multiples.
 */
export function computeCleanRpmScale(engineRpmMax: number, customMax?: number): { maxRpm: number; steps: number } {
    const base = (customMax && customMax > 0) ? customMax : (engineRpmMax > 0 ? engineRpmMax : 2500);
    if (base <= 3500) {
        const maxRpm = Math.max(2500, Math.ceil(base / 500) * 500);
        return { maxRpm, steps: Math.round(maxRpm / 500) * 2 };
    }
    const maxRpm = Math.ceil(base / 1000) * 1000;
    return { maxRpm, steps: Math.round(maxRpm / 1000) * 2 };
}

/**
 * Selects 12V car (0-16V) vs 24V truck/bus (0-30V) battery gauge scale with hysteresis.
 */
export function computeBatteryScale(voltage: number, prevIs12V: boolean): { maxV: number; steps: number; is12V: boolean } {
    let is12V = prevIs12V;
    if (voltage > 0 && voltage <= 16.0) {
        is12V = true;
    } else if (voltage >= 17.5 || voltage <= 0) {
        is12V = false;
    }
    return is12V
        ? { maxV: 16, steps: 8, is12V: true }
        : { maxV: 30, steps: 6, is12V: false };
}
