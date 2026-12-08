import { configService } from '../services/ConfigService';
import { convertCurrency, toNumericAmount } from '../utils/currency';

export const mapEventStates = (telemetry: any) => {
    const states: { id: string, value: string }[] = [];
    if (!telemetry) return states;

    const currencyCode = configService.userCfg.Basics.currency;

    const refuel = telemetry.refuelAmount || 0;
    if (refuel > 0) {
        states.push({ id: 'Nybo.ETS2.Event.RefuelAmount', value: refuel.toFixed(2) });
    }

    if (toNumericAmount(telemetry.tollgatePayAmount) > 0) {
        const converted = convertCurrency(telemetry.tollgatePayAmount, telemetry.game, currencyCode);
        states.push({ id: 'Nybo.ETS2.Event.TollgatePayAmount', value: converted.formatted });
    }
    if (toNumericAmount(telemetry.ferryPayAmount) > 0) {
        const converted = convertCurrency(telemetry.ferryPayAmount, telemetry.game, currencyCode);
        states.push({ id: 'Nybo.ETS2.Event.FerryPayAmount', value: converted.formatted });
    }
    if (toNumericAmount(telemetry.trainPayAmount) > 0) {
        const converted = convertCurrency(telemetry.trainPayAmount, telemetry.game, currencyCode);
        states.push({ id: 'Nybo.ETS2.Event.TrainPayAmount', value: converted.formatted });
    }

    states.push({ id: 'Nybo.ETS2.Event.FerrySource', value: telemetry.ferrySourceName || '-' });
    states.push({ id: 'Nybo.ETS2.Event.FerryTarget', value: telemetry.ferryTargetName || '-' });
    states.push({ id: 'Nybo.ETS2.Event.TrainSource', value: telemetry.trainSourceName || '-' });
    states.push({ id: 'Nybo.ETS2.Event.TrainTarget', value: telemetry.trainTargetName || '-' });

    return states;
};
