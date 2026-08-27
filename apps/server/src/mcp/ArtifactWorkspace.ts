/**
 * Materializes artifact variants on disk and promotes an accepted one.
 *
 * Variants live under `<workspaceRoot>/.t3-artifacts/<artifactId>/` — inside the
 * workspace so the project's own dev server can serve them (and therefore
 * resolve the project's aliases, design tokens, and Tailwind build), but never
 * at `targetPath`. The target file is written only on accept.
 */
import {
  ARTIFACT_SCRATCH_DIRNAME,
  ArtifactTargetPathError,
  ArtifactWriteError,
  type OrchestrationArtifact,
  type OrchestrationArtifactVariant,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { writeFileStringAtomically } from "../atomicWrite.ts";

export interface ArtifactMaterializeInput {
  readonly workspaceRoot: string;
  readonly artifactId: string;
  readonly variants: ReadonlyArray<OrchestrationArtifactVariant>;
  readonly stylesheetPath?: string | undefined;
}

export interface ArtifactMaterializedVariant {
  readonly variantId: string;
  /** Dev-server path of the mount page, e.g. `/.t3-artifacts/ab12/v1.html`. */
  readonly previewPath: string;
}

export interface ArtifactPromoteInput {
  readonly workspaceRoot: string;
  readonly artifact: OrchestrationArtifact;
  readonly variantId: string;
}

export class ArtifactWorkspace extends Context.Service<
  ArtifactWorkspace,
  {
    readonly materialize: (
      input: ArtifactMaterializeInput,
    ) => Effect.Effect<ReadonlyArray<ArtifactMaterializedVariant>, ArtifactWriteError>;
    readonly promote: (
      input: ArtifactPromoteInput,
    ) => Effect.Effect<string, ArtifactWriteError | ArtifactTargetPathError>;
    /**
     * Reject an unusable target before any scratch file exists. `promote` runs
     * much later (on accept), so without this a bad path reaches the timeline
     * and only fails once the user taps accept.
     */
    readonly validateTarget: (input: {
      readonly workspaceRoot: string;
      readonly targetPath: string;
    }) => Effect.Effect<void, ArtifactTargetPathError>;
  }
>()("t3/mcp/ArtifactWorkspace") {}

/**
 * Rejects anything that would land outside the workspace. `targetPath` comes
 * from the model, so traversal and absolute paths are untrusted input, not
 * theoretical cases.
 */
export const resolveTargetPath = (
  path: Path.Path,
  workspaceRoot: string,
  targetPath: string,
): Effect.Effect<string, ArtifactTargetPathError> =>
  Effect.gen(function* () {
    if (path.isAbsolute(targetPath)) {
      return yield* new ArtifactTargetPathError({
        targetPath,
        detail: "must be workspace-relative, not absolute",
      });
    }
    const resolvedRoot = path.resolve(workspaceRoot);
    const resolved = path.resolve(resolvedRoot, targetPath);
    const relative = path.relative(resolvedRoot, resolved);
    if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
      return yield* new ArtifactTargetPathError({
        targetPath,
        detail: "resolves outside the workspace root",
      });
    }
    if (relative.split(path.sep)[0] === ARTIFACT_SCRATCH_DIRNAME) {
      return yield* new ArtifactTargetPathError({
        targetPath,
        detail: `must not point inside ${ARTIFACT_SCRATCH_DIRNAME}`,
      });
    }
    return resolved;
  });

/**
 * Import specifier for the stylesheet, relative to the scratch directory.
 * Vite resolves relative specifiers from the importing file, so a workspace
 * path has to be rewritten rather than passed through.
 */
const stylesheetSpecifier = (
  path: Path.Path,
  workspaceRoot: string,
  artifactId: string,
  stylesheetPath: string,
): string => {
  const scratchDir = path.resolve(workspaceRoot, ARTIFACT_SCRATCH_DIRNAME, artifactId);
  const absolute = path.resolve(workspaceRoot, stylesheetPath);
  const relative = path.relative(scratchDir, absolute).split(path.sep).join("/");
  return relative.startsWith(".") ? relative : `./${relative}`;
};

const mountPage = (title: string, entrySpecifier: string): string =>
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      html,
      body,
      #t3-artifact-root {
        margin: 0;
        min-height: 100%;
      }
    </style>
  </head>
  <body>
    <div id="t3-artifact-root"></div>
    <script type="module" src="${entrySpecifier}"></script>
  </body>
</html>
`;

const entryModule = (componentSpecifier: string, stylesheet: string | undefined): string =>
  `${stylesheet === undefined ? "" : `import ${JSON.stringify(stylesheet)};\n`}import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import Variant from ${JSON.stringify(componentSpecifier)};

const container = document.getElementById("t3-artifact-root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <Variant />
    </StrictMode>,
  );
}
`;

const writeError = (filePath: string) => (cause: unknown) =>
  new ArtifactWriteError({
    path: filePath,
    detail: cause instanceof Error ? cause.message : String(cause),
  });

const makeWrite =
  (fs: FileSystem.FileSystem, path: Path.Path) => (filePath: string, contents: string) =>
    writeFileStringAtomically({ filePath, contents }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
      Effect.catchCause((cause) => Effect.fail(writeError(filePath)(cause))),
    );

export const layer = Layer.effect(
  ArtifactWorkspace,
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const write = makeWrite(fs, path);

    const materialize = (input: ArtifactMaterializeInput) =>
      Effect.gen(function* () {
        const scratchDir = path.resolve(
          input.workspaceRoot,
          ARTIFACT_SCRATCH_DIRNAME,
          input.artifactId,
        );
        yield* fs
          .makeDirectory(scratchDir, { recursive: true })
          .pipe(Effect.catchCause((cause) => Effect.fail(writeError(scratchDir)(cause))));

        // Keeps generated sources out of the user's diffs and status without
        // requiring an edit to the project's own .gitignore.
        yield* write(
          path.join(path.resolve(input.workspaceRoot, ARTIFACT_SCRATCH_DIRNAME), ".gitignore"),
          "*\n",
        );

        const stylesheet =
          input.stylesheetPath === undefined
            ? undefined
            : stylesheetSpecifier(
                path,
                input.workspaceRoot,
                input.artifactId,
                input.stylesheetPath,
              );

        const results: Array<ArtifactMaterializedVariant> = [];
        for (const variant of input.variants) {
          const componentFile = `${variant.id}.variant.tsx`;
          const entryFile = `${variant.id}.entry.tsx`;
          const pageFile = `${variant.id}.html`;

          yield* write(path.join(scratchDir, componentFile), variant.source);
          yield* write(
            path.join(scratchDir, entryFile),
            entryModule(`./${componentFile}`, stylesheet),
          );
          yield* write(path.join(scratchDir, pageFile), mountPage(variant.label, `./${entryFile}`));

          results.push({
            variantId: variant.id,
            previewPath: `/${ARTIFACT_SCRATCH_DIRNAME}/${input.artifactId}/${pageFile}`,
          });
        }
        return results as ReadonlyArray<ArtifactMaterializedVariant>;
      });

    const promote = (input: ArtifactPromoteInput) =>
      Effect.gen(function* () {
        const variant = input.artifact.variants.find((entry) => entry.id === input.variantId);
        if (variant === undefined) {
          return yield* new ArtifactWriteError({
            path: input.artifact.targetPath,
            detail: `variant '${input.variantId}' is not part of artifact '${input.artifact.id}'`,
          });
        }
        const destination = yield* resolveTargetPath(
          path,
          input.workspaceRoot,
          input.artifact.targetPath,
        );
        yield* write(destination, variant.source);
        return destination;
      });

    const validateTarget = (input: {
      readonly workspaceRoot: string;
      readonly targetPath: string;
    }) => Effect.asVoid(resolveTargetPath(path, input.workspaceRoot, input.targetPath));

    return { materialize, promote, validateTarget } as const;
  }),
);
