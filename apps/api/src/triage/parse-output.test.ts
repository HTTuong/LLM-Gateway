import { describe, expect, it } from 'vitest';
import { parseTriageOutput } from './parse-output.js';

const valid = {
  category: 'billing',
  priority: 'high',
  summary: 'Charged twice.',
  next_action: 'Refund the duplicate charge.',
};

describe('parseTriageOutput', () => {
  it('parses a plain JSON reply', () => {
    expect(parseTriageOutput(JSON.stringify(valid))).toEqual({ ok: true, value: valid });
  });

  it('tolerates code fences and surrounding text', () => {
    const reply = 'Here you go:\n```json\n' + JSON.stringify(valid) + '\n```';
    expect(parseTriageOutput(reply)).toEqual({ ok: true, value: valid });
  });

  it('reports a reply with no JSON', () => {
    expect(parseTriageOutput('I cannot help with that.')).toEqual({
      ok: false,
      error: 'Reply contains no JSON object.',
    });
  });

  it('reports malformed JSON', () => {
    const out = parseTriageOutput('{"category": "billing",}');
    expect(out.ok).toBe(false);
    expect(!out.ok && out.error).toMatch(/not valid JSON/);
  });

  it('reports schema violations with the failing path', () => {
    const out = parseTriageOutput(JSON.stringify({ ...valid, priority: 'urgent' }));
    expect(out.ok).toBe(false);
    expect(!out.ok && out.error).toMatch(/priority/);
  });
});
