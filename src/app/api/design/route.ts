import { handleDesign } from "@/server/design-handler";

export const POST = (request: Request): Promise<Response> => handleDesign(request);
