import './server/env.js';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { getEnvValue, isEnvConfigured } from './server/env.js';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  encodeSessionCookie,
  getRedirectUri,
  getRequestAppUrl,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
} from './server/oauthHelpers.js';
import {
  chatRefineBlueprint,
  generateServerBlueprint,
  isGeminiConfigured,
} from './server/gemini.js';
import {
  applyBlueprintToGuild,
  fetchUserGuilds,
  getBotInviteUrl,
} from './server/discordApi.js';
import {
  addLog,
  deleteDesign,
  listDesigns,
  listLogs,
  markDesignApplied,
  saveDesign,
} from './server/store.js';
import { normalizeBlueprint } from './src/lib/blueprint.js';
import type {
  DesignStyle,
  NamingLanguage,
  ServerBlueprint,
  ServerTypeId,
} from './src/types/discord.js';

const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DISCORD_USER_URL = 'https://discord.com/api/v10/users/@me';
const DISCORD_SCOPE = 'identify guilds';

const app = express();
app.set('trust proxy', 1);

// The Vercel rewrite sends every function call to /api and appends the captured
// sub-path as ?path=..., so restore the original request path before routing.
app.use((req, _res, next) => {
  if (req.path === '/api') {
    const captured = req.query['path'];
    if (typeof captured === 'string' && captured) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(req.query)) {
        if (key === 'path') continue;
        if (typeof value === 'string') params.append(key, value);
      }
      const qs = params.toString();
      const base = captured.startsWith('/') ? `/api${captured}` : `/api/${captured}`;
      req.url = qs ? `${base}?${qs}` : base;
    }
  }
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

function getRequestRedirectUri(req: Request): string {
  return getRedirectUri('/auth/callback', getRequestAppUrl(req));
}

function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    if (origin === new URL(getRequestAppUrl(req)).origin) return true;
  } catch {
    // Malformed host header — fall back to env-based check below
  }
  return isAllowedRequestOrigin(origin);
}

// Simple in-memory rate limiter for AI and deploy routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: 'تم تجاوز عدد الطلبات المسموح به مؤقتاً. انتظر قليلاً وحاول مجدداً.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// Public configuration status (booleans only, never exposes secrets)
app.get('/api/config/status', (req, res) => {
  res.json({
    discordOAuthConfigured: Boolean(
      getEnvValue('DISCORD_CLIENT_ID') && getEnvValue('DISCORD_CLIENT_SECRET'),
    ),
    discordBotConfigured: isEnvConfigured('DISCORD_BOT_TOKEN'),
    geminiConfigured: isGeminiConfigured(),
    redirectUri: getRequestRedirectUri(req),
    botInviteUrl: getBotInviteUrl(),
  });
});

// 1. Discord OAuth2 URL endpoint
app.get('/api/auth/url', (req, res) => {
  const clientId = getEnvValue('DISCORD_CLIENT_ID');
  if (!clientId || !getEnvValue('DISCORD_CLIENT_SECRET')) {
    res.status(503).json({
      error:
        'لم يتم إعداد DISCORD_CLIENT_ID و DISCORD_CLIENT_SECRET في إعدادات Secrets بعد.',
      needsSetup: true,
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRequestRedirectUri(req),
    response_type: 'code',
    scope: DISCORD_SCOPE,
    state,
  });
  res.json({ url: `${DISCORD_AUTHORIZE_URL}?${params.toString()}` });
});

// 2. Discord OAuth2 Callback (both with and without trailing slash)
app.get(['/auth/callback', '/auth/callback/', '/api/auth/callback'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code || !consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
    return;
  }

  try {
    const tokenResp = await fetch(DISCORD_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: getEnvValue('DISCORD_CLIENT_ID') || '',
        client_secret: getEnvValue('DISCORD_CLIENT_SECRET') || '',
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRequestRedirectUri(req),
      }),
    });

    const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error || 'Token exchange failed');
    }

    const userResp = await fetch(DISCORD_USER_URL, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userResp.ok) {
      throw new Error('Failed to fetch Discord profile');
    }
    const userJson = (await userResp.json()) as {
      id: string;
      username: string;
      global_name?: string;
      avatar?: string | null;
    };

    const sessionUser = {
      id: userJson.id,
      username: userJson.username,
      globalName: userJson.global_name,
      avatar: userJson.avatar,
    };
    const cookieValue = process.env['VERCEL']
      ? encodeSessionCookie(tokenData.access_token, sessionUser)
      : crypto.randomBytes(32).toString('hex');
    if (!process.env['VERCEL']) {
      saveSession(cookieValue, tokenData.access_token, sessionUser);
    }

    res.cookie(SESSION_COOKIE_NAME, cookieValue, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Discord OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  res.json({
    connected: Boolean(session),
    user: session?.user ?? null,
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// 3. Discord Guilds & Real Bot Deployment
app.get('/api/discord/guilds', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'يجب تسجيل الدخول عبر Discord أولاً.' });
    return;
  }
  try {
    const guilds = await fetchUserGuilds(session.accessToken);
    res.json({ guilds });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'تعذر جلب السيرفرات من Discord.',
    });
  }
});

app.post('/api/discord/apply', rateLimit(5, 60_000), async (req, res) => {
  const { guildId, blueprint, confirmed, designId } = (req.body ?? {}) as {
    guildId?: string;
    blueprint?: Partial<ServerBlueprint>;
    confirmed?: boolean;
    designId?: string;
  };

  if (!confirmed) {
    res.status(400).json({ error: 'يرجى تأكيد الموافقة قبل تطبيق التصميم على السيرفر.' });
    return;
  }

  if (!guildId || !blueprint) {
    res.status(400).json({ error: 'بيانات السيرفر أو التصميم غير مكتملة.' });
    return;
  }

  if (!getEnvValue('DISCORD_BOT_TOKEN')) {
    addLog({
      action: 'discord_apply',
      status: 'warning',
      title: 'تعذر التنفيذ المباشر — بوت Discord غير مربوط',
      details: `التصميم "${blueprint.name || 'سيرفر'}" جاهز، لكن لم يتم ضبط DISCORD_BOT_TOKEN بعد.`,
      designId,
    });
    res.status(422).json({
      code: 'BOT_NOT_CONFIGURED',
      error:
        'لم يتم ضبط DISCORD_BOT_TOKEN في إعدادات Secrets بعد. يمكنك تحميل سكربت البوت الجاهز أو ملف JSON وتشغيله مباشرة.',
    });
    return;
  }

  // Require authenticated Discord user with manage permission on target guild
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'يجب ربط حساب Discord أولاً للتحقق من ملكية السيرفر.' });
    return;
  }
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  try {
    const guilds = await fetchUserGuilds(session.accessToken);
    const targetGuild = guilds.find((g) => g.id === guildId);
    if (!targetGuild || !targetGuild.canManage) {
      res.status(403).json({ error: 'لا تملك صلاحية إدارة هذا السيرفر (Manage Server).' });
      return;
    }

    const normalized = normalizeBlueprint(blueprint, blueprint.serverType || 'gaming');
    const result = await applyBlueprintToGuild(guildId, normalized);
    if (designId) {
      markDesignApplied(designId, guildId, result.guildName);
    }
    addLog({
      action: 'discord_apply',
      status: 'success',
      title: `تم تطبيق التصميم على ${result.guildName}`,
      details: `تم إنشاء ${result.categoriesCreated} قسم، ${result.channelsCreated} قناة، و${result.rolesCreated} دور.`,
      designId,
    });
    res.json({ ok: true, result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'فشل تطبيق التصميم عبر Discord API.';
    addLog({
      action: 'discord_apply',
      status: 'error',
      title: 'فشل تطبيق التصميم على Discord',
      details: msg,
      designId,
    });
    res.status(500).json({ error: msg });
  }
});

// 4. Gemini AI Endpoints (Generate Blueprint, Analyze Screenshot, Chat Refine)
app.post('/api/ai/generate-blueprint', rateLimit(15, 60_000), async (req, res) => {
  const { serverType, prompt, language, style, imageBase64, imageMimeType } = (req.body ?? {}) as {
    serverType?: ServerTypeId;
    prompt?: string;
    language?: NamingLanguage;
    style?: DesignStyle;
    imageBase64?: string;
    imageMimeType?: string;
  };

  if (!prompt?.trim() && !imageBase64) {
    res.status(400).json({ error: 'اكتب وصف السيرفر الذي تريده أو ارفع صورة للمعاينة.' });
    return;
  }

  try {
    const blueprint = await generateServerBlueprint({
      serverType: serverType || 'gaming',
      prompt: (prompt || '').trim(),
      language: language === 'ar' ? 'ar' : 'en',
      style: style === 'minimal' || style === 'decorated' ? style : 'clean',
      imageBase64,
      imageMimeType,
    });

    const saved = saveDesign(blueprint);
    addLog({
      action: imageBase64 ? 'screenshot_analyze' : 'ai_generate',
      status: 'success',
      title: imageBase64
        ? `تحليل صورة وإنشاء "${blueprint.name}"`
        : `توليد تصميم "${blueprint.name}"`,
      details: `${blueprint.categories.length} أقسام، ${blueprint.roles.length} أدوار.`,
      designId: saved.id,
    });

    res.json({ blueprint: saved.blueprint, design: saved });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'حدث خطأ أثناء التواصل مع الذكاء الاصطناعي.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/ai/chat-refine', rateLimit(20, 60_000), async (req, res) => {
  const { message, blueprint, history } = (req.body ?? {}) as {
    message?: string;
    blueprint?: Partial<ServerBlueprint>;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  };

  if (!message?.trim() || !blueprint) {
    res.status(400).json({ error: 'الرسالة أو التصميم الحالي مفقود.' });
    return;
  }

  try {
    const normalized = normalizeBlueprint(blueprint, blueprint.serverType || 'gaming');
    const result = await chatRefineBlueprint({
      message: message.trim(),
      blueprint: normalized,
      history,
    });

    addLog({
      action: 'ai_refine',
      status: 'info',
      title: `اقتراح تعديل: ${result.summary}`,
      details: message.trim().slice(0, 140),
      designId: normalized.id,
    });

    res.json(result);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'تعذر تنفيذ تعديل الذكاء الاصطناعي حالياً.';
    res.status(500).json({ error: msg });
  }
});

// 5. Saved Designs & Operation Logs CRUD
app.get('/api/designs', (_req, res) => {
  res.json({ designs: listDesigns() });
});

app.post('/api/designs', (req, res) => {
  const { blueprint, designId } = (req.body ?? {}) as {
    blueprint?: Partial<ServerBlueprint>;
    designId?: string;
  };
  if (!blueprint) {
    res.status(400).json({ error: 'التصميم مطلوب.' });
    return;
  }
  const normalized = normalizeBlueprint(blueprint, blueprint.serverType || 'gaming');
  const saved = saveDesign(normalized, designId);
  addLog({
    action: 'design_save',
    status: 'success',
    title: `حفظ التصميم "${saved.blueprint.name}"`,
    details: `الإصدار ${saved.version} — ${saved.blueprint.categories.length} أقسام، ${saved.blueprint.roles.length} أدوار.`,
    designId: saved.id,
  });
  res.json({ design: saved });
});

app.delete('/api/designs/:id', (req, res) => {
  const deleted = deleteDesign(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'التصميم غير موجود.' });
    return;
  }
  addLog({
    action: 'design_delete',
    status: 'info',
    title: 'حذف تصميم محفوظ',
    details: `المعرف: ${req.params.id}`,
  });
  res.json({ ok: true });
});

app.get('/api/logs', (_req, res) => {
  res.json({ logs: listLogs() });
});

app.post('/api/logs', (req, res) => {
  const { action, status, title, details, designId } = (req.body ?? {}) as {
    action?: Parameters<typeof addLog>[0]['action'];
    status?: Parameters<typeof addLog>[0]['status'];
    title?: string;
    details?: string;
    designId?: string;
  };
  if (!title) {
    res.status(400).json({ error: 'عنوان السجل مطلوب.' });
    return;
  }
  const log = addLog({
    action: action || 'design_edit',
    status: status || 'info',
    title: String(title).slice(0, 120),
    details: String(details || '').slice(0, 300),
    designId,
  });
  res.json({ log });
});

// Unknown API routes must always answer with JSON, never with the SPA HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'مسار الـ API المطلوب غير موجود على الخادم.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  if (res.headersSent) return;
  const errorType = (err as { type?: string } | null)?.type;
  if (errorType === 'entity.parse.failed' || err instanceof SyntaxError) {
    res.status(400).json({ error: 'صيغة JSON المرسلة في الطلب غير صالحة.' });
    return;
  }
  const status = (err as { status?: number } | null)?.status;
  const safeStatus = typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
  res.status(safeStatus).json({
    error: err instanceof Error ? err.message : 'حدث خطأ داخلي في الخادم.',
  });
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.listen(port, '0.0.0.0', () => {
    console.log(`Discord AI Builder listening on http://0.0.0.0:${port}`);
  });
}

if (!process.env['VERCEL']) {
  startServer();
}

export default app;
