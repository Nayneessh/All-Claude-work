import { describe, expect, it } from 'vitest';
import { neutral } from './aiClient';

describe('what a failed AI request says', () => {
  it('known kinds get plain words that name no service and no model', () => {
    for (const code of ['no_key', 'bad_key', 'no_credit', 'no_endpoint', 'quota', 'busy', 'timeout', 'rate', 'bad_answer', 'too_long', 'upstream', 'network']) expect(neutral(code, 'The OpenRouter key on the server was refused — the model was nvidia/nemotron-3.5-super-vl:free'), code).not.toMatch(/openrouter|nvidia|nemotron|:free|model was/i);
  });
  it('an unknown kind shows the server\'s words with any service or model name taken out', () => {
    const s = neutral('something_new', 'The model service did not answer; tried nvidia/nemotron-3.5-super-vl:free, z-ai/glm-5.3:free and OpenRouter, Claude, GPT-5 and gemma-4-31b'); expect(s).not.toMatch(/openrouter|nvidia|nemotron|glm|claude|gpt|gemma|:free/i); expect(s.length).toBeGreaterThan(10);
  });
  it('nothing at all becomes the generic line', () => { expect(neutral('odd')).toMatch(/did not answer/); });
});
