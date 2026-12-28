import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApMapping } from "@/lib/types";
import { formatApPattern, isValidApPattern } from "@/lib/apName";
import type { MeasuredBssid } from "@/lib/access-points";
import { formatMacAddress, normalizeMacAddress } from "@/lib/utils";

type Props = {
  apMapping: ApMapping[];
  /** measured in this survey and without a name yet */
  unnamed: MeasuredBssid[];
  onSave: (apMapping: ApMapping[]) => void;
};

/**
 * Give each access point (BSSID) a name. Names show up in the survey
 * point details and table instead of a bare MAC address.
 * Rows are edited in place; a MAC address is checked when you leave the field.
 * One ending in "*" (e.g. 9E:05:D6:96:E8:*) names every BSSID starting with it.
 */
const forDisplay = (apMapping: ApMapping[]): ApMapping[] =>
  apMapping.map((ap) =>
    isValidApPattern(ap.macAddress)
      ? { ...ap, macAddress: formatApPattern(ap.macAddress) }
      : ap,
  );

/** "Home, 5 GHz, 12 points" */
function describeBssid({ ssid, bands, points }: MeasuredBssid): string {
  return [
    ssid,
    bands.length > 0 && `${bands.join(" and ")} GHz`,
    `${points} point${points === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(", ");
}

export default function EditableApMapping({
  apMapping,
  unnamed,
  onSave,
}: Props) {
  const [rows, setRows] = useState<ApMapping[]>(() => forDisplay(apMapping));
  const [errors, setErrors] = useState<Record<number, string>>({});

  // A new list from the survey replaces the rows being edited
  const [shown, setShown] = useState(apMapping);
  if (apMapping !== shown) {
    setShown(apMapping);
    setRows(forDisplay(apMapping));
  }

  const commit = (next: ApMapping[]) => {
    setRows(next);
    const errs: Record<number, string> = {};
    next.forEach((ap, i) => {
      if (ap.macAddress && !isValidApPattern(ap.macAddress)) {
        errs[i] =
          "A MAC address has 12 hex digits, e.g. 9E:05:D6:96:E8:30, or ends with *";
      }
    });
    setErrors(errs);
    if (Object.keys(errs).length === 0) {
      onSave(
        next.map((ap) => ({
          apName: ap.apName.trim(),
          macAddress: normalizeMacAddress(ap.macAddress.trim()),
        })),
      );
    }
  };

  // a name typed below stays in the rows while another row has a mistake
  const toName = unnamed.filter(
    (ap) => !rows.some((r) => normalizeMacAddress(r.macAddress) === ap.bssid),
  );

  const edit = (i: number, field: keyof ApMapping, value: string) => {
    const next = rows.map((r, j) => (j === i ? { ...r, [field]: value } : r));
    setRows(next);
  };

  return (
    <div className="space-y-2" data-testid="ap-mapping">
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No access points named yet.
        </p>
      )}
      {rows.map((ap, i) => (
        <div key={i} className="grid gap-1">
          <div className="grid grid-cols-[1fr_1fr_2.25rem] gap-2">
            <Input
              aria-label="Access point name"
              placeholder="Living room AP"
              value={ap.apName}
              onChange={(e) => edit(i, "apName", e.target.value)}
              onBlur={() => commit(rows)}
            />
            <Input
              aria-label="MAC address"
              placeholder="9E:05:D6:96:E8:30"
              className="font-mono text-xs"
              value={ap.macAddress}
              onChange={(e) => edit(i, "macAddress", e.target.value)}
              onBlur={() =>
                commit(
                  rows.map((r, j) =>
                    j === i && isValidApPattern(r.macAddress)
                      ? { ...r, macAddress: formatApPattern(r.macAddress) }
                      : r,
                  ),
                )
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove access point"
              onClick={() => commit(rows.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          {errors[i] && <p className="text-xs text-destructive">{errors[i]}</p>}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        End a MAC address with * to match every address that starts with it.
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setRows([...rows, { apName: "", macAddress: "" }])}
      >
        <Plus className="h-3.5 w-3.5" />
        Add access point
      </Button>
      {toName.length > 0 && (
        <div className="space-y-2 border-t pt-3" data-testid="ap-unnamed">
          <h3 className="text-sm font-medium">Measured, not named yet</h3>
          <p className="text-xs text-muted-foreground">
            One access point often has an address for each band. Give them one
            name, or end each name with the last characters of its address to
            tell them apart.
          </p>
          {toName.map((ap) => (
            <div
              key={ap.bssid}
              className="grid grid-cols-2 items-center gap-2"
              data-testid={`ap-unnamed-${ap.bssid}`}
            >
              <Input
                aria-label={`Name for ${formatMacAddress(ap.bssid)}`}
                placeholder={`e.g. living-room-${ap.bssid.slice(-4)}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const apName = e.target.value.trim();
                  if (!apName) return;
                  const macAddress = formatApPattern(ap.bssid);
                  commit([...rows, { apName, macAddress }]);
                }}
              />
              <div className="min-w-0 text-xs">
                <div className="font-mono">{formatMacAddress(ap.bssid)}</div>
                <div className="truncate text-muted-foreground">
                  {describeBssid(ap)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
