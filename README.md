# Zee Energy Card

Mobile Home Assistant dashboard for a Goodwe solar system, house sensors, cameras, and a few appliances. The layout and animated energy scene are adapted from [narayanvs/homeassistant-dashboard](https://github.com/narayanvs/homeassistant-dashboard) (MyHome). Entity IDs are this household’s Goodwe, Zee refrigerator, water heater, AC plug, room sensors, DVR cameras, and localhost host metrics.

This is a dashboard bundle, not an installer. Copy the files into Home Assistant, register the script, and paste the dashboard.

## Screenshots

| Home | Energy |
|:---:|:---:|
| ![Home dashboard](screenshots/Home_Screenshot.jpeg) | ![Energy dashboard](screenshots/Energy_Screenshot.jpeg) |
| Appliances | System |
| ![Appliances dashboard](screenshots/Appliance_Screenshot.png) | ![System dashboard](screenshots/System_Screenshot.png) |

## Views

Phone navigation (icon bar, hamburger opens the HA sidebar, hide/show button):

| View | What it shows |
|---|---|
| Home | Weather-reactive house scene, live insight ribbon, forecast, live power, parameter update time, outdoor and bedroom temperatures |
| Energy | Flow map with inverter load, power metrics with SOC and period controls, energy statistics, battery and PV panels |
| Savings | Solar ROI, actual vs no-solar totals, payback, usage/cost chart, monthly bill comparison and bill entry |
| Cameras | Four DVR channels with motion indicators |
| Appliances | Usage timeline, fridge, freezer, Midea AC, water heater, AC smart plug, room temperature / humidity |
| System | Inverter status, running hours, host gauges, storage and containers |

The Home insight ribbon shows active alerts only: grid outages, inverter errors, low grid/backup voltage, high inverter/battery temperature, camera motion, open fridge/freezer doors, water heater runtime, and PV string underperformance. Multiple alerts rotate automatically with an `n/total` counter; tap the current alert to open the related entity. The ribbon hides when there are no alerts. Battery charge/discharge ETA is shown in the energy summary with a battery icon and expected finish day/time. The Cameras page marks active cameras with a red motion badge, and the Cameras nav tab shows a red dot while motion is active. Open a camera and use Motion history to view recent events in Home Assistant.

Dashboard URL path: `dashboard-zee`.

## Install

1. Install [kiosk-mode](https://github.com/NemesisRE/kiosk-mode) from HACS, required to hide the Home Assistant header.
2. Create `/config/www/zee-energy-card/` and copy `custom-cards/`, `tools/` and `data/` into it, so the result is `/config/www/zee-energy-card/custom-cards/`, `/config/www/zee-energy-card/tools/` and `/config/www/zee-energy-card/data/`. The repository ships `data/bills.example.json`; copy it to `data/bills.json` for a fresh install, or keep your local bill file.
3. Copy the contents of `images/` into `/config/www/zee-energy-card/images/` so paths like `/local/zee-energy-card/images/myhome-scene-v1/` resolve. The artwork filenames are unchanged from the MyHome reference. Device thumbnails live in `images/devices/` and resolve as `/local/zee-energy-card/images/devices/<file>.png`.

   Resulting layout:

   ```text
   /config/www/zee-energy-card/
     custom-cards/
     data/
       bills.example.json
       bills.json          # local only, not in public git
     images/
       devices/
       myhome-dashboard-banners/
       myhome-scene-v1/
     tools/
       save_bill.py
   ```

   All dashboard assets now live under this single folder. The previous `/config/www/custom-cards/`, `/config/www/myhome-dashboard-banners/`, and `/config/www/myhome-scene-v1/` locations are no longer used.
4. Add a Lovelace resource (Settings → Dashboards → Resources):

   `/local/zee-energy-card/custom-cards/zee-energy-card.js?v=66` as a JavaScript module.

   No additional Lovelace module resources are required; `resources/resources.json` lists only this local card.
5. Create a dashboard with URL `dashboard-zee`, take control, and paste `dashboard/zee-energy-dashboard.yaml` into the raw configuration editor.
6. Hard-refresh the browser after the first load so the new module is picked up.

## Updating

Home Assistant serves `/local` with long cache headers, and nested JavaScript imports are cached separately from the entry module. Whenever a custom-card file changes, bump the `?v=` value on the registered resource URL in Home Assistant and on the matching import statements in `custom-cards/zee-energy-card.js`. Update `resources/resources.json` at the same time. Then hard-refresh the web UI and use the companion app's reset-frontend-cache option. Without a new version string the web UI can keep an old copy while the mobile app shows the new one.

## Editing with kiosk-mode

Kiosk-mode hides the Home Assistant header, including the three-dot menu. To edit the dashboard YAML, temporarily disable kiosk-mode by adding `?disable_km` to the dashboard URL, for example:

`/dashboard-zee/home?disable_km`

The normal header returns. Use the three-dot menu → **Edit dashboard** → three dots → **Raw configuration editor**. Remove `?disable_km` afterwards.

## Sensors

The full list is in [resources/entity-map.md](resources/entity-map.md). Battery power and grid power are sign-flipped in the energy cards (`invert_battery_power` and `invert_grid_power` from the existing Zee card config). Positive battery power is treated as charging. Positive grid power is treated as import.

There is no separate daily grid-export sensor in that config. Lifetime export uses `sensor.goodwe_meter_total_energy_export`. Self-sufficiency and self-consumption are calculated in-card from daily energy. Grid cost uses the PKR tariff and billing period saved in the Home scene settings; no external tariff or import-cost entity is required. The Home battery charge/discharge ETA uses the battery capacity saved in the same settings (default 5.2 kWh). Alert thresholds for low voltage, inverter temperature, battery temperature and water heater runtime are also saved there. The Energy flow inverter tile shows house load against the 8 kW inverter rating; set `inverter_kw` on the energy card to override it. Solar forecast and energy-learning cards from MyHome are not included.

## Appliance usage timeline

The first card on the Appliances page shows a full day of activity for the Midea AC, water heater, fridge and freezer. Use the `‹` and `›` buttons in the card header to move to previous days, or tap the date label to return to today.

- **On** is the control state and uses a neutral blue-gray band: the climate entity is not off, the water heater is not off, or the smart plug is on.
- **Active** requires measured use and uses green: Midea AC realtime power above 25 W (falling back to compressor power, then the AC smart plug), or water heater heating/power above 100 W. A device that is on but idle is not marked active.
- Hover, focus or tap a coloured segment for its device, state, start/end time and duration.
- Rows include device icons, metric pills and a stronger current-time marker.
- The time axis shows `Now - HH:MM` for today, aligned with the vertical current-time line.
- Midea AC and water heater rows show the last valid temperature with its time, for example `16:19 25.0°C`; it stays on the last value and time if the device becomes unavailable.
- AC energy is integrated from Midea Realtime Power; Total Energy Consumption is used as a fallback.
- AC energy uses Midea Total Energy Consumption when available, with power integration as fallback.
- **Door open** is an interaction, not proof of compressor use.
- The fridge and freezer have no power sensor. Their rows show door activity only.
- If the fridge/freezer is later put on a metering smart plug, add its power entity to `appliance-usage.js` to show active use and kWh.

The timeline loads recorder history only when the card is visible, refreshes every five minutes, and falls back to current states if history is unavailable. Previous days are limited by the recorder retention (`purge_keep_days`, usually 10 days by default); increase it if you need a longer history. The live “In use now” chips appear only for today.

The Home **House** header shows the Midea outdoor temperature on the right; when available, the Midea indoor temperature is labelled **Bedroom**. Missing values are omitted.

### Midea AC card

The Appliances page Midea AC card keeps the primary controls at the top and groups secondary readings into icon-only areas:

- **Energy** — realtime power, compressor power, current energy, total energy
- **Temperatures** — outdoor, outdoor coil, indoor coil, discharge pipe
- **Compressor** — collapsed by default and remembers its open state; frequency, target frequency, current, voltage, PMV
- **Diagnostics** — collapsed by default and remembers its open state; error code, compressor runtime, fan speeds

The top of the card shows the current temperature and `% Humidity`, with no duplicate friendly-name or mode meta row. Mode and fan buttons are centered and title-cased.

Each tile uses an icon and value only, with the label available in the tooltip and accessible name. Tapping a tile opens the entity more-info dialog. Missing sensors are omitted.

## Usage and cost chart

The Savings page includes a **Usage & cost** card above Monthly bills.

- Pre-solar bars are gold and represent billed units.
- Post-solar bars show total house use: billed grid units are red and solar-covered units are green.
- The line shows the actual bill amount.
- Tap or click a month for its bill period, readings, billed units, total house use, solar-covered units, generation, import/export, amount and paid amount.
- **All / Pre-solar / Post-solar** buttons filter the chart.
- A dashed marker shows the first post-solar bill.
- Months without bill data are omitted.
- Post-solar units are grid import; the bill amount is the actual payable amount.

The chart combines `bills` with the `preSolar` entries, so the 2023–2024 history and the May–October 2025 comparison months appear in one timeline.

## Solar savings bill entry

The Savings view uses four cards: summary, usage & cost, monthly bills and bill entry. It reads `data/bills.json`. For a fresh public install, copy `data/bills.example.json` to `data/bills.json`; the local seeded file can be based on `reference/Solar_ROI_Analysis.xlsx`.

To save bills from the dashboard, add this to `configuration.yaml`:

```yaml
shell_command:
  zee_save_bill: "python3 /config/www/zee-energy-card/tools/save_bill.py '{{ payload }}'"
```

Restart Home Assistant or reload `shell_command` after adding it. If `python3` is not available in your container, replace it with `python`. The card calls `shell_command.zee_save_bill` with a base64-encoded bill entry. The script validates the data and updates `data/bills.json` atomically.

Ensure `/config/www/zee-energy-card/data/` is writable by the Home Assistant process.

The Add bill form requires:

- Bill month
- Cycle start
- Reading date and reading time
- Units billed
- Bill amount payable

Optional fields: previous/present reading, notes, generation, consumption, import, export, and self-consumption.

The **No-solar tariff** selector accepts `Unprotected` (default), `Protected` or `Lifeline`. It changes only the estimated no-solar bill; the entered actual bill amount is always used as the real cost. Paid amount/date fields are intentionally omitted because they do not affect ROI.

**Calculate from HA** reads recorder statistics for the selected cycle from:

- `sensor.goodwe_today_s_pv_generation`
- `sensor.goodwe_today_load`
- `sensor.goodwe_today_import_meter_calculated`
- `sensor.goodwe_today_export_meter_calculated`

If the recorder does not cover the period, enter the SEMS values manually.

The summary card shows the actual billed total, the estimated no-solar total for the same cycles, total savings and simple ROI for the full post-install period. Savings use the HAZECO whole-bill slabs, the selected no-solar tariff assumption, and the 22% tax uplift from the workbook. The actual bill amount is used as the real cost.

Set `system.solarStart` in `data/bills.json` to the installation/start date, for example `"2025-11-24"`. Bills ending on or before that date are shown in Monthly bills with a **Pre-solar** tag, but are excluded from actual totals, savings, ROI, annualised savings, payback and 10-year net. The example file leaves `solarStart` empty, which treats every bill as post-solar.

`bills.json` is served under `/local`, so do not put account numbers or sensitive notes in it. Keep your personal `data/bills.json` out of public source control if it contains actual bill amounts; the seeded copy is for local deployment.

Re-paste `dashboard/zee-energy-dashboard.yaml` after updating so the latest views, cards and nav are added. On phones the Savings tab is at the end of the horizontally scrollable nav; swipe the nav to reveal it.

## Credit

Scene artwork, energy flow, statistics, and power-metric cards come from the MyHome dashboard export. Third-party cards keep their own licenses. Device images are stored in `images/devices/`.
