import http, { IncomingMessage, ServerResponse } from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import { Socket } from 'net';
import { logger } from './LoggerService';
import { configService } from './ConfigService';
import { PLUGIN_ROOT, SNAPSHOT_ROOT } from '../utils/paths';
import { getActiveTelemetrySource } from '../utils/telemetryReader';
import { getWebViewBaseUrl } from '../utils/network';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class WebViewService extends EventEmitter {
    private server: http.Server | null = null;
    private clients: Set<Socket> = new Set();
    private currentPort: number = 39520;
    private lastBroadcastTs: number = 0;
    private latestRawData: any = null;
    private configListenersAttached: boolean = false;
    private lastError: string | null = null;
    private lastHttpPollTs: number = 0;

    constructor() {
        super();
    }

    public hasClients(): boolean {
        return this.clients.size > 0 || (Date.now() - this.lastHttpPollTs < 5000);
    }

    public getLastError(): string | null {
        return this.lastError;
    }

    public getClientCount(): number {
        return this.clients.size;
    }

    public getCurrentPort(): number {
        return this.currentPort;
    }

    public isRunning(): boolean {
        return Boolean(this.server && this.server.listening);
    }

    private attachConfigListeners() {
        if (this.configListenersAttached) return;
        this.configListenersAttached = true;

        configService.on('userConfigChanged', () => {
            this.broadcastConfig();
        });

        configService.on('designConfigChanged', () => {
            this.broadcastConfig();
        });

        configService.on('configChanged', (evt: { key: string; value: any }) => {
            if (
                evt?.key === 'webviewFps' ||
                evt?.key === 'speedLimitWarning' ||
                evt?.key === 'speedLimitToleranceKmh' ||
                evt?.key === 'speedLimitToleranceMph' ||
                evt?.key === 'speedLimitSignStyle' ||
                evt?.key === 'pressureUnit'
            ) {
                this.broadcastConfig();
            } else if (evt?.key === 'webviewEnabled') {
                if (evt.value) {
                    this.start(configService.cfg.webviewPort ?? 39520);
                } else {
                    this.stop();
                }
            } else if (evt?.key === 'webviewPort') {
                if (configService.cfg.webviewEnabled ?? true) {
                    this.restart(Number(evt.value) || 39520);
                }
            }
        });
    }

    public async restart(port?: number): Promise<void> {
        await this.stop();
        await this.start(port);
    }

    public start(portOverride?: number): Promise<void> {
        this.attachConfigListeners();

        const targetPort = portOverride ?? configService.cfg.webviewPort ?? 39520;
        if (this.server && this.server.listening && this.currentPort === targetPort) {
            return Promise.resolve();
        }

        return new Promise((resolve) => {
            if (this.server) {
                try {
                    this.server.close();
                } catch {
                    // ignore
                }
                this.server = null;
            }

            const srv = http.createServer((req, res) => this.handleHttp(req, res));
            srv.on('upgrade', (req, socket) => this.handleUpgrade(req, socket as Socket));

            let settled = false;
            const settle = () => {
                if (!settled) {
                    settled = true;
                    resolve();
                }
            };

            srv.on('error', (err: any) => {
                this.lastError = err?.code || err?.message || 'listen_error';
                this.server = null;
                if (err?.code === 'EADDRINUSE') {
                    logger.error(`[WebViewService] Port ${targetPort} is already in use. WebView server did not start.`);
                } else {
                    logger.error(`[WebViewService] HTTP server error: ${err?.message || err}`);
                }
                this.emit('statusChanged');
                settle();
            });

            srv.listen(targetPort, '0.0.0.0', () => {
                this.lastError = null;
                this.currentPort = targetPort;
                this.server = srv;
                logger.info(`[WebViewService] Live WebView Gauges listening at ${getWebViewBaseUrl(targetPort)} (0.0.0.0:${targetPort})`);
                this.emit('statusChanged');
                settle();
            });
        });
    }

    public stop(): Promise<void> {
        return new Promise((resolve) => {
            for (const client of this.clients) {
                try {
                    this.sendWsFrame(client, 0x8, Buffer.alloc(0));
                    client.destroy();
                } catch {
                    // ignore
                }
            }
            this.clients.clear();

            if (!this.server) {
                this.emit('statusChanged');
                resolve();
                return;
            }

            const srv = this.server;
            this.server = null;
            srv.close(() => {
                logger.info('[WebViewService] Stopped WebView server.');
                this.emit('statusChanged');
                resolve();
            });
        });
    }

    private resolveIndexHtmlPath(): string | null {
        const candidates = [
            path.join(PLUGIN_ROOT, 'webui', 'index.html'),
            path.join(SNAPSHOT_ROOT, 'webui', 'index.html'),
            path.join(process.cwd(), 'webui', 'index.html'),
        ];

        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) {
                return candidate;
            }
        }
        return null;
    }

    private handleHttp(req: IncomingMessage, res: ServerResponse) {
        const rawUrl = req.url || '/';
        const pathname = rawUrl.split('?')[0];

        if (pathname === '/' || pathname === '/index.html') {
            const htmlPath = this.resolveIndexHtmlPath();
            if (!htmlPath) {
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('webui/index.html not found.');
                return;
            }

            try {
                const html = fs.readFileSync(htmlPath, 'utf8');
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Access-Control-Allow-Origin': '*',
                });
                res.end(html);
            } catch (err: any) {
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end(`Failed to read WebView HTML: ${err?.message || err}`);
            }
            return;
        }

        if (pathname === '/api/status' || pathname === '/health') {
            const payload = {
                ok: true,
                running: this.isRunning(),
                lastError: this.lastError,
                connected: Boolean(this.latestRawData?.sdkActive),
                paused: Boolean(this.latestRawData?.paused),
                source: getActiveTelemetrySource(),
                port: this.currentPort,
                fps: configService.cfg.webviewFps ?? 30,
                url: getWebViewBaseUrl(this.currentPort),
                clients: this.clients.size,
            };
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-cache, no-store',
                'Access-Control-Allow-Origin': '*',
            });
            res.end(JSON.stringify(payload));
            return;
        }

        if (pathname === '/api/init') {
            const payload = {
                type: 'init',
                basics: configService.userCfg.Basics,
                designs: configService.designCfg,
                options: this.buildWebViewOptions(),
                fps: configService.cfg.webviewFps ?? 30,
                source: getActiveTelemetrySource(),
                url: getWebViewBaseUrl(this.currentPort),
            };
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-cache, no-store',
                'Access-Control-Allow-Origin': '*',
            });
            res.end(JSON.stringify(payload));
            return;
        }

        if (pathname === '/api/telemetry') {
            this.lastHttpPollTs = Date.now();
            const payload = this.buildTelemetryPayload(this.latestRawData);
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-cache, no-store',
                'Access-Control-Allow-Origin': '*',
            });
            res.end(JSON.stringify(payload));
            return;
        }

        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
    }

    private handleUpgrade(req: IncomingMessage, socket: Socket) {
        const pathname = (req.url || '/').split('?')[0];
        if (pathname !== '/ws' && pathname !== '/') {
            socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
            socket.destroy();
            return;
        }

        const key = req.headers['sec-websocket-key'];
        if (typeof key !== 'string' || key.length === 0) {
            socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
            socket.destroy();
            return;
        }

        const acceptKey = crypto
            .createHash('sha1')
            .update(key + WS_MAGIC_GUID)
            .digest('base64');

        socket.write(
            'HTTP/1.1 101 Switching Protocols\r\n' +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Accept: ${acceptKey}\r\n` +
            '\r\n'
        );

        socket.setNoDelay(true);
        socket.setKeepAlive(true, 15000);
        this.clients.add(socket);
        logger.debug(`[WebViewService] WebSocket client connected (Total: ${this.clients.size})`);

        let rxBuffer = Buffer.alloc(0);

        socket.on('data', (chunk: Buffer) => {
            rxBuffer = Buffer.concat([rxBuffer, chunk]);
            if (rxBuffer.length > 65536) {
                socket.destroy();
                return;
            }

            while (rxBuffer.length >= 2) {
                const firstByte = rxBuffer[0];
                const secondByte = rxBuffer[1];
                const opcode = firstByte & 0x0f;
                const masked = (secondByte & 0x80) !== 0;
                let payloadLen = secondByte & 0x7f;
                let offset = 2;

                if (payloadLen === 126) {
                    if (rxBuffer.length < 4) break;
                    payloadLen = rxBuffer.readUInt16BE(2);
                    offset = 4;
                } else if (payloadLen === 127) {
                    if (rxBuffer.length < 10) break;
                    payloadLen = Number(rxBuffer.readBigUInt64BE(2));
                    offset = 10;
                }

                const maskBytes = masked ? 4 : 0;
                const totalFrameLen = offset + maskBytes + payloadLen;
                if (rxBuffer.length < totalFrameLen) break;

                let payload = rxBuffer.subarray(offset + maskBytes, totalFrameLen);
                if (masked) {
                    const maskKey = rxBuffer.subarray(offset, offset + 4);
                    const unmasked = Buffer.alloc(payloadLen);
                    for (let i = 0; i < payloadLen; i++) {
                        unmasked[i] = payload[i] ^ maskKey[i % 4];
                    }
                    payload = unmasked;
                }

                rxBuffer = rxBuffer.subarray(totalFrameLen);

                if (opcode === 0x8) {
                    // Client Close
                    this.sendWsFrame(socket, 0x8, Buffer.alloc(0));
                    socket.end();
                    return;
                } else if (opcode === 0x9) {
                    // Client Ping -> Pong
                    this.sendWsFrame(socket, 0xA, payload);
                }
            }
        });

        const cleanup = () => {
            if (this.clients.delete(socket)) {
                logger.debug(`[WebViewService] WebSocket client disconnected (Total: ${this.clients.size})`);
            }
        };

        socket.on('close', cleanup);
        socket.on('error', cleanup);

        // Push initial configuration & latest telemetry snapshot immediately
        this.sendJsonToClient(socket, {
            type: 'init',
            basics: configService.userCfg.Basics,
            designs: configService.designCfg,
            options: this.buildWebViewOptions(),
            fps: configService.cfg.webviewFps ?? 30,
            source: getActiveTelemetrySource(),
            url: getWebViewBaseUrl(this.currentPort),
        });

        this.sendJsonToClient(socket, this.buildTelemetryPayload(this.latestRawData));
    }

    private sendWsFrame(socket: Socket, opcode: number, payload: Buffer) {
        if (socket.destroyed || !socket.writable) return;

        const len = payload.length;
        let header: Buffer;

        if (len < 126) {
            header = Buffer.alloc(2);
            header[0] = 0x80 | opcode;
            header[1] = len;
        } else if (len <= 0xffff) {
            header = Buffer.alloc(4);
            header[0] = 0x80 | opcode;
            header[1] = 126;
            header.writeUInt16BE(len, 2);
        } else {
            header = Buffer.alloc(10);
            header[0] = 0x80 | opcode;
            header[1] = 127;
            header.writeBigUInt64BE(BigInt(len), 2);
        }

        try {
            socket.write(Buffer.concat([header, payload]));
        } catch {
            this.clients.delete(socket);
        }
    }

    private sendJsonToClient(socket: Socket, obj: any) {
        const buf = Buffer.from(JSON.stringify(obj), 'utf8');
        this.sendWsFrame(socket, 0x1, buf);
    }

    private broadcastJson(obj: any) {
        if (this.clients.size === 0) return;
        const buf = Buffer.from(JSON.stringify(obj), 'utf8');
        for (const client of this.clients) {
            this.sendWsFrame(client, 0x1, buf);
        }
    }

    private buildWebViewOptions() {
        const cfg = configService.cfg;
        return {
            speedLimitWarning: cfg.speedLimitWarning ?? 'Red Number',
            speedLimitToleranceKmh: cfg.speedLimitToleranceKmh ?? 5,
            speedLimitToleranceMph: cfg.speedLimitToleranceMph ?? 4,
            speedLimitSignStyle: cfg.speedLimitSignStyle ?? 'Auto (EU/US)',
            pressureUnit: cfg.pressureUnit ?? 'Bar',
        };
    }

    private broadcastConfig() {
        this.broadcastJson({
            type: 'config',
            basics: configService.userCfg.Basics,
            designs: configService.designCfg,
            options: this.buildWebViewOptions(),
            fps: configService.cfg.webviewFps ?? 30,
            url: getWebViewBaseUrl(this.currentPort),
        });
    }

    private buildTelemetryPayload(data: any | null) {
        if (!data || !data.sdkActive) {
            return {
                type: 'telemetry',
                connected: false,
                paused: false,
                source: getActiveTelemetrySource(),
            };
        }

        return {
            type: 'telemetry',
            connected: true,
            paused: Boolean(data.paused),
            source: data.telemetrySource || getActiveTelemetrySource(),
            game: data.game ?? 0,
            speedMps: data.speed ?? 0,
            cruiseMps: data.cruiseControlSpeed ?? 0,
            cruiseOn: Boolean(data.cruiseControl),
            rpm: data.engineRpm ?? 0,
            rpmMax: data.engineRpmMax || 2500,
            gear: data.gearDashboard ?? 0,
            shifterType: data.shifterType || 'automatic',
            fuel: data.fuel ?? 0,
            fuelCap: data.fuelCapacity || 700,
            fuelWarn: Boolean(data.fuelWarning),
            adblue: data.adblue ?? 0,
            adblueCap: data.adblueCapacity || 80,
            adblueWarn: Boolean(data.adblueWarning),
            air: data.airPressure ?? 0,
            airWarn: Boolean(data.airPressureWarning),
            oilTemp: data.oilTemperature ?? 0,
            oilPress: data.oilPressure ?? 0,
            oilWarn: Boolean(data.oilPressureWarning),
            waterTemp: data.waterTemperature ?? 0,
            waterWarn: Boolean(data.waterTemperatureWarning),
            battery: data.batteryVoltage ?? 0,
            battWarn: Boolean(data.batteryVoltageWarning),
            throttle: data.userThrottle ?? 0,
            brake: data.userBrake ?? 0,
            clutch: data.userClutch ?? 0,
            steer: data.userSteer ?? 0,
            parkBrake: Boolean(data.parkBrake),
            motorBrake: Boolean(data.motorBrake),
            blinkerL: Boolean(data.blinkerLeftOn),
            blinkerR: Boolean(data.blinkerRightOn),
            hazard: Boolean(data.lightsHazard),
            beamLow: Boolean(data.lightsBeamLow),
            beamHigh: Boolean(data.lightsBeamHigh),
            speedLimitMps: data.speedLimit ?? 0,
            bus: data.bus ?? null,
        };
    }

    public broadcastTelemetry(data: any | null) {
        this.latestRawData = data;
        if (!this.server || this.clients.size === 0) return;

        const now = Date.now();
        const fps = Math.max(5, Math.min(60, configService.cfg.webviewFps || 30));
        const minGapMs = Math.floor(1000 / fps);

        if (data !== null && now - this.lastBroadcastTs < minGapMs) {
            return;
        }
        this.lastBroadcastTs = now;

        this.broadcastJson(this.buildTelemetryPayload(data));
    }
}

export const webViewService = new WebViewService();
