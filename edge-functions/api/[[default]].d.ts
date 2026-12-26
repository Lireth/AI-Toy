export interface EdgeFunctionContext {
  request: Request;
  env?: Record<string, unknown>;
}

export function onRequest(context: EdgeFunctionContext): Promise<Response>;
