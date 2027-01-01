import { handleBrief } from "@/server/brief-handler";

export const POST = (request: Request): Promise<Response> => handleBrief(request);
