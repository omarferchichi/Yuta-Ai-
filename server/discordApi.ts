import type { DiscordGuild, ServerBlueprint } from '../src/types/discord.js';
import {
  computePermissionBitfield,
  formatCategoryDisplayName,
  formatChannelDisplayName,
} from '../src/lib/blueprint.js';
import { getEnvValue } from './env.js';

const DISCORD_API = 'https://discord.com/api/v10';
const MANAGE_GUILD_FLAG = 0x20n;
const ADMINISTRATOR_FLAG = 0x8n;

export function getBotInviteUrl(): string | null {
  const clientId = getEnvValue('DISCORD_CLIENT_ID');
  if (!clientId) return null;
  // Standard server builder + moderation permissions so Moderator/Support roles apply cleanly
  const permissions = computePermissionBitfield([
    'CREATE_INSTANT_INVITE',
    'KICK_MEMBERS',
    'BAN_MEMBERS',
    'MANAGE_CHANNELS',
    'MANAGE_GUILD',
    'VIEW_AUDIT_LOG',
    'ADD_REACTIONS',
    'VIEW_CHANNEL',
    'SEND_MESSAGES',
    'MANAGE_MESSAGES',
    'EMBED_LINKS',
    'ATTACH_FILES',
    'READ_MESSAGE_HISTORY',
    'CONNECT',
    'SPEAK',
    'STREAM',
    'MUTE_MEMBERS',
    'MOVE_MEMBERS',
    'MANAGE_ROLES',
    'MODERATE_MEMBERS',
  ]);
  const params = new URLSearchParams({
    client_id: clientId,
    scope: 'bot applications.commands',
    permissions,
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export async function fetchUserGuilds(accessToken: string): Promise<DiscordGuild[]> {
  const resp = await fetch(`${DISCORD_API}/users/@me/guilds`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!resp.ok) {
    if (resp.status === 401) {
      throw new Error('انتهت صلاحية جلسة Discord. سجّل الخروج ثم أعد ربط الحساب.');
    }
    throw new Error(`تعذر جلب السيرفرات من Discord (HTTP ${resp.status}).`);
  }

  const raw = (await resp.json()) as Array<{
    id: string;
    name: string;
    icon: string | null;
    owner: boolean;
    permissions: string;
  }>;

  return raw.map((g) => {
    let perms = 0n;
    try {
      perms = BigInt(g.permissions || '0');
    } catch {
      perms = 0n;
    }
    const canManage =
      g.owner || (perms & ADMINISTRATOR_FLAG) !== 0n || (perms & MANAGE_GUILD_FLAG) !== 0n;
    return {
      id: g.id,
      name: g.name,
      icon: g.icon,
      owner: g.owner,
      permissions: g.permissions,
      canManage,
    };
  });
}

async function discordBotRequest(
  path: string,
  token: string,
  options: RequestInit = {},
  attempt = 0,
): Promise<Response> {
  const resp = await fetch(`${DISCORD_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bot ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (resp.status === 429 && attempt < 4) {
    const body = (await resp.json().catch(() => ({}))) as { retry_after?: number };
    const waitMs = Math.min(8000, Math.ceil((body.retry_after || 1) * 1000) + 150);
    await new Promise((r) => setTimeout(r, waitMs));
    return discordBotRequest(path, token, options, attempt + 1);
  }

  return resp;
}

const DISCORD_CHANNEL_TYPE: Record<string, number> = {
  text: 0,
  voice: 2,
  announcement: 5,
  forum: 15,
};

export interface ApplyStepResult {
  kind: 'role' | 'category' | 'channel';
  name: string;
  status: 'created' | 'skipped' | 'error';
  message?: string;
}

export async function applyBlueprintToGuild(
  guildId: string,
  blueprint: ServerBlueprint,
): Promise<{
  guildName: string;
  rolesCreated: number;
  categoriesCreated: number;
  channelsCreated: number;
  steps: ApplyStepResult[];
}> {
  const botToken = getEnvValue('DISCORD_BOT_TOKEN');
  if (!botToken) {
    throw new Error('BOT_TOKEN_MISSING');
  }

  const guildResp = await discordBotRequest(`/guilds/${encodeURIComponent(guildId)}`, botToken);
  if (!guildResp.ok) {
    if (guildResp.status === 401) {
      throw new Error(
        'توكن البوت DISCORD_BOT_TOKEN غير صالح أو تم إعادة توليده. حدّث القيمة في المتغيرات البيئية.',
      );
    }
    if (guildResp.status === 404 || guildResp.status === 403) {
      throw new Error('البوت غير مضاف لهذا السيرفر أو لا يملك الصلاحيات الكافية.');
    }
    throw new Error(`فشل الاتصال بـ Discord API (${guildResp.status}).`);
  }
  const guildData = (await guildResp.json()) as { id: string; name: string };

  const existingRolesResp = await discordBotRequest(
    `/guilds/${encodeURIComponent(guildId)}/roles`,
    botToken,
  );
  const existingRoles = existingRolesResp.ok
    ? ((await existingRolesResp.json()) as Array<{ id: string; name: string }>)
    : [];

  const roleMap = new Map<string, string>();
  for (const r of existingRoles) {
    roleMap.set(r.name.toLowerCase(), r.id);
  }

  const steps: ApplyStepResult[] = [];
  let rolesCreated = 0;
  let categoriesCreated = 0;
  let channelsCreated = 0;

  // Create roles bottom-to-top
  for (const role of [...blueprint.roles].reverse()) {
    const displayName = role.emoji ? `${role.emoji}・${role.name}` : role.name;
    if (roleMap.has(displayName.toLowerCase()) || roleMap.has(role.name.toLowerCase())) {
      steps.push({ kind: 'role', name: displayName, status: 'skipped', message: 'موجود مسبقاً' });
      continue;
    }
    const colorInt = parseInt(role.color.replace('#', ''), 16) || 0;
    const createRoleResp = await discordBotRequest(
      `/guilds/${encodeURIComponent(guildId)}/roles`,
      botToken,
      {
        method: 'POST',
        body: JSON.stringify({
          name: displayName.slice(0, 100),
          permissions: computePermissionBitfield(role.permissions),
          color: colorInt,
          hoist: role.hoist,
          mentionable: role.mentionable,
        }),
      },
    );

    if (createRoleResp.ok) {
      const created = (await createRoleResp.json()) as { id: string; name: string };
      roleMap.set(displayName.toLowerCase(), created.id);
      roleMap.set(role.name.toLowerCase(), created.id);
      rolesCreated += 1;
      steps.push({ kind: 'role', name: displayName, status: 'created' });
    } else if (createRoleResp.status === 403) {
      // Bot cannot assign permissions higher than its own (e.g., ADMINISTRATOR for Owner/Admin).
      // Fallback safely by creating the role without elevated permissions so the server layout completes.
      const fallbackRoleResp = await discordBotRequest(
        `/guilds/${encodeURIComponent(guildId)}/roles`,
        botToken,
        {
          method: 'POST',
          body: JSON.stringify({
            name: displayName.slice(0, 100),
            permissions: '0',
            color: colorInt,
            hoist: role.hoist,
            mentionable: role.mentionable,
          }),
        },
      );
      if (fallbackRoleResp.ok) {
        const created = (await fallbackRoleResp.json()) as { id: string; name: string };
        roleMap.set(displayName.toLowerCase(), created.id);
        roleMap.set(role.name.toLowerCase(), created.id);
        rolesCreated += 1;
        steps.push({
          kind: 'role',
          name: displayName,
          status: 'created',
          message: 'تم الإنشاء بدون الصلاحيات العالية (اضبطها يدوياً من إعدادات السيرفر)',
        });
      } else {
        const errText = await fallbackRoleResp.text().catch(() => '');
        steps.push({
          kind: 'role',
          name: displayName,
          status: 'error',
          message: `HTTP ${fallbackRoleResp.status}: ${errText.slice(0, 120)}`,
        });
      }
    } else {
      const errText = await createRoleResp.text().catch(() => '');
      steps.push({
        kind: 'role',
        name: displayName,
        status: 'error',
        message: `HTTP ${createRoleResp.status}: ${errText.slice(0, 120)}`,
      });
    }
  }

  // @everyone role id equals guildId in Discord
  const everyoneId = guildId;

  // Create categories and channels
  for (const cat of blueprint.categories) {
    const catName = formatCategoryDisplayName(cat).slice(0, 100);
    const overwrites: Array<{ id: string; type: number; allow: string; deny: string }> = [];

    if (cat.isPrivate) {
      overwrites.push({
        id: everyoneId,
        type: 0,
        allow: '0',
        deny: computePermissionBitfield(['VIEW_CHANNEL']),
      });
      for (const allowedName of cat.allowedRoles || []) {
        const matchId = [...roleMap.entries()].find(([k]) =>
          k.includes(allowedName.toLowerCase()),
        )?.[1];
        if (matchId) {
          overwrites.push({
            id: matchId,
            type: 0,
            allow: computePermissionBitfield(['VIEW_CHANNEL', 'SEND_MESSAGES']),
            deny: '0',
          });
        }
      }
    }

    const catResp = await discordBotRequest(
      `/guilds/${encodeURIComponent(guildId)}/channels`,
      botToken,
      {
        method: 'POST',
        body: JSON.stringify({
          name: catName,
          type: 4, // GUILD_CATEGORY
          permission_overwrites: overwrites,
        }),
      },
    );

    if (!catResp.ok) {
      steps.push({
        kind: 'category',
        name: catName,
        status: 'error',
        message: `HTTP ${catResp.status}`,
      });
      continue;
    }

    const createdCat = (await catResp.json()) as { id: string };
    categoriesCreated += 1;
    steps.push({ kind: 'category', name: catName, status: 'created' });

    for (const ch of cat.channels) {
      const chName = formatChannelDisplayName(ch).slice(0, 100);
      const chOverwrites = [...overwrites];
      if (ch.readOnly && !cat.isPrivate) {
        chOverwrites.push({
          id: everyoneId,
          type: 0,
          allow: computePermissionBitfield(['VIEW_CHANNEL', 'READ_MESSAGE_HISTORY']),
          deny: computePermissionBitfield(['SEND_MESSAGES']),
        });
      }

      const chBody: Record<string, unknown> = {
        name: chName,
        type: DISCORD_CHANNEL_TYPE[ch.type] ?? 0,
        parent_id: createdCat.id,
        permission_overwrites: chOverwrites,
      };
      if (ch.type !== 'voice') {
        if (ch.topic) chBody['topic'] = ch.topic.slice(0, 1024);
        if (ch.slowmodeSeconds) chBody['rate_limit_per_user'] = ch.slowmodeSeconds;
        if (ch.nsfw) chBody['nsfw'] = true;
      } else if (ch.userLimit) {
        chBody['user_limit'] = ch.userLimit;
      }

      const chResp = await discordBotRequest(
        `/guilds/${encodeURIComponent(guildId)}/channels`,
        botToken,
        {
          method: 'POST',
          body: JSON.stringify(chBody),
        },
      );

      if (chResp.ok) {
        const createdCh = (await chResp.json().catch(() => null)) as { id?: string } | null;
        channelsCreated += 1;
        steps.push({ kind: 'channel', name: chName, status: 'created' });
        if (createdCh?.id && ch.type !== 'voice' && ch.type !== 'forum') {
          await postChannelExtras(createdCh.id, ch, guildData.name, botToken);
        }
      } else if (
        chResp.status === 400 &&
        (ch.type === 'announcement' || ch.type === 'forum')
      ) {
        // Non-Community Discord servers reject Announcement (5) and Forum (15) channels.
        const fallbackResp = await discordBotRequest(
          `/guilds/${encodeURIComponent(guildId)}/channels`,
          botToken,
          {
            method: 'POST',
            body: JSON.stringify({
              ...chBody,
              type: 0,
            }),
          },
        );
        if (fallbackResp.ok) {
          const fallbackCh = (await fallbackResp.json().catch(() => null)) as { id?: string } | null;
          channelsCreated += 1;
          steps.push({
            kind: 'channel',
            name: chName,
            status: 'created',
            message: 'تم الإنشاء كقناة نصية لأن وضع المجتمع (Community) غير مفعّل',
          });
          if (fallbackCh?.id && ch.type === 'announcement') {
            await postChannelExtras(fallbackCh.id, ch, guildData.name, botToken);
          }
        } else {
          const errText = await fallbackResp.text().catch(() => '');
          steps.push({
            kind: 'channel',
            name: chName,
            status: 'error',
            message: `HTTP ${fallbackResp.status}: ${errText.slice(0, 100)}`,
          });
        }
      } else {
        const errText = await chResp.text().catch(() => '');
        steps.push({
          kind: 'channel',
          name: chName,
          status: 'error',
          message: `HTTP ${chResp.status}: ${errText.slice(0, 100)}`,
        });
      }
    }
  }

  return {
    guildName: guildData.name,
    rolesCreated,
    categoriesCreated,
    channelsCreated,
    steps,
  };
}

async function postChannelExtras(
  channelId: string,
  ch: ServerBlueprint['categories'][number]['channels'][number],
  guildName: string,
  botToken: string,
): Promise<void> {
  const safeHex = (hex?: string) => {
    const parsed = parseInt((hex || '#5865F2').replace('#', ''), 16);
    return Number.isFinite(parsed) ? parsed : 0x5865f2;
  };
  const isHttp = (u?: string) => Boolean(u && /^https?:\/\/\S+$/i.test(u));

  // Welcome card preview message inside welcome room
  if (ch.welcomeCard?.enabled) {
    const embed: Record<string, unknown> = {
      title: ch.welcomeCard.title || `أهلاً بك في ${guildName}!`,
      description: (ch.welcomeCard.message || '')
        .replaceAll('{server}', guildName)
        .replaceAll('{memberCount}', '1')
        .slice(0, 4000),
      color: safeHex(ch.welcomeCard.accentColor),
    };
    if (isHttp(ch.welcomeCard.backgroundImageUrl)) {
      embed['image'] = { url: ch.welcomeCard.backgroundImageUrl };
    }
    if (ch.welcomeCard.footerText) {
      embed['footer'] = { text: ch.welcomeCard.footerText.slice(0, 200) };
    }
    await discordBotRequest(`/channels/${encodeURIComponent(channelId)}/messages`, botToken, {
      method: 'POST',
      body: JSON.stringify({ embeds: [embed] }),
    }).catch(() => {});
  }

  // Room add-ons
  for (const addon of (ch.addons || []).slice(0, 5)) {
    if (addon.type === 'embed') {
      const embed: Record<string, unknown> = {
        description: (addon.content || '').slice(0, 4000),
        color: safeHex(addon.color),
      };
      if (addon.title) embed['title'] = addon.title.slice(0, 256);
      if (isHttp(addon.imageUrl)) embed['image'] = { url: addon.imageUrl };
      if (addon.footerText) embed['footer'] = { text: addon.footerText.slice(0, 200) };
      await discordBotRequest(`/channels/${encodeURIComponent(channelId)}/messages`, botToken, {
        method: 'POST',
        body: JSON.stringify({ embeds: [embed] }),
      }).catch(() => {});
    } else if (addon.type === 'message' && addon.content.trim()) {
      await discordBotRequest(`/channels/${encodeURIComponent(channelId)}/messages`, botToken, {
        method: 'POST',
        body: JSON.stringify({
          content: addon.content.replaceAll('{server}', guildName).slice(0, 1900),
        }),
      }).catch(() => {});
    } else if (addon.type === 'button_link' && addon.buttonLabel && isHttp(addon.buttonUrl)) {
      await discordBotRequest(`/channels/${encodeURIComponent(channelId)}/messages`, botToken, {
        method: 'POST',
        body: JSON.stringify({
          content: (addon.content || addon.title || 'وصول سريع:').slice(0, 1900),
          components: [
            {
              type: 1,
              components: [
                {
                  type: 2,
                  style: 5,
                  label: addon.buttonLabel.slice(0, 80),
                  url: addon.buttonUrl,
                },
              ],
            },
          ],
        }),
      }).catch(() => {});
    }
  }
}
