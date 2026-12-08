import { configService } from '../services/ConfigService';
import { BusStop, BusTelemetry } from '../utils/telemetryReader';

function computePassengersOnBoard(bus: BusTelemetry, stageIdx: number): number {
    const stops: BusStop[] = (Array.isArray(bus.stops) && bus.stops.length > 0)
        ? bus.stops
        : (Array.isArray(bus.stages) && bus.stages.length > 0
            ? [bus.stages[0].source, ...bus.stages.map((s) => s.destination)]
            : []);

    if (stops.length === 0) return 0;

    let total = 0;
    const limit = Math.min(stageIdx, stops.length - 1);
    for (let k = 0; k <= limit; k++) {
        const stop = stops[k];
        const boarded = (stop?.enteringActual && stop.enteringActual > 0) ? stop.enteringActual : (stop?.enteringPlanned || 0);
        const alighted = (stop?.leavingActual && stop.leavingActual > 0) ? stop.leavingActual : (stop?.leavingPlanned || 0);
        total += boarded;
        if (k >= 1) total -= alighted;
    }

    return Math.max(0, Math.round(total));
}

function formatGameMinutes(totalMins: number, timeFormat: string): string {
    if (!Number.isFinite(totalMins) || totalMins <= 0) {
        return '-';
    }

    const dayMins = Math.floor(totalMins) % 1440;
    const hours24 = Math.floor(dayMins / 60);
    const mins = Math.floor(dayMins % 60);

    if (timeFormat === 'US') {
        const suffix = hours24 >= 12 ? 'PM' : 'AM';
        const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
        return `${hours12}:${mins.toString().padStart(2, '0')} ${suffix}`;
    }

    return `${hours24.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

export const mapBusStates = (telemetry: any) => {
    const states: { id: string; value: string }[] = [];
    if (!telemetry) return states;

    const basics = configService.userCfg.Basics;
    const bus: BusTelemetry | null | undefined = telemetry.bus;
    const hasRoute = Boolean(
        bus &&
        (bus.revision === 1 || bus.revision === 2) &&
        bus.stageCount > 0 &&
        ((bus.stops && bus.stops.length >= 2) || (bus.stages && bus.stages.length > 0))
    );
    const isActive = Boolean(hasRoute && telemetry.onJob);

    if (!hasRoute || !bus) {
        states.push({ id: 'Nybo.ETS2.Bus.Active', value: 'false' });
        states.push({ id: 'Nybo.ETS2.Bus.StageCount', value: '0' });
        states.push({ id: 'Nybo.ETS2.Bus.CurrentStage', value: '0' });
        states.push({ id: 'Nybo.ETS2.Bus.CurrentStopName', value: '-' });
        states.push({ id: 'Nybo.ETS2.Bus.NextStopName', value: '-' });
        states.push({ id: 'Nybo.ETS2.Bus.NextStopType', value: '-' });
        states.push({ id: 'Nybo.ETS2.Bus.PlannedArrival', value: '-' });
        states.push({ id: 'Nybo.ETS2.Bus.PlannedDeparture', value: '-' });
        states.push({ id: 'Nybo.ETS2.Bus.PassengersBoarding', value: '0' });
        states.push({ id: 'Nybo.ETS2.Bus.PassengersAlighting', value: '0' });
        states.push({ id: 'Nybo.ETS2.Bus.BoardedActual', value: '0' });
        states.push({ id: 'Nybo.ETS2.Bus.FinalDestination', value: '-' });
        return states;
    }

    const stageIdx = Math.max(0, Math.min(bus.stageCurrent, Math.max(0, (bus.stages?.length || 1) - 1)));
    const stg = bus.stages?.[stageIdx];
    const src = stg?.source ?? bus.stops?.[stageIdx];
    const dst = stg?.destination ?? bus.stops?.[stageIdx + 1];
    const finalStop = (bus.stops && bus.stops.length > 0)
        ? bus.stops[bus.stops.length - 1]
        : bus.stages[bus.stages.length - 1]?.destination;

    states.push({ id: 'Nybo.ETS2.Bus.Active', value: isActive.toString() });
    states.push({ id: 'Nybo.ETS2.Bus.StageCount', value: bus.stageCount.toString() });
    states.push({ id: 'Nybo.ETS2.Bus.CurrentStage', value: Math.min(bus.stageCurrent + 1, bus.stageCount).toString() });
    states.push({ id: 'Nybo.ETS2.Bus.CurrentStopName', value: src?.name || src?.id || '-' });
    states.push({ id: 'Nybo.ETS2.Bus.NextStopName', value: dst?.name || dst?.id || '-' });
    states.push({ id: 'Nybo.ETS2.Bus.NextStopType', value: dst?.type || '-' });
    states.push({ id: 'Nybo.ETS2.Bus.PlannedArrival', value: formatGameMinutes(dst?.arrivalPlanned ?? 0, basics.timeFormat) });
    states.push({ id: 'Nybo.ETS2.Bus.PlannedDeparture', value: formatGameMinutes((dst?.departurePlanned || src?.departurePlanned) ?? 0, basics.timeFormat) });
    states.push({ id: 'Nybo.ETS2.Bus.PassengersBoarding', value: (dst?.enteringPlanned ?? 0).toString() });
    states.push({ id: 'Nybo.ETS2.Bus.PassengersAlighting', value: (dst?.leavingPlanned ?? 0).toString() });
    states.push({ id: 'Nybo.ETS2.Bus.BoardedActual', value: computePassengersOnBoard(bus, stageIdx).toString() });
    states.push({ id: 'Nybo.ETS2.Bus.FinalDestination', value: finalStop?.name || finalStop?.id || '-' });

    return states;
};
