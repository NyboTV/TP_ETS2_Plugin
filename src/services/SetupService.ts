import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import axios from 'axios';
import { exec } from 'child_process';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { dialogService } from './DialogService';
import { PLUGIN_ROOT, SNAPSHOT_ROOT } from '../utils/paths';

export interface DetectedGameInstall {
    name: string;
    gameRoot: string;
    pluginDir: string;
}

interface TelemetryBinarySource {
    sourcePath: string;
    targetFilename: string;
    isTruckDash: boolean;
}

class SetupService {
    public async runFirstSetup() {
        if (!configService.cfg.firstInstall) return;

        logger.info('[SetupService] Starting First Setup...');

        try {
            const answer = await dialogService.show(
                'Welcome to ETS2 & ATS Touch Portal Dashboard!\n\nThis looks like your first installation.\nWould you like to run the Setup Wizard to install the Telemetry Game Plugin and Touch Portal Pages?',
                'ETS2 Dashboard Setup',
                'YesNo',
                'Question'
            );

            if (answer === 'No') {
                logger.info('[SetupService] User declined First Setup Wizard.');
                configService.updateCfg('firstInstall', false);
                return;
            }

            const installScs = await dialogService.show(
                'Do you want to install the Telemetry Game Plugin (truckdash-telemetry) into your ETS2 / ATS installation?\n(Supports Trucks, Coaches / Bus jobs & Road Trip, and coexists safely with existing scs-telemetry.dll installs.)',
                'Step 1: Game Telemetry Plugin',
                'YesNo',
                'Question'
            );

            if (installScs === 'Yes') {
                logger.debug('[SetupService] User chose to install Telemetry Game Plugin.');
                await this.installTelemetryPluginInteractive(false);
            } else {
                logger.info('[SetupService] User skipped Telemetry Game Plugin installation.');
            }

            const installPages = await dialogService.show(
                'Do you want to download and import the recommended Touch Portal Pages?\n(Opens Touch Portal to import the dashboard layout.)',
                'Step 2: Touch Portal Pages',
                'YesNo',
                'Question'
            );

            if (installPages === 'Yes') {
                logger.debug('[SetupService] User chose to install default Touch Portal Pages.');
                await this.installPages();
            } else {
                logger.info('[SetupService] User skipped Touch Portal Pages installation.');
            }

            await dialogService.show(
                'Setup complete! Enjoy your ETS2 & ATS Dashboard.',
                'Setup Complete',
                'OK',
                'Information'
            );

            configService.updateCfg('firstInstall', false);
        } catch (error) {
            logger.error(`[SetupService] First Setup failed: ${error}`);
            await dialogService.show(`Setup encountered an error: ${error}`, 'Setup Error', 'OK', 'Error');
        }
    }

    /**
     * Interactive telemetry DLL/plugin installer callable both during first setup
     * and on demand from the Touch Portal "Install/Update Telemetry Plugin" action.
     */
    public async installTelemetryPluginInteractive(fromAction: boolean = false): Promise<boolean> {
        try {
            const binary = this.resolveTelemetryBinary();
            if (!binary) {
                const msg = `No telemetry plugin binary found for platform '${process.platform}' in bin/scs-sdk-plugin.`;
                logger.error(`[SetupService] ${msg}`);
                await dialogService.show(msg, 'Plugin Binary Missing', 'OK', 'Error');
                return false;
            }

            logger.info(`[SetupService] Selected binary source: ${binary.sourcePath} -> ${binary.targetFilename}`);

            const detected = await this.detectGameInstallations();
            const targetDirs: { label: string; pluginDir: string }[] = [];

            if (detected.length > 0) {
                const summaryList = detected.map((d) => `• ${d.name}: ${d.gameRoot}`).join('\n');
                const confirmMsg =
                    `Detected SCS Simulator installation(s):\n\n${summaryList}\n\n` +
                    `Install '${binary.targetFilename}' into these folder(s)?\n` +
                    `(Existing scs-telemetry.dll files remain untouched.)`;

                const answer = await dialogService.show(
                    confirmMsg,
                    fromAction ? 'Install Telemetry Plugin' : 'Confirm Game Path',
                    'YesNoCancel',
                    'Question'
                );

                if (answer === 'Cancel') {
                    logger.info('[SetupService] Telemetry installation cancelled by user.');
                    return false;
                }

                if (answer === 'Yes') {
                    for (const item of detected) {
                        targetDirs.push({ label: item.name, pluginDir: item.pluginDir });
                    }
                }
            }

            if (targetDirs.length === 0) {
                if (detected.length === 0) {
                    await dialogService.show(
                        'Could not automatically find Euro Truck Simulator 2 or American Truck Simulator.\nPlease select your game installation folder (e.g. ...\\steamapps\\common\\Euro Truck Simulator 2).',
                        'Locate Game Folder',
                        'OK',
                        'Information'
                    );
                }

                const manualPath = await dialogService.selectFolder('Select ETS2 or ATS Game Installation Folder');
                if (!manualPath) {
                    logger.info('[SetupService] User cancelled manual folder selection.');
                    return false;
                }

                const resolvedPluginDir = this.resolvePluginSubdir(manualPath);
                targetDirs.push({ label: path.basename(manualPath), pluginDir: resolvedPluginDir });
            }

            const installedTo: string[] = [];
            for (const target of targetDirs) {
                const destFile = path.join(target.pluginDir, binary.targetFilename);
                logger.info(`[SetupService] Installing telemetry plugin to ${destFile}...`);
                const ok = await this.copyWithElevationFallback(binary.sourcePath, destFile);
                if (ok) {
                    installedTo.push(destFile);
                    logger.info(`[SetupService] Successfully installed ${binary.targetFilename} -> ${destFile}`);
                }
            }

            if (installedTo.length === 0) {
                await dialogService.show(
                    'Telemetry plugin installation did not complete. Check plugin logs for details.',
                    'Installation Incomplete',
                    'OK',
                    'Warning'
                );
                return false;
            }

            await dialogService.show(
                `Successfully installed ${binary.targetFilename}!\n\nInstalled location(s):\n${installedTo.map((p) => `• ${p}`).join('\n')}\n\nRestart ETS2 / ATS if the game is currently running.`,
                'Telemetry Plugin Installed',
                'OK',
                'Information'
            );
            return true;
        } catch (error: any) {
            logger.error(`[SetupService] Failed to install Telemetry Plugin: ${error?.message || error}`);
            await dialogService.show(`Failed to install Telemetry Plugin: ${error?.message || error}`, 'Error', 'OK', 'Error');
            return false;
        }
    }

    private resolveTelemetryBinary(): TelemetryBinarySource | null {
        const searchRoots = Array.from(new Set([PLUGIN_ROOT, SNAPSHOT_ROOT, process.cwd()]));

        let osFolder = 'windows';
        let candidates: { file: string; target: string; isTruckDash: boolean }[] = [
            { file: 'truckdash-telemetry.dll', target: 'truckdash-telemetry.dll', isTruckDash: true },
            { file: 'scs-telemetry.dll', target: 'scs-telemetry.dll', isTruckDash: false },
        ];

        if (process.platform === 'linux') {
            osFolder = 'linux';
            candidates = [
                { file: 'truckdash-telemetry.so', target: 'truckdash-telemetry.so', isTruckDash: true },
                { file: 'libscs-telemetry.so', target: 'libscs-telemetry.so', isTruckDash: false },
            ];
        } else if (process.platform === 'darwin') {
            osFolder = 'macos';
            candidates = [
                { file: 'truckdash-telemetry.dylib', target: 'truckdash-telemetry.dylib', isTruckDash: true },
                { file: 'scs-telemetry.dylib', target: 'scs-telemetry.dylib', isTruckDash: false },
            ];
        }

        for (const candidate of candidates) {
            for (const root of searchRoots) {
                const fullPath = path.join(root, 'bin', 'scs-sdk-plugin', osFolder, candidate.file);
                if (fs.existsSync(fullPath)) {
                    return {
                        sourcePath: fullPath,
                        targetFilename: candidate.target,
                        isTruckDash: candidate.isTruckDash,
                    };
                }
            }
        }

        return null;
    }

    private resolvePluginSubdir(gameRoot: string): string {
        if (process.platform === 'linux') {
            return path.join(gameRoot, 'bin', 'linux_x64', 'plugins');
        }
        if (process.platform === 'darwin') {
            const etsMac = path.join(gameRoot, 'Euro Truck Simulator 2.app', 'Contents', 'MacOS', 'plugins');
            const atsMac = path.join(gameRoot, 'American Truck Simulator.app', 'Contents', 'MacOS', 'plugins');
            if (fs.existsSync(path.join(gameRoot, 'Euro Truck Simulator 2.app'))) return etsMac;
            if (fs.existsSync(path.join(gameRoot, 'American Truck Simulator.app'))) return atsMac;
            return path.join(gameRoot, 'plugins');
        }
        return path.join(gameRoot, 'bin', 'win_x64', 'plugins');
    }

    private async copyWithElevationFallback(sourceFile: string, destFile: string): Promise<boolean> {
        const destDir = path.dirname(destFile);

        try {
            await fs.ensureDir(destDir);
            await fs.copyFile(sourceFile, destFile);
            return true;
        } catch (err: any) {
            const code = err?.code;
            logger.warn(`[SetupService] Direct copy failed (${code || err?.message}) for ${destFile}`);

            if (process.platform !== 'win32' || (code !== 'EPERM' && code !== 'EACCES')) {
                throw err;
            }

            const elevate = await dialogService.show(
                `Permission denied writing to:\n${destDir}\n\nWould you like to retry using Administrator privileges (UAC)?`,
                'Administrator Permission Required',
                'YesNo',
                'Warning'
            );

            if (elevate !== 'Yes') {
                return false;
            }

            const psEscape = (value: string) => value.replace(/'/g, "''");
            const innerScript = `New-Item -ItemType Directory -Force -Path '${psEscape(destDir)}' | Out-Null; Copy-Item -LiteralPath '${psEscape(sourceFile)}' -Destination '${psEscape(destFile)}' -Force`;
            const encoded = Buffer.from(innerScript, 'utf16le').toString('base64');
            const outerCmd = `powershell -NoProfile -Command "Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile','-EncodedCommand','${encoded}'"`;

            logger.info(`[SetupService] Requesting elevated PowerShell copy to ${destFile}`);
            await this.execPromise(outerCmd);

            if (!fs.existsSync(destFile)) {
                throw new Error(`Elevated copy finished, but file not found at ${destFile}`);
            }
            return true;
        }
    }

    public async detectGameInstallations(): Promise<DetectedGameInstall[]> {
        const libraryPaths = await this.findSteamLibraries();
        const found: DetectedGameInstall[] = [];
        const seenRoots = new Set<string>();

        const knownGames = ['Euro Truck Simulator 2', 'American Truck Simulator'];

        for (const lib of libraryPaths) {
            for (const gameName of knownGames) {
                const candidate = path.join(lib, 'steamapps', 'common', gameName);
                if (fs.existsSync(candidate)) {
                    const normalized = path.normalize(candidate);
                    if (!seenRoots.has(normalized.toLowerCase())) {
                        seenRoots.add(normalized.toLowerCase());
                        found.push({
                            name: gameName,
                            gameRoot: normalized,
                            pluginDir: this.resolvePluginSubdir(normalized),
                        });
                        logger.debug(`[SetupService] Detected game installation: ${normalized}`);
                    }
                }
            }
        }

        return found;
    }

    private async findSteamLibraries(): Promise<string[]> {
        const roots = new Set<string>();

        const addSteamRoot = (steamPath: string | null | undefined) => {
            if (!steamPath) return;
            const cleaned = steamPath.trim().replace(/\//g, path.sep);
            if (cleaned && fs.existsSync(cleaned)) {
                roots.add(path.normalize(cleaned));
            }
        };

        if (process.platform === 'win32') {
            const regQueries = [
                'reg query "HKCU\\Software\\Valve\\Steam" /v SteamPath',
                'reg query "HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam" /v InstallPath',
                'reg query "HKLM\\SOFTWARE\\Valve\\Steam" /v InstallPath',
            ];
            for (const q of regQueries) {
                try {
                    const { stdout } = await this.execPromise(q);
                    const match = stdout.match(/(?:SteamPath|InstallPath)\s+REG_SZ\s+(.+)/i);
                    if (match?.[1]) {
                        logger.debug(`[SetupService] Steam path from registry: ${match[1].trim()}`);
                        addSteamRoot(match[1]);
                    }
                } catch {
                    // Continue checking fallbacks
                }
            }
            addSteamRoot('C:\\Program Files (x86)\\Steam');
            addSteamRoot('C:\\Program Files\\Steam');
        } else if (process.platform === 'linux') {
            const home = os.homedir();
            addSteamRoot(path.join(home, '.local', 'share', 'Steam'));
            addSteamRoot(path.join(home, '.steam', 'steam'));
            addSteamRoot(path.join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'));
        } else if (process.platform === 'darwin') {
            addSteamRoot(path.join(os.homedir(), 'Library', 'Application Support', 'Steam'));
        }

        // Parse libraryfolders.vdf inside every discovered Steam root to collect all extra drive libraries
        for (const root of Array.from(roots)) {
            const vdfCandidates = [
                path.join(root, 'steamapps', 'libraryfolders.vdf'),
                path.join(root, 'config', 'libraryfolders.vdf'),
            ];
            for (const vdfPath of vdfCandidates) {
                try {
                    if (!fs.existsSync(vdfPath)) continue;
                    const content = await fs.readFile(vdfPath, 'utf8');
                    const pathMatches = content.matchAll(/"path"\s+"([^"]+)"/gi);
                    for (const m of pathMatches) {
                        const libPath = m[1].replace(/\\\\/g, '\\');
                        addSteamRoot(libPath);
                    }
                } catch (err: any) {
                    logger.debug(`[SetupService] Failed to parse ${vdfPath}: ${err?.message || err}`);
                }
            }
        }

        return Array.from(roots);
    }

    private execPromise(cmd: string): Promise<{ stdout: string; stderr: string }> {
        return new Promise((resolve, reject) => {
            exec(cmd, (error, stdout, stderr) => {
                if (error) reject(error);
                else resolve({ stdout, stderr });
            });
        });
    }

    private async installPages() {
        try {
            let downloadUrl = configService.cfg.previewPage;
            if (!downloadUrl) {
                logger.warn('[SetupService] No previewPage URL configured in cfg.json');
                return;
            }

            if (downloadUrl.includes('github.com') && downloadUrl.includes('/blob/')) {
                downloadUrl = downloadUrl.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/');
                logger.info(`[SetupService] Transformed GitHub URL to raw: ${downloadUrl}`);
            }

            const filename = path.basename(downloadUrl).split('?')[0] || 'ETS2_Dashboard_Pages.tpz2';
            const downloadDir = path.join(os.homedir(), 'Downloads');
            await fs.ensureDir(downloadDir);
            const downloadPath = path.join(downloadDir, filename);

            logger.info(`[SetupService] Downloading pages from ${downloadUrl}...`);
            const response = await axios({
                url: downloadUrl,
                method: 'GET',
                responseType: 'stream',
                timeout: 30000,
            });

            const writer = fs.createWriteStream(downloadPath);
            response.data.pipe(writer);

            await new Promise<void>((resolve, reject) => {
                writer.on('finish', () => resolve());
                writer.on('error', (err) => reject(err));
            });

            logger.info(`[SetupService] Pages downloaded to ${downloadPath}`);

            await dialogService.show(
                'The page file has been downloaded.\n\nNOTE: This is a third-party page managed by Gargamosch. For any issues related to the page design or layout, please contact him directly.\n\nTouch Portal will now open to import the pages.',
                'Pages Downloaded',
                'OK',
                'Information'
            );

            try {
                const openCmd =
                    process.platform === 'win32'
                        ? `cmd /c start "" "${downloadPath}"`
                        : process.platform === 'darwin'
                            ? `open "${downloadPath}"`
                            : `xdg-open "${downloadPath}"`;
                await this.execPromise(openCmd);
                logger.info(`[SetupService] Executed ${downloadPath}`);
            } catch (err) {
                logger.error(`[SetupService] Failed to execute download: ${err}`);
                await dialogService.show(
                    `Could not automatically start the import.\nPlease manually import the file from your Downloads folder:\n\n${downloadPath}`,
                    'Manual Import Needed',
                    'OK',
                    'Warning'
                );
            }
        } catch (error) {
            logger.error(`[SetupService] Failed to install pages: ${error}`);
            await dialogService.show(`Failed to download Touch Portal pages: ${error}`, 'Page Download Error', 'OK', 'Error');
        }
    }
}

export const setupService = new SetupService();
