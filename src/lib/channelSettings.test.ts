import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countChannelCustomizations,
  createDefaultAddon,
  createDefaultWelcomeCard,
  formatTemplateText,
  sanitizeChannelAddons,
  sanitizeMediaUrl,
  sanitizeWelcomeCard,
} from './channelSettings.ts';
import { generateDiscordJsDeployScript, normalizeBlueprint } from './blueprint.ts';

test('sanitizeMediaUrl allows https and raster image data URLs and blocks javascript or svg', () => {
  assert.equal(sanitizeMediaUrl('https://example.com/banner.png'), 'https://example.com/banner.png');
  assert.equal(
    sanitizeMediaUrl('data:image/png;base64,iVBORw0KGgo='),
    'data:image/png;base64,iVBORw0KGgo=',
  );
  assert.equal(sanitizeMediaUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeMediaUrl('   '), '');
});

test('formatTemplateText substitutes {user}, {server}, and {memberCount}', () => {
  const out = formatTemplateText('أهلاً {user} في {server} (#{memberCount})', {
    userName: 'Ahmed',
    serverName: 'Apex Arena',
    memberCount: 250,
  });
  assert.equal(out, 'أهلاً @Ahmed في Apex Arena (#250)');
});

test('sanitizeWelcomeCard & sanitizeChannelAddons preserve valid fields and strip unsafe URLs', () => {
  const card = sanitizeWelcomeCard({
    ...createDefaultWelcomeCard('My Guild'),
    backgroundImageUrl: 'javascript:bad()',
    accentColor: '#7c3aed',
  });
  assert.ok(card);
  assert.equal(card.accentColor, '#7C3AED');
  assert.equal(card.backgroundImageUrl, undefined);
  assert.equal(card.showMemberAvatar, true);

  const addons = sanitizeChannelAddons([
    { ...createDefaultAddon('embed'), imageUrl: 'https://cdn.example.com/pic.jpg' },
    { ...createDefaultAddon('button_link'), buttonUrl: 'javascript:x()' },
  ]);
  assert.ok(addons);
  assert.equal(addons.length, 2);
  assert.equal(addons[0].imageUrl, 'https://cdn.example.com/pic.jpg');
  assert.equal(addons[1].buttonUrl, undefined);
});

test('countChannelCustomizations counts enabled welcomeCard and addons', () => {
  assert.equal(
    countChannelCustomizations({
      id: 'c1',
      name: 'welcome',
      type: 'text',
      welcomeCard: createDefaultWelcomeCard('Test'),
      addons: [createDefaultAddon('embed'), createDefaultAddon('auto_react')],
    }),
    3,
  );
  assert.equal(
    countChannelCustomizations({
      id: 'c2',
      name: 'general',
      type: 'text',
      welcomeCard: { ...createDefaultWelcomeCard('Test'), enabled: false },
      addons: [],
    }),
    0,
  );
});

test('normalizeBlueprint and generateDiscordJsDeployScript preserve nsfw, welcomeCard, and addons', () => {
  const bp = normalizeBlueprint({
    name: 'Room Test',
    serverType: 'community',
    roles: [],
    categories: [
      {
        id: 'cat-1',
        name: 'INFO',
        channels: [
          {
            id: 'ch-1',
            name: 'welcome',
            type: 'text',
            nsfw: true,
            welcomeCard: {
              ...createDefaultWelcomeCard('Room Test'),
              backgroundImageUrl: 'https://example.com/bg.png',
            },
            addons: [createDefaultAddon('embed')],
          },
        ],
      },
    ],
  });

  const ch = bp.categories[0].channels[0];
  assert.equal(ch.nsfw, true);
  assert.equal(ch.welcomeCard?.enabled, true);
  assert.equal(ch.welcomeCard?.backgroundImageUrl, 'https://example.com/bg.png');
  assert.equal(ch.addons?.length, 1);

  const script = generateDiscordJsDeployScript(bp);
  assert.match(script, /welcomeCard/);
  assert.match(script, /addons/);
  assert.match(script, /nsfw/);
});
