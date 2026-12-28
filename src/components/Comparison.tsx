import { AlertDialogModal } from "@/components/AlertDialogModal";
import { useSettings } from "@/components/GlobalSettings";
import { Button } from "@/components/ui/button";
import { compareReadings } from "@/lib/comparison";

/** Starts a comparison, next to "What this shows". */
export function StartComparison() {
  const { settings, surveyPointActions } = useSettings();
  const points = settings.surveyPoints;
  if (points.length === 0 || points.some((p) => p.before)) return null;
  return (
    <section
      aria-label="Before and after"
      className="max-w-80 space-y-1.5"
      data-testid="comparison-start"
    >
      <h2 className="text-sm font-medium">Before and after</h2>
      <p className="text-xs text-muted-foreground">
        About to move a router or add one? Keep these readings, then measure the
        points again to see what changed.
      </p>
      <Button
        variant="outline"
        size="sm"
        onClick={() => surveyPointActions.compare(true)}
        data-testid="comparison-keep"
      >
        Keep as before
      </Button>
    </section>
  );
}

/** What changed since the readings were kept, above the heat maps. */
export function ComparisonResult() {
  const { settings, surveyPointActions } = useSettings();
  if (!settings.surveyPoints.some((p) => p.before)) return null;
  const result = compareReadings(settings.surveyPoints);
  return (
    <section
      aria-label="Before and after"
      className="space-y-1 text-sm"
      data-testid="comparison"
    >
      <h2 className="font-medium">Before and after</h2>
      {result && (
        <p className="max-w-prose">
          {result.again} of {result.kept} point{result.kept === 1 ? "" : "s"}{" "}
          measured again.
          {result.again < result.kept &&
            " On the floor plan, click a point and choose Measure again."}
        </p>
      )}
      {result?.findings.map((text) => (
        <p key={text} className="max-w-prose wrap-break-word">
          {text}
        </p>
      ))}
      <AlertDialogModal
        title="End the comparison?"
        description="The readings from before are removed. The current ones stay. This cannot be undone."
        onConfirm={() => surveyPointActions.compare(false)}
        onCancel={() => {}}
        confirmLabel="End comparison"
        destructive
      >
        <Button variant="outline" size="sm" data-testid="comparison-end">
          End comparison
        </Button>
      </AlertDialogModal>
    </section>
  );
}
