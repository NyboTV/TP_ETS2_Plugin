import { configService } from '../services/ConfigService';
import { getActiveTelemetrySource } from '../utils/telemetryReader';
import { normalizeLanguage } from '../utils/i18n';
import { getWebViewBaseUrl } from '../utils/network';
import { webViewService } from '../services/WebViewService';

export const mapSettingsStates = () => {
    const states: { id: string, value: string }[] = [];
    const b = configService.userCfg.Basics;

    states.push({ id: 'Nybo.ETS2.Setting.currencyUnit', value: b.currency });
    states.push({ id: 'Nybo.ETS2.Setting.speedUnit', value: b.unit });

    const fluids = ["Liters", "US Gallons", "UK Gallons"];
    states.push({ id: 'Nybo.ETS2.Setting.fluidUnit', value: fluids[b.fluid] || "Liters" });

    const weights = ["Tons", "US Tons", "UK Tons", "Pounds"];
    states.push({ id: 'Nybo.ETS2.Setting.weightUnit', value: weights[b.weight] || "Tons" });

    states.push({ id: 'Nybo.ETS2.Setting.tempUnit', value: b.temp });
    states.push({ id: 'Nybo.ETS2.Setting.pressureUnit', value: configService.cfg.pressureUnit === 'PSI' ? 'PSI' : 'Bar' });
    states.push({ id: 'Nybo.ETS2.Setting.timeFormat', value: b.timeFormat });

    // Fluid Consumption Unit Label
    let fluidConUnit = `Liters / ${b.unit}`;
    if (b.fluidCon === 1) fluidConUnit = `US Gallons / ${b.unit}`;
    if (b.fluidCon === 2) fluidConUnit = `UK Gallons / ${b.unit}`;
    states.push({ id: 'Nybo.ETS2.Setting.fluidConUnit', value: fluidConUnit });

    // Plugin Settings
    const c = configService.cfg;
    const webviewPort = c.webviewPort ?? 39520;
    const webviewEnabled = c.webviewEnabled ?? true;
    const webviewRunning = webViewService.isRunning();
    const webviewUrlValue = !webviewEnabled
        ? 'Disabled'
        : (webviewRunning ? getWebViewBaseUrl(webviewPort) : `Error: ${webViewService.getLastError() || 'Starting...'}`);

    states.push({ id: 'Nybo.ETS2.Setting.RefreshInterval', value: `${c.refreshInterval}ms` });
    states.push({ id: 'Nybo.ETS2.Setting.TruckersMPServer', value: c.TruckersMPServer.toString() });
    states.push({ id: 'Nybo.ETS2.Setting.OfflineMode', value: c.OfflineMode.toString() });
    states.push({ id: 'Nybo.ETS2.Setting.AutoUpdate', value: c.UpdateCheck.toString() });
    states.push({ id: 'Nybo.ETS2.Setting.Language', value: normalizeLanguage(b.language) });
    states.push({ id: 'Nybo.ETS2.Setting.WebViewEnabled', value: (webviewEnabled && webviewRunning).toString() });
    states.push({ id: 'Nybo.ETS2.Setting.WebViewPort', value: webviewPort.toString() });
    states.push({ id: 'Nybo.ETS2.Setting.WebViewURL', value: webviewUrlValue });
    states.push({ id: 'Nybo.ETS2.Setting.PNGGauges', value: (configService.userCfg.Modules.gaugeStates ?? true).toString() });
    states.push({ id: 'Nybo.ETS2.Setting.TelemetrySource', value: getActiveTelemetrySource() });

    return states;
};
