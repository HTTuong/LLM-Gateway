import { TRIAGE_CATEGORIES, type TriageCategory } from '@llm-gateway/shared';
import { type LlmClient, type LlmRequest, type LlmResponse } from './llm.types.js';

export type MockResponder = (request: LlmRequest, callIndex: number) => string | Error;

/** Rough token estimate for the mock only. Real adapters always use provider usage counts. */
function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

const KEYWORDS: Array<[TriageCategory, RegExp]> = [
  ['account_access', /password|log ?in|sign ?in|2fa|two-factor|locked|hacked|salasana|kirjaudu/i],
  ['refund_return', /refund|return|exchange|palautus|hyvitys/i],
  ['billing', /charge|invoice|bill|payment|paid twice|lasku|maksu|veloit/i],
  ['shipping_delivery', /deliver|shipping|tracking|package|parcel|toimitus|paketti/i],
  ['technical_issue', /error|crash|bug|broken|not working|500|timeout|virhe|ei toimi/i],
];

/** Deterministic keyword triage, used when LLM_PROVIDER=mock (CI, local demos). */
export function heuristicTriage(ticket: string): string {
  const category = KEYWORDS.find(([, re]) => re.test(ticket))?.[0] ?? TRIAGE_CATEGORIES[5];
  const priority = /urgent|asap|immediately|hacked|!!|heti|kiire/i.test(ticket)
    ? 'high'
    : category === 'general_inquiry'
      ? 'low'
      : 'medium';
  return JSON.stringify({
    category,
    priority,
    summary: `Customer ticket about ${category.replaceAll('_', ' ')}.`,
    next_action: 'Review the ticket and reply to the customer.',
  });
}

function lastUserTicket(request: LlmRequest): string {
  const first = request.messages[0]?.content ?? '';
  const match = /<ticket>\n?([\s\S]*?)\n?<\/ticket>/.exec(first);
  return match?.[1] ?? first;
}

/**
 * In-process fake LLM. Tests pass a responder to script exact outputs or errors;
 * without one it answers with the keyword heuristic. Every call is recorded.
 */
export class MockLlmClient implements LlmClient {
  readonly provider = 'mock';
  readonly calls: LlmRequest[] = [];

  constructor(private readonly responder?: MockResponder) {}

  complete(request: LlmRequest): Promise<LlmResponse> {
    const index = this.calls.length;
    this.calls.push(request);
    const out = this.responder
      ? this.responder(request, index)
      : heuristicTriage(lastUserTicket(request));
    if (out instanceof Error) return Promise.reject(out);
    request.onToken?.(out);

    const inputText = request.system + request.messages.map((m) => m.content).join('\n');
    return Promise.resolve({
      text: out,
      model: request.model,
      usage: { inputTokens: estimateTokens(inputText), outputTokens: estimateTokens(out) },
      stopReason: 'end_turn',
      ttftMs: 0,
    });
  }
}
