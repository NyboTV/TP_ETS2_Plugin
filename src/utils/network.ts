import os from 'os';

const VIRTUAL_ADAPTER_PATTERN = /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|tailscale|zerotier|loopback|hamachi|radmin/i;

function isPrivateLanIpv4(ip: string): boolean {
    if (ip.startsWith('192.168.') || ip.startsWith('10.')) {
        return true;
    }
    if (ip.startsWith('172.')) {
        const secondOctet = Number(ip.split('.')[1]);
        return secondOctet >= 16 && secondOctet <= 31;
    }
    return false;
}

/**
 * Resolves the primary local LAN IPv4 address for embedding Touch Portal WebView URLs.
 * Prefers physical private LAN adapters (192.168.x.x / 10.x.x.x / 172.16-31.x.x) over virtual NICs.
 */
export function getLanIp(): string {
    const interfaces = os.networkInterfaces();
    const candidates: { address: string; score: number }[] = [];

    for (const [ifaceName, entries] of Object.entries(interfaces)) {
        if (!entries) continue;

        for (const entry of entries) {
            const family = String(entry.family);
            if ((family !== 'IPv4' && family !== '4') || entry.internal) continue;
            if (!entry.address || entry.address.startsWith('169.254.')) continue;

            let score = 0;
            if (isPrivateLanIpv4(entry.address)) score += 20;
            if (!VIRTUAL_ADAPTER_PATTERN.test(ifaceName)) score += 10;
            if (/wi-?fi|wlan|ethernet|en0|eth0/i.test(ifaceName)) score += 5;

            candidates.push({ address: entry.address, score });
        }
    }

    if (candidates.length === 0) {
        return '127.0.0.1';
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].address;
}

export function getWebViewBaseUrl(port: number): string {
    return `http://${getLanIp()}:${port}`;
}
