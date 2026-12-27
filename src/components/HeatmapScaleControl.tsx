import { useEffect, useState } from "react";
import {
  HeatmapKey,
  HeatmapProperty,
  HeatmapRange,
  HeatmapScale,
} from "@/lib/types";
import { isPercentage, isValidHeatmapRange } from "@/lib/heatmap-scale";
import { Switch } from "./ui/switch";
import { Input } from "./ui/input";

const automaticText: Partial<Record<HeatmapProperty, string>> = {
  signalStrength: "Default: 0–100%.",
  snr: "Default: 0–50 dB.",
  jitterMs: "Default: 0–90 ms. Green up to about 40.",
  packetLoss: "Default: 0–5%. Green up to about 2.",
  retransmits: "Automatic: 0 to this map's maximum, at least 100.",
};

export function HeatmapScaleControl({
  mapKey,
  property,
  title,
  label,
  scale,
  automaticRange,
  speedScale,
  onChange,
}: {
  mapKey: HeatmapKey;
  property: HeatmapProperty;
  title: string;
  label: string;
  scale?: HeatmapScale;
  automaticRange: HeatmapRange;
  /** automatic is the speed scale that is the same for every map */
  speedScale: boolean;
  onChange: (key: HeatmapKey, scale: HeatmapScale) => void;
}) {
  const remembered = isValidHeatmapRange(scale, property);
  const fixed = remembered && scale.enabled;
  const current = remembered ? scale : automaticRange;
  const [min, setMin] = useState(String(current.min));
  const [max, setMax] = useState(String(current.max));
  // Show the range again whenever it, or fixed vs automatic, changes
  const source = `${current.min}:${current.max}:${fixed}`;
  const [shown, setShown] = useState(source);
  if (source !== shown) {
    setShown(source);
    setMin(String(current.min));
    setMax(String(current.max));
  }
  const draft = { min: Number(min), max: Number(max) };
  const valid =
    min.trim() !== "" &&
    max.trim() !== "" &&
    isValidHeatmapRange(draft, property);
  useEffect(() => {
    const next = { min: Number(min), max: Number(max), enabled: true };
    if (
      !fixed ||
      !valid ||
      (next.min === current.min && next.max === current.max)
    )
      return;
    const timer = setTimeout(() => onChange(mapKey, next), 300);
    return () => clearTimeout(timer);
  }, [min, max, fixed, valid, current.min, current.max, mapKey, onChange]);
  const id = `scale-${mapKey}`;

  return (
    <div className="space-y-2" data-testid={id}>
      <label
        htmlFor={id}
        className="flex items-center justify-between gap-2 text-sm"
      >
        <span>{title}</span>
        <Switch
          id={id}
          aria-label={`Fixed scale for ${label}`}
          checked={fixed}
          onCheckedChange={(enabled) =>
            onChange(mapKey, {
              ...(fixed && valid ? draft : current),
              enabled,
            })
          }
        />
      </label>
      {fixed ? (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              Lower
              <Input
                aria-label={`${label} lower value`}
                type="number"
                min={0}
                max={isPercentage(property) ? 100 : undefined}
                step="any"
                value={min}
                onChange={(event) => setMin(event.target.value)}
              />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Upper
              <Input
                aria-label={`${label} upper value`}
                type="number"
                min={0}
                max={isPercentage(property) ? 100 : undefined}
                step="any"
                value={max}
                onChange={(event) => setMax(event.target.value)}
              />
            </label>
          </div>
          {!valid && (
            <p role="alert" className="text-xs text-muted-foreground">
              Lower must be 0 or more and less than upper.
              {isPercentage(property) ? " Upper must be 100 or less." : ""}
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {speedScale
            ? "Automatic: red below 5 Mbps, green from 25."
            : (automaticText[property] ??
              "Automatic: 0 to this map's maximum.")}
        </p>
      )}
    </div>
  );
}
