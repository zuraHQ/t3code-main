/**
 * Inline artifacts: candidate component renderings the agent proposes and the
 * user accepts from the timeline.
 *
 * Variants are written to a scratch directory under the thread's workspace and
 * mounted by the project's own dev server, so a preview resolves the project's
 * real imports, design tokens, and Tailwind build rather than a synthetic
 * sandbox approximation. Nothing reaches `targetPath` until a variant is
 * accepted.
 */
import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Directory under the workspace root that holds unaccepted variant sources. */
export const ARTIFACT_SCRATCH_DIRNAME = ".t3-artifacts";

/** Upper bound on variants per artifact, so one call cannot flood the timeline. */
export const ARTIFACT_MAX_VARIANTS = 6;

export const ArtifactVariantInput = Schema.Struct({
  label: TrimmedNonEmptyString.annotate({
    description: "Short human label for this variant, e.g. 'Centered, large type'.",
  }),
  source: TrimmedNonEmptyString.annotate({
    description:
      "Complete module source for the variant. Must default-export a React component that renders with no required props.",
  }),
  notes: Schema.optional(
    Schema.String.annotate({
      description: "Optional one-line rationale shown under the variant.",
    }),
  ),
});
export type ArtifactVariantInput = typeof ArtifactVariantInput.Type;

export const ArtifactCreateInput = Schema.Struct({
  title: TrimmedNonEmptyString.annotate({
    description: "Title for the artifact group, e.g. 'Hero section options'.",
  }),
  targetPath: TrimmedNonEmptyString.annotate({
    description:
      "Workspace-relative path the accepted variant is written to, e.g. 'src/components/Hero.tsx'. Not written until the user accepts.",
  }),
  variants: Schema.Array(ArtifactVariantInput).annotate({
    description: `Candidate renderings, at least one and at most ${ARTIFACT_MAX_VARIANTS}.`,
  }),
  stylesheetPath: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description:
        "Optional workspace-relative stylesheet imported before rendering, e.g. 'src/index.css'. Supply the project's global stylesheet so previews inherit real Tailwind and design tokens.",
    }),
  ),
  devServerPort: Schema.optional(
    Schema.Number.annotate({
      description:
        "Port of the project's running dev server that will serve the previews. Defaults to the port discovered for the environment.",
    }),
  ),
});
export type ArtifactCreateInput = typeof ArtifactCreateInput.Type;

export const ArtifactCreateVariantResult = Schema.Struct({
  variantId: TrimmedNonEmptyString,
  label: TrimmedNonEmptyString,
  /** Dev-server path for this variant's mount page, e.g. `/.t3-artifacts/<id>/<vid>.html`. */
  previewPath: TrimmedNonEmptyString,
});

export const ArtifactCreateResult = Schema.Struct({
  artifactId: TrimmedNonEmptyString,
  targetPath: TrimmedNonEmptyString,
  variants: Schema.Array(ArtifactCreateVariantResult),
});
export type ArtifactCreateResult = typeof ArtifactCreateResult.Type;

export class ArtifactVariantCountError extends Schema.TaggedErrorClass<ArtifactVariantCountError>()(
  "ArtifactVariantCountError",
  {
    received: Schema.Number,
  },
) {
  override get message() {
    return `An artifact needs between 1 and ${ARTIFACT_MAX_VARIANTS} variants, received ${this.received}.`;
  }
}

export class ArtifactTargetPathError extends Schema.TaggedErrorClass<ArtifactTargetPathError>()(
  "ArtifactTargetPathError",
  {
    targetPath: Schema.String,
    detail: Schema.String,
  },
) {
  override get message() {
    return `Invalid artifact target path '${this.targetPath}': ${this.detail}`;
  }
}

export class ArtifactWorkspaceError extends Schema.TaggedErrorClass<ArtifactWorkspaceError>()(
  "ArtifactWorkspaceError",
  {
    threadId: Schema.String,
    detail: Schema.String,
  },
) {
  override get message() {
    return `Cannot resolve a workspace for thread '${this.threadId}': ${this.detail}`;
  }
}

export class ArtifactWriteError extends Schema.TaggedErrorClass<ArtifactWriteError>()(
  "ArtifactWriteError",
  {
    path: Schema.String,
    detail: Schema.String,
  },
) {
  override get message() {
    return `Failed writing artifact file '${this.path}': ${this.detail}`;
  }
}

export const ArtifactError = Schema.Union([
  ArtifactVariantCountError,
  ArtifactTargetPathError,
  ArtifactWorkspaceError,
  ArtifactWriteError,
]);
export type ArtifactError = typeof ArtifactError.Type;
