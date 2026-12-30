import * as fs from 'fs';
import { logger } from '../services/LoggerService';
import {
    allocateTelemetryData,
    createBufferReader,
    SCS_SHM_BUFFER_SIZE,
    updateTelemetryData,
} from './scsTelemetryDecoder';

export type TelemetrySource = 'TruckDashTelemetry' | 'SCSTelemetry' | 'Disconnected';

export interface BusStop {
    type: string;
    id: string;
    name: string;
    arrivalPlanned: number;
    arrivalActual: number;
    departurePlanned: number;
    departureActual: number;
    enteringPlanned: number;
    enteringActual: number;
    leavingPlanned: number;
    leavingActual: number;
}

export interface BusStage {
    source: BusStop;
    destination: BusStop;
}

export interface BusTelemetry {
    revision: number;
    stageCount: number;
    stageCurrent: number;
    updates: number;
    stages: BusStage[];
    stops: BusStop[];
}

export interface ExtendedTelemetryData {
    [key: string]: any;
    bus?: BusTelemetry | null;
    telemetrySource?: Exclude<TelemetrySource, 'Disconnected'>;
}

export const TRUCKDASH_SHM_WIN = 'Local\\TruckDashTelemetry';
export const SCS_SHM_WIN = 'Local\\SCSTelemetry';
export const TRUCKDASH_SHM_POSIX = process.platform === 'darwin' ? '/tmp/TruckDashTelemetry' : '/dev/shm/TruckDashTelemetry';
export const SCS_SHM_POSIX = process.platform === 'darwin' ? '/tmp/SCSTelemetry' : '/dev/shm/SCSTelemetry';

const BUS_ZONE_OFFSET = 21600;
const BUS_HEADER_SIZE = 16;
const BUS_R1_STOP_SIZE = 224;
const BUS_R1_STAGE_SIZE = BUS_R1_STOP_SIZE * 2;
const BUS_R1_STAGES_MAX = 16;
const BUS_R2_STOP_SIZE = 168;
const BUS_R2_STOPS_MAX = 65;
const BUS_R2_STAGES_MAX = 255;
const EXT_ZONE_OFFSET = 32544;
const EXT_ZONE_MAGIC = 0x54504558;
const FILE_MAP_READ = 0x0004;

interface WinShmBindings {
    koffi: any;
    OpenFileMappingA: (desiredAccess: number, inheritHandle: number, name: string) => any;
    MapViewOfFile: (handle: any, desiredAccess: number, offsetHigh: number, offsetLow: number, bytesToMap: number) => any;
    UnmapViewOfFile: (baseAddress: any) => number;
    CloseHandle: (handle: any) => number;
    ByteBlockType: any;
}

let activeTelemetrySource: TelemetrySource = 'Disconnected';
let sharedReader: ReturnType<typeof createBufferReader> | null = null;
let winBindings: WinShmBindings | null | undefined;
let lastNativeErrorLogged = false;

export function getActiveTelemetrySource(): TelemetrySource {
    return activeTelemetrySource;
}

export function setActiveTelemetrySource(source: TelemetrySource): void {
    if (activeTelemetrySource !== source) {
        logger.info(`[TelemetryReader] Telemetry source changed: ${activeTelemetrySource} -> ${source}`);
        activeTelemetrySource = source;
    }
}

function getWinBindings(): WinShmBindings | null {
    if (winBindings !== undefined) return winBindings;
    if (process.platform !== 'win32') {
        winBindings = null;
        return null;
    }

    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const koffi = require('koffi');
        const kernel32 = koffi.load('kernel32.dll');
        winBindings = {
            koffi,
            OpenFileMappingA: kernel32.func('void* __stdcall OpenFileMappingA(uint32_t dwDesiredAccess, int bInheritHandle, const char* lpName)'),
            MapViewOfFile: kernel32.func('void* __stdcall MapViewOfFile(void* hFileMappingObject, uint32_t dwDesiredAccess, uint32_t dwFileOffsetHigh, uint32_t dwFileOffsetLow, size_t dwNumberOfBytesToMap)'),
            UnmapViewOfFile: kernel32.func('int __stdcall UnmapViewOfFile(const void* lpBaseAddress)'),
            CloseHandle: kernel32.func('int __stdcall CloseHandle(void* hObject)'),
            ByteBlockType: koffi.array('uint8_t', SCS_SHM_BUFFER_SIZE, 'Typed'),
        };
        return winBindings;
    } catch (err: any) {
        if (!lastNativeErrorLogged) {
            logger.error(`[TelemetryReader] Failed to initialize Koffi Win32 bindings: ${err?.message || err}`);
            lastNativeErrorLogged = true;
        }
        winBindings = null;
        return null;
    }
}

/**
 * Reads SCS/TruckDash shared memory on Windows via kernel32.dll (Koffi FFI, zero C++ compiler needed).
 */
export function readWindowsSharedMemory(shmName: string): Buffer | null {
    const win = getWinBindings();
    if (!win) return null;

    let hMap: any = null;
    let pView: any = null;
    try {
        hMap = win.OpenFileMappingA(FILE_MAP_READ, 0, shmName);
        if (!hMap) {
            return null;
        }

        pView = win.MapViewOfFile(hMap, FILE_MAP_READ, 0, 0, SCS_SHM_BUFFER_SIZE);
        if (!pView) {
            return null;
        }

        const bytes: Uint8Array = win.koffi.decode(pView, win.ByteBlockType);
        return Buffer.from(bytes);
    } catch (err: any) {
        if (!lastNativeErrorLogged) {
            logger.warn(`[TelemetryReader] Windows shared memory error for ${shmName}: ${err?.message || err}`);
            lastNativeErrorLogged = true;
        }
        return null;
    } finally {
        if (pView) {
            try {
                win.UnmapViewOfFile(pView);
            } catch {
                // ignore
            }
        }
        if (hMap) {
            try {
                win.CloseHandle(hMap);
            } catch {
                // ignore
            }
        }
    }
}

function readFixedString(buffer: Buffer, offset: number, maxLength: number): string {
    if (offset < 0 || offset + maxLength > buffer.length) return '';
    const slice = buffer.subarray(offset, offset + maxLength);
    const nullIndex = slice.indexOf(0);
    const end = nullIndex === -1 ? maxLength : nullIndex;
    return slice.subarray(0, end).toString('utf8').trim();
}

function readBusStopRev1(buffer: Buffer, offset: number): BusStop {
    return {
        type: readFixedString(buffer, offset, 64),
        id: readFixedString(buffer, offset + 64, 64),
        name: readFixedString(buffer, offset + 128, 64),
        arrivalPlanned: buffer.readUInt32LE(offset + 192),
        arrivalActual: buffer.readUInt32LE(offset + 196),
        departurePlanned: buffer.readUInt32LE(offset + 200),
        departureActual: buffer.readUInt32LE(offset + 204),
        enteringPlanned: buffer.readUInt32LE(offset + 208),
        enteringActual: buffer.readUInt32LE(offset + 212),
        leavingPlanned: buffer.readUInt32LE(offset + 216),
        leavingActual: buffer.readUInt32LE(offset + 220),
    };
}

function readBusStopRev2(buffer: Buffer, offset: number): BusStop {
    return {
        type: readFixedString(buffer, offset, 24),
        id: readFixedString(buffer, offset + 24, 48),
        name: readFixedString(buffer, offset + 72, 64),
        arrivalPlanned: buffer.readUInt32LE(offset + 136),
        arrivalActual: buffer.readUInt32LE(offset + 140),
        departurePlanned: buffer.readUInt32LE(offset + 144),
        departureActual: buffer.readUInt32LE(offset + 148),
        enteringPlanned: buffer.readUInt32LE(offset + 152),
        enteringActual: buffer.readUInt32LE(offset + 156),
        leavingPlanned: buffer.readUInt32LE(offset + 160),
        leavingActual: buffer.readUInt32LE(offset + 164),
    };
}

function mergeBusStops(arrivalSide?: BusStop, departureSide?: BusStop): BusStop {
    return {
        type: departureSide?.type || arrivalSide?.type || '',
        id: departureSide?.id || arrivalSide?.id || '',
        name: departureSide?.name || arrivalSide?.name || '',
        arrivalPlanned: arrivalSide?.arrivalPlanned || departureSide?.arrivalPlanned || 0,
        arrivalActual: arrivalSide?.arrivalActual || departureSide?.arrivalActual || 0,
        departurePlanned: departureSide?.departurePlanned || arrivalSide?.departurePlanned || 0,
        departureActual: departureSide?.departureActual || arrivalSide?.departureActual || 0,
        enteringPlanned: departureSide?.enteringPlanned || arrivalSide?.enteringPlanned || 0,
        enteringActual: departureSide?.enteringActual || arrivalSide?.enteringActual || 0,
        leavingPlanned: arrivalSide?.leavingPlanned || departureSide?.leavingPlanned || 0,
        leavingActual: arrivalSide?.leavingActual || departureSide?.leavingActual || 0,
    };
}

/**
 * Parses Truck Dash Zone 15 (Coaches / bus telemetry, Rev 1 & Rev 2) starting at byte offset 21600.
 */
export function parseBusZone(buffer: Buffer): BusTelemetry | null {
    if (!Buffer.isBuffer(buffer) || buffer.length < BUS_ZONE_OFFSET + BUS_HEADER_SIZE) {
        return null;
    }

    const revision = buffer.readUInt32LE(BUS_ZONE_OFFSET);
    const rawStageCount = buffer.readUInt32LE(BUS_ZONE_OFFSET + 4);
    const stageCurrent = buffer.readUInt32LE(BUS_ZONE_OFFSET + 8);
    const updates = buffer.readUInt32LE(BUS_ZONE_OFFSET + 12);

    if ((revision !== 1 && revision !== 2) || rawStageCount === 0) {
        return null;
    }

    const stagesBase = BUS_ZONE_OFFSET + BUS_HEADER_SIZE;

    if (revision === 1) {
        const stageCount = Math.min(rawStageCount, BUS_R1_STAGES_MAX);
        const stages: BusStage[] = [];

        for (let i = 0; i < stageCount; i++) {
            const stageOffset = stagesBase + i * BUS_R1_STAGE_SIZE;
            if (stageOffset + BUS_R1_STAGE_SIZE > buffer.length) {
                break;
            }
            stages.push({
                source: readBusStopRev1(buffer, stageOffset),
                destination: readBusStopRev1(buffer, stageOffset + BUS_R1_STOP_SIZE),
            });
        }

        const stops: BusStop[] = [];
        if (stages.length > 0) {
            stops.push(mergeBusStops(undefined, stages[0].source));
            for (let i = 0; i < stages.length; i++) {
                stops.push(mergeBusStops(stages[i].destination, stages[i + 1]?.source));
            }
        }

        return {
            revision,
            stageCount,
            stageCurrent,
            updates,
            stages,
            stops,
        };
    }

    const stageCount = Math.min(rawStageCount, BUS_R2_STAGES_MAX);
    const stopReadCount = Math.min(stageCount + 1, BUS_R2_STOPS_MAX);
    const stops: BusStop[] = [];

    for (let i = 0; i < stopReadCount; i++) {
        const stopOffset = stagesBase + i * BUS_R2_STOP_SIZE;
        if (stopOffset + BUS_R2_STOP_SIZE > buffer.length) {
            break;
        }
        stops.push(readBusStopRev2(buffer, stopOffset));
    }

    const stages: BusStage[] = [];
    const usableStages = Math.min(stageCount, Math.max(0, stops.length - 1));
    for (let i = 0; i < usableStages; i++) {
        stages.push({
            source: stops[i],
            destination: stops[i + 1],
        });
    }

    return {
        revision,
        stageCount,
        stageCurrent,
        updates,
        stages,
        stops,
    };
}

/**
 * Parses TP_ETS2_Plugin Zone 16 extension block (offset 32544) for optional channels
 * such as SCS SDK `"mandatory.break"`.
 */
export function parseExtZone(buffer: Buffer): { mandatoryBreakAvailable: boolean; mandatoryBreak: number | null } {
    if (!Buffer.isBuffer(buffer) || buffer.length < EXT_ZONE_OFFSET + 16) {
        return { mandatoryBreakAvailable: false, mandatoryBreak: null };
    }
    const magic = buffer.readUInt32LE(EXT_ZONE_OFFSET);
    const version = buffer.readUInt32LE(EXT_ZONE_OFFSET + 4);
    const available = buffer.readUInt32LE(EXT_ZONE_OFFSET + 8);
    const mandatoryBreak = buffer.readInt32LE(EXT_ZONE_OFFSET + 12);
    if (magic === EXT_ZONE_MAGIC && version >= 1 && available === 1) {
        return { mandatoryBreakAvailable: true, mandatoryBreak };
    }
    return { mandatoryBreakAvailable: false, mandatoryBreak: null };
}

/**
 * Decodes a 32 KB shared-memory telemetry buffer into the standard SCS telemetry object
 * plus Truck Dash Zone 15 bus data (if present).
 */
export function parseTelemetryBuffer(
    buffer: Buffer,
    source: Exclude<TelemetrySource, 'Disconnected'> = 'TruckDashTelemetry'
): ExtendedTelemetryData | null {
    if (!Buffer.isBuffer(buffer) || buffer.length < 6400) {
        return null;
    }

    if (!sharedReader) {
        sharedReader = createBufferReader();
    }

    const data: ExtendedTelemetryData = allocateTelemetryData();
    sharedReader.setBuffer(buffer);
    updateTelemetryData(data, sharedReader);

    if (!data?.sdkActive) {
        return null;
    }

    if (source === 'TruckDashTelemetry') {
        data.bus = parseBusZone(buffer);
        const ext = parseExtZone(buffer);
        data.mandatoryBreakAvailable = ext.mandatoryBreakAvailable;
        data.mandatoryBreak = ext.mandatoryBreak;
    } else {
        data.bus = null;
        data.mandatoryBreakAvailable = false;
        data.mandatoryBreak = null;
    }
    data.telemetrySource = source;

    return data;
}

function tryReadSharedBuffer(shmNameWin: string, posixFilePath: string): Buffer | null {
    if (process.platform === 'win32') {
        return readWindowsSharedMemory(shmNameWin);
    }

    try {
        if (fs.existsSync(posixFilePath)) {
            const buf = fs.readFileSync(posixFilePath);
            if (buf && buf.length > 0) {
                return buf;
            }
        }
    } catch (err: any) {
        logger.debug(`[TelemetryReader] POSIX file read failed for ${posixFilePath}: ${err?.message || err}`);
    }

    return null;
}

/**
 * Reads live telemetry from TruckDashTelemetry first, falling back seamlessly to legacy SCSTelemetry.
 */
export function readTelemetryData(): ExtendedTelemetryData | null {
    const truckDashBuf = tryReadSharedBuffer(TRUCKDASH_SHM_WIN, TRUCKDASH_SHM_POSIX);
    if (truckDashBuf) {
        const parsed = parseTelemetryBuffer(truckDashBuf, 'TruckDashTelemetry');
        if (parsed) {
            setActiveTelemetrySource('TruckDashTelemetry');
            return parsed;
        }
    }

    const scsBuf = tryReadSharedBuffer(SCS_SHM_WIN, SCS_SHM_POSIX);
    if (scsBuf) {
        const parsed = parseTelemetryBuffer(scsBuf, 'SCSTelemetry');
        if (parsed) {
            setActiveTelemetrySource('SCSTelemetry');
            return parsed;
        }
    }

    setActiveTelemetrySource('Disconnected');
    return null;
}
