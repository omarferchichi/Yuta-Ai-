import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Gamepad2,
  Pencil,
  Play,
  Plus,
  Search,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMMAND_CATEGORY_META,
  DEFAULT_BOT_COMMANDS,
  GAME_BLUEPRINTS,
  formatCommandPreview,
  generateSlashCommandsBotScript,
  slugifyCommandName,
  type BotCommand,
  type BotCommandCategory,
} from '../lib/botCommands';
import type { ServerBlueprint } from '../types/discord';

const COMMANDS_STORAGE_KEY = 'dab_bot_commands_v1';
const GAMES_STORAGE_KEY = 'dab_selected_games_v1';

function renderFormattedReply(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          dir="ltr"
          className="inline-block px-1 py-0.5 mx-0.5 rounded bg-[#1E1F22] text-indigo-200 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

interface BotCommandsViewProps {
  blueprint: ServerBlueprint;
  onNotify?: (msg: string) => void;
}

export function BotCommandsView({ blueprint, onNotify }: BotCommandsViewProps) {
  const [section, setSection] = useState<'commands' | 'games'>('commands');
  const [commands, setCommands] = useState<BotCommand[]>(() => {
    try {
      const saved = localStorage.getItem(COMMANDS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as BotCommand[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to defaults
    }
    return DEFAULT_BOT_COMMANDS;
  });

  const [selectedGames, setSelectedGames] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(GAMES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as string[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return ['game-xo', 'game-trivia'];
  });

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | BotCommandCategory>('all');
  const [previewCmdId, setPreviewCmdId] = useState<string>(DEFAULT_BOT_COMMANDS[0].id);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Form state
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formReply, setFormReply] = useState('');
  const [formCategory, setFormCategory] = useState<BotCommandCategory>('utility');
  const [formStaffOnly, setFormStaffOnly] = useState(false);
  const [formCooldown, setFormCooldown] = useState(5);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(COMMANDS_STORAGE_KEY, JSON.stringify(commands));
    } catch {
      // Ignore storage quota issues
    }
  }, [commands]);

  useEffect(() => {
    try {
      localStorage.setItem(GAMES_STORAGE_KEY, JSON.stringify(selectedGames));
    } catch {
      // Ignore storage quota issues
    }
  }, [selectedGames]);

  const filteredCommands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commands.filter((c) => {
      if (catFilter !== 'all' && c.category !== catFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.reply.toLowerCase().includes(q)
      );
    });
  }, [commands, search, catFilter]);

  const enabledCount = useMemo(
    () => commands.filter((c) => c.enabled).length,
    [commands],
  );

  const previewCommand =
    commands.find((c) => c.id === previewCmdId) || commands[0] || null;

  const botScript = useMemo(
    () => generateSlashCommandsBotScript(commands, blueprint.name),
    [commands, blueprint.name],
  );

  const openCreateForm = () => {
    setEditingId(null);
    setFormName('');
    setFormDesc('');
    setFormReply('أهلاً {user}! هذا رد مخصص من بوت {server}.');
    setFormCategory('utility');
    setFormStaffOnly(false);
    setFormCooldown(5);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEditForm = (cmd: BotCommand) => {
    setEditingId(cmd.id);
    setFormName(cmd.name);
    setFormDesc(cmd.description);
    setFormReply(cmd.reply);
    setFormCategory(cmd.category);
    setFormStaffOnly(cmd.staffOnly);
    setFormCooldown(cmd.cooldownSeconds);
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSaveCommand = () => {
    const slug = slugifyCommandName(formName);
    if (!slug) {
      setFormError('اكتب اسم الأمر بحروف إنجليزية فقط مثل: welcome أو vip');
      return;
    }
    if (!formDesc.trim()) {
      setFormError('اكتب وصفاً قصيراً يشرح وظيفة الأمر للأعضاء.');
      return;
    }
    if (!formReply.trim()) {
      setFormError('اكتب الرسالة التي سيرد بها البوت.');
      return;
    }
    const duplicate = commands.find(
      (c) => c.name === slug && c.id !== editingId,
    );
    if (duplicate) {
      setFormError(`الأمر /${slug} موجود مسبقاً. اختر اسماً آخر.`);
      return;
    }

    if (editingId) {
      setCommands((prev) =>
        prev.map((c) =>
          c.id === editingId
            ? {
                ...c,
                name: slug,
                description: formDesc.trim(),
                reply: formReply.trim(),
                category: formCategory,
                staffOnly: formStaffOnly,
                cooldownSeconds: Math.max(0, Math.min(300, formCooldown)),
              }
            : c,
        ),
      );
      setPreviewCmdId(editingId);
      onNotify?.(`تم تعديل الأمر /${slug}`);
    } else {
      const created: BotCommand = {
        id: `cmd-${Date.now().toString(36)}`,
        name: slug,
        description: formDesc.trim(),
        reply: formReply.trim(),
        category: formCategory,
        staffOnly: formStaffOnly,
        enabled: true,
        cooldownSeconds: Math.max(0, Math.min(300, formCooldown)),
      };
      setCommands((prev) => [created, ...prev]);
      setPreviewCmdId(created.id);
      onNotify?.(`تمت إضافة الأمر /${slug}`);
    }
    setEditorOpen(false);
  };

  const toggleCommand = (id: string) => {
    setCommands((prev) =>
      prev.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)),
    );
  };

  const deleteCommand = (id: string) => {
    setCommands((prev) => prev.filter((c) => c.id !== id));
    onNotify?.('تم حذف الأمر');
  };

  const toggleGame = (gameId: string) => {
    setSelectedGames((prev) =>
      prev.includes(gameId)
        ? prev.filter((id) => id !== gameId)
        : [...prev, gameId],
    );
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedGameNames = GAME_BLUEPRINTS.filter((g) =>
    selectedGames.includes(g.id),
  ).map((g) => `${g.titleAr} (${g.command})`);

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Section Toggle */}
      <div className="rounded-2xl bg-[#121520] border border-white/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Terminal className="w-5 h-5 text-[#8B5CF6]" />
            <span>أوامر البوت والألعاب</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-xl">
            جهّز الأوامر التي يستعملها أعضاء سيرفرك (مثل{' '}
            <code dir="ltr" className="inline-block text-indigo-300 font-mono">/rules</code>{' '}
            و{' '}
            <code dir="ltr" className="inline-block text-indigo-300 font-mono">/ticket</code>
            ) وحمّل ملف تشغيلها، واختر الألعاب التي تريد تفعيلها لاحقاً.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0D14] border border-white/10 self-start sm:self-center max-w-full overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setSection('commands')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              section === 'commands'
                ? 'bg-[#5865F2] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>أوامر البوت ({enabledCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('games')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              section === 'games'
                ? 'bg-[#7C3AED] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>الألعاب (قريباً)</span>
          </button>
        </div>
      </div>

      {section === 'commands' ? (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Commands List (8 cols) */}
            <div className="xl:col-span-8 space-y-4">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px] relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث عن أمر مثل rules أو warn..."
                    className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-[#121520] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#5865F2]"
                  />
                </div>

                <div className="flex items-center gap-1.5 max-w-full overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'utility', label: 'تنظيم' },
                      { id: 'moderation', label: 'إدارة' },
                      { id: 'fun', label: 'ترفيه' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCatFilter(item.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                        catFilter === item.id
                          ? 'bg-[#5865F2]/20 border-[#5865F2]/60 text-white'
                          : 'bg-[#121520] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={openCreateForm}
                  className="btn-brand-gradient px-4 py-2.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>أمر جديد</span>
                </button>
              </div>

              {/* Command Cards */}
              {filteredCommands.length === 0 ? (
                <div className="rounded-xl bg-[#121520] border border-white/10 p-10 text-center space-y-2">
                  <p className="text-sm text-slate-300">لا توجد أوامر مطابقة لبحثك.</p>
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="text-xs font-semibold text-indigo-300 hover:text-indigo-200"
                  >
                    + أضف أمراً مخصصاً الآن
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredCommands.map((cmd) => {
                    const meta = COMMAND_CATEGORY_META[cmd.category];
                    const isPreviewed = previewCommand?.id === cmd.id;
                    return (
                      <div
                        key={cmd.id}
                        className={`rounded-xl bg-[#121520] border p-4 space-y-3 transition-colors ${
                          isPreviewed
                            ? 'border-[#5865F2]/70'
                            : 'border-white/10 hover:border-white/20'
                        } ${cmd.enabled ? '' : 'opacity-65'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <code
                                dir="ltr"
                                className="text-sm font-bold font-mono text-white"
                              >
                                /{cmd.name}
                              </code>
                              <span
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-md"
                                style={{ color: meta.color, backgroundColor: meta.bg }}
                              >
                                {meta.labelAr}
                              </span>
                              {cmd.staffOnly && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                                  <Shield className="w-3 h-3" />
                                  <span>مشرفون</span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 leading-relaxed">
                              {cmd.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={cmd.enabled}
                            aria-label={`تفعيل الأمر /${cmd.name}`}
                            onClick={() => toggleCommand(cmd.id)}
                            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                              cmd.enabled ? 'bg-[#5865F2]' : 'bg-slate-700'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                                cmd.enabled ? 'left-0.5' : 'right-0.5'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                          <button
                            type="button"
                            onClick={() => setPreviewCmdId(cmd.id)}
                            className="text-xs font-medium text-indigo-300 hover:text-indigo-200 flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>جرّب الأمر</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(cmd)}
                              aria-label={`تعديل /${cmd.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCommand(cmd.id)}
                              aria-label={`حذف /${cmd.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Live Discord Chat Preview (4 cols) */}
            <div className="xl:col-span-4 space-y-4">
              <div className="rounded-2xl bg-[#1E1F22] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 bg-[#2B2D31] border-b border-black/25 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">
                    تجربة الأمر داخل Discord
                  </span>
                  <span dir="ltr" className="text-[11px] font-mono text-slate-400">
                    # general-chat
                  </span>
                </div>

                {previewCommand ? (
                  <div className="p-4 space-y-4">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <span>استخدم عضو</span>
                      <code
                        dir="ltr"
                        className="px-1.5 py-0.5 rounded bg-[#5865F2]/25 text-indigo-200 font-mono"
                      >
                        /{previewCommand.name}
                      </code>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#5865F2] flex items-center justify-center text-xs font-bold text-white shrink-0">
                        AI
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">
                            Discord AI Bot
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#5865F2] text-white font-bold uppercase">
                            APP
                          </span>
                        </div>
                        <div className="text-xs text-slate-200 leading-relaxed whitespace-pre-line bg-[#2B2D31] border border-white/5 rounded-lg p-3">
                          {renderFormattedReply(
                            formatCommandPreview(
                              previewCommand.reply,
                              'Ahmed',
                              blueprint.name,
                            ),
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {previewCommand.staffOnly
                            ? 'يظهر هذا الرد للمشرف فقط'
                            : 'يظهر هذا الرد لجميع أعضاء القناة'}
                          {previewCommand.cooldownSeconds > 0
                            ? ` · انتظار ${previewCommand.cooldownSeconds}ث`
                            : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="p-6 text-center text-xs text-slate-400">
                    اختر أمراً لتجربة شكل رده هنا.
                  </p>
                )}
              </div>

              {/* Export Bot Commands Script */}
              <div className="rounded-2xl bg-[#121520] border border-white/10 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Code2 className="w-4 h-4 text-[#5865F2]" />
                  <span>تحميل كود الأوامر للبوت</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  ملف جاهز لتشغيل <span className="text-white font-semibold tabular-nums">{enabledCount}</span> أمر مفعّل على استضافة البوت (Wispbyte أو Railway) مباشرةً.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText('cmds-script', botScript)}
                    className="py-2 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5"
                  >
                    {copiedKey === 'cmds-script' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>نسخ الكود</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        'commands-bot.mjs',
                        botScript,
                        'text/javascript;charset=utf-8',
                      )
                    }
                    className="py-2 px-3 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>commands-bot.mjs</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      'bot-commands.json',
                      JSON.stringify(commands, null, 2),
                      'application/json;charset=utf-8',
                    )
                  }
                  className="w-full py-1.5 text-[11px] text-slate-400 hover:text-white transition-colors"
                >
                  تحميل قائمة الأوامر كملف JSON
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Upcoming Mini-Games Hub (not active yet — exact match to user request) */
        <div className="space-y-5">
          <div className="rounded-2xl bg-gradient-to-l from-[#1C1635] to-[#121520] border border-violet-400/25 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
                <Sparkles className="w-4 h-4" />
                <span>قسم الألعاب — قريباً (جاهز للتصميم عند موافقتك)</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                هذه الألعاب ليست مفعّلة بعد. اختر الألعاب التي تعجبك لسيرفرك الآن، وإذا أعجبك التصميم أخبرني لأبنيها وأفعّلها لك داخل البوت!
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const text =
                  selectedGameNames.length > 0
                    ? `الألعاب التي أريد تصميمها:\n- ${selectedGameNames.join('\n- ')}`
                    : 'لم يتم اختيار ألعاب بعد';
                void copyText('games-plan', text);
                onNotify?.('تم نسخ قائمة الألعاب المختارة');
              }}
              className="px-4 py-2 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/35 text-xs font-semibold text-violet-100 whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              {copiedKey === 'games-plan' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>تم نسخ خطتك</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الألعاب المختارة ({selectedGames.length})</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {GAME_BLUEPRINTS.map((game) => {
              const picked = selectedGames.includes(game.id);
              return (
                <div
                  key={game.id}
                  className={`rounded-2xl bg-[#121520] border p-5 flex flex-col justify-between gap-4 transition-colors ${
                    picked ? 'border-violet-400/60' : 'border-white/10'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0"
                        style={{
                          backgroundColor: `${game.accent}20`,
                          border: `1px solid ${game.accent}45`,
                        }}
                      >
                        {game.emoji}
                      </div>
                      <span className="text-[10px] font-semibold text-slate-300 bg-white/5 border border-white/10 px-2.5 py-1 rounded-md">
                        قريباً
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-white">{game.titleAr}</h3>
                        <code
                          dir="ltr"
                          className="text-xs font-mono text-indigo-300"
                        >
                          {game.command}
                        </code>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {game.summary}
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#1E1F22] border border-white/5 px-3 py-2 text-[11px] text-slate-300">
                      {game.exampleOutput}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                    <span className="text-[11px] text-slate-400">{game.players}</span>
                    <button
                      type="button"
                      onClick={() => toggleGame(game.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        picked
                          ? 'bg-violet-500 text-white'
                          : 'bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10'
                      }`}
                    >
                      {picked ? 'مختارة ✓' : 'أضف لخطتي'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Command Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#121520] border border-white/15 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingId ? 'تعديل الأمر' : 'إضافة أمر جديد للبوت'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="إغلاق"
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 text-xs">
                  <span className="text-slate-300 font-medium">اسم الأمر (إنجليزي بدون /)</span>
                  <input
                    dir="ltr"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="vip"
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0D14] border border-white/10 text-white font-mono focus:outline-none focus:border-[#5865F2]"
                  />
                </label>
                <label className="space-y-1.5 text-xs">
                  <span className="text-slate-300 font-medium">التصنيف</span>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as BotCommandCategory)}
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0D14] border border-white/10 text-white focus:outline-none focus:border-[#5865F2]"
                  >
                    <option value="utility">تنظيم ومساعدة</option>
                    <option value="moderation">إدارة وحماية</option>
                    <option value="fun">ترفيه ومجتمع</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300 font-medium">وصف مختصر يظهر للأعضاء</span>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="مثال: يعرض مزايا عضوية VIP وكيفية الاشتراك"
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0D14] border border-white/10 text-white focus:outline-none focus:border-[#5865F2]"
                />
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300 font-medium">
                  الرسالة التي يرد بها البوت{' '}
                  <span className="text-slate-500">
                    (يمكنك استخدام <code dir="ltr">{'{user}'}</code> و<code dir="ltr">{'{server}'}</code>)
                  </span>
                </span>
                <textarea
                  rows={4}
                  value={formReply}
                  onChange={(e) => setFormReply(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0D14] border border-white/10 text-white leading-relaxed focus:outline-none focus:border-[#5865F2]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formStaffOnly}
                    onChange={(e) => setFormStaffOnly(e.target.checked)}
                    className="rounded border-white/20 bg-[#0B0D14]"
                  />
                  <span>للمشرفين فقط (رد خاص)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span>مهلة الانتظار (ثانية):</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={formCooldown}
                    onChange={(e) => setFormCooldown(Number(e.target.value) || 0)}
                    className="w-16 px-2 py-1 rounded bg-[#0B0D14] border border-white/10 text-white tabular-nums"
                  />
                </label>
              </div>

              {formError && (
                <div role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/5"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveCommand}
                className="btn-brand-gradient px-5 py-2 rounded-lg text-xs font-semibold text-white"
              >
                {editingId ? 'حفظ التعديلات' : 'إضافة الأمر'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
