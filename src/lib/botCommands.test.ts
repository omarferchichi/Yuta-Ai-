import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOT_COMMANDS,
  formatCommandPreview,
  generateSlashCommandsBotScript,
  slugifyCommandName,
} from './botCommands.ts';

test('slugifyCommandName strips slashes, spaces, and invalid characters', () => {
  assert.equal(slugifyCommandName('/My Cool_Cmd!'), 'my-cool_cmd');
  assert.equal(slugifyCommandName('  /RULES  '), 'rules');
  assert.equal(slugifyCommandName('أمر'), '');
});

test('formatCommandPreview replaces user and server placeholders', () => {
  const out = formatCommandPreview('أهلاً {user} في {server}', 'Ahmed', 'Apex');
  assert.equal(out, 'أهلاً @Ahmed في Apex');
});

test('generateSlashCommandsBotScript includes only enabled commands', () => {
  const script = generateSlashCommandsBotScript(DEFAULT_BOT_COMMANDS, 'Apex');
  assert.ok(script.includes('"name": "rules"'));
  assert.ok(script.includes('"name": "help"'));
  // giveaway is disabled by default
  assert.ok(!script.includes('"name": "giveaway"'));
  assert.ok(script.includes('Routes.applicationCommands'));
});
