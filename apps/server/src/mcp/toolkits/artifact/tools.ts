import { ArtifactCreateInput, ArtifactCreateResult, ArtifactError } from "@t3tools/contracts";
import * as Crypto from "effect/Crypto";
import { Tool, Toolkit } from "effect/unstable/ai";

import * as ArtifactWorkspace from "../../ArtifactWorkspace.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { OrchestrationEngineService } from "../../../orchestration/Services/OrchestrationEngine.ts";
import { ProjectionSnapshotQuery } from "../../../orchestration/Services/ProjectionSnapshotQuery.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ArtifactWorkspace.ArtifactWorkspace,
  ProjectionSnapshotQuery,
  OrchestrationEngineService,
  Crypto.Crypto,
];

export const ArtifactCreateTool = Tool.make("artifact_create", {
  description:
    "Render candidate versions of a component inline in the chat for the user to compare and accept. Use this whenever the user asks to see options, variations, or versions of a UI component instead of editing the file directly. Each variant must be a complete module that default-exports a React component renderable with no required props. Variants are written to a scratch directory and mounted by the project's dev server, so they may import from the project normally; the target file is left untouched until the user accepts one.",
  parameters: ArtifactCreateInput,
  success: ArtifactCreateResult,
  failure: ArtifactError,
  dependencies,
})
  .annotate(Tool.Title, "Show component variants")
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

export const ArtifactToolkit = Toolkit.make(ArtifactCreateTool);
