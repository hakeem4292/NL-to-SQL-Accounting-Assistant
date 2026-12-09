export const LLM_CLIENT = Symbol('LLM_CLIENT');

export interface LlmSqlRequest {
  systemPrompt: string;
  userPrompt: string;
}

export interface LlmAnswerRequest {
  systemPrompt: string;
  userPrompt: string;
}

/**
 * Thin provider-agnostic LLM interface.
 * Implementations must validate or return raw text for Zod parsing by QueryService.
 */
export interface LlmClient {
  generateSql(request: LlmSqlRequest): Promise<unknown>;
  repairSql(request: LlmSqlRequest): Promise<unknown>;
  generateAnswer(request: LlmAnswerRequest): Promise<string>;
}
