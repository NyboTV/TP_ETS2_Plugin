import { configService } from './services/ConfigService';
import { logger } from './services/LoggerService';
import { telemetryService } from './services/TelemetryService';
import { touchPortalService } from './services/TouchPortalService';
import { stateManager } from './services/StateManager'; // Import to initialize listener
import { truckersMPService } from './services/TruckersMPService';
import path from 'path';
import fs from 'fs-extra';

import { updateService } from './services/UpdateService';
import { setupService } from './services/SetupService';
import { webViewService } from './services/WebViewService';
import {
    CONFIG_DIR,
    LEGACY_DOWNLOADS_BACKUP_DIR,
    UPDATE_BACKUP_DIR,
    getPackageVersion,
} from './utils/paths';

const main = async () => {
    try {
        const version = getPackageVersion();
        logger.info(`Starting TP_ETS2_Plugin (version ${version})...`);
        logger.debug(`[MAIN] Initializing with process.argv: ${JSON.stringify(process.argv)}`);

        // Load Configs — check UpdateService backup first, then legacy Downloads backup
        for (const backupCandidate of [UPDATE_BACKUP_DIR, LEGACY_DOWNLOADS_BACKUP_DIR]) {
            if (await fs.pathExists(backupCandidate)) {
                logger.info(`[MAIN] Found Config Backup at ${backupCandidate}... Restoring...`);
                try {
                    await fs.ensureDir(CONFIG_DIR);
                    await fs.copy(backupCandidate, CONFIG_DIR, { overwrite: true });
                    await fs.remove(backupCandidate);
                    logger.info('[MAIN] Config Backup Restored & Cleaned Up.');
                    break;
                } catch (e) {
                    logger.error(`[MAIN] Failed to restore backup from ${backupCandidate}: ${e}`);
                }
            }
        }

        await configService.loadConfigs();

        // Set Log Level
        logger.level = configService.cfg.debug ? 'debug' : 'info';
        logger.info(`Log level set to: ${logger.level}`);
        logger.debug(`[MAIN] Active configuration loaded: ${JSON.stringify(configService.cfg)}`);

        // Run First Setup if needed
        logger.debug('[MAIN] Checking if first setup is required...');
        await setupService.runFirstSetup();

        // Check for Updates
        updateService.checkForUpdates(); // Async, don't await to not block startup

        // Start embedded real-time WebView server before StateManager so initial states reflect real status
        telemetryService.setWebViewHook((data) => webViewService.broadcastTelemetry(data));
        telemetryService.setHasWebViewClientsHook(() => webViewService.hasClients());
        if (configService.cfg.webviewEnabled ?? true) {
            await webViewService.start();
        } else {
            logger.info('[MAIN] WebView server disabled in config.');
        }

        // Start StateManager (listeners)
        stateManager.start();

        // Start Telemetry
        await telemetryService.start();

        // Listen for Refresh Interval Changes
        configService.on('configChanged', (data) => {
            if (data.key === 'refreshInterval') {
                logger.info(`[MAIN] Refresh Interval changed to ${data.value}ms. Restarting telemetry...`);
                telemetryService.start();
            }
        });

        truckersMPService.start();

        // Connect to Touch Portal
        logger.info('[MAIN] Connecting to Touch Portal...');
        touchPortalService.connect();

        logger.info('Plugin initialization complete.');

        // Handle graceful shutdown
        const shutdown = (signal: string) => {
            logger.info(`Shutting down (${signal})...`);
            telemetryService.stop();
            truckersMPService.stop();
            webViewService.stop().catch(() => undefined);
            process.exit(0);
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));

    } catch (error) {
        logger.error(`Fatal error in main: ${error}`);
        process.exit(1);
    }
};

main();
