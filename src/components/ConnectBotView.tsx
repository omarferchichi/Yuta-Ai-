import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type {
  ConfigStatus,
  DiscordGuild,
  DiscordUser,
  ServerBlueprint,
} from '../types/discord';
import { generateDiscordJsDeployScript } from '../lib/blueprint';
import { readJson } from '../lib/http';

interface ConnectBotViewProps {
  blueprint: ServerBlueprint;
  configStatus: ConfigStatus | null;
  configError: string | null;
  connected: boolean;
  user: DiscordUser | null;
  guilds: DiscordGuild[];
  onAuthChanged: () => void;
  onRefreshGuilds: () => void;
  onApplyClick: () => void;
  onLogExport: (kind: 'export_script' | 'export_json') => void;
}

export function ConnectBotView({
  blueprint,
  configStatus,
  configError,
  connected,
  user,
  guilds,
  onAuthChanged,
  onRefreshGuilds,
  onApplyClick,
  onLogExport,
}: ConnectBotViewProps) {
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const callbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback`
      : configStatus?.redirectUri || '';

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(null);
        onAuthChanged();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(event.data.error || 'فشل ربط حساب Discord.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onAuthChanged]);

  const handleDiscordConnect = async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = await readJson<{ url?: string; error?: string }>(resp);
      if (!resp.ok || !data.url) {
        setConnecting(false);
        setAuthError(data.error || 'تعذر بدء تسجيل الدخول عبر Discord.');
        return;
      }

      const popup = window.open(data.url, 'discord_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setAuthError('يرجى السماح بالنوافذ المنبثقة (Popups) لإكمال ربط حساب Discord.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        onAuthChanged();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'خطأ في الاتصال بالخادم.');
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    onAuthChanged();
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(blueprint, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${blueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'blueprint'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onLogExport('export_json');
  };

  const handleDownloadScript = () => {
    const script = generateDiscordJsDeployScript(blueprint);
    const blob = new Blob([script], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deploy-${blueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'server'}.mjs`;
    a.click();
    URL.revokeObjectURL(url);
    onLogExport('export_script');
  };

  const scriptPreview = generateDiscordJsDeployScript(blueprint);

  return (
    <div className="space-y-6">
      {/* Discord OAuth2 Connection Card */}
      <div className="rounded-xl bg-[#121520] border border-white/10 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">ربط حساب Discord وتفعيل البوت</h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
              سجّل دخولك بأمان عبر Discord (لا نطلب كلمة مرورك أبداً)، ثم أضف البوت إلى سيرفرك ليقوم ببناء القنوات والأدوار تلقائياً.
            </p>
          </div>
          {connected && user ? (
            <button
              type="button"
              onClick={handleDisconnect}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition-colors flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل الخروج</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDiscordConnect}
              disabled={connecting}
              className="btn-brand-gradient px-5 py-2.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {connecting ? 'جاري فتح Discord...' : 'ربط حساب Discord'}
            </button>
          )}
        </div>

        {/* Simple 3-Step Guide for Ordinary Visitors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className={`p-3.5 rounded-xl border space-y-1 ${connected ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-[#0B0D14] border-white/10'}`}>
            <div className="font-semibold text-white">1. اربط حسابك</div>
            <div className={connected ? 'text-emerald-300' : 'text-slate-400'}>
              {connected ? `متصل باسم ${user?.globalName || user?.username}` : 'اضغط «ربط حساب Discord» لعرض سيرفراتك.'}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#0B0D14] border border-white/10 space-y-1 flex flex-col justify-between gap-2">
            <div>
              <div className="font-semibold text-white">2. أضف البوت لسيرفرك</div>
              <div className="text-slate-400 mt-0.5">حتى يملك البوت إذن إنشاء القنوات والأدوار.</div>
            </div>
            {configStatus?.botInviteUrl && (
              <a
                href={configStatus.botInviteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-indigo-300 hover:text-indigo-200 font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>دعوة البوت الآن</span>
              </a>
            )}
          </div>
          <div className="p-3.5 rounded-xl bg-[#0B0D14] border border-white/10 space-y-1 flex flex-col justify-between gap-2">
            <div>
              <div className="font-semibold text-white">3. طبّق تصميمك</div>
              <div className="text-slate-400 mt-0.5">اختر السيرفر واضغط موافقة وسيتولى البوت الباقي.</div>
            </div>
            <button
              type="button"
              onClick={onApplyClick}
              className="text-right text-indigo-300 hover:text-indigo-200 font-semibold"
            >
              طبّق «{blueprint.name}» ←
            </button>
          </div>
        </div>

        {configError && (
          <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-200">
            {configError}
          </div>
        )}

        {authError && (
          <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-200">
            {authError}
          </div>
        )}

        {/* Connected User & Guilds */}
        {connected && user && (
          <div className="pt-4 border-t border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#5865F2] flex items-center justify-center text-sm font-bold text-white">
                  {user.username.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">
                    {user.globalName || user.username}
                  </div>
                  <div className="text-xs text-slate-400 font-latin">@{user.username}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onRefreshGuilds}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/5 border border-white/10 hover:bg-white/10 flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تحديث السيرفرات</span>
                </button>
                {configStatus?.botInviteUrl && (
                  <a
                    href={configStatus.botInviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#5865F2] hover:bg-[#4752C4] flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>إضافة البوت</span>
                  </a>
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">
                سيرفراتك التي يمكنك إدارتها ({guilds.filter((g) => g.canManage).length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {guilds
                  .filter((g) => g.canManage)
                  .map((g) => (
                    <div
                      key={g.id}
                      className="p-3 rounded-lg bg-[#0B0D14] border border-white/5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Server className="w-4 h-4 text-[#5865F2] shrink-0" />
                        <span className="text-xs font-medium text-white truncate">{g.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={onApplyClick}
                        className="text-[11px] font-semibold text-indigo-300 hover:text-indigo-200 whitespace-nowrap shrink-0"
                      >
                        طبّق هنا
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Developer Setup (hidden from everyday users by default) */}
        <details className="pt-4 border-t border-white/10 group">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-2 text-xs font-medium text-slate-400 hover:text-slate-200">
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#5865F2]" />
              <span>إعدادات المطوّرين وحالة الربط (لصاحب الموقع فقط)</span>
            </span>
            <span className="text-[11px] text-slate-500 group-open:hidden">عرض التفاصيل</span>
            <span className="text-[11px] text-slate-500 hidden group-open:inline">إخفاء</span>
          </summary>

          <div className="mt-4 space-y-3 text-xs text-slate-300">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-[#0B0D14] border border-white/5">
                <div className="text-slate-400">Discord OAuth2</div>
                <div className={configStatus?.discordOAuthConfigured ? 'text-emerald-400 font-semibold mt-0.5' : 'text-amber-300 font-semibold mt-0.5'}>
                  {configStatus?.discordOAuthConfigured ? 'مهيأ' : 'غير مضبوط'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0D14] border border-white/5">
                <div className="text-slate-400">Discord Bot Token</div>
                <div className={configStatus?.discordBotConfigured ? 'text-emerald-400 font-semibold mt-0.5' : 'text-amber-300 font-semibold mt-0.5'}>
                  {configStatus?.discordBotConfigured ? 'مهيأ' : 'غير مضبوط'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#0B0D14] border border-white/5">
                <div className="text-slate-400">الذكاء الاصطناعي</div>
                <div className={configStatus?.geminiConfigured ? 'text-emerald-400 font-semibold mt-0.5' : 'text-amber-300 font-semibold mt-0.5'}>
                  {configStatus?.geminiConfigured ? 'متصل' : 'غير متصل'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0B0D14] border border-white/10">
              <code className="flex-1 text-[11px] font-mono text-indigo-300 truncate" dir="ltr">
                {callbackUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText('uri', callbackUrl)}
                className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copiedKey === 'uri' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-slate-400 text-[11px]">
              أضف رابط العودة أعلاه داخل Discord Developer Portal (<span className="font-latin">OAuth2 &gt; Redirects</span>)، والمتغيرات البيئية في لوحة الاستضافة.
            </p>
          </div>
        </details>
      </div>

      {/* Instant Export: discord.js v14 Script + JSON */}
      <div className="rounded-xl bg-[#121520] border border-white/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Code2 className="w-4 h-4 text-[#5865F2]" />
              <span>تصدير التصميم وتشغيل سكربت discord.js v14</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              يمكنك تحميل ملف التصميم بصيغة JSON أو نسخ سكربت Node.js جاهز ينشئ جميع الأقسام والقنوات والأدوار تلقائياً على سيرفرك.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/5 border border-white/10 hover:bg-white/10 transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                copyText('script', scriptPreview);
                onLogExport('export_script');
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/5 border border-white/10 hover:bg-white/10 transition-colors flex items-center gap-1.5"
            >
              {copiedKey === 'script' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'script' ? 'تم النسخ' : 'نسخ السكربت'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadScript}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#5865F2] hover:bg-[#4752C4] transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل deploy.mjs</span>
            </button>
          </div>
        </div>

        <pre
          dir="ltr"
          className="rounded-lg bg-[#0B0D14] border border-white/10 p-4 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-72 leading-relaxed"
        >
          {scriptPreview}
        </pre>
      </div>
    </div>
  );
}
