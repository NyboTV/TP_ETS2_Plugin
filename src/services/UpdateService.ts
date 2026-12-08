import axios from 'axios';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { spawn } from 'child_process';
import { dialogService } from './DialogService';
import semver from 'semver';
import { CONFIG_DIR, UPDATE_BACKUP_DIR, getPackageVersion } from '../utils/paths';

// Check published GitHub Releases via redirect (avoids GitHub REST API rate limits on stable checks)
const LATEST_RELEASE_REDIRECT_URL = 'https://github.com/NyboTV/TP_ETS2_Plugin/releases/latest';
const RELEASES_API_URL = 'https://api.github.com/repos/NyboTV/TP_ETS2_Plugin/releases?per_page=5';
const RELEASE_DOWNLOAD_BASE = 'https://github.com/NyboTV/TP_ETS2_Plugin/releases/download';
const FALLBACK_DOWNLOAD_URL = 'https://github.com/NyboTV/TP_ETS2_Plugin/releases/latest/download/ETS2_Dashboard.tpp';
const DOWNLOAD_DIR = path.join(os.homedir(), 'Downloads');

const getOsTag = (): string => {
    if (process.platform === 'darwin') return 'mac';
    if (process.platform === 'linux') return 'linux';
    return 'win';
};

export interface ReleaseAssetUrls {
    assetName: string;
    primaryUrl: string;
    tagFallbackUrl: string;
    latestFallbackUrl: string;
}

export interface ResolvedReleaseInfo {
    tagName: string;
    version: string;
    isPreRelease: boolean;
}

/** Extract a release tag name (e.g. `v5.2.0`) from a GitHub release redirect or tag URL. */
export function extractTagFromReleaseUrl(locationUrl: string): string | null {
    if (typeof locationUrl !== 'string' || !locationUrl.trim()) return null;
    const match = locationUrl.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!match || !match[1]) return null;
    try {
        const decoded = decodeURIComponent(match[1]).trim();
        return decoded || null;
    } catch {
        return match[1].trim() || null;
    }
}

/** Normalize a Git tag or version string (e.g. `v5.2.0`, `5.2.0-beta.1`, `4.0`) to a valid semver string. */
export function normalizeReleaseSemver(rawVersion: string): string | null {
    if (typeof rawVersion !== 'string') return null;
    const cleaned = rawVersion.trim().replace(/^v/i, '');
    if (!cleaned) return null;
    return semver.valid(cleaned) || semver.valid(semver.coerce(cleaned));
}

/** Build ordered download URL candidates for a published GitHub release asset. */
export function buildReleaseAssetUrls(tagName: string, version: string, osTag: string): ReleaseAssetUrls {
    const encodedTag = encodeURIComponent(tagName);
    const assetName = `ETS2_Dashboard_${osTag}_v${version}.tpp`;
    return {
        assetName,
        primaryUrl: `${RELEASE_DOWNLOAD_BASE}/${encodedTag}/${assetName}`,
        tagFallbackUrl: `${RELEASE_DOWNLOAD_BASE}/${encodedTag}/ETS2_Dashboard.tpp`,
        latestFallbackUrl: FALLBACK_DOWNLOAD_URL
    };
}

class UpdateService {

    private getPackageVersion(): string {
        return getPackageVersion();
    }

    private async fetchLatestRelease(includePreReleases: boolean, currentVersion: string): Promise<ResolvedReleaseInfo | null> {
        const userAgent = `TP_ETS2_Plugin/${currentVersion}`;

        if (includePreReleases) {
            logger.debug(`[UpdateService] Checking published & pre-release builds via GitHub Releases API (${RELEASES_API_URL})...`);
            try {
                const apiResp = await axios.get(RELEASES_API_URL, {
                    timeout: 10000,
                    headers: {
                        'User-Agent': userAgent,
                        'Accept': 'application/vnd.github+json'
                    }
                });

                if (Array.isArray(apiResp.data)) {
                    for (const release of apiResp.data) {
                        if (!release || release.draft || typeof release.tag_name !== 'string') continue;
                        const normalized = normalizeReleaseSemver(release.tag_name);
                        if (!normalized) continue;

                        const isPreRelease = Boolean(release.prerelease || semver.prerelease(normalized) !== null);
                        logger.debug(`[UpdateService] Resolved latest API release tag="${release.tag_name}" version="${normalized}" preRelease=${isPreRelease}`);
                        return {
                            tagName: release.tag_name,
                            version: normalized,
                            isPreRelease
                        };
                    }
                }
                logger.info('[UpdateService] No non-draft releases returned from GitHub Releases API.');
            } catch (err: any) {
                logger.warn(`[UpdateService] Releases API check failed (${err?.message || err}); falling back to stable redirect check.`);
            }
        }

        logger.debug(`[UpdateService] Checking latest published stable release via redirect (${LATEST_RELEASE_REDIRECT_URL})...`);
        const response = await axios.head(LATEST_RELEASE_REDIRECT_URL, {
            maxRedirects: 0,
            timeout: 10000,
            validateStatus: (status: number) => status >= 200 && status < 400,
            headers: {
                'User-Agent': userAgent
            }
        });

        const redirectTarget = String(response.headers?.location || response.request?.res?.responseUrl || '');
        const tagName = extractTagFromReleaseUrl(redirectTarget);
        if (!tagName) {
            logger.info(`[UpdateService] No published release tag found at ${LATEST_RELEASE_REDIRECT_URL} (location="${redirectTarget}").`);
            return null;
        }

        const version = normalizeReleaseSemver(tagName);
        if (!version) {
            logger.warn(`[UpdateService] Could not parse semver from release tag "${tagName}".`);
            return null;
        }

        const isPreRelease = semver.prerelease(version) !== null;
        logger.debug(`[UpdateService] Resolved latest redirect release tag="${tagName}" version="${version}" preRelease=${isPreRelease}`);
        return { tagName, version, isPreRelease };
    }

    public async checkForUpdates() {
        if (!configService.cfg.UpdateCheck || configService.cfg.OfflineMode) {
            logger.info('[UpdateService] Update check disabled by settings.');
            return;
        }

        logger.info('[UpdateService] Checking for published updates via GitHub Releases...');

        try {
            const currentRawVersion = configService.cfg.version || this.getPackageVersion();
            const validCurrent = normalizeReleaseSemver(currentRawVersion);

            if (!validCurrent) {
                logger.error(`[UpdateService] Invalid local version format detected ("${currentRawVersion}"), aborting update check.`);
                return;
            }

            const includePreReleases = Boolean(configService.userCfg.PreRelease);
            const release = await this.fetchLatestRelease(includePreReleases, validCurrent);
            if (!release) {
                return;
            }

            logger.info(`[UpdateService] Current version: ${validCurrent} | Latest published release: ${release.version} (tag: ${release.tagName}, preRelease: ${release.isPreRelease})`);

            if (release.isPreRelease && !includePreReleases) {
                logger.info('[UpdateService] Latest release is a pre-release and PreRelease updates are disabled in user settings.');
                return;
            }

            if (semver.gt(release.version, validCurrent)) {
                logger.info(`[UpdateService] New published release found: ${release.version} (${release.tagName})`);

                const updateRes = await dialogService.show(
                    `We found a new Update! Version: ${release.version}\n\nDo you want to download and install it now?`,
                    "ETS2 Dashboard Update",
                    'YesNo',
                    'Question'
                );

                if (updateRes === 'Yes') {
                    await dialogService.show(
                        "The update will download shortly. If Touch Portal does not automatically prompt the import screen, please run the .tpp file from your Downloads folder manually.",
                        "ETS2 Dashboard Update",
                        'OK',
                        'Information'
                    );

                    const urls = buildReleaseAssetUrls(release.tagName, release.version, getOsTag());
                    await this.downloadAndInstall(urls, release.version);
                }
            } else {
                logger.info('[UpdateService] Up to date.');
            }

        } catch (error) {
            logger.error(`[UpdateService] Error fetching update info: ${error}`);
        }
    }

    private async downloadAndInstall(urls: ReleaseAssetUrls, version: string) {
        try {
            await fs.ensureDir(DOWNLOAD_DIR);

            const candidates = [
                { url: urls.primaryUrl, fileName: urls.assetName },
                { url: urls.tagFallbackUrl, fileName: 'ETS2_Dashboard.tpp' },
                { url: urls.latestFallbackUrl, fileName: 'ETS2_Dashboard.tpp' }
            ];

            let resolvedFileName = urls.assetName;
            let response: any = null;
            let lastError: any = null;

            for (let i = 0; i < candidates.length; i++) {
                const candidate = candidates[i];
                logger.info(`[UpdateService] Downloading update file for ${version} (${candidate.url})...`);
                try {
                    response = await axios({
                        url: candidate.url,
                        method: 'GET',
                        responseType: 'stream'
                    });
                    resolvedFileName = candidate.fileName;
                    break;
                } catch (err: any) {
                    lastError = err;
                    if (err?.response?.status === 404 && i < candidates.length - 1) {
                        logger.warn(`[UpdateService] Release asset not found at ${candidate.url}; trying fallback...`);
                        continue;
                    }
                    throw err;
                }
            }

            if (!response) {
                throw lastError || new Error('No release download candidates succeeded.');
            }

            const dest = path.join(DOWNLOAD_DIR, resolvedFileName);
            await this.backupConfig(version);

            const totalLength = response.headers['content-length'];
            let downloadedProgress = 0;
            let lastLogStep = 0;

            response.data.on('data', (chunk: any) => {
                downloadedProgress += chunk.length;
                if (totalLength) {
                    const progress = Math.round((downloadedProgress / totalLength) * 100);
                    // Log progress at 25%, 50%, 75% thresholds
                    if (progress >= lastLogStep + 25) {
                        lastLogStep = progress;
                        logger.debug(`[UpdateService] Download progress: ${progress}%`);
                    }
                }
            });

            const writer = fs.createWriteStream(dest);
            response.data.pipe(writer);

            return new Promise((resolve, reject) => {
                writer.on('finish', async () => {
                    logger.info('[UpdateService] Download finished successfully.');

                    // Wait a moment to ensure file handles are released
                    await new Promise(r => setTimeout(r, 1500));

                    this.install(dest);
                    resolve(true);
                });
                writer.on('error', (err) => {
                    logger.error(`[UpdateService] File write error: ${err}`);
                    reject(err);
                });
            });

        } catch (error) {
            logger.error(`[UpdateService] Download Failed: ${error}`);
        }
    }

    private async backupConfig(newVersion: string) {
        try {
            // Keep backup inside the plugin directory instead of the user's personal Downloads folder
            await fs.ensureDir(UPDATE_BACKUP_DIR);
            await fs.emptyDir(UPDATE_BACKUP_DIR);

            logger.debug(`[UpdateService] Creating settings backup at ${UPDATE_BACKUP_DIR}`);
            if (await fs.pathExists(CONFIG_DIR)) {
                await fs.copy(CONFIG_DIR, UPDATE_BACKUP_DIR);
            }

            const cfgPath = path.join(UPDATE_BACKUP_DIR, 'cfg.json');
            if (await fs.pathExists(cfgPath)) {
                const cfg = await fs.readJSON(cfgPath);
                cfg.version = newVersion;
                await fs.writeJSON(cfgPath, cfg, { spaces: 2 });
            }
            logger.info('[UpdateService] Configuration backup completed.');
        } catch (e) {
            logger.error(`[UpdateService] Backup failed: ${e}`);
        }
    }

    private install(filePath: string) {
        let cmd = 'start "" ';
        if (process.platform === 'darwin') cmd = 'open ';
        else if (process.platform === 'linux') cmd = 'xdg-open ';

        logger.info(`[UpdateService] Executing ${filePath} to import into Touch Portal...`);
        spawn(`${cmd}"${filePath}"`, { shell: true, detached: true }).unref();

        logger.info('[UpdateService] Exiting plugin for update process...');
        process.exit(0);
    }
}

export const updateService = new UpdateService();
