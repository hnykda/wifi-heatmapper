/**
 * heatmap-choices.ts - what the person chose to see on the Heat maps tab,
 * per survey. The tab unmounts when another one opens, so the choices live
 * here: in memory only, until the page is reloaded.
 */
import { useSyncExternalStore } from "react";
import type { ScanSplit } from "./nearby-networks";
import type { MeasurementTestType, SpeedProperty } from "./types";

export interface HeatmapChoices {
  metrics: MeasurementTestType[];
  properties: SpeedProperty[];
  asPercentage: boolean;
  /** Scanned signal: off until ticked */
  showScanned: boolean;
  /** the scanned network (SSID); null: the survey's own */
  network: string | null;
  scanSplit: ScanSplit;
}

const DEFAULTS: HeatmapChoices = {
  metrics: ["signalStrength"],
  properties: ["bitsPerSecond"],
  asPercentage: true,
  showScanned: false,
  network: null,
  scanSplit: "best",
};

const chosen = new Map<string, HeatmapChoices>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getHeatmapChoices(survey: string): HeatmapChoices {
  return chosen.get(survey) ?? DEFAULTS;
}

export function changeHeatmapChoices(
  survey: string,
  change: Partial<HeatmapChoices>,
) {
  chosen.set(survey, { ...getHeatmapChoices(survey), ...change });
  listeners.forEach((listener) => listener());
}

/** The choices for a survey (its floor plan's name). */
export function useHeatmapChoices(survey: string): HeatmapChoices {
  return useSyncExternalStore(
    subscribe,
    () => getHeatmapChoices(survey),
    () => DEFAULTS,
  );
}
