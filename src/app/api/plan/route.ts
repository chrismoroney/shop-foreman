import { handlePlan } from "@/server/plan-handler";

export const POST = (request: Request): Promise<Response> => handlePlan(request);
