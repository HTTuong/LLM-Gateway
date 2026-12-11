import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PromptStore, parsePrompt, renderTemplate } from './prompt-loader.js';

describe('parsePrompt', () => {
  it('reads version, system and user sections', () => {
    const p = parsePrompt(
      '---\nversion: x.v1\n---\n\n# System\n\nBe brief.\n\n# User\n\nHi {{name}}\n',
    );
    expect(p).toEqual({
      version: 'x.v1',
      output: 'text',
      system: 'Be brief.',
      user: 'Hi {{name}}',
    });
  });

  it('reads the output mode', () => {
    const p = parsePrompt('---\nversion: x.v2\noutput: json_schema\n---\n# User\nhi');
    expect(p.output).toBe('json_schema');
    expect(() => parsePrompt('---\nversion: x.v3\noutput: yaml\n---\n# User\nhi')).toThrow(
      /output mode/,
    );
  });

  it('rejects a file without front matter', () => {
    expect(() => parsePrompt('# User\nhi')).toThrow(/front matter/);
  });
});

describe('renderTemplate', () => {
  it('fills placeholders', () => {
    expect(renderTemplate('Hi {{name}}', { name: 'Ada' })).toBe('Hi Ada');
  });

  it('throws on a missing variable', () => {
    expect(() => renderTemplate('Hi {{name}}', {})).toThrow(/name/);
  });
});

describe('PromptStore', () => {
  const store = new PromptStore(resolve(import.meta.dirname, '../../../../prompts'));

  it('loads the real triage.v1 prompt', () => {
    const p = store.get('triage.v1');
    expect(p.version).toBe('triage.v1');
    expect(p.system).toContain('general_inquiry');
    expect(p.user).toContain('{{ticket}}');
  });

  it('rejects path traversal in the version', () => {
    expect(() => store.get('../secret')).toThrow(/Invalid prompt version/);
  });
});
