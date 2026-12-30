import { configService } from '../services/ConfigService';
import { convertCurrency, toNumericAmount } from '../utils/currency';
import { t } from '../utils/i18n';

export const mapDriverStates = (telemetry: any) => {
    const states: { id: string, value: string }[] = [];

    // restStop: Time until next rest stop (in in-game minutes)
    const restStopMinutes = telemetry.restStop;

    if (restStopMinutes === undefined || restStopMinutes === null) {
        return states;
    }

    const basics = configService.userCfg.Basics;
    const lang = t(basics.language);

    try {
        if (restStopMinutes <= 0) {
            states.push({ id: 'Nybo.ETS2.Driver.NextRestTime', value: '00:00' });
            states.push({ id: 'Nybo.ETS2.Driver.SleepState', value: lang.sleepRestNow });
        } else {
            const hours = Math.floor(restStopMinutes / 60);
            const minutes = Math.floor(restStopMinutes % 60);
            const hh = hours.toString().padStart(2, '0');
            const mm = minutes.toString().padStart(2, '0');
            states.push({ id: 'Nybo.ETS2.Driver.NextRestTime', value: `${hh}:${mm}` });

            if (restStopMinutes < 60) states.push({ id: 'Nybo.ETS2.Driver.SleepState', value: lang.sleepUrgent });
            else if (restStopMinutes < 180) states.push({ id: 'Nybo.ETS2.Driver.SleepState', value: lang.sleepTired });
            else states.push({ id: 'Nybo.ETS2.Driver.SleepState', value: lang.sleepRested });
        }

        if (telemetry.mandatoryBreakAvailable && typeof telemetry.mandatoryBreak === 'number') {
            const mbMin = telemetry.mandatoryBreak;
            states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakMinutes', value: Math.max(0, Math.round(mbMin)).toString() });
            if (mbMin <= 0) {
                states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakTime', value: '00:00' });
                states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakState', value: lang.mandatoryBreakNow });
            } else {
                const mbHours = Math.floor(mbMin / 60).toString().padStart(2, '0');
                const mbMinutes = Math.floor(mbMin % 60).toString().padStart(2, '0');
                states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakTime', value: `${mbHours}:${mbMinutes}` });

                if (mbMin < 30) states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakState', value: lang.mandatoryBreakUrgent });
                else if (mbMin < 60) states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakState', value: lang.mandatoryBreakSoon });
                else states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakState', value: lang.mandatoryBreakOk });
            }
        } else {
            states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakTime', value: '-' });
            states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakMinutes', value: '-' });
            states.push({ id: 'Nybo.ETS2.Driver.MandatoryBreakState', value: '-' });
        }

        if (toNumericAmount(telemetry.fineAmount) > 0) {
            const convertedFine = convertCurrency(telemetry.fineAmount, telemetry.game, basics.currency);
            states.push({ id: 'Nybo.ETS2.Driver.LastFineAmount', value: convertedFine.formatted });
            states.push({ id: 'Nybo.ETS2.Driver.LastFineOffence', value: telemetry.fineOffence || lang.unknown });
        }

        states.push({ id: 'Nybo.ETS2.Driver.InputThrottle', value: `${Math.round((telemetry.userThrottle || 0) * 100)}%` });
        states.push({ id: 'Nybo.ETS2.Driver.InputBrake', value: `${Math.round((telemetry.userBrake || 0) * 100)}%` });
        states.push({ id: 'Nybo.ETS2.Driver.InputClutch', value: `${Math.round((telemetry.userClutch || 0) * 100)}%` });
        states.push({ id: 'Nybo.ETS2.Driver.InputSteer', value: `${Math.round((telemetry.userSteer ?? telemetry.gameSteer ?? 0) * 100)}%` });

    } catch (e) {
        states.push({ id: 'Nybo.ETS2.Driver.NextRestTime', value: 'Error' });
    }

    return states;
};
