import { configService } from '../services/ConfigService';
import { convertCurrency } from '../utils/currency';
import { t } from '../utils/i18n';

export const mapJobStates = (telemetry: any) => {
    const states: { id: string, value: string }[] = [];
    if (!telemetry) return states;

    const basics = configService.userCfg.Basics;
    const lang = t(basics.language);

    // 1. Basic Job Info
    states.push({ id: 'Nybo.ETS2.Job.OnJob', value: (telemetry.onJob ?? false).toString() });
    states.push({ id: 'Nybo.ETS2.Job.SpecialJob', value: (telemetry.specialJob ?? false).toString() });
    states.push({ id: 'Nybo.ETS2.Job.Market', value: telemetry.jobMarket || '-' });
    states.push({ id: 'Nybo.ETS2.Job.PlannedDistance', value: (telemetry.plannedDistanceKm || 0).toString() });

    const marketLower = String(telemetry.jobMarket || '').toLowerCase();
    let jobType = '-';
    if (telemetry.onJob) {
        if ((telemetry.bus && telemetry.bus.stageCount > 0) || marketLower.includes('bus')) {
            jobType = 'Bus';
        } else if (marketLower.includes('car') || marketLower.includes('dispatch') || marketLower.includes('road_trip') || marketLower.includes('roadtrip')) {
            jobType = 'Car';
        } else {
            jobType = 'Truck';
        }
    }
    states.push({ id: 'Nybo.ETS2.Job.JobType', value: jobType });

    // 2. Economics — keep plain converted integer string (dashboards append ${value:Nybo.ETS2.Setting.currencyUnit})
    const convertedIncome = convertCurrency(telemetry.jobIncome, telemetry.game, basics.currency);
    states.push({ id: 'Nybo.ETS2.Job.JobIncome', value: Math.max(0, convertedIncome.value).toString() });

    // 3. Progress and Timing
    const deliveryTime = telemetry.timeAbsDelivery;
    const currentTime = telemetry.timeAbs;
    if (deliveryTime > 0) {
        const remainingMinutes = deliveryTime - currentTime;
        if (remainingMinutes > 0) {
            const days = Math.floor(remainingMinutes / (24 * 60));
            const hours = Math.floor((remainingMinutes % (24 * 60)) / 60);
            const mins = Math.floor(remainingMinutes % 60);
            states.push({ id: 'Nybo.ETS2.Job.JobRemainingTime', value: `${days}D, ${hours}:${mins.toString().padStart(2, '0')}` });
        } else {
            states.push({ id: 'Nybo.ETS2.Job.JobRemainingTime', value: lang.overdue });
        }
    } else {
        states.push({ id: 'Nybo.ETS2.Job.JobRemainingTime', value: '-' });
    }

    // 4. Location Data
    states.push({ id: 'Nybo.ETS2.Job.JobSourceCity', value: telemetry.citySrc || '-' });
    states.push({ id: 'Nybo.ETS2.Job.JobSourceCompany', value: telemetry.compSrc || '-' });
    states.push({ id: 'Nybo.ETS2.Job.JobDestinationCity', value: telemetry.cityDst || '-' });
    states.push({ id: 'Nybo.ETS2.Job.JobDestinationCompany', value: telemetry.compDst || '-' });

    // 5. Cargo Details
    states.push({ id: 'Nybo.ETS2.Job.Cargo', value: telemetry.cargo || '-' });
    states.push({ id: 'Nybo.ETS2.Job.CargoID', value: telemetry.cargoId || '-' });
    states.push({ id: 'Nybo.ETS2.Job.CargoLoaded', value: (telemetry.isCargoLoaded ?? false).toString() });
    states.push({ id: 'Nybo.ETS2.Job.CargoDamage', value: `${Math.round((telemetry.cargoDamage || 0) * 100)}%` });
    states.push({ id: 'Nybo.ETS2.Job.UnitCount', value: (telemetry.unitCount || 0).toString() });

    // Mass Formatting Helper
    const formatMass = (massKg: number) => {
        const massTons = Math.round(massKg / 1000);
        let massValue = massTons;
        let unitLabel = 'Tons';
        const weightUnit = basics.weight;

        if (weightUnit === 0) { // Tons
            massValue = massTons;
            unitLabel = 'Tons';
        } else if (weightUnit === 1) { // US Tons
            massValue = Math.round(massTons * 1.102311);
            unitLabel = 'US Tons';
        } else if (weightUnit === 2) { // UK Tons
            massValue = Math.round(massTons * 0.9843065);
            unitLabel = 'UK Tons';
        } else if (weightUnit === 3) { // Pounds
            massValue = Math.round(massTons * 2204.6226);
            unitLabel = 'Pounds';
        }
        return `${massValue} ${unitLabel}`;
    };

    states.push({ id: 'Nybo.ETS2.Job.CargoMass', value: formatMass(telemetry.cargoMass || 0) });
    states.push({ id: 'Nybo.ETS2.Job.UnitMass', value: formatMass(telemetry.unitMass || 0) });

    // IDs
    states.push({ id: 'Nybo.ETS2.Job.SourceCityID', value: telemetry.citySrcId || '-' });
    states.push({ id: 'Nybo.ETS2.Job.SourceCompanyID', value: telemetry.compSrcId || '-' });
    states.push({ id: 'Nybo.ETS2.Job.DestinationCityID', value: telemetry.cityDstId || '-' });
    states.push({ id: 'Nybo.ETS2.Job.DestinationCompanyID', value: telemetry.compDstId || '-' });

    // Delivered / Cancelled outcome telemetry
    const deliveredRevenue = convertCurrency(telemetry.jobDeliveredRevenue, telemetry.game, basics.currency);
    states.push({ id: 'Nybo.ETS2.Job.DeliveredRevenue', value: deliveredRevenue.formatted });
    states.push({ id: 'Nybo.ETS2.Job.DeliveredXP', value: (telemetry.jobDeliveredEarnedXp ?? 0).toString() });

    let deliveredDist = telemetry.jobDeliveredDistanceKm ?? 0;
    if (basics.unit === 'Miles') {
        deliveredDist = deliveredDist * 0.621371;
    }
    states.push({ id: 'Nybo.ETS2.Job.DeliveredDistance', value: Math.round(deliveredDist).toString() });

    const cancelledPenalty = convertCurrency(telemetry.jobCancelledPenalty, telemetry.game, basics.currency);
    states.push({ id: 'Nybo.ETS2.Job.CancelledPenalty', value: cancelledPenalty.formatted });

    return states;
};
