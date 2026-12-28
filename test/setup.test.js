import test from 'node:test';
import assert from 'node:assert/strict';
import { characters } from '../scripts/setup.mjs';

test('reads the character list with all of its quoting styles', () => {
  const yml = "PostProcess:\n  character_dict:\n  - '!'\n  - '\"'\n  - $\n  - ''''\n  - \"\\u3000\"\n  - 剣\n  - \"\\xA0\"\n  name: CTCLabelDecode\n";
  assert.deepEqual(characters(yml), ['!', '"', '$', "'", '\u3000', '剣', '\u00a0', ' ']);
});
