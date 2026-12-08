const { createCanvas } = require('canvas');
import { configService } from '../services/ConfigService';
import { logger } from '../services/LoggerService';
import { t } from '../utils/i18n';
import { evaluateSpeeding, resolveSignStyle } from '../utils/gaugeHelpers';

const speedLimitCache = new Map<string, string>();

const traceRoundedRect = (ctx: any, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
};

const generateSpeedLimitImage = (limit: number, style: 'EU' | 'US' = 'EU'): string => {
    const normalizedLimit = Number.isFinite(limit) && limit > 0 ? Math.round(limit) : 0;
    const cacheKey = `${style}_${normalizedLimit}`;
    const cached = speedLimitCache.get(cacheKey);
    if (cached !== undefined) {
        return cached;
    }

    try {
        const canvas = createCanvas(300, 300);
        const ctx = canvas.getContext('2d');

        if (style === 'US') {
            traceRoundedRect(ctx, 26, 14, 248, 272, 24);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 14;
            ctx.strokeStyle = normalizedLimit > 0 ? '#111111' : '#555555';
            ctx.stroke();

            ctx.fillStyle = normalizedLimit > 0 ? '#111111' : '#555555';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 38px Arial';
            ctx.fillText('SPEED', 150, 56);
            ctx.fillText('LIMIT', 150, 98);

            const txt = normalizedLimit > 0 ? normalizedLimit.toString() : '---';
            ctx.font = `bold ${txt.length >= 3 ? 104 : 126}px Arial`;
            ctx.fillText(txt, 150, 202);
        } else {
            // Draw Circle Background
            ctx.beginPath();
            ctx.arc(150, 150, 140, 0, 2 * Math.PI);
            ctx.fillStyle = 'white';
            ctx.fill();

            if (normalizedLimit > 0) {
                // Standard Speed Limit (Red Border)
                ctx.lineWidth = 30;
                ctx.strokeStyle = '#cc0000';
                ctx.stroke();

                // Draw Text
                ctx.font = `bold ${normalizedLimit >= 100 ? 132 : 160}px Arial`;
                ctx.fillStyle = 'black';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(normalizedLimit.toString(), 150, 150);
            } else {
                // No Speed Limit / End of Limit (Grey Border + Diagonal lines)
                ctx.lineWidth = 8;
                ctx.strokeStyle = '#444';
                ctx.stroke();

                ctx.strokeStyle = '#444';
                ctx.lineWidth = 15;
                for (let i = -2; i <= 2; i++) {
                    const offset = i * 40;
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(150, 150, 140, 0, 2 * Math.PI);
                    ctx.clip();

                    ctx.beginPath();
                    ctx.moveTo(50 + offset, 250 + offset);
                    ctx.lineTo(250 + offset, 50 + offset);
                    ctx.stroke();
                    ctx.restore();
                }
            }
        }

        const base64 = canvas.toBuffer('image/png').toString('base64');
        if (speedLimitCache.size > 150) {
            speedLimitCache.clear();
        }
        speedLimitCache.set(cacheKey, base64);
        logger.debug(`[NavigationMapper] Cached speed limit sign: ${cacheKey}`);
        return base64;

    } catch (e) {
        logger.error(`Error generating speed limit image: ${e}`);
        return '';
    }
}

export const mapNavigationStates = async (telemetry: any) => {
    const states: { id: string, value: string }[] = [];
    if (!telemetry) return states;

    const basics = configService.userCfg.Basics;
    const cfg = configService.cfg;

    const evalRes = evaluateSpeeding(
        telemetry.speed || 0,
        telemetry.speedLimit || 0,
        basics.unit,
        cfg.speedLimitToleranceKmh ?? 5,
        cfg.speedLimitToleranceMph ?? 4
    );
    const signStyle = resolveSignStyle(cfg.speedLimitSignStyle, telemetry.game ?? 1);
    const dist = telemetry.routeDistance || 0;
    const time = telemetry.routeTime || 0;

    // Speed Limit Image (cached by style + integer)
    const speedLimitBase64 = generateSpeedLimitImage(evalRes.limit, signStyle);
    states.push({ id: 'Nybo.ETS2.Navigation.SpeedLimit', value: evalRes.limit.toString() });
    states.push({ id: 'Nybo.ETS2.Navigation.SpeedLimitSign', value: speedLimitBase64 });
    states.push({ id: 'Nybo.ETS2.Navigation.IsSpeeding', value: evalRes.isSpeeding.toString() });

    // 2. Distance and Progress
    let distKm = dist / 1000;
    let distanceStr = '';
    if (basics.unit === 'Miles') {
        const miles = dist / 1609.344;
        distanceStr = `${miles.toFixed(2)} Miles`;
    } else {
        distanceStr = `${distKm.toFixed(2)} KM`;
    }
    states.push({ id: 'Nybo.ETS2.Navigation.estimatedDistance', value: distanceStr });

    // Progress Calculation
    const plannedKm = telemetry.plannedDistanceKm || 0;
    let progress = 0;
    if (plannedKm > 0) {
        progress = Math.max(0, Math.min(100, Math.round(((plannedKm - distKm) / plannedKm) * 100)));
    }
    states.push({ id: 'Nybo.ETS2.Navigation.Progress', value: `${progress}%` });

    // 3. Timing (Remaining Time & absolute ETA)
    const absTimeMinutes = telemetry.timeAbs || 0; // minutes since Monday 00:00

    if (time > 0) {
        const remainingSec = Math.floor(time); // seconds
        const days = Math.floor(remainingSec / (24 * 3600));
        const hours = Math.floor((remainingSec % (24 * 3600)) / 3600);
        const mins = Math.floor((remainingSec % 3600) / 60);

        states.push({ id: 'Nybo.ETS2.Navigation.estimatedTime', value: `${days}D, ${hours}:${mins.toString().padStart(2, '0')}` });

        // ETA Calculation (absTimeMinutes = minutes since Monday 00:00)
        const arrivalMinutes = absTimeMinutes + Math.floor(time / 60);
        const totalDays = Math.floor(arrivalMinutes / (24 * 60));
        const dayOfWeek = ((totalDays % 7) + 7) % 7;
        const arrivalHour = Math.floor((arrivalMinutes % (24 * 60)) / 60);
        const arrivalMin = Math.floor(arrivalMinutes % 60);

        const lang = t(basics.language);
        const timeFormat = (basics.timeFormat || 'EU').toUpperCase();
        const dayShort = lang.daysShort[dayOfWeek];

        let arrivalTimeStr = '';
        if (timeFormat === 'US') {
            const ampm = arrivalHour >= 12 ? 'PM' : 'AM';
            const h12 = arrivalHour > 12 ? arrivalHour - 12 : (arrivalHour === 0 ? 12 : arrivalHour);
            arrivalTimeStr = `${h12}:${arrivalMin.toString().padStart(2, '0')} ${ampm}`;
        } else {
            arrivalTimeStr = `${arrivalHour.toString().padStart(2, '0')}:${arrivalMin.toString().padStart(2, '0')}`;
        }

        const etaStr = `${dayShort} ${arrivalTimeStr}`;
        states.push({ id: 'Nybo.ETS2.Navigation.ETA', value: etaStr });
    } else {
        states.push({ id: 'Nybo.ETS2.Navigation.estimatedTime', value: '0D, 00:00' });
        states.push({ id: 'Nybo.ETS2.Navigation.ETA', value: '-' });
    }

    return states;
};
