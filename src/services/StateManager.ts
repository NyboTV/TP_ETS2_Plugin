import { touchPortalService } from './TouchPortalService';
import { configService } from './ConfigService';
import { logger } from './LoggerService';
import { mapTruckStates } from '../mappers/TruckMapper';
import { mapGameStates } from '../mappers/GameMapper';
import { mapNavigationStates } from '../mappers/NavigationMapper';
import { mapDriverStates } from '../mappers/DriverMapper';
import { mapWorldStates } from '../mappers/WorldMapper';
import { mapTrailerStates } from '../mappers/TrailerMapper';
import { mapJobStates } from '../mappers/JobMapper';
import { mapGaugeStates } from '../mappers/GaugeMapper';
import { mapSettingsStates } from '../mappers/SettingsMapper';
import { mapEventStates } from '../mappers/EventMapper';
import { mapBusStates } from '../mappers/BusMapper';
import { webViewService } from './WebViewService';

export class StateManager {
    private cache: Record<string, string> = {};
    private isUpdating: boolean = false;

    constructor() {
    }

    public start() {
        logger.debug('StateManager ready.');

        // Listen for setting changes and push them immediately to TP
        configService.on('userConfigChanged', () => {
            logger.debug('[StateManager] Settings changed, pushing updates...');
            this.pushSettings();
        });

        configService.on('configChanged', () => {
            logger.debug('[StateManager] Plugin config changed, pushing setting updates...');
            this.pushSettings();
        });

        webViewService.on('statusChanged', () => {
            logger.debug('[StateManager] WebView server status changed, pushing setting updates...');
            this.pushSettings();
        });

        touchPortalService.onConnected(() => {
            logger.debug('[StateManager] Touch Portal connected, forcing state & settings sync...');
            this.forcePushAll();
        });

        // Initial push
        this.pushSettings();
    }

    public forcePushAll() {
        try {
            const settingUpdates = mapSettingsStates();
            for (const s of settingUpdates) {
                this.cache[s.id] = s.value;
            }
            const mergedMap = new Map<string, string>();
            for (const [id, value] of Object.entries(this.cache)) {
                mergedMap.set(id, value);
            }
            for (const s of settingUpdates) {
                mergedMap.set(s.id, s.value);
            }
            const allUpdates = Array.from(mergedMap.entries()).map(([id, value]) => ({ id, value }));
            touchPortalService.updateStates(allUpdates);
        } catch (error) {
            logger.error(`[StateManager] Error in forcePushAll: ${error}`);
        }
    }

    public handleDisconnect() {
        const disconnectUpdates = changedUpdatesOnly(
            [
                { id: 'Nybo.ETS2.Game.ConnectedStatus', value: 'false' },
                { id: 'Nybo.ETS2.Game.IsPaused', value: 'false' },
                { id: 'Nybo.ETS2.Bus.Active', value: 'false' },
                ...mapSettingsStates(),
            ],
            this.cache
        );

        if (disconnectUpdates.length > 0) {
            logger.debug('[StateManager] Simulator disconnected; pushing disconnected status');
            touchPortalService.updateStates(disconnectUpdates);
        }
    }

    private pushSettings() {
        try {
            const updates = mapSettingsStates();
            touchPortalService.updateStates(updates);
        } catch (error) {
            logger.error(`Error pushing setting states: ${error}`);
        }
    }

    public async update(data: any) {
        if (this.isUpdating) return;
        this.isUpdating = true;

        try {
            // Telemetry snapshot uses flat SDK fields plus a shallow copy of the trailers array
            const snapshot = {
                ...data,
                trailers: Array.isArray(data.trailers) ? [...data.trailers] : [],
            };

            const mods = configService.userCfg.Modules;
            const updates: { id: string, value: string }[] = [];

            // Run enabled mappers in parallel
            const [
                truck, game, nav, driver, world, trailer, job, events, gauges, bus
            ] = await Promise.all([
                mods.truckStates ? mapTruckStates(snapshot) : [],
                mods.gameStates ? mapGameStates(snapshot) : [],
                mods.navigationStates ? mapNavigationStates(snapshot) : [],
                mods.driverStates ? mapDriverStates(snapshot) : [],
                mods.worldStates ? mapWorldStates(snapshot) : [],
                mods.trailerStates ? mapTrailerStates(snapshot) : [],
                mods.jobStates ? mapJobStates(snapshot) : [],
                mapEventStates(snapshot),
                mods.gaugeStates ? mapGaugeStates(snapshot) : [],
                mods.busStates ? mapBusStates(snapshot) : []
            ]);

            updates.push(...truck, ...game, ...nav, ...driver, ...world, ...trailer, ...job, ...events, ...gauges, ...bus, ...mapSettingsStates());

            // Diff against cache
            const changedUpdates: { id: string, value: string }[] = changedUpdatesOnly(updates, this.cache);

            if (changedUpdates.length > 0) {
                touchPortalService.updateStates(changedUpdates);
            }

        } catch (error) {
            logger.error(`Error in StateManager update: ${error}`);
        } finally {
            this.isUpdating = false;
        }
    }
}

// Helper to avoid redundant cache checks and property access
const changedUpdatesOnly = (updates: any[], cache: Record<string, string>) => {
    const changed: any[] = [];
    for (let i = 0; i < updates.length; i++) {
        const u = updates[i];
        if (cache[u.id] !== u.value) {
            cache[u.id] = u.value;
            changed.push(u);
        }
    }
    return changed;
};

export const stateManager = new StateManager();
