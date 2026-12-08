import { createCanvas, Canvas, CanvasRenderingContext2D } from 'canvas';
import { configService } from '../services/ConfigService';
import { logger } from '../services/LoggerService';
import { t } from '../utils/i18n';
import {
    computeBatteryScale,
    computeCleanRpmScale,
    evaluateSpeeding,
    resolveSignStyle,
    SpeedLimitWarningMode,
} from '../utils/gaugeHelpers';

let lastBatteryIs12V = false;

// Constants for Gauge Appearance
const GAUGE_WIDTH = 400;
const GAUGE_HEIGHT = 400;
const CENTER_X = GAUGE_WIDTH / 2;
const CENTER_Y = GAUGE_HEIGHT / 2;
const RADIUS = 180;

// Helper to create patterns
const createPattern = (ctx: any, type: string, color: string) => {
    if (type === 'grid') {
        const patternCanvas = createCanvas(20, 20);
        const pCtx = patternCanvas.getContext('2d');
        pCtx.strokeStyle = '#333';
        pCtx.lineWidth = 1;
        pCtx.beginPath();
        pCtx.moveTo(0, 0); pCtx.lineTo(20, 0);
        pCtx.moveTo(0, 0); pCtx.lineTo(0, 20);
        pCtx.stroke();
        return ctx.createPattern(patternCanvas, 'repeat');
    } else if (type === 'carbon') {
        const patternCanvas = createCanvas(10, 10);
        const pCtx = patternCanvas.getContext('2d');
        pCtx.fillStyle = '#222';
        pCtx.fillRect(0, 0, 10, 10);
        pCtx.fillStyle = '#333';
        pCtx.fillRect(0, 0, 5, 5);
        pCtx.fillRect(5, 5, 5, 5);
        return ctx.createPattern(patternCanvas, 'repeat');
    }
    return color; // Fallback to solid color
};

// Helper to draw a generic gauge background
const drawGaugeBackground = (ctx: any, title: string, min: number, max: number, steps: number, unit: string, design: any, isFuel: boolean = false) => {

    ctx.save();

    // Background Shape & Pattern
    ctx.beginPath();

    if (design.shape === 'square') {
        // Rounded Square
        const r = 40;
        const x = 20;
        const y = 20;
        const w = GAUGE_WIDTH - 40;
        const h = GAUGE_HEIGHT - 40;
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
    } else {
        // Circle (Default)
        ctx.arc(CENTER_X, CENTER_Y, RADIUS, 0, 2 * Math.PI);
    }

    // Fill with Pattern or Color
    if (design.backgroundPattern && design.backgroundPattern !== 'none') {
        ctx.fillStyle = design.backgroundColor;
        ctx.fill(); // Base fill
        const pattern = createPattern(ctx, design.backgroundPattern, design.backgroundColor);
        if (pattern) {
            ctx.fillStyle = pattern;
            ctx.fill();
        }
    } else {
        ctx.fillStyle = design.backgroundColor;
        ctx.fill();
    }

    ctx.lineWidth = 5;
    ctx.strokeStyle = design.borderColor;
    ctx.stroke();

    ctx.restore();

    // Ticks and Numbers
    const startAngle = 0.75 * Math.PI; // 135 degrees
    const endAngle = 2.25 * Math.PI;   // 405 degrees
    const totalAngle = endAngle - startAngle;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(20 * design.scaleFontScale)}px ${design.fontFamily}`;
    ctx.fillStyle = design.textColor;

    for (let i = 0; i <= steps; i++) {
        const percent = i / steps;
        const angle = startAngle + (percent * totalAngle);

        // Tick position
        const x1 = CENTER_X + (RADIUS - 20) * Math.cos(angle);
        const y1 = CENTER_Y + (RADIUS - 20) * Math.sin(angle);
        const x2 = CENTER_X + (RADIUS - 10) * Math.cos(angle);
        const y2 = CENTER_Y + (RADIUS - 10) * Math.sin(angle);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        const isMajor = i % 2 === 0; // In drawGaugeBackground, numbers are every 2nd step
        ctx.lineWidth = isMajor ? design.tickWidthMajor : design.tickWidthMinor;
        ctx.strokeStyle = design.tickColor;
        ctx.stroke();

        // Text position
        // For Fuel, we want E, 1/2, F.
        // steps should be 2. i=0(E), i=1(1/2), i=2(F)
        if (isFuel) {
            let label = '';
            if (i === 0) label = 'E';
            else if (i === steps / 2) label = '1/2'; // Assuming steps=2 or even
            else if (i === steps) label = 'F';

            if (label) {
                const tx = CENTER_X + (RADIUS - 40) * Math.cos(angle);
                const ty = CENTER_Y + (RADIUS - 40) * Math.sin(angle);
                ctx.fillText(label, tx, ty);
            }

        } else {
            // Normal number logic
            const value = min + (i * ((max - min) / steps));
            if (i % 2 === 0) { // Number every 2nd step
                const tx = CENTER_X + (RADIUS - 40) * Math.cos(angle);
                const ty = CENTER_Y + (RADIUS - 40) * Math.sin(angle);
                ctx.fillText(Math.round(value).toString(), tx, ty);
            }
        }
    }

    // Title
    if (design.showLabel) {
        ctx.font = `bold ${Math.round(24 * design.titleFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.titleColor;
        ctx.fillText(title, CENTER_X, CENTER_Y - 50);
    }

    // Unit
    if (design.showUnit) {
        ctx.font = `${Math.round(18 * design.unitFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.unitColor;
        ctx.fillText(unit, CENTER_X, CENTER_Y + 80);
    }
};


const drawNeedle = (ctx: any, value: number, min: number, max: number, design: any) => {
    const startAngle = 0.75 * Math.PI;
    const endAngle = 2.25 * Math.PI;
    const totalAngle = endAngle - startAngle;

    // Clamp value
    const v = Math.min(Math.max(value, min), max);
    const percent = (v - min) / (max - min);
    const angle = startAngle + (percent * totalAngle);

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.fillStyle = design.needleColor;

    if (design.needleShape === 'sport') {
        const nw = 3 * design.needleWidthScale;
        ctx.moveTo(0, -nw);
        ctx.lineTo(RADIUS - 10, 0);
        ctx.lineTo(0, nw);
    } else {
        const nw = 5 * design.needleWidthScale;
        ctx.moveTo(0, -nw);
        ctx.lineTo(RADIUS - 30, 0);
        ctx.lineTo(0, nw);
    }

    ctx.fill();

    // Center cap
    ctx.beginPath();
    ctx.arc(0, 0, 10 * design.needleWidthScale, 0, 2 * Math.PI);
    ctx.fillStyle = design.borderColor;
    ctx.fill();
    ctx.lineWidth = 2 * design.needleWidthScale;
    ctx.stroke();

    ctx.restore();
};

// Non-Linear Speed Angle Calculation
// 0-100 kmh: Stretched (10kmh takes Space X)
// 100+ kmh: Compressed (20kmh takes Space X)
const getSpeedAngle = (value: number, max: number, startAngle: number, totalAngle: number) => {
    // We strictly assume KMH logic with Breakpoint 100
    const breakpoint = 100;

    // Calculate "Virtual Units" to normalize density
    // Range 1 (0-70) counts as full weight (1.0 per unit)
    // Range 2 (70-Max) counts as half weight (0.5 per unit) because 20 units takes same space as 10 units
    // Actually: 10 units in R1 = Space S. 1 unit = S/10.
    // 20 units in R2 = Space S. 1 unit = S/20.
    // Ratio Density R1/R2 = (S/10) / (S/20) = 2.
    // So R1 is 2x denser than R2.

    // Total "Density Units"
    // Range 1: 70 * 2 = 140 virtual units
    // Range 2: (Max - 70) * 1 = virtual units
    const range1Size = breakpoint;
    const range2Size = max - breakpoint;

    // Let's use specific weights:
    // Scale 1 (0-100): weight 2
    // Scale 2 (100-max): weight 1
    const weight1 = 2;
    const weight2 = 1;

    const totalWeightedUnits = (range1Size * weight1) + (range2Size * weight2);
    const anglePerWeightedUnit = totalAngle / totalWeightedUnits;

    // Calculate Angle
    let angle = startAngle;
    let v = Math.min(Math.max(value, 0), max);

    if (v <= breakpoint) {
        angle += v * weight1 * anglePerWeightedUnit;
    } else {
        angle += (breakpoint * weight1 * anglePerWeightedUnit); // Full Range 1
        angle += (v - breakpoint) * weight2 * anglePerWeightedUnit; // Part of Range 2
    }

    return angle;
};

// Custom Speedometer Background (Realistic Style)
const drawSpeedometerBackground = (ctx: any, max: number, unit: string, design: any) => {
    const isKmh = unit === 'KM/H';

    // 1. Draw Base (Shape/Pattern)
    ctx.save();
    ctx.beginPath();
    if (design.shape === 'square') {
        const r = 40; const x = 20; const y = 20; const w = GAUGE_WIDTH - 40; const h = GAUGE_HEIGHT - 40;
        ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    } else {
        ctx.arc(CENTER_X, CENTER_Y, RADIUS, 0, 2 * Math.PI);
    }

    if (design.backgroundPattern && design.backgroundPattern !== 'none') {
        ctx.fillStyle = design.backgroundColor; ctx.fill();
        const pattern = createPattern(ctx, design.backgroundPattern, design.backgroundColor);
        if (pattern) { ctx.fillStyle = pattern; ctx.fill(); }
    } else {
        ctx.fillStyle = design.backgroundColor; ctx.fill();
    }
    ctx.lineWidth = 5; ctx.strokeStyle = design.borderColor; ctx.stroke();
    ctx.restore();

    // 2. Ticks & Labels
    const startAngle = 0.75 * Math.PI; // 135 deg
    const endAngle = 2.25 * Math.PI;   // 405 deg
    const totalAngle = endAngle - startAngle;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(18 * design.scaleFontScale)}px ${design.fontFamily}`;
    ctx.fillStyle = design.textColor;

    // We iterate through value space, calculate mapped angle
    // Step: 2kmh
    // If not KMH (MPH), we probably strip this logic? 
    // User requested specifically for "Speed Gauge" context which usually implies KMH in this strict request.
    // If MPH, we default to linear?

    const step = 2;

    for (let v = 0; v <= max; v += step) {
        const useNonLinear = isKmh && max > 120;
        let angle: number;
        if (useNonLinear) {
            angle = getSpeedAngle(v, max, startAngle, totalAngle);
        } else {
            const percent = v / max;
            angle = startAngle + (percent * totalAngle);
        }

        const isMajor = v % 10 === 0;

        // Draw Ticks
        ctx.beginPath();
        const outerR = RADIUS - 10;
        const innerR = isMajor ? RADIUS - 25 : RADIUS - 18;

        const x1 = CENTER_X + innerR * Math.cos(angle);
        const y1 = CENTER_Y + innerR * Math.sin(angle);
        const x2 = CENTER_X + outerR * Math.cos(angle);
        const y2 = CENTER_Y + outerR * Math.sin(angle);

        ctx.lineWidth = isMajor ? design.tickWidthMajor : design.tickWidthMinor;
        ctx.strokeStyle = design.tickColor;
        ctx.globalAlpha = isMajor ? 1.0 : 0.6;

        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.globalAlpha = 1.0;

        // Labels
        if (isMajor) {
            let showLabel = false;

            if (useNonLinear) {
                if (v <= 100) {
                    showLabel = true;
                } else if ((v - 100) % 20 === 0) {
                    showLabel = true;
                }
            } else if (!isKmh || max > 120) {
                if (v % 20 === 0) showLabel = true;
            } else {
                showLabel = true;
            }

            if (showLabel) {
                const textR = RADIUS - 45;
                const tx = CENTER_X + textR * Math.cos(angle);
                const ty = CENTER_Y + textR * Math.sin(angle);
                ctx.fillText(v.toString(), tx, ty);
            }
        }
    }

    // Title
    if (design.showLabel) {
        ctx.font = `bold ${Math.round(24 * design.titleFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.titleColor;
        ctx.fillText("SPEED", CENTER_X, CENTER_Y - 50);
    }

    // Unit
    if (design.showUnit) {
        ctx.font = `${Math.round(18 * design.unitFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.unitColor;
        ctx.fillText(unit, CENTER_X, CENTER_Y + 80);
    }
};


const drawSpeedNeedle = (ctx: any, value: number, max: number, unit: string, design: any) => {
    const startAngle = 0.75 * Math.PI;
    const endAngle = 2.25 * Math.PI;
    const totalAngle = endAngle - startAngle;

    let angle: number;
    if (unit === 'KM/H' && max > 120) {
        angle = getSpeedAngle(value, max, startAngle, totalAngle);
    } else {
        const v = Math.min(Math.max(value, 0), max);
        const percent = v / max;
        angle = startAngle + (percent * totalAngle);
    }

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.fillStyle = design.needleColor;

    if (design.needleShape === 'sport') {
        const nw = 3 * design.needleWidthScale;
        ctx.moveTo(0, -nw);
        ctx.lineTo(RADIUS - 10, 0);
        ctx.lineTo(0, nw);
    } else {
        const nw = 5 * design.needleWidthScale;
        ctx.moveTo(0, -nw);
        ctx.lineTo(RADIUS - 30, 0);
        ctx.lineTo(0, nw);
    }

    ctx.fill();

    // Center cap
    ctx.beginPath();
    ctx.arc(0, 0, 10 * design.needleWidthScale, 0, 2 * Math.PI);
    ctx.fillStyle = design.borderColor;
    ctx.fill();
    ctx.lineWidth = 2 * design.needleWidthScale;
    ctx.stroke();

    ctx.restore();
};

const drawSpeedWarningOverlay = (
    ctx: any,
    isSpeeding: boolean,
    limit: number,
    warningMode: SpeedLimitWarningMode,
    signStyle: 'EU' | 'US',
    warningColor: string
) => {
    if (warningMode === 'Icon + Red Number' && isSpeeding) {
        const cx = CENTER_X;
        const cy = CENTER_Y + 42;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy - 20);
        ctx.lineTo(cx + 21, cy + 16);
        ctx.lineTo(cx - 21, cy + 16);
        ctx.closePath();
        ctx.fillStyle = warningColor;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 20px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', cx, cy + 3);
        ctx.restore();
        return;
    }

    if (warningMode === 'Sign + Red Number' && limit > 0) {
        const cx = CENTER_X;
        const cy = CENTER_Y + 42;
        ctx.save();
        if (signStyle === 'US') {
            const w = 48;
            const h = 52;
            const x = cx - w / 2;
            const y = cy - h / 2;
            const r = 6;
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
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = isSpeeding ? 4 : 3;
            ctx.strokeStyle = isSpeeding ? warningColor : '#111111';
            ctx.stroke();

            ctx.fillStyle = '#111111';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = 'bold 9px Arial';
            ctx.fillText('LIMIT', cx, cy - 13);
            ctx.font = `bold ${limit >= 100 ? 18 : 22}px Arial`;
            ctx.fillText(limit.toString(), cx, cy + 8);
        } else {
            ctx.beginPath();
            ctx.arc(cx, cy, 24, 0, 2 * Math.PI);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 6;
            ctx.strokeStyle = isSpeeding ? warningColor : '#cc0000';
            ctx.stroke();

            ctx.fillStyle = '#111111';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = `bold ${limit >= 100 ? 18 : 22}px Arial`;
            ctx.fillText(limit.toString(), cx, cy + 1);
        }
        ctx.restore();
    }
};

const getSpeedGauge = (
    speed: number,
    unit: string,
    opts?: { isSpeeding: boolean; limit: number; warningMode: SpeedLimitWarningMode; signStyle: 'EU' | 'US' }
) => {
    const design = configService.designCfg.speed;
    const isMiles = unit === 'miles';
    const max = design.maxValue && design.maxValue > 0 ? Math.round(design.maxValue) : (isMiles ? 130 : 220);
    const unitText = isMiles ? 'MPH' : 'KM/H';
    const cacheKey = `speed_${max}_${unitText}_${JSON.stringify(design)}`;

    const bgCanvas = getCachedBackground(cacheKey, (ctx) => {
        drawSpeedometerBackground(ctx, max, unitText, design);
    });

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgCanvas, 0, 0);

    const warningMode = opts?.warningMode ?? 'Red Number';
    const isSpeeding = Boolean(opts?.isSpeeding);
    const warningColor = design.warningColor || '#ef4444';

    drawSpeedWarningOverlay(ctx, isSpeeding, opts?.limit ?? 0, warningMode, opts?.signStyle ?? 'EU', warningColor);

    if (design.showNumber) {
        ctx.font = `bold ${Math.round(40 * design.numberFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = (warningMode !== 'Off' && isSpeeding) ? warningColor : design.textColor;
        ctx.textAlign = 'center';
        ctx.fillText(Math.round(speed).toString(), CENTER_X, CENTER_Y + 120);

        if (design.showUnit) {
            ctx.font = `${Math.round(16 * design.numberFontScale)}px ${design.fontFamily}`;
            ctx.fillText(unitText, CENTER_X, CENTER_Y + 150);
        }
    }

    drawSpeedNeedle(ctx, speed, max, unitText, design);
    return canvas.toBuffer('image/png', { compressionLevel: 3 }).toString('base64');
};

const getRPMGauge = (rpm: number, maxRpm: number) => {
    const design = configService.designCfg.rpm;
    const { maxRpm: cleanMax, steps } = computeCleanRpmScale(maxRpm, design.maxValue);
    const cacheKey = `rpm_${cleanMax}_${steps}_${JSON.stringify(design)}`;

    const bgCanvas = getCachedBackground(cacheKey, (ctx) => {
        drawGaugeBackground(ctx, 'RPM', 0, cleanMax, steps, 'RPM', design);

        const startAngle = 0.75 * Math.PI;
        const endAngle = 2.25 * Math.PI;
        const totalAngle = endAngle - startAngle;
        const redZoneStart = startAngle + (0.9 * totalAngle);

        ctx.beginPath();
        ctx.arc(CENTER_X, CENTER_Y, RADIUS - 10, redZoneStart, endAngle);
        ctx.lineWidth = 15;
        ctx.strokeStyle = design.redZoneColor || '#cc0000';
        ctx.stroke();
    });

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgCanvas, 0, 0);

    drawNeedle(ctx, rpm, 0, cleanMax, design);

    if (design.showNumber) {
        ctx.font = `bold ${Math.round(30 * design.numberFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.textColor;
        ctx.textAlign = 'center';
        ctx.fillText(Math.round(rpm).toString(), CENTER_X, CENTER_Y + 120);
    }

    return canvas.toBuffer('image/png', { compressionLevel: 3 }).toString('base64');
};

const getFuelGauge = (fuel: number, capacity: number, unitLabel: string = 'L') => {
    const design = configService.designCfg.fuel;
    const safeCapacity = Math.max(capacity, 1);
    const cacheKey = `fuel_${Math.round(safeCapacity)}_${unitLabel}_${JSON.stringify(design)}`;

    const bgCanvas = getCachedBackground(cacheKey, (ctx) => {
        drawGaugeBackground(ctx, 'FUEL', 0, safeCapacity, 2, '', design, true);
    });

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgCanvas, 0, 0);

    drawNeedle(ctx, fuel, 0, safeCapacity, design);

    if (design.showNumber) {
        ctx.font = `bold ${Math.round(24 * design.numberFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.textColor;
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(fuel)} ${unitLabel}`, CENTER_X, CENTER_Y + 120);
    }

    return canvas.toBuffer('image/png', { compressionLevel: 3 }).toString('base64');
};

const getGenericGauge = (value: number, min: number, max: number, steps: number, title: string, unit: string, designKey: keyof typeof configService.designCfg) => {
    const design = (configService.designCfg as any)[designKey];
    const cacheKey = `generic_${title}_${min}_${max}_${steps}_${unit}_${JSON.stringify(design)}`;

    const bgCanvas = getCachedBackground(cacheKey, (ctx) => {
        drawGaugeBackground(ctx, title, min, max, steps, unit, design);
    });

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgCanvas, 0, 0);

    drawNeedle(ctx, value, min, max, design);

    if (design.showNumber) {
        ctx.font = `bold ${Math.round(24 * design.numberFontScale)}px ${design.fontFamily}`;
        ctx.fillStyle = design.textColor;
        ctx.textAlign = 'center';
        ctx.fillText(`${value.toFixed(1)}${unit ? ' ' + unit : ''}`, CENTER_X, CENTER_Y + 120);
    }

    return canvas.toBuffer('image/png', { compressionLevel: 3 }).toString('base64');
};

const getPedalMonitor = (throttle: number, brake: number, clutch: number, language: string = 'EN') => {
    const design = configService.designCfg.pedals;
    const cacheKey = `pedals_bg_${JSON.stringify(design)}`;

    const bgCanvas = getCachedBackground(cacheKey, (ctx) => {
        ctx.fillStyle = design.backgroundColor;
        ctx.fillRect(0, 0, GAUGE_WIDTH, GAUGE_HEIGHT);

        const barWidth = 60;
        const barHeight = 300;
        const spacing = 40;
        const startX = (GAUGE_WIDTH - (3 * barWidth + 2 * spacing)) / 2;
        const startY = (GAUGE_HEIGHT - barHeight) / 2;

        ctx.strokeStyle = '#555';
        ctx.lineWidth = 2;
        ctx.strokeRect(startX, startY, barWidth, barHeight);
        ctx.strokeRect(startX + barWidth + spacing, startY, barWidth, barHeight);
        ctx.strokeRect(startX + 2 * (barWidth + spacing), startY, barWidth, barHeight);
    });

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bgCanvas, 0, 0);

    const barWidth = 60;
    const barHeight = 300;
    const spacing = 40;
    const startX = (GAUGE_WIDTH - (3 * barWidth + 2 * spacing)) / 2;
    const startY = (GAUGE_HEIGHT - barHeight) / 2;

    const drawPedalOverlay = (x: number, value: number, color: string, label: string) => {
        const fillH = barHeight * value;
        ctx.fillStyle = color;
        ctx.fillRect(x, startY + barHeight - fillH, barWidth, fillH);

        ctx.font = `bold 18px ${design.fontFamily}`;
        ctx.fillStyle = design.textColor;
        ctx.textAlign = 'center';
        ctx.fillText(label, x + barWidth / 2, startY + barHeight + 30);
        ctx.fillText(`${Math.round(value * 100)}%`, x + barWidth / 2, startY - 20);
    };

    const pedalLabels = t(language).pedals;
    drawPedalOverlay(startX, throttle, '#4caf50', pedalLabels.throttle);
    drawPedalOverlay(startX + barWidth + spacing, brake, '#f44336', pedalLabels.brake);
    drawPedalOverlay(startX + 2 * (barWidth + spacing), clutch, '#2196f3', pedalLabels.clutch);

    return canvas.toBuffer('image/png', { compressionLevel: 3 }).toString('base64');
};

// --- Caching System ---
const backgroundCache: Record<string, Canvas> = {};
const lastRenderValues: Record<string, number> = {};
const lastRenderTime: Record<string, number> = {};
const lastRenderSignatures: Record<string, string> = {};
let designVersion = 0;

configService.on('designConfigChanged', () => {
    for (const key of Object.keys(backgroundCache)) {
        delete backgroundCache[key];
    }
    for (const key of Object.keys(lastRenderTime)) {
        delete lastRenderTime[key];
    }
    for (const key of Object.keys(lastRenderSignatures)) {
        delete lastRenderSignatures[key];
    }
    designVersion++;
    logger.debug(`[GaugeMapper] Cleared gauge caches after designs.json update (v${designVersion})`);
});

const RENDER_THROTTLE_MS = 100; // Standard: Max 10 FPS
const SIGNIFICANT_CHANGE_PCT = 0.005; // 0.5% change
const SETTLE_EPSILON = 0.01;

const shouldReRender = (
    id: string,
    value: number,
    max: number,
    signature: string,
    multiplier: number = 1,
    settleDelayMs: number = 500,
    significantChangePct: number = SIGNIFICANT_CHANGE_PCT,
    baseThrottleMs: number = RENDER_THROTTLE_MS
): boolean => {
    const now = Date.now();
    const lastTime = lastRenderTime[id];
    const lastVal = lastRenderValues[id];
    const lastSig = lastRenderSignatures[id];

    // Always render initial frame or whenever unit/design signature changed
    if (lastTime === undefined || lastVal === undefined || lastSig !== signature) {
        return true;
    }

    const diff = Math.abs(value - lastVal);
    // Skip periodic re-renders completely when value and signature have not changed
    if (diff <= SETTLE_EPSILON) {
        return false;
    }

    const safeMax = Math.max(max, 1);
    const threshold = safeMax * significantChangePct;
    const throttleTime = baseThrottleMs * multiplier;

    if (diff > threshold) {
        return now - lastTime >= throttleTime;
    }

    // Flush tiny remaining drift (0.01 < diff <= threshold) once settleDelayMs elapsed
    return now - lastTime >= settleDelayMs;
};

const getCachedBackground = (key: string, drawFn: (ctx: CanvasRenderingContext2D) => void): Canvas => {
    if (backgroundCache[key]) return backgroundCache[key];

    const canvas = createCanvas(GAUGE_WIDTH, GAUGE_HEIGHT);
    const ctx = canvas.getContext('2d');
    drawFn(ctx);
    backgroundCache[key] = canvas;
    logger.debug(`[GaugeMapper] Cached background: ${key}`);
    return canvas;
};

export const mapGaugeStates = async (telemetry: any) => {
    const states: { id: string, value: string }[] = [];
    if (!telemetry) return states;

    const basics = configService.userCfg.Basics;
    const cfg = configService.cfg;
    const unit = basics.unit.toLowerCase();
    const langCode = basics.language || 'EN';
    const fastBaseThrottleMs = Math.max(50, Math.min(RENDER_THROTTLE_MS, cfg.refreshInterval || 50));

    // Mapping helper
    const processGauge = (
        id: string,
        value: number,
        max: number,
        signature: string,
        renderFn: () => string,
        multiplier: number = 1,
        settleDelayMs: number = 500,
        significantChangePct: number = SIGNIFICANT_CHANGE_PCT,
        baseThrottleMs: number = RENDER_THROTTLE_MS
    ) => {
        if (shouldReRender(id, value, max, signature, multiplier, settleDelayMs, significantChangePct, baseThrottleMs)) {
            const result = renderFn();
            lastRenderValues[id] = value;
            lastRenderTime[id] = Date.now();
            lastRenderSignatures[id] = signature;
            states.push({ id, value: result });
        }
    };

    // 1. Speed (Responsive: up to 20 FPS when Refresh_Interval <= 50ms, 200ms settle)
    const speedEval = evaluateSpeeding(
        telemetry.speed || 0,
        telemetry.speedLimit || 0,
        basics.unit,
        cfg.speedLimitToleranceKmh ?? 5,
        cfg.speedLimitToleranceMph ?? 4
    );
    const speed = speedEval.speed;
    const speedDesignMax = configService.designCfg.speed?.maxValue;
    const speedMaxDial = speedDesignMax && speedDesignMax > 0 ? Math.round(speedDesignMax) : (unit === 'miles' ? 130 : 220);
    const warningMode = (cfg.speedLimitWarning || 'Red Number') as SpeedLimitWarningMode;
    const signStyle = resolveSignStyle(cfg.speedLimitSignStyle, telemetry.game ?? 1);
    const speedSigLimit = warningMode === 'Sign + Red Number' ? speedEval.limit : 0;

    processGauge(
        'Nybo.ETS2.Gauges.SpeedGauge',
        speed,
        speedMaxDial,
        `v${designVersion}_${unit}_${speedMaxDial}_${warningMode}_${signStyle}_${speedEval.isSpeeding}_${speedSigLimit}`,
        () => getSpeedGauge(speed, unit, { isSpeeding: speedEval.isSpeeding, limit: speedEval.limit, warningMode, signStyle }),
        1,
        200,
        0.0025,
        fastBaseThrottleMs
    );

    // 2. RPM (Responsive: up to 20 FPS when Refresh_Interval <= 50ms, 200ms settle)
    const rpm = telemetry.engineRpm || 0;
    const maxRpm = telemetry.engineRpmMax || 3000;
    const { maxRpm: cleanRpmMax } = computeCleanRpmScale(maxRpm, configService.designCfg.rpm?.maxValue);
    processGauge(
        'Nybo.ETS2.Gauges.RPMGauge',
        rpm,
        cleanRpmMax,
        `v${designVersion}_${cleanRpmMax}`,
        () => getRPMGauge(rpm, maxRpm),
        1,
        200,
        0.0025,
        fastBaseThrottleMs
    );

    // 3. Fuel (Slow - x10 throttle (1s), 5s settle)
    let fuel = telemetry.fuel || 0;
    let fuelCap = telemetry.fuelCapacity || 100;
    let fuelUnitLabel = 'L';
    if (basics.fluid === 1) {
        fuel = fuel / 3.785;
        fuelCap = fuelCap / 3.785;
        fuelUnitLabel = 'US gal';
    } else if (basics.fluid === 2) {
        fuel = fuel / 4.546;
        fuelCap = fuelCap / 4.546;
        fuelUnitLabel = 'UK gal';
    }
    const safeFuelCap = Math.max(fuelCap, 1);
    processGauge(
        'Nybo.ETS2.Gauges.FuelGauge',
        fuel,
        safeFuelCap,
        `v${designVersion}_${Math.round(safeFuelCap)}_${fuelUnitLabel}`,
        () => getFuelGauge(fuel, safeFuelCap, fuelUnitLabel),
        10,
        5000
    );

    // 4. Technical Gauges (Slow - x10 throttle (1s), 5s settle)
    const usePsi = (cfg.pressureUnit || 'Bar') === 'PSI';

    // Air Pressure
    const airPsi = telemetry.airPressure || 0;
    const airVal = usePsi ? airPsi : (airPsi / 14.5038);
    const airMax = usePsi ? 150 : 16;
    const airSteps = usePsi ? 6 : 8;
    const airUnitLabel = usePsi ? 'PSI' : 'Bar';
    processGauge(
        'Nybo.ETS2.Gauges.AirPressureGauge',
        airVal,
        airMax,
        `v${designVersion}_${airUnitLabel}`,
        () => getGenericGauge(airVal, 0, airMax, airSteps, 'AIR', airUnitLabel, 'air'),
        10,
        5000
    );

    // Water & Oil Temp (respect Celsius / Fahrenheit setting)
    const isFahrenheit = basics.temp === 'Fahrenheit';
    const tempUnit = isFahrenheit ? '°F' : '°C';

    const rawWater = telemetry.waterTemperature || 0;
    const waterTemp = isFahrenheit ? (rawWater * 9 / 5) + 32 : rawWater;
    const waterMax = isFahrenheit ? 250 : 120;
    const waterSteps = isFahrenheit ? 5 : 6;
    processGauge(
        'Nybo.ETS2.Gauges.WaterTempGauge',
        waterTemp,
        waterMax,
        `v${designVersion}_${tempUnit}`,
        () => getGenericGauge(waterTemp, 0, waterMax, waterSteps, 'WATER', tempUnit, 'water'),
        10,
        5000
    );

    const rawOil = telemetry.oilTemperature || 0;
    const oilTemp = isFahrenheit ? (rawOil * 9 / 5) + 32 : rawOil;
    const oilMax = isFahrenheit ? 300 : 150;
    const oilSteps = isFahrenheit ? 6 : 5;
    processGauge(
        'Nybo.ETS2.Gauges.OilTempGauge',
        oilTemp,
        oilMax,
        `v${designVersion}_${tempUnit}`,
        () => getGenericGauge(oilTemp, 0, oilMax, oilSteps, 'OIL TEMP', tempUnit, 'oilTemp'),
        10,
        5000
    );

    // Oil Pressure
    const oilPsi = telemetry.oilPressure || 0;
    const oilPressVal = usePsi ? oilPsi : (oilPsi / 14.5038);
    const oilPressMax = usePsi ? 100 : 10;
    const oilPressSteps = usePsi ? 10 : 5;
    const oilPressUnitLabel = usePsi ? 'PSI' : 'Bar';
    processGauge(
        'Nybo.ETS2.Gauges.OilPressureGauge',
        oilPressVal,
        oilPressMax,
        `v${designVersion}_${oilPressUnitLabel}`,
        () => getGenericGauge(oilPressVal, 0, oilPressMax, oilPressSteps, 'OIL PRES', oilPressUnitLabel, 'oilPressure'),
        10,
        5000
    );

    // Battery Voltage (12V car vs 24V truck/bus auto-scale with hysteresis)
    const battV = telemetry.batteryVoltage || 0;
    const battScale = computeBatteryScale(battV, lastBatteryIs12V);
    lastBatteryIs12V = battScale.is12V;
    processGauge(
        'Nybo.ETS2.Gauges.BatteryGauge',
        battV,
        battScale.maxV,
        `v${designVersion}_V_${battScale.maxV}`,
        () => getGenericGauge(battV, 0, battScale.maxV, battScale.steps, 'BATTERY', 'V', 'battery'),
        10,
        5000
    );

    // AdBlue
    const adbluePct = (telemetry.adblueCapacity > 0) ? (telemetry.adblue / telemetry.adblueCapacity) * 100 : 0;
    processGauge(
        'Nybo.ETS2.Gauges.AdBlueGauge',
        adbluePct,
        100,
        `v${designVersion}_pct`,
        () => getGenericGauge(adbluePct, 0, 100, 4, 'ADBLUE', '%', 'adblue'),
        10,
        5000
    );

    const pedalsVal = (telemetry.userThrottle || 0) + (telemetry.userBrake || 0) + (telemetry.userClutch || 0);
    processGauge(
        'Nybo.ETS2.Gauges.PedalMonitor',
        pedalsVal,
        3,
        `v${designVersion}_${langCode}`,
        () => getPedalMonitor(telemetry.userThrottle || 0, telemetry.userBrake || 0, telemetry.userClutch || 0, langCode),
        20,
        2000
    );

    return states;
};
