export type BotCommandCategory = 'moderation' | 'utility' | 'fun';

export interface BotCommand {
  id: string;
  name: string; // lowercase slash command without "/"
  description: string;
  reply: string; // supports {user} and {server}
  category: BotCommandCategory;
  staffOnly: boolean;
  enabled: boolean;
  cooldownSeconds: number;
}

export interface GameBlueprintItem {
  id: string;
  command: string;
  emoji: string;
  titleAr: string;
  titleEn: string;
  summary: string;
  players: string;
  accent: string;
  exampleOutput: string;
}

export const COMMAND_CATEGORY_META: Record<
  BotCommandCategory,
  { labelAr: string; color: string; bg: string }
> = {
  moderation: {
    labelAr: 'إدارة وحماية',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.12)',
  },
  utility: {
    labelAr: 'تنظيم ومساعدة',
    color: '#5865F2',
    bg: 'rgba(88, 101, 242, 0.14)',
  },
  fun: {
    labelAr: 'ترفيه ومجتمع',
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.12)',
  },
};

export const DEFAULT_BOT_COMMANDS: BotCommand[] = [
  {
    id: 'cmd-help',
    name: 'help',
    description: 'يعرض قائمة أوامر السيرفر بطريقة مرتبة',
    reply: 'أهلاً {user}! هذه أهم الأوامر في {server}: `/rules` للقوانين، `/ticket` للدعم الفني، `/serverinfo` لمعلومات السيرفر، `/poll` للتصويت.',
    category: 'utility',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 5,
  },
  {
    id: 'cmd-rules',
    name: 'rules',
    description: 'يعرض قوانين السيرفر باختصار داخل الشات',
    reply: '📜 **قوانين {server}**\n1) احترم جميع الأعضاء وتجنّب السب أو الإساءة.\n2) يُمنع السبام أو الإعلانات الخارجية بدون إذن.\n3) استخدم كل قناة في تخصصها الصحيح.',
    category: 'utility',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 10,
  },
  {
    id: 'cmd-welcome',
    name: 'welcome',
    description: 'يرسل رسالة ترحيب سريعة للأعضاء الجدد',
    reply: '👋 أهلاً وسهلاً بك يا {user} في **{server}**! يسعدنا انضمامك، لا تنسَ قراءة القوانين واختيار رتبك.',
    category: 'utility',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 5,
  },
  {
    id: 'cmd-ticket',
    name: 'ticket',
    description: 'يوجه العضو لفتح تذكرة دعم فني مع الإدارة',
    reply: '🎫 مرحباً {user}! لفتح تذكرة دعم فني خاصة مع فريق الإدارة في **{server}**، توجّه إلى قناة التذاكر واضغط زر الفتح.',
    category: 'utility',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 15,
  },
  {
    id: 'cmd-serverinfo',
    name: 'serverinfo',
    description: 'يعرض ملخصاً سريعاً عن السيرفر وعدد الأعضاء',
    reply: 'ℹ️ **معلومات {server}** — أهلاً {user}، السيرفر منظم وجاهز لاستقبال الأعضاء! استخدم `/help` لاستكشاف جميع الأوامر.',
    category: 'utility',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 10,
  },
  {
    id: 'cmd-warn',
    name: 'warn',
    description: 'تنبيه إداري رسمي للأعضاء المخالفين للقوانين',
    reply: '⚠️ **تنبيه إداري** — تم تسجيل ملاحظة من فريق الإدارة في **{server}** بواسطة {user}. يرجى الالتزام بالقوانين لتجنّب العقوبات.',
    category: 'moderation',
    staffOnly: true,
    enabled: true,
    cooldownSeconds: 3,
  },
  {
    id: 'cmd-poll',
    name: 'poll',
    description: 'يطلق تصويتاً سريعاً داخل القناة الحالية',
    reply: '📊 **تصويت جديد في {server}** (بدأه {user}): تفاعل بـ ✅ للموافقة أو ❌ للرفض!',
    category: 'fun',
    staffOnly: false,
    enabled: true,
    cooldownSeconds: 10,
  },
  {
    id: 'cmd-giveaway',
    name: 'giveaway',
    description: 'يعلن عن مسابقة أو سحب جوائز للأعضاء',
    reply: '🎉 **سحب جديد في {server}!** تفاعل بـ 🎉 للمشاركة في السحب الذي أعلنه {user}. بالتوفيق للجميع!',
    category: 'fun',
    staffOnly: true,
    enabled: false,
    cooldownSeconds: 30,
  },
];

export const GAME_BLUEPRINTS: GameBlueprintItem[] = [
  {
    id: 'game-xo',
    command: '/xo',
    emoji: '❌',
    titleAr: 'إكس أو (XO)',
    titleEn: 'Tic-Tac-Toe',
    summary: 'تحدّى أي عضو في لوحة 3×3 بأزرار تفاعلية مباشرة داخل قناة الديسكورد.',
    players: 'لاعِبان',
    accent: '#5865F2',
    exampleOutput: 'تحدي إكس أو: أحمد ضد سارة — الدور على أحمد',
  },
  {
    id: 'game-trivia',
    command: '/trivia',
    emoji: '🧠',
    titleAr: 'مسابقة الأسئلة',
    titleEn: 'Trivia Quiz',
    summary: 'أسئلة ثقافة عامة وألعاب مع عدّاد زمني ونقاط تتصدر قائمة السيرفر.',
    players: 'جماعية',
    accent: '#8B5CF6',
    exampleOutput: 'سؤال (15 ثانية): ما هي أكبر دولة عربية مساحةً؟',
  },
  {
    id: 'game-guess',
    command: '/guess',
    emoji: '🔢',
    titleAr: 'خمن الرقم',
    titleEn: 'Guess Number',
    summary: 'يختار البوت رقماً سرياً وعلى الأعضاء تخمينه بتلميحات «أكبر» أو «أصغر».',
    players: 'فردية / جماعية',
    accent: '#38BDF8',
    exampleOutput: 'الرقم السري بين 1 و 100 — محاولتك الأولى؟',
  },
  {
    id: 'game-rps',
    command: '/rps',
    emoji: '✊',
    titleAr: 'حجر ورقة مقص',
    titleEn: 'Rock Paper Scissors',
    summary: 'مباراة سريعة وخفيفة بأزرار فورية ضد البوت أو ضد صديقك في السيرفر.',
    players: '1–2 لاعبين',
    accent: '#10B981',
    exampleOutput: 'اختر حركتك: [حجر] [ورقة] [مقص]',
  },
  {
    id: 'game-wheel',
    command: '/wheel',
    emoji: '🎡',
    titleAr: 'عجلة الحظ والسحوبات',
    titleEn: 'Lucky Wheel',
    summary: 'أضف أسماء الأعضاء أو الجوائز ودَع البوت يختار الفائز عشوائياً بشفافية.',
    players: 'للسيرفر كامل',
    accent: '#F59E0B',
    exampleOutput: 'دارت العجلة... الفائز اليوم هو عمر!',
  },
  {
    id: 'game-scramble',
    command: '/scramble',
    emoji: '🔤',
    titleAr: 'ترتيب الكلمات',
    titleEn: 'Word Scramble',
    summary: 'يبعثر البوت حروف كلمة عربية أو إنجليزية وأول من يكتبها صحيحة يفوز بنقطة.',
    players: 'جماعية',
    accent: '#EC4899',
    exampleOutput: 'رتّب الحروف التالية: (د - س - ي - ر - و - ك - ر)',
  },
];

export function slugifyCommandName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned.slice(0, 32);
}

export function formatCommandPreview(
  reply: string,
  userName: string,
  serverName: string,
): string {
  return reply
    .replaceAll('{user}', `@${userName}`)
    .replaceAll('{server}', serverName || 'سيرفرك');
}

export function generateSlashCommandsBotScript(
  commands: BotCommand[],
  serverName: string,
): string {
  const enabled = commands
    .filter((c) => c.enabled && slugifyCommandName(c.name))
    .map((c) => ({
      name: slugifyCommandName(c.name),
      description: (c.description || 'أمر مخصص').slice(0, 100),
      reply: c.reply || 'تم تنفيذ الأمر بنجاح.',
      staffOnly: Boolean(c.staffOnly),
      cooldownSeconds: Math.max(0, Math.min(300, Math.round(c.cooldownSeconds || 0))),
    }));

  return `// ${serverName || 'Discord AI Builder'} — Bot Slash Commands (discord.js v14)
// التشغيل: npm install discord.js dotenv
// متغيرات البيئة المطلوبة: DISCORD_BOT_TOKEN و DISCORD_CLIENT_ID
// اختياري للتفعيل الفوري على سيرفر واحد: TARGET_GUILD_ID
import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';

const COMMANDS = ${JSON.stringify(enabled, null, 2)};

const token = process.env.DISCORD_BOT_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.TARGET_GUILD_ID;

if (!token || !clientId) {
  console.error('Missing DISCORD_BOT_TOKEN or DISCORD_CLIENT_ID');
  process.exit(1);
}

const slashBuilders = COMMANDS.map((cmd) => {
  const b = new SlashCommandBuilder()
    .setName(cmd.name)
    .setDescription(cmd.description);
  if (cmd.staffOnly) {
    b.setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages);
  }
  return b.toJSON();
});

const rest = new REST({ version: '10' }).setToken(token);
const commandMap = new Map(COMMANDS.map((c) => [c.name, c]));
const cooldowns = new Map();

async function registerCommands() {
  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);
  await rest.put(route, { body: slashBuilders });
  console.log(\`Registered \${slashBuilders.length} slash commands.\`);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('ready', async () => {
  console.log(\`Bot online as \${client.user.tag}\`);
  await registerCommands().catch((err) => console.error('Register error:', err));
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const cmd = commandMap.get(interaction.commandName);
  if (!cmd) return;

  if (cmd.cooldownSeconds > 0) {
    const key = \`\${cmd.name}:\${interaction.user.id}\`;
    const now = Date.now();
    const until = cooldowns.get(key) || 0;
    if (until > now) {
      const left = Math.ceil((until - now) / 1000);
      await interaction.reply({
        content: \`انتظر \${left} ثانية قبل إعادة استخدام الأمر.\`,
        ephemeral: true,
      });
      return;
    }
    cooldowns.set(key, now + cmd.cooldownSeconds * 1000);
  }

  const replyText = cmd.reply
    .replaceAll('{user}', \`<@\${interaction.user.id}>\`)
    .replaceAll('{server}', interaction.guild?.name || 'السيرفر');

  await interaction.reply({ content: replyText, ephemeral: cmd.staffOnly });
});

client.login(token);
`;
}
