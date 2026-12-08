import { configService } from '../services/ConfigService';
import { t } from '../utils/i18n';

export const mapWorldStates = (telemetry: any) => {
    const minutes = telemetry.timeAbs;
    const states: { id: string, value: string }[] = [];

    if (minutes === undefined || minutes === null) return states;

    const basics = configService.userCfg.Basics;
    const lang = t(basics.language);
    const timeFormat = basics.timeFormat.toUpperCase();

    const day = Math.floor(minutes / (24 * 60)) + 1;
    const hour = Math.floor((minutes % (24 * 60)) / 60);
    const min = Math.floor(minutes % 60);

    const hhs = hour.toString().padStart(2, '0');
    const mms = min.toString().padStart(2, '0');

    let timeHHMM = '';
    if (timeFormat === 'US') {
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const h12 = hour > 12 ? hour - 12 : (hour === 0 ? 12 : hour);
        timeHHMM = `${h12}:${mms} ${ampm}`;
    } else {
        timeHHMM = `${hhs}:${mms}`;
    }

    states.push({ id: 'Nybo.ETS2.World.Time', value: `Day ${day}, ${timeHHMM}` });
    states.push({ id: 'Nybo.ETS2.World.TimeHHMM', value: timeHHMM });

    // `day` starts at 1 for Monday; `(day - 1) % 7` maps 0 -> Monday .. 6 -> Sunday
    const dayIndex = ((day - 1) % 7 + 7) % 7;
    const dayOfWeek = lang.daysFull[dayIndex];
    states.push({ id: 'Nybo.ETS2.World.DayOfWeek', value: dayOfWeek });

    const restStopMinutes = telemetry.restStop || 0;
    if (restStopMinutes > 0) {
        const totalRestMin = minutes + restStopMinutes;
        const rDay = Math.floor(totalRestMin / (24 * 60)) + 1;
        const rHour = Math.floor((totalRestMin % (24 * 60)) / 60);
        const rMin = Math.floor(totalRestMin % 60);
        const rDayIndex = ((rDay - 1) % 7 + 7) % 7;
        const rDayOfWeek = lang.daysShort[rDayIndex];

        let rTime = '';
        if (timeFormat === 'US') {
            const ampm = rHour >= 12 ? 'PM' : 'AM';
            const h12 = rHour > 12 ? rHour - 12 : (rHour === 0 ? 12 : rHour);
            rTime = `${h12}:${rMin.toString().padStart(2, '0')} ${ampm}`;
        } else {
            rTime = `${rHour.toString().padStart(2, '0')}:${rMin.toString().padStart(2, '0')}`;
        }
        states.push({ id: 'Nybo.ETS2.World.NextRestStopTime', value: `${rDayOfWeek} ${rTime}` });
    } else {
        states.push({ id: 'Nybo.ETS2.World.NextRestStopTime', value: lang.now });
    }

    states.push({ id: 'Nybo.ETS2.World.MapScale', value: (telemetry.scale ?? 0).toString() });
    states.push({ id: 'Nybo.ETS2.World.MultiplayerOffset', value: (telemetry.multiplayerTimeOffset ?? 0n).toString() });

    return states;
};
