/*
 * Adapted from trucksim-telemetry (MIT License, Copyright (c) 2017-present Kniffen)
 * Pure-JS/TS decoder for SCS Software Telemetry SDK shared memory (Zones 1-14).
 */

export const WHEEL_COUNT = 16;
export const TRAILER_COUNT = 10;
export const GEAR_COUNT = 32;
export const FORWARD_GEAR_COUNT = 24;
export const REVERSE_GEAR_COUNT = 8;
export const SHIFTER_TOGGLE_COUNT = 2;
export const SUBSTANCE_COUNT = 25;
export const STRING_SIZE = 64;
export const SHIFTER_TYPE_STRING_SIZE = 16;
export const JOB_MARKET_STRING_SIZE = 32;
export const FINE_OFFENCE_STRING_SIZE = 32;
export const SCS_SHM_BUFFER_SIZE = 32 * 1024;

export interface BufferReader {
    cursor: number;
    buffer: Buffer | null;
    setBuffer: (buffer: Buffer) => void;
    reset: () => void;
    padding: (num: number) => void;
    setCursor: (newCursorPos: number) => void;
    readBool: () => boolean;
    readUInt: () => number;
    readInt: () => number;
    readFloat: () => number;
    readDouble: () => number;
    readULongLong: () => bigint;
    readLongLong: () => bigint;
    readString: (size: number) => string;
}

export function createBufferReader(): BufferReader {
    const reader: BufferReader = {
        cursor: 0,
        buffer: null,
        setBuffer: (buffer: Buffer) => {
            reader.buffer = buffer;
            reader.cursor = 0;
        },
        reset: () => {
            reader.buffer = null;
            reader.cursor = 0;
        },
        padding: (num: number) => {
            reader.cursor += num;
        },
        setCursor: (newCursorPos: number) => {
            reader.cursor = newCursorPos;
        },
        readBool: () => {
            const val = Boolean(reader.buffer?.readUInt8(reader.cursor));
            reader.cursor += 1;
            return val;
        },
        readUInt: () => {
            const val = reader.buffer?.readUInt32LE(reader.cursor) ?? 0;
            reader.cursor += 4;
            return val;
        },
        readInt: () => {
            const val = reader.buffer?.readInt32LE(reader.cursor) ?? 0;
            reader.cursor += 4;
            return val;
        },
        readFloat: () => {
            const val = reader.buffer?.readFloatLE(reader.cursor) ?? 0;
            reader.cursor += 4;
            return val;
        },
        readDouble: () => {
            const val = reader.buffer?.readDoubleLE(reader.cursor) ?? 0;
            reader.cursor += 8;
            return val;
        },
        readULongLong: () => {
            const val = reader.buffer?.readBigUInt64LE(reader.cursor) ?? 0n;
            reader.cursor += 8;
            return val;
        },
        readLongLong: () => {
            const val = reader.buffer?.readBigInt64LE(reader.cursor) ?? 0n;
            reader.cursor += 8;
            return val;
        },
        readString: (size: number) => {
            const val = reader.buffer?.toString('utf8', reader.cursor, reader.cursor + size) ?? '';
            reader.cursor += size;
            const nul = val.indexOf('\0');
            return nul === -1 ? val : val.slice(0, nul);
        },
    };
    return reader;
}

const allocateTrailerTelemetryData = () => ({
    wheelSteerable: new Array(WHEEL_COUNT).fill(false),
    wheelSimulated: new Array(WHEEL_COUNT).fill(false),
    wheelPowered: new Array(WHEEL_COUNT).fill(false),
    wheelLiftable: new Array(WHEEL_COUNT).fill(false),
    wheelOnGround: new Array(WHEEL_COUNT).fill(false),
    attached: false,

    wheelSubstance: new Array(WHEEL_COUNT).fill(0),
    wheelCount: 0,

    cargoDamage: 0,
    wearChassis: 0,
    wearWheels: 0,
    wearBody: 0,
    wheelSuspDeflection: new Array(WHEEL_COUNT).fill(0),
    wheelVelocity: new Array(WHEEL_COUNT).fill(0),
    wheelSteering: new Array(WHEEL_COUNT).fill(0),
    wheelRotation: new Array(WHEEL_COUNT).fill(0),
    wheelLift: new Array(WHEEL_COUNT).fill(0),
    wheelLiftOffset: new Array(WHEEL_COUNT).fill(0),
    wheelRadius: new Array(WHEEL_COUNT).fill(0),

    linearVelocityX: 0,
    linearVelocityY: 0,
    linearVelocityZ: 0,
    angularVelocityX: 0,
    angularVelocityY: 0,
    angularVelocityZ: 0,
    linearAccelerationX: 0,
    linearAccelerationY: 0,
    linearAccelerationZ: 0,
    angularAccelerationX: 0,
    angularAccelerationY: 0,
    angularAccelerationZ: 0,
    hookPositionX: 0,
    hookPositionY: 0,
    hookPositionZ: 0,
    wheelPositionX: new Array(WHEEL_COUNT).fill(0),
    wheelPositionY: new Array(WHEEL_COUNT).fill(0),
    wheelPositionZ: new Array(WHEEL_COUNT).fill(0),

    worldX: 0,
    worldY: 0,
    worldZ: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,

    id: '',
    cargoAcessoryId: '',
    bodyType: '',
    brandId: '',
    brand: '',
    name: '',
    chainType: '',
    licensePlate: '',
    licensePlateCountry: '',
    licensePlateCountryId: '',
});

export function allocateTelemetryData(): Record<string, any> {
    return {
        // ------ 1st zone ------
        sdkActive: false,
        paused: false,
        time: 0n,
        simulatedTime: 0n,
        renderTime: 0n,
        multiplayerTimeOffset: 0n,
        // ------ 2nd zone ------
        telemetryPluginRevision: 0,
        versionMajor: 0,
        versionMinor: 0,
        game: 0,
        telemetryVersionGameMajor: 0,
        telemetryVersionGameMinor: 0,
        timeAbs: 0,
        gears: 0,
        gearsReverse: 0,
        retarderStepCount: 0,
        truckWheelCount: 0,
        selectorCount: 0,
        timeAbsDelivery: 0,
        maxTrailerCount: 0,
        unitCount: 0,
        plannedDistanceKm: 0,
        shifterSlot: 0,
        retarderBrake: 0,
        lightsAuxFront: 0,
        lightsAuxRoof: 0,
        truckWheelSubstance: new Array(WHEEL_COUNT).fill(0),
        hshifterPosition: new Array(GEAR_COUNT).fill(0),
        hshifterBitmask: new Array(GEAR_COUNT).fill(0),
        jobDeliveredDeliveryTime: 0,
        jobStartingTime: 0,
        jobFinishedTime: 0,
        // ------ 3rd zone ------
        restStop: 0,
        gear: 0,
        gearDashboard: 0,
        hshifterResulting: new Array(GEAR_COUNT).fill(0),
        jobDeliveredEarnedXp: 0,
        // ------ 4th zone ------
        scale: 0,
        fuelCapacity: 0,
        fuelWarningFactor: 0,
        adblueCapacity: 0,
        adblueWarningFactor: 0,
        airPressureWarningFactor: 0,
        airPressureEmergencyFactor: 0,
        oilPressureWarningFactor: 0,
        waterTemperatureWarningFactor: 0,
        batteryVoltageWarningFactor: 0,
        engineRpmMax: 0,
        gearDifferential: 0,
        cargoMass: 0,
        truckWheelRadius: new Array(WHEEL_COUNT).fill(0),
        gearRatiosForward: new Array(FORWARD_GEAR_COUNT).fill(0),
        gearRatiosReverse: new Array(REVERSE_GEAR_COUNT).fill(0),
        unitMass: 0,
        speed: 0,
        engineRpm: 0,
        userSteer: 0,
        userThrottle: 0,
        userBrake: 0,
        userClutch: 0,
        gameSteer: 0,
        gameThrottle: 0,
        gameBrake: 0,
        gameClutch: 0,
        cruiseControlSpeed: 0,
        airPressure: 0,
        brakeTemperature: 0,
        fuel: 0,
        fuelAvgConsumption: 0,
        fuelRange: 0,
        adblue: 0,
        oilPressure: 0,
        oilTemperature: 0,
        waterTemperature: 0,
        batteryVoltage: 0,
        lightsDashboard: 0,
        wearEngine: 0,
        wearTransmission: 0,
        wearCabin: 0,
        wearChassis: 0,
        wearWheels: 0,
        truckOdometer: 0,
        routeDistance: 0,
        routeTime: 0,
        speedLimit: 0,
        truckWheelSuspDeflection: new Array(WHEEL_COUNT).fill(0),
        truckWheelVelocity: new Array(WHEEL_COUNT).fill(0),
        truckWheelSteering: new Array(WHEEL_COUNT).fill(0),
        truckWheelRotation: new Array(WHEEL_COUNT).fill(0),
        truckWheelLift: new Array(WHEEL_COUNT).fill(0),
        truckWheelLiftOffset: new Array(WHEEL_COUNT).fill(0),
        jobDeliveredCargoDamage: 0,
        jobDeliveredDistanceKm: 0,
        refuelAmount: 0,
        cargoDamage: 0,
        // ------ 5th zone ------
        truckWheelSteerable: new Array(WHEEL_COUNT).fill(false),
        truckWheelSimulated: new Array(WHEEL_COUNT).fill(false),
        truckWheelPowered: new Array(WHEEL_COUNT).fill(false),
        truckWheelLiftable: new Array(WHEEL_COUNT).fill(false),
        isCargoLoaded: false,
        specialJob: false,
        parkBrake: false,
        motorBrake: false,
        airPressureWarning: false,
        airPressureEmergency: false,
        fuelWarning: false,
        adblueWarning: false,
        oilPressureWarning: false,
        waterTemperatureWarning: false,
        batteryVoltageWarning: false,
        electricEnabled: false,
        engineEnabled: false,
        wipers: false,
        blinkerLeftActive: false,
        blinkerRightActive: false,
        blinkerLeftOn: false,
        blinkerRightOn: false,
        lightsParking: false,
        lightsBeamLow: false,
        lightsBeamHigh: false,
        lightsBeacon: false,
        lightsBrake: false,
        lightsReverse: false,
        lightsHazard: false,
        cruiseControl: false,
        truckWheelOnGround: new Array(WHEEL_COUNT).fill(false),
        shifterToggle: new Array(SHIFTER_TOGGLE_COUNT).fill(false),
        differentialLock: false,
        liftAxle: false,
        liftAxleIndicator: false,
        trailerLiftAxle: false,
        trailerLiftAxleIndicator: false,
        jobDeliveredAutoparkUsed: false,
        jobDeliveredAutoloadUsed: false,
        // ------ 6th zone ------
        cabinPositionX: 0,
        cabinPositionY: 0,
        cabinPositionZ: 0,
        headPositionX: 0,
        headPositionY: 0,
        headPositionZ: 0,
        truckHookPositionX: 0,
        truckHookPositionY: 0,
        truckHookPositionZ: 0,
        truckWheelPositionX: new Array(WHEEL_COUNT).fill(0),
        truckWheelPositionY: new Array(WHEEL_COUNT).fill(0),
        truckWheelPositionZ: new Array(WHEEL_COUNT).fill(0),
        lvAccelerationX: 0,
        lvAccelerationY: 0,
        lvAccelerationZ: 0,
        avAccelerationX: 0,
        avAccelerationY: 0,
        avAccelerationZ: 0,
        accelerationX: 0,
        accelerationY: 0,
        accelerationZ: 0,
        aaAccelerationX: 0,
        aaAccelerationY: 0,
        aaAccelerationZ: 0,
        cabinAVX: 0,
        cabinAVY: 0,
        cabinAVZ: 0,
        cabinAAX: 0,
        cabinAAY: 0,
        cabinAAZ: 0,
        // ------ 7th zone ------
        cabinOffsetX: 0,
        cabinOffsetY: 0,
        cabinOffsetZ: 0,
        cabinOffsetrotationX: 0,
        cabinOffsetrotationY: 0,
        cabinOffsetrotationZ: 0,
        headOffsetX: 0,
        headOffsetY: 0,
        headOffsetZ: 0,
        headOffsetrotationX: 0,
        headOffsetrotationY: 0,
        headOffsetrotationZ: 0,
        // ------ 8th zone ------
        coordinateX: 0,
        coordinateY: 0,
        coordinateZ: 0,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        // ------ 9th zone ------
        truckBrandId: '',
        truckBrand: '',
        truckId: '',
        truckName: '',
        cargoId: '',
        cargo: '',
        cityDstId: '',
        cityDst: '',
        compDstId: '',
        compDst: '',
        citySrcId: '',
        citySrc: '',
        compSrcId: '',
        compSrc: '',
        shifterType: '',
        truckLicensePlate: '',
        truckLicensePlateCountryId: '',
        truckLicensePlateCountry: '',
        jobMarket: '',
        fineOffence: '',
        ferrySourceName: '',
        ferryTargetName: '',
        ferrySourceId: '',
        ferryTargetId: '',
        trainSourceName: '',
        trainTargetName: '',
        trainSourceId: '',
        trainTargetId: '',
        // ------ 10th zone ------
        jobIncome: 0n,
        // ------ 11th zone ------
        jobCancelledPenalty: 0n,
        jobDeliveredRevenue: 0n,
        fineAmount: 0n,
        tollgatePayAmount: 0n,
        ferryPayAmount: 0n,
        trainPayAmount: 0n,
        // ------ 12th zone ------
        onJob: false,
        jobFinished: false,
        jobCancelled: false,
        jobDelivered: false,
        fined: false,
        tollgate: false,
        ferry: false,
        train: false,
        refuel: false,
        refuelPayed: false,
        // ------ 13th zone ------
        substances: new Array(SUBSTANCE_COUNT).fill(''),
        // ------ 14th zone ------
        trailers: new Array(TRAILER_COUNT).fill(null).map(() => allocateTrailerTelemetryData()),
    };
}

export function updateTelemetryData(data: Record<string, any>, bufferReader: BufferReader): void {
    const {
        setCursor,
        readBool,
        readUInt,
        readInt,
        readFloat,
        readDouble,
        readULongLong,
        readLongLong,
        readString,
        padding,
    } = bufferReader;

    // ------ 1st zone ------
    setCursor(0);
    data.sdkActive = readBool();
    padding(3);
    data.paused = readBool();
    padding(3);
    data.time = readULongLong();
    data.simulatedTime = readULongLong();
    data.renderTime = readULongLong();
    data.multiplayerTimeOffset = readLongLong();

    // ------ 2nd zone ------
    setCursor(40);
    data.telemetryPluginRevision = readUInt();
    data.versionMajor = readUInt();
    data.versionMinor = readUInt();
    data.game = readUInt();
    data.telemetryVersionGameMajor = readUInt();
    data.telemetryVersionGameMinor = readUInt();
    data.timeAbs = readUInt();
    data.gears = readUInt();
    data.gearsReverse = readUInt();
    data.retarderStepCount = readUInt();
    data.truckWheelCount = readUInt();
    data.selectorCount = readUInt();
    data.timeAbsDelivery = readUInt();
    data.maxTrailerCount = readUInt();
    data.unitCount = readUInt();
    data.plannedDistanceKm = readUInt();
    data.shifterSlot = readUInt();
    data.retarderBrake = readUInt();
    data.lightsAuxFront = readUInt();
    data.lightsAuxRoof = readUInt();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelSubstance[i] = readUInt();
    for (let i = 0; i < GEAR_COUNT; i++) data.hshifterPosition[i] = readUInt();
    for (let i = 0; i < GEAR_COUNT; i++) data.hshifterBitmask[i] = readUInt();
    data.jobDeliveredDeliveryTime = readUInt();
    data.jobStartingTime = readUInt();
    data.jobFinishedTime = readUInt();

    // ------ 3rd zone ------
    setCursor(500);
    data.restStop = readInt();
    data.gear = readInt();
    data.gearDashboard = readInt();
    for (let i = 0; i < GEAR_COUNT; i++) data.hshifterResulting[i] = readInt();
    data.jobDeliveredEarnedXp = readInt();

    // ------ 4th zone ------
    setCursor(700);
    data.scale = readFloat();
    data.fuelCapacity = readFloat();
    data.fuelWarningFactor = readFloat();
    data.adblueCapacity = readFloat();
    data.adblueWarningFactor = readFloat();
    data.airPressureWarningFactor = readFloat();
    data.airPressureEmergencyFactor = readFloat();
    data.oilPressureWarningFactor = readFloat();
    data.waterTemperatureWarningFactor = readFloat();
    data.batteryVoltageWarningFactor = readFloat();
    data.engineRpmMax = readFloat();
    data.gearDifferential = readFloat();
    data.cargoMass = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelRadius[i] = readFloat();
    for (let i = 0; i < FORWARD_GEAR_COUNT; i++) data.gearRatiosForward[i] = readFloat();
    for (let i = 0; i < REVERSE_GEAR_COUNT; i++) data.gearRatiosReverse[i] = readFloat();
    data.unitMass = readFloat();
    data.speed = readFloat();
    data.engineRpm = readFloat();
    data.userSteer = readFloat();
    data.userThrottle = readFloat();
    data.userBrake = readFloat();
    data.userClutch = readFloat();
    data.gameSteer = readFloat();
    data.gameThrottle = readFloat();
    data.gameBrake = readFloat();
    data.gameClutch = readFloat();
    data.cruiseControlSpeed = readFloat();
    data.airPressure = readFloat();
    data.brakeTemperature = readFloat();
    data.fuel = readFloat();
    data.fuelAvgConsumption = readFloat();
    data.fuelRange = readFloat();
    data.adblue = readFloat();
    data.oilPressure = readFloat();
    data.oilTemperature = readFloat();
    data.waterTemperature = readFloat();
    data.batteryVoltage = readFloat();
    data.lightsDashboard = readFloat();
    data.wearEngine = readFloat();
    data.wearTransmission = readFloat();
    data.wearCabin = readFloat();
    data.wearChassis = readFloat();
    data.wearWheels = readFloat();
    data.truckOdometer = readFloat();
    data.routeDistance = readFloat();
    data.routeTime = readFloat();
    data.speedLimit = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelSuspDeflection[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelVelocity[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelSteering[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelRotation[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelLift[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelLiftOffset[i] = readFloat();
    data.jobDeliveredCargoDamage = readFloat();
    data.jobDeliveredDistanceKm = readFloat();
    data.refuelAmount = readFloat();
    data.cargoDamage = readFloat();

    // ------ 5th zone ------
    setCursor(1500);
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelSteerable[i] = readBool();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelSimulated[i] = readBool();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelPowered[i] = readBool();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelLiftable[i] = readBool();
    data.isCargoLoaded = readBool();
    data.specialJob = readBool();
    data.parkBrake = readBool();
    data.motorBrake = readBool();
    data.airPressureWarning = readBool();
    data.airPressureEmergency = readBool();
    data.fuelWarning = readBool();
    data.adblueWarning = readBool();
    data.oilPressureWarning = readBool();
    data.waterTemperatureWarning = readBool();
    data.batteryVoltageWarning = readBool();
    data.electricEnabled = readBool();
    data.engineEnabled = readBool();
    data.wipers = readBool();
    data.blinkerLeftActive = readBool();
    data.blinkerRightActive = readBool();
    data.blinkerLeftOn = readBool();
    data.blinkerRightOn = readBool();
    data.lightsParking = readBool();
    data.lightsBeamLow = readBool();
    data.lightsBeamHigh = readBool();
    data.lightsBeacon = readBool();
    data.lightsBrake = readBool();
    data.lightsReverse = readBool();
    data.lightsHazard = readBool();
    data.cruiseControl = readBool();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelOnGround[i] = readBool();
    for (let i = 0; i < SHIFTER_TOGGLE_COUNT; i++) data.shifterToggle[i] = readBool();
    data.differentialLock = readBool();
    data.liftAxle = readBool();
    data.liftAxleIndicator = readBool();
    data.trailerLiftAxle = readBool();
    data.trailerLiftAxleIndicator = readBool();
    data.jobDeliveredAutoparkUsed = readBool();
    data.jobDeliveredAutoloadUsed = readBool();

    // ------ 6th zone ------
    setCursor(1640);
    data.cabinPositionX = readFloat();
    data.cabinPositionY = readFloat();
    data.cabinPositionZ = readFloat();
    data.headPositionX = readFloat();
    data.headPositionY = readFloat();
    data.headPositionZ = readFloat();
    data.truckHookPositionX = readFloat();
    data.truckHookPositionY = readFloat();
    data.truckHookPositionZ = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelPositionX[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelPositionY[i] = readFloat();
    for (let i = 0; i < WHEEL_COUNT; i++) data.truckWheelPositionZ[i] = readFloat();
    data.lvAccelerationX = readFloat();
    data.lvAccelerationY = readFloat();
    data.lvAccelerationZ = readFloat();
    data.avAccelerationX = readFloat();
    data.avAccelerationY = readFloat();
    data.avAccelerationZ = readFloat();
    data.accelerationX = readFloat();
    data.accelerationY = readFloat();
    data.accelerationZ = readFloat();
    data.aaAccelerationX = readFloat();
    data.aaAccelerationY = readFloat();
    data.aaAccelerationZ = readFloat();
    data.cabinAVX = readFloat();
    data.cabinAVY = readFloat();
    data.cabinAVZ = readFloat();
    data.cabinAAX = readFloat();
    data.cabinAAY = readFloat();
    data.cabinAAZ = readFloat();

    // ------ 7th zone ------
    setCursor(2000);
    data.cabinOffsetX = readFloat();
    data.cabinOffsetY = readFloat();
    data.cabinOffsetZ = readFloat();
    data.cabinOffsetrotationX = readFloat();
    data.cabinOffsetrotationY = readFloat();
    data.cabinOffsetrotationZ = readFloat();
    data.headOffsetX = readFloat();
    data.headOffsetY = readFloat();
    data.headOffsetZ = readFloat();
    data.headOffsetrotationX = readFloat();
    data.headOffsetrotationY = readFloat();
    data.headOffsetrotationZ = readFloat();

    // ------ 8th zone ------
    setCursor(2200);
    data.coordinateX = readDouble();
    data.coordinateY = readDouble();
    data.coordinateZ = readDouble();
    data.rotationX = readDouble();
    data.rotationY = readDouble();
    data.rotationZ = readDouble();

    // ------ 9th zone ------
    setCursor(2300);
    data.truckBrandId = readString(STRING_SIZE);
    data.truckBrand = readString(STRING_SIZE);
    data.truckId = readString(STRING_SIZE);
    data.truckName = readString(STRING_SIZE);
    data.cargoId = readString(STRING_SIZE);
    data.cargo = readString(STRING_SIZE);
    data.cityDstId = readString(STRING_SIZE);
    data.cityDst = readString(STRING_SIZE);
    data.compDstId = readString(STRING_SIZE);
    data.compDst = readString(STRING_SIZE);
    data.citySrcId = readString(STRING_SIZE);
    data.citySrc = readString(STRING_SIZE);
    data.compSrcId = readString(STRING_SIZE);
    data.compSrc = readString(STRING_SIZE);
    data.shifterType = readString(SHIFTER_TYPE_STRING_SIZE);
    data.truckLicensePlate = readString(STRING_SIZE);
    data.truckLicensePlateCountryId = readString(STRING_SIZE);
    data.truckLicensePlateCountry = readString(STRING_SIZE);
    data.jobMarket = readString(JOB_MARKET_STRING_SIZE);
    data.fineOffence = readString(FINE_OFFENCE_STRING_SIZE);
    data.ferrySourceName = readString(STRING_SIZE);
    data.ferryTargetName = readString(STRING_SIZE);
    data.ferrySourceId = readString(STRING_SIZE);
    data.ferryTargetId = readString(STRING_SIZE);
    data.trainSourceName = readString(STRING_SIZE);
    data.trainTargetName = readString(STRING_SIZE);
    data.trainSourceId = readString(STRING_SIZE);
    data.trainTargetId = readString(STRING_SIZE);

    // ------ 10th zone ------
    setCursor(4000);
    data.jobIncome = readULongLong();

    // ------ 11th zone ------
    setCursor(4200);
    data.jobCancelledPenalty = readLongLong();
    data.jobDeliveredRevenue = readLongLong();
    data.fineAmount = readLongLong();
    data.tollgatePayAmount = readLongLong();
    data.ferryPayAmount = readLongLong();
    data.trainPayAmount = readLongLong();

    // ------ 12th zone ------
    setCursor(4300);
    data.onJob = readBool();
    data.jobFinished = readBool();
    data.jobCancelled = readBool();
    data.jobDelivered = readBool();
    data.fined = readBool();
    data.tollgate = readBool();
    data.ferry = readBool();
    data.train = readBool();
    data.refuel = readBool();
    data.refuelPayed = readBool();

    // ------ 13th zone ------
    setCursor(4400);
    for (let i = 0; i < SUBSTANCE_COUNT; i++) data.substances[i] = readString(STRING_SIZE);

    // ------ 14th zone ------
    for (let idx = 0; idx < data.trailers.length; idx++) {
        const trailer = data.trailers[idx];
        const trailerOffset = 6000 + idx * 1560;
        setCursor(trailerOffset);

        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelSteerable[i] = readBool();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelSimulated[i] = readBool();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelPowered[i] = readBool();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelLiftable[i] = readBool();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelOnGround[i] = readBool();
        trailer.attached = readBool();
        padding(3);

        setCursor(trailerOffset + 84);
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelSubstance[i] = readUInt();
        trailer.wheelCount = readUInt();

        setCursor(trailerOffset + 152);
        trailer.cargoDamage = readFloat();
        trailer.wearChassis = readFloat();
        trailer.wearWheels = readFloat();
        trailer.wearBody = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelSuspDeflection[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelVelocity[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelSteering[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelRotation[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelLift[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelLiftOffset[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelRadius[i] = readFloat();

        setCursor(trailerOffset + 616);
        trailer.linearVelocityX = readFloat();
        trailer.linearVelocityY = readFloat();
        trailer.linearVelocityZ = readFloat();
        trailer.angularVelocityX = readFloat();
        trailer.angularVelocityY = readFloat();
        trailer.angularVelocityZ = readFloat();
        trailer.linearAccelerationX = readFloat();
        trailer.linearAccelerationY = readFloat();
        trailer.linearAccelerationZ = readFloat();
        trailer.angularAccelerationX = readFloat();
        trailer.angularAccelerationY = readFloat();
        trailer.angularAccelerationZ = readFloat();
        trailer.hookPositionX = readFloat();
        trailer.hookPositionY = readFloat();
        trailer.hookPositionZ = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelPositionX[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelPositionY[i] = readFloat();
        for (let i = 0; i < WHEEL_COUNT; i++) trailer.wheelPositionZ[i] = readFloat();

        setCursor(trailerOffset + 872);
        trailer.worldX = readDouble();
        trailer.worldY = readDouble();
        trailer.worldZ = readDouble();
        trailer.rotationX = readDouble();
        trailer.rotationY = readDouble();
        trailer.rotationZ = readDouble();

        setCursor(trailerOffset + 920);
        trailer.id = readString(STRING_SIZE);
        trailer.cargoAcessoryId = readString(STRING_SIZE);
        trailer.bodyType = readString(STRING_SIZE);
        trailer.brandId = readString(STRING_SIZE);
        trailer.brand = readString(STRING_SIZE);
        trailer.name = readString(STRING_SIZE);
        trailer.chainType = readString(STRING_SIZE);
        trailer.licensePlate = readString(STRING_SIZE);
        trailer.licensePlateCountry = readString(STRING_SIZE);
        trailer.licensePlateCountryId = readString(STRING_SIZE);
    }
}
