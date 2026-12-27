import { useSettings } from "@/components/GlobalSettings";
import { withMarkerNames } from "@/lib/access-points";
import { SITE_URL } from "@/lib/diagnostics";
import { surveyFindings } from "@/lib/survey-findings";

/** "What this shows": the survey's findings in words, above the heat maps. */
export function SurveyFindings() {
  const { settings } = useSettings();
  const findings = surveyFindings(
    settings.surveyPoints,
    withMarkerNames(settings.apMapping, settings.accessPoints),
  );
  if (findings.length === 0) return null;
  return (
    <section
      aria-label="What this shows"
      className="space-y-1 text-sm"
      data-testid="survey-findings"
    >
      <h2 className="font-medium">What this shows</h2>
      {findings.map((f) => (
        <p key={f.kind} className="max-w-prose wrap-break-word">
          {f.text}
        </p>
      ))}
      {findings.some((f) => f.kind !== "none") && (
        <a
          href={`${SITE_URL}/docs/getting-started#weak-or-slow-spots`}
          target="_blank"
          rel="noreferrer"
          className="prose-link"
        >
          What you can do about it
        </a>
      )}
    </section>
  );
}
