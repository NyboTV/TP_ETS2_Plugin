import { stateManager } from './StateManager';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { readTelemetryData, getActiveTelemetrySource, TelemetrySource } from '../utils/telemetryReader';

const IDLE_POLL_INTERVAL_MS = 1500;
const PAUSED_MIN_POLL_INTERVAL_MS = 250;

export class TelemetryService {
    private isConnected: boolean = false;
    private hasPushedDisconnect: boolean = false;
    private isRunning: boolean = false;
    private timeoutId: NodeJS.Timeout | null = null;
    private latestSnapshot: any = null;
    private dataHook: ((data: any) => void) | null = null;
    private hasWebViewClientsHook: (() => boolean) | null = null;
    private lastTpUpdateTs: number = 0;
    private lastPausedState: boolean | null = null;

    constructor() {
        logger.info('Initialized Dual-Source Telemetry reader (TruckDashTelemetry -> SCSTelemetry)');
    }

    public getActiveSource(): TelemetrySource {
        return getActiveTelemetrySource();
    }

    public getLatestSnapshot(): any {
        return this.latestSnapshot;
    }

    public setWebViewHook(hook: ((data: any) => void) | null) {
        this.dataHook = hook;
    }

    public setHasWebViewClientsHook(hook: (() => boolean) | null) {
        this.hasWebViewClientsHook = hook;
    }

    public start() {
        this.stop();
        this.isRunning = true;
        this.hasPushedDisconnect = false;
        this.lastTpUpdateTs = 0;
        this.lastPausedState = null;

        logger.info(`Starting Telemetry polling (Active Interval: ${configService.cfg.refreshInterval}ms, Idle Interval: ${IDLE_POLL_INTERVAL_MS}ms)...`);
        this.pollLoop();
    }

    private async pollLoop() {
        if (!this.isRunning) return;

        let nextDelay = IDLE_POLL_INTERVAL_MS;

        try {
            const data = readTelemetryData();

            if (!data || !data.sdkActive) {
                this.latestSnapshot = null;
                this.lastTpUpdateTs = 0;
                this.lastPausedState = null;
                if (this.isConnected || !this.hasPushedDisconnect) {
                    if (this.isConnected) {
                        logger.info('Disconnected from Simulator');
                    } else {
                        logger.debug('[TelemetryService] Simulator SDK not active yet; entering idle poll mode.');
                    }
                    this.isConnected = false;
                    this.hasPushedDisconnect = true;
                    stateManager.handleDisconnect();
                    if (this.dataHook) {
                        this.dataHook(null);
                    }
                }
                nextDelay = IDLE_POLL_INTERVAL_MS;
            } else {
                this.latestSnapshot = data;
                this.hasPushedDisconnect = false;
                const active = !data.paused;

                if (active && !this.isConnected) {
                    this.isConnected = true;
                    logger.info(`Connected to Simulator (Source: ${this.getActiveSource()})`);
                } else if (!active && this.isConnected) {
                    this.isConnected = false;
                    logger.info('Simulator paused / menu active');
                }

                const configuredInterval = Math.max(10, configService.cfg.refreshInterval || 50);
                const tpInterval = data.paused
                    ? Math.max(PAUSED_MIN_POLL_INTERVAL_MS, configuredInterval)
                    : configuredInterval;

                await this.processData(data, tpInterval);

                const webviewActive = Boolean((configService.cfg.webviewEnabled ?? true) && this.hasWebViewClientsHook && this.hasWebViewClientsHook());
                if (webviewActive && !data.paused) {
                    const fps = Math.max(5, Math.min(60, configService.cfg.webviewFps || 30));
                    const webviewInterval = Math.max(16, Math.round(1000 / fps));
                    nextDelay = Math.min(tpInterval, webviewInterval);
                } else {
                    nextDelay = tpInterval;
                }
            }
        } catch (error) {
            logger.error(`[TelemetryService] Poll error: ${error}`);
            nextDelay = IDLE_POLL_INTERVAL_MS;
        }

        if (this.isRunning) {
            this.timeoutId = setTimeout(() => this.pollLoop(), nextDelay);
        }
    }

    private async processData(data: any, tpIntervalMs: number) {
        try {
            logger.debug(`[TelemetryService] Processing incoming data frame (Source: ${data.telemetrySource || 'unknown'}, SDK Active: ${data.sdkActive}, Paused: ${data.paused})`);
            if (this.dataHook) {
                this.dataHook(data);
            }

            const now = Date.now();
            const pausedBool = Boolean(data.paused);
            const pauseTransition = this.lastPausedState !== pausedBool;

            if (this.lastTpUpdateTs === 0 || pauseTransition || now - this.lastTpUpdateTs >= tpIntervalMs) {
                this.lastTpUpdateTs = now;
                this.lastPausedState = pausedBool;
                await stateManager.update(data);
            }
        } catch (error) {
            logger.error(`Error processing telemetry: ${error}`);
        }
    }

    public stop() {
        const wasRunning = this.isRunning;
        this.isRunning = false;
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
        }
        if (wasRunning) {
            logger.info('Stopped Telemetry polling');
        }
    }
}

export const telemetryService = new TelemetryService();
