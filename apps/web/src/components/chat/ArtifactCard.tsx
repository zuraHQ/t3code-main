import { memo, useMemo, useState } from "react";
import { ARTIFACT_SCRATCH_DIRNAME, type OrchestrationArtifact } from "@t3tools/contracts";
import { CheckIcon, ExternalLinkIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const DEFAULT_DEV_SERVER_PORT = 5173;

/**
 * Mount page for one variant, served by the project's own dev server so the
 * preview resolves real imports, tokens, and Tailwind.
 *
 * Host and protocol are inherited from the page rather than pinned to
 * localhost: the UI is routinely reached over a tunnel, from a phone, or from
 * another machine, where a hardcoded localhost preview points at the viewer's
 * own machine (and an https page refuses the http frame as mixed content).
 */
export function variantPreviewUrl(
  port: number,
  artifactId: string,
  variantId: string,
  origin: { protocol: string; hostname: string } = window.location,
): string {
  const scheme = origin.protocol === "https:" ? "https" : "http";
  return `${scheme}://${origin.hostname}:${port}/${ARTIFACT_SCRATCH_DIRNAME}/${artifactId}/${variantId}.html`;
}

/** Two across reads well beside the timeline; a single variant gets full width. */
function gridColumnsClass(count: number): string {
  return count === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2";
}

export const ArtifactCard = memo(function ArtifactCard({
  artifact,
  onAccept,
  accepting,
}: {
  artifact: OrchestrationArtifact;
  onAccept: (variantId: string) => void;
  accepting: boolean;
}) {
  const [portOverride, setPortOverride] = useState<string>("");

  const port = useMemo(() => {
    const parsed = Number.parseInt(portOverride, 10);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
    return artifact.devServerPort ?? DEFAULT_DEV_SERVER_PORT;
  }, [artifact.devServerPort, portOverride]);

  const accepted = artifact.acceptedVariantId;

  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{artifact.title}</span>
        <Badge variant="secondary" className="font-mono text-[11px]">
          {artifact.targetPath}
        </Badge>
        {accepted === null ? null : (
          <Badge className="text-[11px]">
            <CheckIcon className="mr-1 size-3" />
            accepted
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <label className="text-xs text-muted-foreground" htmlFor={`port-${artifact.id}`}>
            dev port
          </label>
          <Input
            id={`port-${artifact.id}`}
            className="h-7 w-20 text-xs"
            inputMode="numeric"
            placeholder={String(artifact.devServerPort ?? DEFAULT_DEV_SERVER_PORT)}
            value={portOverride}
            onChange={(event) => setPortOverride(event.target.value)}
          />
        </div>
      </div>

      <div className={cn("grid gap-3", gridColumnsClass(artifact.variants.length))}>
        {artifact.variants.map((variant) => {
          const url = variantPreviewUrl(port, artifact.id, variant.id);
          const isAccepted = accepted === variant.id;
          return (
            <div
              key={variant.id}
              className={cn(
                "flex min-w-0 flex-col overflow-hidden rounded-md border",
                isAccepted ? "border-primary" : "border-border",
              )}
            >
              <div className="flex items-center gap-2 border-b border-border px-2 py-1.5">
                <span className="truncate text-xs font-medium">{variant.label}</span>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <a
                        className="ml-auto text-muted-foreground hover:text-foreground"
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open preview in a new tab"
                      >
                        <ExternalLinkIcon className="size-3.5" aria-hidden />
                      </a>
                    }
                  />
                  <TooltipPopup side="top">Open preview in a new tab</TooltipPopup>
                </Tooltip>
              </div>

              {/*
                Same-origin is deliberately withheld: the variant is model-written
                code, so it gets scripts but no access to this document.
              */}
              <iframe
                title={`${artifact.title} — ${variant.label}`}
                src={url}
                className="h-64 w-full bg-white"
                sandbox="allow-scripts allow-forms allow-popups"
                loading="lazy"
              />

              {variant.notes === null ? null : (
                <p className="border-t border-border px-2 py-1.5 text-xs text-muted-foreground">
                  {variant.notes}
                </p>
              )}

              <div className="border-t border-border p-2">
                <Button
                  size="sm"
                  className="w-full"
                  variant={isAccepted ? "secondary" : "default"}
                  disabled={accepting || isAccepted}
                  onClick={() => onAccept(variant.id)}
                >
                  {isAccepted ? "Accepted" : "Tap to accept"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Previews render from your dev server. Accepting writes the variant to{" "}
        <span className="font-mono">{artifact.targetPath}</span>.
      </p>
    </div>
  );
});
