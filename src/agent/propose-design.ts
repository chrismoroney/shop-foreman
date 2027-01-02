import { DesignProposal } from "@/domain/schema";
import { parseOutput } from "./parse-output";
import type {
  CallOptions,
  ModelProvider,
  ProposeDesignRequest,
  ProviderResult,
} from "./provider";

/** One proposal or revision, parsed. Whether the design is any good is for the checks. */
export async function proposeDesign(
  provider: ModelProvider,
  request: ProposeDesignRequest,
  options?: CallOptions,
): Promise<ProviderResult<DesignProposal>> {
  return parseOutput(await provider.proposeDesign(request, options), DesignProposal);
}
