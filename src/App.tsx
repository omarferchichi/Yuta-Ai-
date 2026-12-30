/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Eye,
  LayoutDashboard,
  Menu,
  Save,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { LandingPage } from './components/LandingPage';
import { WorkspaceDashboard } from './components/WorkspaceDashboard';
import { AiArchitectPanel } from './components/AiArchitectPanel';
import { BlueprintEditor } from './components/BlueprintEditor';
import { DiscordPreview } from './components/DiscordPreview';
import { BotCommandsView } from './components/BotCommandsView';
import { ConnectBotView } from './components/ConnectBotView';
import { ApplyConfirmModal } from './components/ApplyConfirmModal';
import { GAMING_TEMPLATE } from './lib/templates';
import { createId } from './lib/blueprint';
import { readJson } from './lib/http';
import type {
  ConfigStatus,
  DiscordGuild,
  DiscordUser,
  OperationLog,
  SavedDesignRecord,
  ServerBlueprint,
} from './types/discord';

type WorkspaceTab = 'dashboard' | 'ai' | 'editor' | 'preview' | 'commands' | 'connect' | 'logs';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'لوحة التحكم', shortLabel: 'الرئيسية', icon: LayoutDashboard },
  { id: 'ai', label: 'مساعد AI', shortLabel: 'المساعد', icon: Sparkles },
  { id: 'editor', label: 'محرر الهيكل', shortLabel: 'المحرر', icon: SlidersHorizontal },
  { id: 'preview', label: 'معاينة Discord', shortLabel: 'المعاينة', icon: Eye },
  { id: 'commands', label: 'أوامر البوت والألعاب', shortLabel: 'الأوامر', icon: Terminal },
  { id: 'connect', label: 'ربط Discord', shortLabel: 'الربط', icon: Bot },
  { id: 'logs', label: 'سجل العمليات', shortLabel: 'السجل', icon: Activity },
];

const MOBILE_BAR_IDS: WorkspaceTab[] = ['dashboard', 'ai', 'commands', 'preview', 'connect'];

export default function App() {
  const [view, setView] = useState<'landing' | 'workspace'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('view') === 'workspace') {
        return 'workspace';
      }
    }
    return 'landing';
  });
  const [tab, setTab] = useState<WorkspaceTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [designs, setDesigns] = useState<SavedDesignRecord[]>([]);
  const [logs, setLogs] = useState<OperationLog[]>([]);
  const [activeDesignId, setActiveDesignId] = useState<string>('des-seed-gaming');
  const [activeBlueprint, setActiveBlueprint] = useState<ServerBlueprint>(GAMING_TEMPLATE);

  const [configStatus, setConfigStatus] = useState<ConfigStatus | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [discordUser, setDiscordUser] = useState<DiscordUser | null>(null);
  const [guilds, setGuilds] = useState<DiscordGuild[]>([]);

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const loadDesignsAndLogs = useCallback(async () => {
    try {
      const [dResp, lResp] = await Promise.all([
        fetch('/api/designs'),
        fetch('/api/logs'),
      ]);
      if (dResp.ok) {
        const dData = await readJson<{ designs?: SavedDesignRecord[] }>(dResp);
        const list = dData.designs || [];
        setDesigns(list);
        if (list.length > 0 && !activeDesignId) {
          setActiveDesignId(list[0].id);
          setActiveBlueprint(list[0].blueprint);
        }
      }
      if (lResp.ok) {
        const lData = await readJson<{ logs?: OperationLog[] }>(lResp);
        setLogs(lData.logs || []);
      }
    } catch {
      // Keep current local state if server is temporarily restarting
    }
  }, [activeDesignId]);

  const loadGuilds = useCallback(async () => {
    try {
      const resp = await fetch('/api/discord/guilds', { credentials: 'include' });
      if (resp.ok) {
        const data = await readJson<{ guilds?: DiscordGuild[] }>(resp);
        setGuilds(data.guilds || []);
      }
    } catch {
      setGuilds([]);
    }
  }, []);

  const loadAuthAndConfig = useCallback(async () => {
    try {
      const [cResp, aResp] = await Promise.all([
        fetch('/api/config/status'),
        fetch('/api/auth/status', { credentials: 'include' }),
      ]);
      if (cResp.ok) {
        setConfigStatus(await readJson<ConfigStatus>(cResp));
        setConfigError(null);
      } else {
        const errData = await readJson<{ error?: string }>(cResp).catch(() => null);
        setConfigError(
          errData?.error || `تعذر قراءة حالة الإعداد من الخادم (رمز ${cResp.status}).`,
        );
      }
      if (aResp.ok) {
        const aData = await readJson<{ connected: boolean; user: DiscordUser | null }>(aResp);
        setConnected(Boolean(aData.connected));
        setDiscordUser(aData.user || null);
        if (aData.connected) {
          void loadGuilds();
        } else {
          setGuilds([]);
        }
      }
    } catch (err) {
      setConfigError(
        err instanceof Error ? err.message : 'تعذر الاتصال بخادم التطبيق. حاول تحديث الصفحة.',
      );
    }
  }, [loadGuilds]);

  useEffect(() => {
    void loadDesignsAndLogs();
    void loadAuthAndConfig();
  }, [loadDesignsAndLogs, loadAuthAndConfig]);

  const persistActiveBlueprint = useCallback(
    async (bp: ServerBlueprint = activeBlueprint, idOverride?: string) => {
      setSaving(true);
      try {
        const resp = await fetch('/api/designs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ blueprint: bp, designId: idOverride || activeDesignId }),
        });
        if (resp.ok) {
          const data = await readJson<{ design: SavedDesignRecord }>(resp);
          setActiveDesignId(data.design.id);
          setActiveBlueprint(data.design.blueprint);
          await loadDesignsAndLogs();
          showToast(`تم حفظ "${data.design.blueprint.name}" بنجاح`);
        } else {
          showToast('تعذر حفظ التصميم على الخادم');
        }
      } catch {
        showToast('تعذر الاتصال بالخادم أثناء الحفظ');
      } finally {
        setSaving(false);
      }
    },
    [activeBlueprint, activeDesignId, loadDesignsAndLogs, showToast],
  );

  const handleOpenWorkspace = (initialTab: WorkspaceTab = 'dashboard') => {
    setTab(initialTab);
    setView('workspace');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSelectTemplate = (bp: ServerBlueprint) => {
    const cloned: ServerBlueprint = {
      ...bp,
      id: createId('des'),
      updatedAt: new Date().toISOString(),
    };
    setActiveDesignId(cloned.id);
    setActiveBlueprint(cloned);
    setTab('preview');
    setView('workspace');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleDeleteDesign = async (id: string) => {
    const resp = await fetch(`/api/designs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      showToast('تم حذف التصميم');
      await loadDesignsAndLogs();
    }
  };

  const handleDuplicateBlueprint = async (bp: ServerBlueprint) => {
    const copy: ServerBlueprint = {
      ...bp,
      id: createId('des'),
      name: `${bp.name} (نسخة)`,
      updatedAt: new Date().toISOString(),
    };
    await persistActiveBlueprint(copy, copy.id);
  };

  const handleLogExport = async (kind: 'export_script' | 'export_json') => {
    await fetch('/api/logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: kind,
        status: 'success',
        title: kind === 'export_script' ? 'تصدير سكربت discord.js v14' : 'تصدير ملف JSON',
        details: `التصميم: ${activeBlueprint.name}`,
        designId: activeDesignId,
      }),
    }).catch(() => {});
    void loadDesignsAndLogs();
  };

  if (view === 'landing') {
    return (
      <LandingPage
        onOpenWorkspace={handleOpenWorkspace}
        onSelectTemplate={handleSelectTemplate}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0D14] text-slate-100 flex overflow-x-hidden">
      {/* Desktop Sidebar (Nexora-inspired sleek dark workspace) */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-[#0F121D] border-l border-white/5 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/5">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="flex items-center gap-2.5 text-sm font-bold text-white whitespace-nowrap font-latin"
          >
            <BrandMark size={24} />
            <span>Discord AI Builder</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="أقسام لوحة التحكم">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#5865F2] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/5 space-y-3">
          <div className="rounded-xl bg-[#141826] border border-white/10 p-3.5">
            <div className="text-[11px] text-slate-400 mb-1">السيرفر النشط</div>
            <div className="text-xs font-semibold text-white truncate font-latin">
              {activeBlueprint.iconEmoji} {activeBlueprint.name}
            </div>
            <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
              {activeBlueprint.categories.length} أقسام · {activeBlueprint.roles.length} أدوار
            </div>
          </div>
          <button
            type="button"
            onClick={() => setView('landing')}
            className="w-full py-1.5 text-xs text-slate-400 hover:text-white transition-colors"
          >
            العودة للصفحة الرئيسية
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0F121D] border-l border-white/10 h-full flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2 text-sm font-bold text-white font-latin">
                <BrandMark size={22} />
                <span>Discord AI Builder</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="إغلاق القائمة"
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#5865F2] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Workspace Top Header */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/5 bg-[#0B0D14]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح قائمة التنقل"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-white truncate">
              {NAV_ITEMS.find((i) => i.id === tab)?.label}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void persistActiveBlueprint()}
              disabled={saving}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#181C2A] border border-white/10 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'حفظ...' : 'حفظ'}</span>
            </button>
            <button
              type="button"
              onClick={() => setApplyModalOpen(true)}
              className="btn-brand-gradient px-3.5 sm:px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              طبّق على سيرفري
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 pb-24 sm:p-6 lg:pb-6 max-w-7xl w-full mx-auto">
          {tab === 'dashboard' && (
            <WorkspaceDashboard
              designs={designs}
              activeDesignId={activeDesignId}
              activeBlueprint={activeBlueprint}
              logs={logs}
              onLoadDesign={(record) => {
                setActiveDesignId(record.id);
                setActiveBlueprint(record.blueprint);
                setTab('editor');
              }}
              onPreviewDesign={(record) => {
                setActiveDesignId(record.id);
                setActiveBlueprint(record.blueprint);
                setTab('preview');
              }}
              onReapplyDesign={(record) => {
                setActiveDesignId(record.id);
                setActiveBlueprint(record.blueprint);
                setApplyModalOpen(true);
              }}
              onDeleteDesign={(id) => void handleDeleteDesign(id)}
              onDuplicateBlueprint={(bp) => void handleDuplicateBlueprint(bp)}
              onStartNewAi={(presetPrompt) => {
                if (presetPrompt) setAiInitialPrompt(presetPrompt);
                setTab('ai');
              }}
              onOpenConnect={() => setTab('connect')}
              onOpenEditor={() => setTab('editor')}
              onOpenCommands={() => setTab('commands')}
              onOpenLogs={() => setTab('logs')}
              connected={connected}
            />
          )}

          {tab === 'ai' && (
            <AiArchitectPanel
              blueprint={activeBlueprint}
              initialPrompt={aiInitialPrompt}
              onConsumeInitialPrompt={() => setAiInitialPrompt('')}
              onBlueprintGenerated={(next) => {
                setActiveDesignId(next.id);
                setActiveBlueprint(next);
                void loadDesignsAndLogs();
              }}
              onApplyProposed={(next, summary) => {
                setActiveBlueprint(next);
                void persistActiveBlueprint(next, activeDesignId);
                showToast(`تم تطبيق: ${summary}`);
              }}
              onOpenPreview={() => setTab('preview')}
            />
          )}

          {tab === 'editor' && (
            <BlueprintEditor
              blueprint={activeBlueprint}
              onChange={setActiveBlueprint}
              onSave={() => void persistActiveBlueprint()}
              saving={saving}
            />
          )}

          {tab === 'preview' && (
            <DiscordPreview
              blueprint={activeBlueprint}
              allBlueprints={designs.map((d) => d.blueprint)}
              onSelectBlueprint={(bp) => {
                setActiveDesignId(bp.id);
                setActiveBlueprint(bp);
              }}
              onUpdateBlueprint={(next) => {
                setActiveBlueprint(next);
                showToast('تم حفظ إعدادات ومحتوى الغرفة');
              }}
              onApplyClick={() => setApplyModalOpen(true)}
              onEditClick={() => setTab('editor')}
            />
          )}

          {tab === 'commands' && (
            <BotCommandsView blueprint={activeBlueprint} onNotify={showToast} />
          )}

          {tab === 'connect' && (
            <ConnectBotView
              blueprint={activeBlueprint}
              configStatus={configStatus}
              configError={configError}
              connected={connected}
              user={discordUser}
              guilds={guilds}
              onAuthChanged={() => void loadAuthAndConfig()}
              onRefreshGuilds={() => void loadGuilds()}
              onApplyClick={() => setApplyModalOpen(true)}
              onLogExport={(k) => void handleLogExport(k)}
            />
          )}

          {tab === 'logs' && (
            <div className="rounded-xl bg-[#121520] border border-white/10 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">سجل العمليات</h2>
                <span className="text-xs text-slate-400 tabular-nums">{logs.length} عملية</span>
              </div>
              {logs.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-400">
                  لا توجد عمليات مسجلة بعد.
                </p>
              ) : (
                <div className="divide-y divide-white/5">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-white">{log.title}</div>
                        <div className="text-slate-400">{log.details}</div>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {new Date(log.timestamp).toLocaleString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Confirmation Modal for Applying Blueprint */}
      <ApplyConfirmModal
        open={applyModalOpen}
        onClose={() => setApplyModalOpen(false)}
        blueprint={activeBlueprint}
        designId={activeDesignId}
        configStatus={configStatus}
        connected={connected}
        guilds={guilds}
        onOpenConnect={() => setTab('connect')}
        onSuccess={() => void loadDesignsAndLogs()}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="التنقل السريع"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0F121D]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5"
      >
        {MOBILE_BAR_IDS.map((id) => {
          const item = NAV_ITEMS.find((i) => i.id === id)!;
          const Icon = item.icon;
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                active ? 'text-[#818CF8]' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Lightweight Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 left-5 z-50 px-4 py-2.5 rounded-lg bg-[#1A1F33] border border-[#5865F2]/50 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
