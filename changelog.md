# V5.2.3 - Mandatory Break Telemetry Support

This patch extends the bundled `truckdash-telemetry` game plugin (Windows & Linux) to read the separate SCS SDK **Mandatory Break** countdown alongside the existing rest/fatigue timer.

## 🚀 What's New
- **Mandatory Break Telemetry States**: Added 3 new driver states so you can track the Mandatory Break countdown separately from regular fatigue/rest stops:
  - `Nybo.ETS2.Driver.MandatoryBreakTime` (formatted as `HH:MM`, or `-` if unavailable)
  - `Nybo.ETS2.Driver.MandatoryBreakMinutes` (remaining minutes as a number for rules and alerts)
  - `Nybo.ETS2.Driver.MandatoryBreakState` (localized status in `EN` / `DE`)
- **Updated Game Telemetry Plugin (Windows & Linux)**: Updated the bundled `truckdash-telemetry` plugin to subscribe safely to the `mandatory.break` channel when supported by the game version (older game versions without this channel continue to work cleanly and report `-`).

> **Important:** After updating, run **Install / Repair Game Telemetry Plugin** once inside Touch Portal while ETS2 / ATS is closed to replace your game plugin with the updated version.

---

# V5.2.2 - Fast Switch Pressure Unit & Formatted Bar/PSI Readouts

This patch adds one-tap switching between Bar and PSI directly from your Touch Portal buttons and displays air and oil pressure states with their active unit.

## 🚀 What's New
- **Fast Switch Pressure Unit Action**: Added a new **Fast Switch Pressure Unit** button action under *Unit & Plugin Controls* to toggle between **Bar** and **PSI** on the fly — updating WebView gauges, PNG gauges, and text states immediately.
- **Active Pressure Unit State**: Added `Nybo.ETS2.Setting.pressureUnit` (`Bar` / `PSI`) so your Touch Portal switch button can display the currently selected pressure unit.

## 🛠️ Bug Fixes & Improvements
- **Formatted Pressure Readouts (`Bar` / `PSI`)**: `Nybo.ETS2.Truck.AirPressure` and `Nybo.ETS2.Truck.OilPressure` now automatically format values with the active pressure unit (for example `9.3 Bar` or `135 PSI`), matching how temperature states are displayed.

---

# V5.2.1 - WebView Tile Transparency Fix

This patch fixes transparent backgrounds for Touch Portal WebView tiles and cockpit widgets so your custom page background shows cleanly behind every gauge.

## 🛠️ Bug Fixes & Improvements
- **Full WebView Background & Tile Transparency (`&bg=transparent`)**: Fixed an issue where dark background layers and cockpit tiles remained visible behind WebView gauges even when `&bg=transparent` was enabled. Your gauge dials keep their own configured colors while the surrounding tile background is now completely transparent.
- **Tile-Only Transparency Option (`&card=transparent`)**: Added `&card=transparent` for cockpit views if you want transparent gauge tiles while keeping the dark page background.

---

# V5.2.0 - Truck Dash Telemetry, Coaches, 60-FPS WebView Gauges & Touch Portal v4.5+ Upgrade

This major update brings next-generation telemetry support for ETS2 Coaches and ATS Road Trip, silky-smooth 60-FPS WebView instruments for Touch Portal v4.3–v4.5+, interactive dials/sliders, and massive under-the-hood performance and stability improvements — while keeping 100% of your existing Touch Portal pages and button bindings working out of the box.

## 🚀 What's New
- **ETS2 Coaches & ATS Road Trip Support**: Powered by the new `truckdash-telemetry` game plugin (`bin/scs-sdk-plugin`), the plugin now reads **Coaches (Bus Jobs)** routes across multi-stop legs (current & next stop names, stop types, timetable times, boarding/alighting counts, and live total passengers on board) as well as **ATS Road Trip (Car Jobs)** automatically (`JobType`: `Truck` / `Bus` / `Car`). Existing `scs-telemetry` installations (such as Trucky) remain untouched and work seamlessly side by side.
- **Real-Time 60-FPS WebView Gauges & Cockpit (`Touch Portal v4.3–v4.5+`)**:
  - Embedded local gauge dashboard accessible from any Touch Portal WebView tile using the URL shown in `Nybo.ETS2.Setting.WebViewURL` (`?view=cluster` for the full cockpit, or `?view=speed&bg=transparent`, `?view=rpm`, `?view=fuel`, `?view=air`, `?view=water`, `?view=oil`, `?view=oilPressure`, `?view=battery`, `?view=adblue`, `?view=pedals`, `?view=bus`).
  - Matches the classic PNG instrument look with full outer scale numbers (including the realistic `km/h` speedometer scale and a clean speedometer dial without a red zone), while keeping silky-smooth 60 FPS needle movement and optional speedometer over-limit warnings.
  - Supports all `designs.json` themes (colors, circular/square shape, grid/carbon patterns, classic/sport needle, `maxValue`, `warningColor`, font scaling), units (`Bar`/`PSI`), and language, plus live URL customization parameters (`&bg=transparent`, `&shape=`, `&pattern=`, `&needle=`, `&scale=`, `&numbers=`, `&label=`, `&unit=`, `&gear=`, `&redzone=`, `&speedlimit=`, `&tol=`, `&cycle=`, `&max=`, `&lang=`) and a built-in **`? Params`** quick-reference button in the cockpit view.
  - Classic PNG gauges (`Nybo.ETS2.Gauges.*`) remain 100% supported and can be toggled off via settings or the new toggle button if you use only WebView gauges.
- **Touch Portal v4.5+ Sliders, Dials & Modernized Settings**:
  - Added 3 hardware dial / slider controls for live adjustment right on your tablet: **Telemetry Refresh Speed**, **WebView Gauge Frame Rate (5–60 FPS)**, and **Gauge Digital Readout Font Scale (50%–200%)**.
  - Added configurable settings for **SpeedLimit Warning**, **km/h & mph Tolerances**, **SpeedLimit Sign Style (`Auto (EU/US)`, `EU`, `US`)**, and **Pressure Unit (`Bar` / `PSI`)**.
  - Upgraded boolean plugin settings to native switches, added helpful tooltips across settings, and organized actions into neat subcategories.
  - Added a one-click **Install / Repair Game Telemetry Plugin** action button directly inside Touch Portal.
- **New Telemetry States & Events**:
  - **12 new Coach & Bus States** (`Nybo.ETS2.Bus.*`): Active status, stage counter, current/next stop names & type, planned arrival/departure times, boarding/alighting passengers, live passengers on board (`BoardedActual`), and final destination.
  - **Over-Limit Alert State & Event**: `Nybo.ETS2.Navigation.IsSpeeding` (`true` / `false`) and global trigger `event_IsSpeeding`.
  - **Extra Truck, Driver, Job & Event States**: Fuel range & percentage, AdBlue capacity & percentage, oil pressure, differential lock, raw gear, max RPM, wheel count, highest component wear (`TotalWear`), steering input percentage (`InputSteer`), job type (`Truck` / `Bus` / `Car`), delivered revenue/XP/distance, cancelled penalty, ferry/train origin & destination names, active language, active telemetry source, and WebView URL/status.

## 🛠️ Bug Fixes & Improvements
- **EU / US Speed Limit Signs & Responsive PNG Gauges**: Automatically renders round EU signs in ETS2 and rectangular US `SPEED LIMIT` signs in ATS; classic PNG Speed and RPM needles react much faster to smooth driving changes while still pausing unnecessary redraws when parked.
- **Smart Auto-Scaling Gauges**: Clean `500`/`1000` RPM scale increments across trucks, buses, and high-revving Road Trip cars, plus automatic 12V / 24V Battery dial scaling and selectable `Bar` / `PSI` pressure units.
- **Updater Only Triggers on Published Releases**: Switched the built-in update checker to follow published GitHub releases (with optional Pre-Release support) so users are never notified about unfinished development builds.
- **Reliable Tablet WebView Connectivity**: Improved connection stability for Android and iOS tablets (plus accurate WebView active/error status feedback in Touch Portal states).
- **Smart Multi-Drive Steam Detection**: The setup wizard and installer button now scan all Steam library folders across every drive (C:, D:, G:, etc.) for both Euro Truck Simulator 2 and American Truck Simulator, including an automatic Administrator prompt if your game folder is write-protected.
- **Much Lower CPU & Idle Power Usage**: Automatically sleeps at low CPU usage while the game is not running, caches static speed limit graphics, and skips redrawing unchanged gauges.
- **Full Currency Conversion**: Job income, fines, tollgates, ferries, trains, delivered revenue, and cancelled penalties are now converted accurately from game currency (EUR in ETS2 / USD in ATS) into your chosen display currency (`EUR`, `USD`, `GBP`, etc.).
- **English / German (`EN` / `DE`) Localization**: Added a setting and fast-switch button to localize weekdays, sleep warnings, status labels, and pedal gauges.
- **Accuracy & Event Fixes**:
  - Fixed the **Trailer Attached** and **Cargo Loaded** Touch Portal trigger events so automations fire reliably again.
  - Fixed the Monday-based weekday calculation (`timeAbs`) and added 12-hour AM/PM ETA formatting when US time format is selected.
  - Fixed missing Truck license plate, reverse gears, brake temperature (`°F`), trailer lift axle, hazard lights, and H-Shifter splitter/range readings.

---

# V5.1.9 - Stability Update & Mac/Linux Fixes

This update brings important under-the-hood improvements and resolves critical issues for macOS and Linux users.

## 🛠️ Bug Fixes & Improvements
- **Linux & Mac Support Restored**: Fixed a critical issue that caused the plugin to crash immediately on Linux and Mac systems. The plugin now runs smoothly again across all operating systems.
- **Mac Installation Fix**: Resolved an issue where the Mac version was missing from recent download files. The `.tpp` file for Mac is now properly included and available again.
- **Enhanced Error Diagnostics (Logging)**: We have significantly expanded the plugin's diagnostic system. If you experience issues during setup or while using Touch Portal in the future, the plugin now writes much more detailed logs. This will help us assist you faster and more accurately.
- **Optimized File Structure**: Internal cleanup ensures that the plugin is now packaged even cleaner and more efficiently.
