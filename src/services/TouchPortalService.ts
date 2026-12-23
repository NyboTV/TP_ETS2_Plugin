import { Client } from 'touchportal-api';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { setupService } from './SetupService';

const PLUGIN_ID = 'TP_ETS2_Plugin';

function parseTpBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    const normalized = String(value ?? '').trim().toLowerCase();
    return normalized === 'true' || normalized === 'on' || normalized === '1' || normalized === 'yes';
}

class TouchPortalService {
    private client: any;
    private connected: boolean = false;
    private connectedListeners: (() => void)[] = [];

    constructor() {
        this.client = new Client();
        this.setupListeners();
    }

    public onConnected(cb: () => void) {
        this.connectedListeners.push(cb);
        if (this.connected) {
            cb();
        }
    }

    private setupListeners() {
        this.client.on('Info', () => {
            this.connected = true;
            logger.info('[TouchPortal] Connected to Touch Portal!');
            this.syncAllConnectors();
            for (const listener of this.connectedListeners) {
                try {
                    listener();
                } catch (err) {
                    logger.error(`[TouchPortal] onConnected listener error: ${err}`);
                }
            }
        });

        this.client.on('Settings', (data: any) => {
            logger.info('[TouchPortal] Settings received');
            this.handleSettings(data);
        });

        this.client.on('Action', (data: any) => {
            logger.info(`[TouchPortal] Action received: ${data.actionId}`);
            this.handleAction(data);
        });

        this.client.on('ConnectorChange', (data: any) => {
            logger.debug(`[TouchPortal] ConnectorChange received: ${JSON.stringify(data)}`);
            this.handleConnectorChange(data);
        });

        this.client.on('Close', () => {
            this.connected = false;
            logger.warn('[TouchPortal] Disconnected from Touch Portal (Close)');
        });

        this.client.on('disconnected', () => {
            this.connected = false;
            logger.warn('[TouchPortal] Disconnected from Touch Portal');
        });

        this.client.on('error', (err: any) => {
            logger.error(`[TouchPortal] Error: ${err}`);
        });

        configService.on('configChanged', (evt: { key: string }) => {
            if (evt?.key === 'refreshInterval' || evt?.key === 'webviewFps') {
                this.syncAllConnectors();
            }
        });

        configService.on('designConfigChanged', () => {
            this.syncAllConnectors();
        });
    }

    private handleSettings(data: any) {
        logger.info(`[TouchPortal] Processing settings update...`);
        if (!data) {
            logger.warn(`[TouchPortal] Received empty/null settings data`);
            return;
        }
        logger.info(`[TouchPortal] Raw data: ${JSON.stringify(data)}`);

        const settings = data.reduce((acc: any, item: any) => {
            // Standard TP API: [{ "Name": "Refresh_Interval", "Value": "200" }, ...]
            if (item.Name && item.Value !== undefined) {
                acc[item.Name] = item.Value;
            } else {
                // Fallback for [{ "Refresh_Interval": "200" }] format
                Object.keys(item).forEach(key => {
                    acc[key] = item[key];
                });
            }
            return acc;
        }, {});

        logger.debug(`[TouchPortal] Mapped settings: ${JSON.stringify(settings)}`);

        if (settings.Refresh_Interval !== undefined) {
            const val = Number(settings.Refresh_Interval);
            if (!isNaN(val)) {
                logger.info(`[TouchPortal] Setting Sync: Refresh_Interval -> ${val}ms`);
                configService.updateCfg('refreshInterval', val);
            }
        }

        if (settings.TruckersMP_Server !== undefined) {
            const val = Number(settings.TruckersMP_Server);
            if (!isNaN(val)) {
                logger.info(`[TouchPortal] Setting Sync: TruckersMP_Server -> ${val}`);
                configService.updateCfg('TruckersMPServer', val);
            }
        }

        if (settings.AutoUpdate !== undefined) {
            const val = parseTpBoolean(settings.AutoUpdate);
            logger.info(`[TouchPortal] Setting Sync: AutoUpdate -> ${val}`);
            configService.updateCfg('UpdateCheck', val);
        }

        if (settings.OfflineMode !== undefined) {
            const val = parseTpBoolean(settings.OfflineMode);
            logger.info(`[TouchPortal] Setting Sync: OfflineMode -> ${val}`);
            configService.updateCfg('OfflineMode', val);
        }

        if (settings.Currency) {
            logger.info(`[TouchPortal] Setting Sync: Currency -> ${settings.Currency}`);
            configService.updateUserCfg('Basics', 'currency', settings.Currency);
        }

        if (settings.Language !== undefined) {
            const lang = settings.Language.toString().trim().toUpperCase() === 'DE' ? 'DE' : 'EN';
            logger.info(`[TouchPortal] Setting Sync: Language -> ${lang}`);
            configService.updateUserCfg('Basics', 'language', lang);
        }

        if (settings.PreRelease !== undefined) {
            const val = parseTpBoolean(settings.PreRelease);
            logger.info(`[TouchPortal] Setting Sync: PreRelease -> ${val}`);
            configService.updateUserCfg('PreRelease', '', val);
        }

        if (settings.WebView_Gauges !== undefined) {
            const val = parseTpBoolean(settings.WebView_Gauges);
            logger.info(`[TouchPortal] Setting Sync: WebView_Gauges -> ${val}`);
            configService.updateCfg('webviewEnabled', val);
        }

        if (settings.WebView_Port !== undefined) {
            const val = Math.floor(Number(settings.WebView_Port));
            if (Number.isInteger(val) && val >= 1024 && val <= 65535) {
                logger.info(`[TouchPortal] Setting Sync: WebView_Port -> ${val}`);
                configService.updateCfg('webviewPort', val);
            }
        }

        if (settings.PNG_Gauges !== undefined) {
            const val = parseTpBoolean(settings.PNG_Gauges);
            logger.info(`[TouchPortal] Setting Sync: PNG_Gauges -> ${val}`);
            configService.updateUserCfg('Modules', 'gaugeStates', val);
        }

        if (settings.SpeedLimit_Warning !== undefined) {
            const rawWarn = String(settings.SpeedLimit_Warning).trim();
            const allowedWarn = ['Off', 'Red Number', 'Icon + Red Number', 'Sign + Red Number'] as const;
            const matched = allowedWarn.find((m) => m.toLowerCase() === rawWarn.toLowerCase());
            if (matched) {
                logger.info(`[TouchPortal] Setting Sync: SpeedLimit_Warning -> ${matched}`);
                configService.updateCfg('speedLimitWarning', matched);
            }
        }

        if (settings.SpeedLimit_Tolerance_KMH !== undefined) {
            const val = Number(settings.SpeedLimit_Tolerance_KMH);
            if (Number.isFinite(val)) {
                const clamped = Math.max(0, Math.min(50, Math.round(val)));
                logger.info(`[TouchPortal] Setting Sync: SpeedLimit_Tolerance_KMH -> ${clamped}`);
                configService.updateCfg('speedLimitToleranceKmh', clamped);
            }
        }

        if (settings.SpeedLimit_Tolerance_MPH !== undefined) {
            const val = Number(settings.SpeedLimit_Tolerance_MPH);
            if (Number.isFinite(val)) {
                const clamped = Math.max(0, Math.min(30, Math.round(val)));
                logger.info(`[TouchPortal] Setting Sync: SpeedLimit_Tolerance_MPH -> ${clamped}`);
                configService.updateCfg('speedLimitToleranceMph', clamped);
            }
        }

        if (settings.SpeedLimit_Sign_Style !== undefined) {
            const rawStyle = String(settings.SpeedLimit_Sign_Style).trim();
            const allowedStyles = ['Auto (EU/US)', 'EU', 'US'] as const;
            const matched = allowedStyles.find((s) => s.toLowerCase() === rawStyle.toLowerCase());
            if (matched) {
                logger.info(`[TouchPortal] Setting Sync: SpeedLimit_Sign_Style -> ${matched}`);
                configService.updateCfg('speedLimitSignStyle', matched);
            }
        }

        if (settings.Pressure_Unit !== undefined) {
            const rawUnit = String(settings.Pressure_Unit).trim().toUpperCase();
            const unitVal = rawUnit === 'PSI' ? 'PSI' : 'Bar';
            logger.info(`[TouchPortal] Setting Sync: Pressure_Unit -> ${unitVal}`);
            configService.updateCfg('pressureUnit', unitVal);
        }

        const valPreview = settings['Preview Download (Direct .tpz2 file)'];
        if (valPreview !== undefined) {
            logger.info(`[TouchPortal] Setting Sync: previewPage -> ${valPreview}`);
            configService.updateCfg('previewPage', valPreview);
        }
    }

    private handleAction(data: any) {
        const basics = configService.userCfg.Basics;

        logger.debug(`[TouchPortal] Executing action logic for ${data.actionId}`);

        switch (data.actionId) {
            case 'setting_speed': {
                const newUnit = basics.unit === 'Kilometer' ? 'Miles' : 'Kilometer';
                logger.info(`[TouchPortal] Toggle Speed Unit: ${basics.unit} -> ${newUnit}`);
                configService.updateUserCfg('Basics', 'unit', newUnit);
                break;
            }

            case 'setting_fluid': {
                const newFluid = (basics.fluid + 1) % 3;
                logger.info(`[TouchPortal] Toggle Fluid Unit: ${basics.fluid} -> ${newFluid}`);
                configService.updateUserCfg('Basics', 'fluid', newFluid);
                break;
            }

            case 'setting_fluidCon': {
                const newFluidCon = (basics.fluidCon + 1) % 3;
                logger.info(`[TouchPortal] Toggle Fluid Consumption Unit: ${basics.fluidCon} -> ${newFluidCon}`);
                configService.updateUserCfg('Basics', 'fluidCon', newFluidCon);
                break;
            }

            case 'setting_weight': {
                const newWeight = (basics.weight + 1) % 4;
                logger.info(`[TouchPortal] Toggle Weight Unit: ${basics.weight} -> ${newWeight}`);
                configService.updateUserCfg('Basics', 'weight', newWeight);
                break;
            }

            case 'setting_temp': {
                const newTemp = basics.temp === 'Celsius' ? 'Fahrenheit' : 'Celsius';
                logger.info(`[TouchPortal] Toggle Temp Unit: ${basics.temp} -> ${newTemp}`);
                configService.updateUserCfg('Basics', 'temp', newTemp);
                break;
            }

            case 'setting_pressure': {
                const currentUnit = configService.cfg.pressureUnit === 'PSI' ? 'PSI' : 'Bar';
                const newUnit = currentUnit === 'PSI' ? 'Bar' : 'PSI';
                logger.info(`[TouchPortal] Toggle Pressure Unit: ${currentUnit} -> ${newUnit}`);
                configService.updateCfg('pressureUnit', newUnit);
                break;
            }

            case 'setting_time': {
                const newTime = basics.timeFormat === 'EU' ? 'US' : 'EU';
                logger.info(`[TouchPortal] Toggle Time Format: ${basics.timeFormat} -> ${newTime}`);
                configService.updateUserCfg('Basics', 'timeFormat', newTime);
                break;
            }

            case 'setting_language': {
                const newLang = basics.language === 'DE' ? 'EN' : 'DE';
                logger.info(`[TouchPortal] Toggle Language: ${basics.language} -> ${newLang}`);
                configService.updateUserCfg('Basics', 'language', newLang);
                break;
            }

            case 'setting_png_gauges': {
                const current = configService.userCfg.Modules.gaugeStates ?? true;
                logger.info(`[TouchPortal] Toggle PNG Gauges: ${current} -> ${!current}`);
                configService.updateUserCfg('Modules', 'gaugeStates', !current);
                break;
            }

            case 'setting_webview': {
                const current = configService.cfg.webviewEnabled ?? true;
                logger.info(`[TouchPortal] Toggle WebView Server: ${current} -> ${!current}`);
                configService.updateCfg('webviewEnabled', !current);
                break;
            }

            case 'action_install_telemetry': {
                logger.info('[TouchPortal] Triggered Install / Repair Telemetry Plugin action');
                setupService.installTelemetryPluginInteractive(true).catch((err) => {
                    logger.error(`[TouchPortal] Interactive telemetry install error: ${err}`);
                });
                break;
            }
        }
    }

    private handleConnectorChange(data: any) {
        const rawId = String(data?.connectorId || '');
        const id = rawId.replace(new RegExp(`^pc_${PLUGIN_ID}_`), '');
        const val = Math.max(0, Math.min(100, Number(data?.value ?? 0)));
        if (Number.isNaN(val)) return;

        switch (id) {
            case 'conn_refresh_rate': {
                const ms = Math.round(500 - (val / 100) * 480);
                logger.info(`[TouchPortal] Connector conn_refresh_rate=${val} -> ${ms}ms`);
                configService.updateCfg('refreshInterval', Math.max(20, Math.min(500, ms)));
                break;
            }

            case 'conn_webview_fps': {
                const fps = Math.round(5 + (val / 100) * 55);
                logger.info(`[TouchPortal] Connector conn_webview_fps=${val} -> ${fps} FPS`);
                configService.updateCfg('webviewFps', Math.max(5, Math.min(60, fps)));
                break;
            }

            case 'conn_gauge_scale': {
                const scale = 0.5 + (val / 100) * 1.5;
                logger.info(`[TouchPortal] Connector conn_gauge_scale=${val} -> scale ${scale.toFixed(2)}`);
                configService.setGlobalGaugeNumberScale(scale);
                break;
            }

            default:
                logger.debug(`[TouchPortal] Unhandled connectorId: ${rawId}`);
                break;
        }
    }

    public syncAllConnectors() {
        if (!this.connected) return;

        const refreshInterval = configService.cfg.refreshInterval ?? 50;
        const refreshPct = ((500 - refreshInterval) / 480) * 100;
        this.updateConnector('conn_refresh_rate', refreshPct);

        const webviewFps = configService.cfg.webviewFps ?? 30;
        const fpsPct = ((webviewFps - 5) / 55) * 100;
        this.updateConnector('conn_webview_fps', fpsPct);

        const scale = configService.getGlobalGaugeNumberScale();
        const scalePct = ((scale - 0.5) / 1.5) * 100;
        this.updateConnector('conn_gauge_scale', scalePct);
    }

    public updateConnector(id: string, value: number) {
        if (!this.connected) return;
        const clamped = Math.max(0, Math.min(100, Math.round(value)));
        try {
            this.client.connectorUpdate(id, clamped);
        } catch (err) {
            logger.error(`[TouchPortal] Failed to update connector '${id}': ${err}`);
        }
    }

    public connect() {
        this.client.connect({ pluginId: PLUGIN_ID });
    }

    public updateStates(updates: { id: string, value: string }[]) {
        if (!this.connected) return;
        if (updates.length === 0) return;

        this.client.stateUpdateMany(updates);
    }
}

export const touchPortalService = new TouchPortalService();
