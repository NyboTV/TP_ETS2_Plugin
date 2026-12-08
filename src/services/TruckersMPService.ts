import axios from 'axios';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { touchPortalService } from './TouchPortalService';

class TruckersMPService {
    private intervalId: NodeJS.Timeout | null = null;
    private listenersBound: boolean = false;

    public start() {
        if (this.intervalId) return;

        if (!this.listenersBound) {
            this.listenersBound = true;
            configService.on('configChanged', ({ key }) => {
                if (key === 'TruckersMPServer' || key === 'OfflineMode') {
                    logger.debug(`[TruckersMPService] Config '${key}' changed; refreshing server stats.`);
                    this.poll();
                }
            });
            configService.on('userConfigChanged', ({ section }) => {
                if (section === 'truckersmpStates') {
                    logger.debug('[TruckersMPService] Module toggle changed; refreshing server stats.');
                    this.poll();
                }
            });
        }

        this.intervalId = setInterval(() => this.poll(), 60000);
        this.poll(); // initial
    }

    public stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
    }

    private async poll() {
        if (configService.cfg.OfflineMode || !configService.userCfg.truckersmpStates) {
            logger.debug('[TruckersMPService] Skipping poll (OfflineMode active or TruckersMP module disabled).');
            touchPortalService.updateStates([
                { id: 'Nybo.ETS2.TruckersMP.APIOnline', value: 'false' },
            ]);
            return;
        }

        try {
            const serverId = Number(configService.cfg.TruckersMPServer ?? 1);

            const response = await axios.get('https://api.truckersmp.com/v2/servers', { timeout: 10000 });
            const data = response.data;

            if (data && Array.isArray(data.response) && data.response.length > 0) {
                const servers = data.response;
                // Prefer matching by TruckersMP server ID; fall back cleanly for legacy 0-based index settings
                const server =
                    servers.find((s: any) => Number(s.id) === serverId) ||
                    servers[serverId] ||
                    servers[0];

                const updates = [
                    { id: 'Nybo.ETS2.TruckersMP.Servers', value: servers.length.toString() },
                    { id: 'Nybo.ETS2.TruckersMP.ServerName', value: server ? server.shortname : 'Unknown' },
                    { id: 'Nybo.ETS2.TruckersMP.ServerPlayers', value: server ? server.players.toString() : '0' },
                    { id: 'Nybo.ETS2.TruckersMP.ServerPlayerQueue', value: server ? server.queue.toString() : '0' },
                    { id: 'Nybo.ETS2.TruckersMP.APIOnline', value: 'true' }
                ];

                touchPortalService.updateStates(updates);
            }

        } catch (error) {
            logger.error(`TruckersMP API Error: ${error}`);
            touchPortalService.updateStates([
                { id: 'Nybo.ETS2.TruckersMP.APIOnline', value: 'false' },
                { id: 'Nybo.ETS2.TruckersMP.Servers', value: 'Error' }
            ]);
        }
    }
}

export const truckersMPService = new TruckersMPService();
