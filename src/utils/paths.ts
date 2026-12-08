import fs from 'fs-extra';
import os from 'os';
import path from 'path';

export const IS_PACKAGED = Boolean((process as NodeJS.Process & { pkg?: unknown }).pkg);

/**
 * Runtime root directory where user-writable files (`config`, `logs`, `backups`) reside.
 * In packaged `pkg` executables this is the binary's directory rather than `process.cwd()`,
 * which Touch Portal or desktop shortcuts may set arbitrarily on Linux/macOS/Windows.
 */
export const PLUGIN_ROOT = IS_PACKAGED ? path.dirname(process.execPath) : process.cwd();

/**
 * Snapshot root containing bundled read-only assets (`package.json`, default `config/`).
 * Compiled path is `dist/utils/paths.js`, two levels below the project/snapshot root.
 */
export const SNAPSHOT_ROOT = path.resolve(__dirname, '..', '..');

export const CONFIG_DIR = path.join(PLUGIN_ROOT, 'config');
export const LOG_DIR = path.join(PLUGIN_ROOT, 'logs');
export const UPDATE_BACKUP_DIR = path.join(PLUGIN_ROOT, 'backups', 'config_backup');
export const LEGACY_DOWNLOADS_BACKUP_DIR = path.join(os.homedir(), 'Downloads', 'ETS2_Dashboard-Backup');

let cachedVersion: string | null = null;

/**
 * Reads the plugin version from bundled `package.json`, falling back to `PLUGIN_ROOT`.
 */
export function getPackageVersion(): string {
    if (cachedVersion) return cachedVersion;

    const candidates = [
        path.join(SNAPSHOT_ROOT, 'package.json'),
        path.join(PLUGIN_ROOT, 'package.json'),
    ];

    for (const pkgPath of candidates) {
        try {
            if (fs.existsSync(pkgPath)) {
                const pkg = fs.readJSONSync(pkgPath);
                if (typeof pkg?.version === 'string' && pkg.version.trim().length > 0) {
                    const version = pkg.version.trim();
                    cachedVersion = version;
                    return version;
                }
            }
        } catch {
            // Try next candidate
        }
    }

    cachedVersion = '0.0.0';
    return cachedVersion;
}
