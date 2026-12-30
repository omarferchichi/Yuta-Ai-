import { GoogleGenAI } from '@google/genai';
import type {
  DesignStyle,
  NamingLanguage,
  ServerBlueprint,
  ServerTypeId,
} from '../src/types/discord.js';
import { normalizeBlueprint } from '../src/lib/blueprint.js';
import { getEnvValue } from './env.js';

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_GEMINI_MODEL = 'gemini-flash-latest';

// Vercel functions cap out at 60s; keep each upstream attempt well below that so
// the route always gets a chance to answer with JSON instead of a platform 504.
const GEMINI_REQUEST_TIMEOUT_MS = 20_000;
const GEMINI_TOTAL_BUDGET_MS = 45_000;

let cachedClient: GoogleGenAI | null = null;

function getModelId(): string {
  return getEnvValue('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL;
}

function isGeminiAuthError(raw: string): boolean {
  return /api[ _-]?key|401|403|permission_denied|unauthenticated|invalid.*key/i.test(raw);
}

async function createFastInteraction(
  ai: GoogleGenAI,
  params: Omit<
    Parameters<GoogleGenAI['interactions']['create']>[0],
    'model' | 'generation_config' | 'store' | 'stream'
  >,
) {
  const primaryModel = getModelId();
  const candidates =
    primaryModel === FALLBACK_GEMINI_MODEL
      ? [primaryModel]
      : [primaryModel, FALLBACK_GEMINI_MODEL];

  const startedAt = Date.now();

  let lastError: unknown;
  for (const [index, model] of candidates.entries()) {
    if (index > 0 && Date.now() - startedAt > GEMINI_TOTAL_BUDGET_MS) {
      break;
    }
    try {
      return await ai.interactions.create({
        ...params,
        model,
        store: false,
        stream: false,
        generation_config: {
          thinking_level: 'minimal',
        },
      } as Parameters<GoogleGenAI['interactions']['create']>[0] & { stream: false });
    } catch (err) {
      lastError = err;
      const raw = err instanceof Error ? err.message : String(err);
      // Bad credentials fail the same way on every model, so stop immediately.
      if (isGeminiAuthError(raw)) {
        throw err;
      }
    }
  }
  throw lastError;
}

function getAiClient(): GoogleGenAI {
  const apiKey = getEnvValue('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error(
      'لم يتم ضبط مفتاح GEMINI_API_KEY في المتغيرات البيئية. أضفه ثم أعد نشر المشروع.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        // The SDK defaults to 5 hidden retries with backoff, which can exceed
        // the function timeout; we handle retries ourselves by switching models.
        timeout: GEMINI_REQUEST_TIMEOUT_MS,
        retryOptions: { attempts: 1 },
      },
    });
  }
  return cachedClient;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getEnvValue('GEMINI_API_KEY'));
}

function toFriendlyGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (/timeout|504|deadline|aborted/i.test(raw)) {
    return new Error(
      'استغرق الذكاء الاصطناعي وقتاً أطول من اللازم. جرّب وصفاً أقصر وأعد المحاولة.',
    );
  }
  if (isGeminiAuthError(raw)) {
    return new Error(
      'مفتاح GEMINI_API_KEY غير صالح أو غير مفعّل. تحقق من قيمته في المتغيرات البيئية.',
    );
  }
  if (/model|404|not[ _-]?found/i.test(raw)) {
    return new Error(`تعذر استخدام نموذج Gemini "${getModelId()}". ${raw}`);
  }
  return new Error(`فشل الاتصال بخدمة الذكاء الاصطناعي: ${raw}`);
}

const BLUEPRINT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Professional Discord server name' },
    iconEmoji: { type: 'string', description: 'Single emoji representing the server' },
    accentColor: { type: 'string', description: 'Hex color like #5865F2' },
    description: { type: 'string', description: 'Concise Arabic summary of this server architecture' },
    welcomeMessage: { type: 'string', description: 'Welcome message in Arabic for new members' },
    rules: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 6 concise Arabic server rules',
    },
    roles: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          emoji: { type: 'string' },
          color: { type: 'string', description: 'Hex color e.g. #F59E0B' },
          hoist: { type: 'boolean' },
          mentionable: { type: 'boolean' },
          position: { type: 'integer' },
          description: { type: 'string' },
          group: { type: 'string', enum: ['staff', 'vip', 'member', 'level', 'color', 'game', 'bot'] },
          permissions: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'ADMINISTRATOR',
                'MANAGE_GUILD',
                'MANAGE_ROLES',
                'MANAGE_CHANNELS',
                'KICK_MEMBERS',
                'BAN_MEMBERS',
                'MODERATE_MEMBERS',
                'MANAGE_MESSAGES',
                'VIEW_AUDIT_LOG',
                'VIEW_CHANNEL',
                'SEND_MESSAGES',
                'EMBED_LINKS',
                'ATTACH_FILES',
                'ADD_REACTIONS',
                'READ_MESSAGE_HISTORY',
                'CONNECT',
                'SPEAK',
                'STREAM',
                'MUTE_MEMBERS',
                'MOVE_MEMBERS',
                'CREATE_INSTANT_INVITE',
              ],
            },
          },
        },
        required: ['name', 'color', 'hoist', 'position', 'permissions'],
      },
    },
    categories: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          emoji: { type: 'string' },
          isPrivate: { type: 'boolean' },
          allowedRoles: { type: 'array', items: { type: 'string' } },
          channels: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                emoji: { type: 'string' },
                type: { type: 'string', enum: ['text', 'voice', 'announcement', 'forum'] },
                topic: { type: 'string' },
                slowmodeSeconds: { type: 'integer' },
                userLimit: { type: 'integer' },
                isPrivate: { type: 'boolean' },
                readOnly: { type: 'boolean' },
                allowedRoles: { type: 'array', items: { type: 'string' } },
              },
              required: ['name', 'type'],
            },
          },
        },
        required: ['name', 'channels'],
      },
    },
  },
  required: ['name', 'description', 'roles', 'categories'],
};

const ARCHITECT_SYSTEM_INSTRUCTION = `You are a fast, elite Discord Server Architect. Design clean, realistic Discord servers:
1. Least-privilege: ONLY Owner (and optional top Admin) gets ADMINISTRATOR.
2. Include logical categories: INFORMATION, COMMUNITY, domain section, SUPPORT/TICKETS, private STAFF (isPrivate: true).
3. readOnly: true on announcement, rules, welcome, self-roles, tos, logs.
4. Emojis for "decorated"/"clean" style; none for "minimal".
5. Write description, welcomeMessage, rules, and short channel topics (max 6 words each) in natural Arabic.
6. Category/channel/role names in the requested language ("en" lowercase-hyphen for text, "ar" clean Arabic).
7. Keep output tight and fast: 6–8 roles (position 100 down to 10) and 4–5 categories with 3–4 channels each.`;

export interface GenerateBlueprintParams {
  serverType: ServerTypeId;
  prompt: string;
  language: NamingLanguage;
  style: DesignStyle;
  imageBase64?: string;
  imageMimeType?: string;
}

export async function generateServerBlueprint(
  params: GenerateBlueprintParams,
): Promise<ServerBlueprint> {
  const ai = getAiClient();
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);

  const instructionText = hasImage
    ? `حلل صورة سيرفر Discord المرفقة بدقة (ترتيب الأقسام، نمط التسمية، الإيموجي، الألوان، الأدوار، القنوات الصوتية والنصية) ثم أنشئ تصميماً احترافياً مستوحى منها ومحسّناً ليكون مناسبـاً لـ ${params.serverType}.
ملاحظات المستخدم الإضافية: ${params.prompt || 'صمم سيرفراً مشابهاً ومنظماً مع صلاحيات دقيقة.'}
لغة أسماء القنوات والأقسام: ${params.language === 'ar' ? 'العربية' : 'English'}
الأسلوب البصري: ${params.style}`
    : `أنشئ تصميماً متكاملاً واحترافياً لسيرفر Discord من نوع "${params.serverType}".
وصف المستخدم: ${params.prompt}
لغة أسماء القنوات والأقسام: ${params.language === 'ar' ? 'العربية' : 'English'}
الأسلوب البصري: ${params.style}`;

  const inputPayload = hasImage
    ? [
        {
          type: 'image' as const,
          mime_type: params.imageMimeType!,
          data: params.imageBase64!,
        },
        {
          type: 'text' as const,
          text: instructionText,
        },
      ]
    : instructionText;

  let interaction;
  try {
    interaction = await createFastInteraction(ai, {
      input: inputPayload,
      system_instruction: ARCHITECT_SYSTEM_INSTRUCTION,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BLUEPRINT_SCHEMA,
      },
    });
  } catch (err) {
    throw toFriendlyGeminiError(err);
  }

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('لم يُرجع نموذج الذكاء الاصطناعي تصميماً. حاول مرة أخرى بوصف أوضح.');
  }

  let parsed: Partial<ServerBlueprint>;
  try {
    parsed = JSON.parse(text) as Partial<ServerBlueprint>;
  } catch {
    throw new Error('تعذرت قراءة استجابة الذكاء الاصطناعي كـ JSON صالح.');
  }

  return normalizeBlueprint(
    {
      ...parsed,
      serverType: params.serverType,
      language: params.language,
      style: params.style,
      source: hasImage ? 'screenshot' : 'ai',
    },
    params.serverType,
  );
}

const CHAT_REFINE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Friendly, concise Arabic reply explaining what was modified and why.',
    },
    summary: {
      type: 'string',
      description: 'Short Arabic one-line summary of the changes (e.g., إضافة قسم التذاكر ودور الدعم).',
    },
    updatedBlueprint: BLUEPRINT_SCHEMA,
  },
  required: ['reply', 'summary', 'updatedBlueprint'],
};

export interface ChatRefineParams {
  message: string;
  blueprint: ServerBlueprint;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export async function chatRefineBlueprint(params: ChatRefineParams): Promise<{
  reply: string;
  summary: string;
  updatedBlueprint: ServerBlueprint;
}> {
  const ai = getAiClient();

  const recentHistory = (params.history || [])
    .slice(-4)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
    .join('\n');

  const compactBlueprint = {
    name: params.blueprint.name,
    serverType: params.blueprint.serverType,
    language: params.blueprint.language,
    style: params.blueprint.style,
    roles: params.blueprint.roles.map((r) => ({
      name: r.name,
      emoji: r.emoji,
      color: r.color,
      hoist: r.hoist,
      position: r.position,
      permissions: r.permissions,
    })),
    categories: params.blueprint.categories.map((cat) => ({
      name: cat.name,
      emoji: cat.emoji,
      ...(cat.isPrivate ? { isPrivate: true, allowedRoles: cat.allowedRoles } : {}),
      channels: cat.channels.map((ch) => ({
        name: ch.name,
        ...(ch.emoji ? { emoji: ch.emoji } : {}),
        type: ch.type,
        ...(ch.isPrivate ? { isPrivate: true } : {}),
        ...(ch.readOnly ? { readOnly: true } : {}),
        ...(ch.userLimit ? { userLimit: ch.userLimit } : {}),
      })),
    })),
  };

  const prompt = `التصميم الحالي لسيرفر Discord (JSON):
${JSON.stringify(compactBlueprint)}

${recentHistory ? `المحادثة السابقة:\n${recentHistory}\n` : ''}
طلب التعديل من المستخدم:
"${params.message}"

نفّذ طلب المستخدم على التصميم الحالي بدقة، وحافظ على الأقسام والأدوار غير المطلوب حذفها، ثم أعد التصميم الكامل المحدث داخل updatedBlueprint مع رد عربي واضح ومختصر داخل reply وملخص سطر واحد داخل summary.`;

  let interaction;
  try {
    interaction = await createFastInteraction(ai, {
      input: prompt,
      system_instruction: ARCHITECT_SYSTEM_INSTRUCTION,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CHAT_REFINE_SCHEMA,
      },
    });
  } catch (err) {
    throw toFriendlyGeminiError(err);
  }

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('لم يصل رد من مساعد الذكاء الاصطناعي.');
  }

  let parsed: {
    reply: string;
    summary: string;
    updatedBlueprint: Partial<ServerBlueprint>;
  };
  try {
    parsed = JSON.parse(text) as {
      reply: string;
      summary: string;
      updatedBlueprint: Partial<ServerBlueprint>;
    };
  } catch {
    throw new Error('تعذرت قراءة استجابة الذكاء الاصطناعي كـ JSON صالح.');
  }

  const detectedLanguage: NamingLanguage =
    /إنجليز|انجليز|english/i.test(params.message)
      ? 'en'
      : /عرب|arabic/i.test(params.message)
        ? 'ar'
        : params.blueprint.language;

  return {
    reply: parsed.reply || 'تم تجهيز التعديلات المطلوبة على التصميم.',
    summary: parsed.summary || 'تحديث تصميم السيرفر',
    updatedBlueprint: normalizeBlueprint(
      {
        ...parsed.updatedBlueprint,
        id: params.blueprint.id,
        serverType: params.blueprint.serverType,
        language: detectedLanguage,
        style: params.blueprint.style,
        createdAt: params.blueprint.createdAt,
        source: 'ai',
      },
      params.blueprint.serverType,
    ),
  };
}
