import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Hash,
  ImagePlus,
  Lock,
  Megaphone,
  MessageSquare,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCircle2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ChannelAddonItem,
  ChannelAddonType,
  ChannelType,
  ChannelWelcomeCard,
  DiscordChannel,
  DiscordRole,
} from '../types/discord';
import {
  QUICK_REACTION_EMOJIS,
  SLOWMODE_PRESETS,
  WELCOME_CARD_GRADIENTS,
  createDefaultAddon,
  createDefaultWelcomeCard,
  sanitizeMediaUrl,
} from '../lib/channelSettings';
import { ChannelExtrasPreview } from './ChannelExtrasPreview';

interface ChannelStudioModalProps {
  channel: DiscordChannel;
  categoryName: string;
  serverName: string;
  roles: DiscordRole[];
  defaultWelcomeMessage?: string;
  onSave: (updated: DiscordChannel) => void;
  onClose: () => void;
}

async function compressImageFile(file: File, maxWidth = 820, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('صيغة الصورة غير مدعومة'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('تعذر معالجة الصورة'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ChannelStudioModal({
  channel,
  categoryName,
  serverName,
  roles,
  defaultWelcomeMessage,
  onSave,
  onClose,
}: ChannelStudioModalProps) {
  const [draft, setDraft] = useState<DiscordChannel>(() => ({
    ...channel,
    addons: channel.addons ? channel.addons.map((a) => ({ ...a })) : [],
    allowedRoles: channel.allowedRoles ? [...channel.allowedRoles] : [],
    welcomeCard: channel.welcomeCard ? { ...channel.welcomeCard } : undefined,
  }));

  const [tab, setTab] = useState<'settings' | 'welcome' | 'addons'>(() =>
    channel.name.toLowerCase().includes('welcome') || channel.welcomeCard?.enabled
      ? 'welcome'
      : 'settings',
  );
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [previewAvatar, setPreviewAvatar] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [newEmojiInput, setNewEmojiInput] = useState<Record<string, string>>({});

  const welcomeFileRef = useRef<HTMLInputElement | null>(null);
  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const addonFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const isVoice = draft.type === 'voice';

  const ensureWelcome = (): ChannelWelcomeCard =>
    draft.welcomeCard || createDefaultWelcomeCard(serverName, defaultWelcomeMessage);

  const patchWelcome = (patch: Partial<ChannelWelcomeCard>) => {
    setDraft((prev) => ({
      ...prev,
      welcomeCard: {
        ...(prev.welcomeCard || createDefaultWelcomeCard(serverName, defaultWelcomeMessage)),
        ...patch,
      },
    }));
  };

  const insertToken = (token: string) => {
    const current = ensureWelcome();
    patchWelcome({ message: `${current.message}${current.message.endsWith(' ') || !current.message ? '' : ' '}${token}` });
  };

  const handleUploadWelcomeBg = async (file?: File) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('اختر ملف صورة فقط (PNG أو JPG أو WebP).');
      return;
    }
    try {
      const dataUrl = await compressImageFile(file, 840, 0.78);
      patchWelcome({ backgroundImageUrl: dataUrl, enabled: true });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'فشل رفع الصورة.');
    }
  };

  const handleUploadAvatarPreview = async (file?: File) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFile(file, 200, 0.85);
      setPreviewAvatar(dataUrl);
      patchWelcome({ showMemberAvatar: true });
    } catch {
      setUploadError('تعذر معاينة صورة العضو.');
    }
  };

  const handleUploadAddonImage = async (addonId: string, file?: File) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressImageFile(file, 720, 0.76);
      updateAddon(addonId, { imageUrl: dataUrl });
    } catch {
      setUploadError('تعذر رفع صورة البطاقة.');
    }
  };

  const addAddon = (type: ChannelAddonType) => {
    const item = createDefaultAddon(type);
    setDraft((prev) => ({
      ...prev,
      addons: [...(prev.addons || []), item],
    }));
  };

  const updateAddon = (id: string, patch: Partial<ChannelAddonItem>) => {
    setDraft((prev) => ({
      ...prev,
      addons: (prev.addons || []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const removeAddon = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      addons: (prev.addons || []).filter((a) => a.id !== id),
    }));
  };

  const moveAddon = (index: number, delta: -1 | 1) => {
    const list = [...(draft.addons || [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    setDraft((prev) => ({ ...prev, addons: list }));
  };

  const toggleAllowedRole = (roleName: string) => {
    const list = draft.allowedRoles || [];
    const exists = list.includes(roleName);
    setDraft((prev) => ({
      ...prev,
      allowedRoles: exists ? list.filter((r) => r !== roleName) : [...list, roleName],
    }));
  };

  const toggleReaction = (addon: ChannelAddonItem, emoji: string) => {
    const current = addon.reactions || [];
    const next = current.includes(emoji)
      ? current.filter((e) => e !== emoji)
      : [...current, emoji].slice(0, 8);
    updateAddon(addon.id, { reactions: next });
  };

  const handleSave = () => {
    onSave({
      ...draft,
      name: draft.name.trim() || channel.name,
      welcomeCard: draft.welcomeCard
        ? {
            ...draft.welcomeCard,
            backgroundImageUrl: sanitizeMediaUrl(draft.welcomeCard.backgroundImageUrl) || undefined,
          }
        : undefined,
      addons: (draft.addons || []).map((a) => ({
        ...a,
        imageUrl: sanitizeMediaUrl(a.imageUrl) || undefined,
      })),
    });
    onClose();
  };

  const welcomeState = ensureWelcome();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`تخصيص داخل غرفة ${channel.name}`}
    >
      <div className="w-full max-w-6xl h-[94vh] sm:h-[88vh] rounded-t-2xl sm:rounded-2xl bg-[#121520] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#161A28]">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#5865F2]/20 border border-[#5865F2]/40 flex items-center justify-center text-indigo-300 shrink-0">
              {isVoice ? (
                <Volume2 className="w-4 h-4" />
              ) : draft.type === 'announcement' ? (
                <Megaphone className="w-4 h-4" />
              ) : draft.type === 'forum' ? (
                <MessageSquare className="w-4 h-4" />
              ) : (
                <Hash className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                تخصيص داخل غرفة{' '}
                <span dir="ltr" className="inline-block font-mono text-indigo-300">
                  #{draft.name}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                قسم {categoryName} · عدّل الإعدادات والترحيب والصور والإضافات لهذه الغرفة فقط
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الغرفة"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mobile Edit / Preview Switcher */}
        <div className="lg:hidden px-4 py-2 border-b border-white/10 bg-[#0E111B] flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobilePane('edit')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mobilePane === 'edit' ? 'bg-[#5865F2] text-white' : 'text-slate-400 bg-white/5'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>الإعدادات والإضافات</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mobilePane === 'preview' ? 'bg-[#7C3AED] text-white' : 'text-slate-400 bg-white/5'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>معاينة الغرفة</span>
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Editor Column (7 cols) */}
          <div
            className={`${
              mobilePane === 'edit' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-7 flex-col min-h-0 border-l border-white/10`}
          >
            {/* Section Tabs */}
            <div className="px-4 py-2.5 border-b border-white/5 bg-[#0E111B] flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => setTab('settings')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  tab === 'settings'
                    ? 'bg-[#5865F2] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>إعدادات الغرفة</span>
              </button>
              {!isVoice && (
                <>
                  <button
                    type="button"
                    onClick={() => setTab('welcome')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                      tab === 'welcome'
                        ? 'bg-[#7C3AED] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>رسالة الترحيب والصورة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('addons')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                      tab === 'addons'
                        ? 'bg-[#5865F2] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>محتوى وإضافات ({(draft.addons || []).length})</span>
                  </button>
                </>
              )}
            </div>

            {/* Scrollable Tab Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {uploadError && (
                <div
                  role="alert"
                  className="text-xs text-rose-200 bg-rose-500/15 border border-rose-500/30 rounded-lg px-3 py-2"
                >
                  {uploadError}
                </div>
              )}

              {/* TAB 1: ROOM SETTINGS */}
              {tab === 'settings' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <label className="sm:col-span-2 space-y-1 text-xs">
                      <span className="text-slate-300 font-medium">الإيموجي</span>
                      <input
                        type="text"
                        value={draft.emoji || ''}
                        onChange={(e) => setDraft({ ...draft, emoji: e.target.value })}
                        className="w-full h-10 text-center rounded-lg bg-[#0B0D14] border border-white/10 text-base text-white"
                      />
                    </label>
                    <label className="sm:col-span-6 space-y-1 text-xs">
                      <span className="text-slate-300 font-medium">اسم الغرفة</span>
                      <input
                        dir="ltr"
                        type="text"
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg bg-[#0B0D14] border border-white/10 text-sm text-white font-latin"
                      />
                    </label>
                    <label className="sm:col-span-4 space-y-1 text-xs">
                      <span className="text-slate-300 font-medium">نوع الغرفة</span>
                      <select
                        value={draft.type}
                        onChange={(e) =>
                          setDraft({ ...draft, type: e.target.value as ChannelType })
                        }
                        className="w-full h-10 px-2.5 rounded-lg bg-[#0B0D14] border border-white/10 text-xs text-white"
                      >
                        <option value="text">نصية (Text)</option>
                        <option value="voice">صوتية (Voice)</option>
                        <option value="announcement">إعلانات (Announcement)</option>
                        <option value="forum">منتدى (Forum)</option>
                      </select>
                    </label>
                  </div>

                  {!isVoice ? (
                    <>
                      <label className="block space-y-1 text-xs">
                        <span className="text-slate-300 font-medium">وصف / موضوع الغرفة</span>
                        <textarea
                          rows={2}
                          value={draft.topic || ''}
                          onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
                          placeholder="مثال: غرفة الترحيب بالأعضاء الجدد والتعريف بقوانين السيرفر"
                          className="w-full p-3 rounded-lg bg-[#0B0D14] border border-white/10 text-xs text-white leading-relaxed"
                        />
                      </label>

                      <div className="space-y-2">
                        <div className="text-xs text-slate-300 font-medium">
                          مهلة الإرسال بين الرسائل (Slowmode)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {SLOWMODE_PRESETS.map((preset) => (
                            <button
                              key={preset.seconds}
                              type="button"
                              onClick={() =>
                                setDraft({ ...draft, slowmodeSeconds: preset.seconds })
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                (draft.slowmodeSeconds || 0) === preset.seconds
                                  ? 'bg-[#5865F2] border-[#5865F2] text-white'
                                  : 'bg-[#0B0D14] border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <label className="block space-y-1.5 text-xs">
                      <span className="text-slate-300 font-medium">
                        الحد الأقصى للأعضاء في الروم الصوتي (0 = مفتوح للجميع)
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={draft.userLimit || 0}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            userLimit: Math.max(0, Math.min(99, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-28 h-10 px-3 rounded-lg bg-[#0B0D14] border border-white/10 text-sm text-white tabular-nums"
                      />
                    </label>
                  )}

                  {/* Quick Toggles */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {!isVoice && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, readOnly: !draft.readOnly })}
                        className={`p-3 rounded-xl border text-right text-xs transition-colors ${
                          draft.readOnly
                            ? 'bg-indigo-500/15 border-indigo-400/50 text-white'
                            : 'bg-[#0B0D14] border-white/10 text-slate-300'
                        }`}
                      >
                        <div className="font-semibold">قراءة فقط</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {draft.readOnly ? 'الأعضاء لا يمكنهم الكتابة' : 'الكتابة متاحة للجميع'}
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, isPrivate: !draft.isPrivate })}
                      className={`p-3 rounded-xl border text-right text-xs transition-colors ${
                        draft.isPrivate
                          ? 'bg-amber-500/15 border-amber-400/50 text-white'
                          : 'bg-[#0B0D14] border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>غرفة خاصة</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {draft.isPrivate ? 'مخفية عن @everyone' : 'مرئية لجميع الأعضاء'}
                      </div>
                    </button>

                    {!isVoice && (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, nsfw: !draft.nsfw })}
                        className={`p-3 rounded-xl border text-right text-xs transition-colors ${
                          draft.nsfw
                            ? 'bg-rose-500/15 border-rose-400/50 text-white'
                            : 'bg-[#0B0D14] border-white/10 text-slate-300'
                        }`}
                      >
                        <div className="font-semibold">تصنيف +18 (NSFW)</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {draft.nsfw ? 'مفعّل لهذه الغرفة' : 'غير مفعّل'}
                        </div>
                      </button>
                    )}
                  </div>

                  {/* Allowed Roles Picker when Private */}
                  {draft.isPrivate && roles.length > 0 && (
                    <div className="rounded-xl bg-[#0B0D14] border border-white/10 p-4 space-y-2.5">
                      <div className="text-xs font-semibold text-white">
                        الأدوار المسموح لها بدخول هذه الغرفة
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {roles.map((r) => {
                          const active = (draft.allowedRoles || []).includes(r.name);
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => toggleAllowedRole(r.name)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors ${
                                active
                                  ? 'bg-[#5865F2]/25 border-[#5865F2] text-white'
                                  : 'bg-[#121520] border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: r.color }}
                              />
                              <span>{r.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: WELCOME CARD & IMAGE */}
              {tab === 'welcome' && !isVoice && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#0B0D14] border border-white/10 p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">
                        تفعيل بطاقة الترحيب في هذه الغرفة
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        تظهر رسالة الترحيب مع صورة خلفية وصورة العضو عند انضمام عضو جديد.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(draft.welcomeCard?.enabled)}
                      aria-label="تفعيل بطاقة الترحيب"
                      onClick={() =>
                        patchWelcome({ enabled: !(draft.welcomeCard?.enabled ?? false) })
                      }
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                        draft.welcomeCard?.enabled ? 'bg-[#7C3AED]' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${
                          draft.welcomeCard?.enabled ? 'left-1' : 'right-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-3.5">
                    <label className="block space-y-1 text-xs">
                      <span className="text-slate-300 font-medium">عنوان بطاقة الترحيب</span>
                      <input
                        type="text"
                        value={welcomeState.title}
                        onChange={(e) => patchWelcome({ title: e.target.value, enabled: true })}
                        placeholder={`أهلاً بك في ${serverName}!`}
                        className="w-full h-10 px-3 rounded-lg bg-[#0B0D14] border border-white/10 text-sm text-white"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-300 font-medium">نص رسالة الترحيب</span>
                        <div className="flex items-center gap-1">
                          {[
                            { token: '{user}', label: '+ اسم العضو' },
                            { token: '{server}', label: '+ اسم السيرفر' },
                            { token: '{memberCount}', label: '+ رقم العضو' },
                          ].map((btn) => (
                            <button
                              key={btn.token}
                              type="button"
                              onClick={() => insertToken(btn.token)}
                              className="px-2 py-1 rounded bg-white/5 hover:bg-[#5865F2]/30 border border-white/10 text-[10px] text-indigo-200"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={4}
                        value={welcomeState.message}
                        onChange={(e) => patchWelcome({ message: e.target.value, enabled: true })}
                        className="w-full p-3 rounded-lg bg-[#0B0D14] border border-white/10 text-xs sm:text-sm text-white leading-relaxed"
                      />
                    </div>

                    {/* Member Avatar Toggle */}
                    <div className="rounded-xl bg-[#0B0D14] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <UserCircle2 className="w-5 h-5 text-indigo-300 shrink-0" />
                        <div>
                          <div className="text-xs font-semibold text-white">
                            إظهار صورة العضو الجديد
                          </div>
                          <div className="text-[11px] text-slate-400">
                            تُعرض صورة حساب العضو تلقائياً داخل البطاقة
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          ref={avatarFileRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleUploadAvatarPreview(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => avatarFileRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200"
                        >
                          جرّب بصورتك
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={welcomeState.showMemberAvatar}
                          aria-label="إظهار صورة العضو"
                          onClick={() =>
                            patchWelcome({
                              showMemberAvatar: !welcomeState.showMemberAvatar,
                              enabled: true,
                            })
                          }
                          className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                            welcomeState.showMemberAvatar ? 'bg-[#5865F2]' : 'bg-slate-700'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                              welcomeState.showMemberAvatar ? 'left-0.5' : 'right-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Welcome Banner Image */}
                    <div className="rounded-xl bg-[#0B0D14] border border-white/10 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          صورة خلفية الترحيب (اختياري)
                        </span>
                        <div className="flex items-center gap-2">
                          <input
                            ref={welcomeFileRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              void handleUploadWelcomeBg(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => welcomeFileRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-[11px] font-semibold text-white flex items-center gap-1.5"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>رفع صورة</span>
                          </button>
                          {welcomeState.backgroundImageUrl && (
                            <button
                              type="button"
                              onClick={() => patchWelcome({ backgroundImageUrl: '' })}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 text-[11px]"
                            >
                              إزالة
                            </button>
                          )}
                        </div>
                      </div>

                      <input
                        dir="ltr"
                        type="url"
                        value={
                          welcomeState.backgroundImageUrl?.startsWith('data:')
                            ? ''
                            : welcomeState.backgroundImageUrl || ''
                        }
                        onChange={(e) =>
                          patchWelcome({ backgroundImageUrl: e.target.value, enabled: true })
                        }
                        placeholder="أو الصق رابط صورة مباشر https://..."
                        className="w-full h-9 px-3 rounded-lg bg-[#121520] border border-white/10 text-xs text-white placeholder:text-slate-500"
                      />
                      <p className="text-[11px] text-slate-500">
                        لإرسال الصورة تلقائياً في Discord عند تطبيق السيرفر، يُفضّل وضع رابط مباشر{' '}
                        <code dir="ltr">https://</code> (أما الصور المرفوعة من الجهاز فتظهر فوراً في المعاينة).
                      </p>
                    </div>

                    {/* Color & Footer */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="text-xs text-slate-300 font-medium">لون إطار البطاقة</div>
                        <div className="flex flex-wrap gap-2">
                          {WELCOME_CARD_GRADIENTS.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => patchWelcome({ accentColor: g.color, enabled: true })}
                              aria-label={g.label}
                              className={`w-7 h-7 rounded-full border-2 transition-transform ${
                                welcomeState.accentColor.toUpperCase() === g.color
                                  ? 'scale-110 border-white'
                                  : 'border-transparent'
                              }`}
                              style={{ backgroundColor: g.color }}
                            />
                          ))}
                        </div>
                      </div>

                      <label className="space-y-1 text-xs">
                        <span className="text-slate-300 font-medium">نص صغير أسفل البطاقة</span>
                        <input
                          type="text"
                          value={welcomeState.footerText || ''}
                          onChange={(e) => patchWelcome({ footerText: e.target.value, enabled: true })}
                          placeholder="نتمنى لك وقتاً ممتعاً"
                          className="w-full h-9 px-3 rounded-lg bg-[#0B0D14] border border-white/10 text-xs text-white"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ROOM ADD-ONS */}
              {tab === 'addons' && !isVoice && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[#0B0D14] border border-white/10 p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-white">أضف عنصراً جديداً داخل الغرفة</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { type: 'embed', label: '+ بطاقة Embed' },
                          { type: 'message', label: '+ رسالة جاهزة' },
                          { type: 'button_link', label: '+ زر / رابط' },
                          { type: 'auto_react', label: '+ تفاعل تلقائي' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => addAddon(item.type)}
                          className="py-2 px-2.5 rounded-lg bg-[#121520] hover:bg-[#5865F2]/25 border border-white/10 hover:border-[#5865F2]/60 text-xs font-medium text-slate-200 transition-colors"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(draft.addons || []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
                      لم تُضف أي عناصر بعد. اختر أحد الأزرار أعلاه لإضافة بطاقة قوانين أو رسالة أو زر أو تفاعلات تلقائية داخل هذه الغرفة.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {(draft.addons || []).map((addon, idx) => (
                        <div
                          key={addon.id}
                          className="rounded-xl bg-[#0B0D14] border border-white/10 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-indigo-300">
                              {addon.type === 'embed'
                                ? 'بطاقة Embed'
                                : addon.type === 'button_link'
                                  ? 'زر تفاعلي / رابط'
                                  : addon.type === 'auto_react'
                                    ? 'تفاعلات تلقائية'
                                    : 'رسالة نصية جاهزة'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => moveAddon(idx, -1)}
                                disabled={idx === 0}
                                aria-label="تحريك لأعلى"
                                className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveAddon(idx, 1)}
                                disabled={idx === (draft.addons || []).length - 1}
                                aria-label="تحريك لأسفل"
                                className="p-1 text-slate-400 hover:text-white disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeAddon(addon.id)}
                                aria-label="حذف الإضافة"
                                className="p-1 text-slate-400 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {(addon.type === 'embed' || addon.type === 'button_link') && (
                            <input
                              type="text"
                              value={addon.title || ''}
                              onChange={(e) => updateAddon(addon.id, { title: e.target.value })}
                              placeholder="العنوان"
                              className="w-full h-9 px-3 rounded-lg bg-[#121520] border border-white/10 text-xs text-white"
                            />
                          )}

                          <textarea
                            rows={2}
                            value={addon.content}
                            onChange={(e) => updateAddon(addon.id, { content: e.target.value })}
                            placeholder="اكتب المحتوى هنا (يدعم {user} و {server})"
                            className="w-full p-2.5 rounded-lg bg-[#121520] border border-white/10 text-xs text-white leading-relaxed"
                          />

                          {addon.type === 'embed' && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="color"
                                  value={addon.color || '#5865F2'}
                                  onChange={(e) => updateAddon(addon.id, { color: e.target.value })}
                                  aria-label="لون البطاقة"
                                  className="w-8 h-8 rounded bg-transparent border border-white/10 cursor-pointer shrink-0"
                                />
                                <input
                                  dir="ltr"
                                  type="url"
                                  value={addon.imageUrl?.startsWith('data:') ? '' : addon.imageUrl || ''}
                                  onChange={(e) => updateAddon(addon.id, { imageUrl: e.target.value })}
                                  placeholder="رابط صورة https://... (اختياري)"
                                  className="flex-1 min-w-[160px] h-8 px-2.5 rounded bg-[#121520] border border-white/10 text-xs text-white"
                                />
                                <input
                                  ref={(el) => {
                                    addonFileRefs.current[addon.id] = el;
                                  }}
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleUploadAddonImage(addon.id, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => addonFileRefs.current[addon.id]?.click()}
                                  className="h-8 px-2.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 flex items-center gap-1"
                                >
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  <span>رفع</span>
                                </button>
                              </div>
                            </div>
                          )}

                          {addon.type === 'button_link' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={addon.buttonLabel || ''}
                                onChange={(e) =>
                                  updateAddon(addon.id, { buttonLabel: e.target.value })
                                }
                                placeholder="نص الزر"
                                className="h-9 px-2.5 rounded-lg bg-[#121520] border border-white/10 text-xs text-white"
                              />
                              <input
                                dir="ltr"
                                type="url"
                                value={addon.buttonUrl || ''}
                                onChange={(e) =>
                                  updateAddon(addon.id, { buttonUrl: e.target.value })
                                }
                                placeholder="https://example.com"
                                className="h-9 px-2.5 rounded-lg bg-[#121520] border border-white/10 text-xs text-white"
                              />
                              <select
                                value={addon.buttonStyle || 'primary'}
                                onChange={(e) =>
                                  updateAddon(addon.id, {
                                    buttonStyle: e.target.value as ChannelAddonItem['buttonStyle'],
                                  })
                                }
                                className="h-9 px-2 rounded-lg bg-[#121520] border border-white/10 text-xs text-white"
                              >
                                <option value="primary">لون أزرق Discord</option>
                                <option value="success">لون أخضر</option>
                                <option value="secondary">لون رمادي</option>
                              </select>
                            </div>
                          )}

                          {addon.type === 'auto_react' && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {QUICK_REACTION_EMOJIS.map((emoji) => {
                                  const active = (addon.reactions || []).includes(emoji);
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => toggleReaction(addon, emoji)}
                                      className={`w-9 h-9 rounded-lg border text-base transition-colors ${
                                        active
                                          ? 'bg-[#5865F2]/25 border-[#5865F2]'
                                          : 'bg-[#121520] border-white/10 hover:border-white/25'
                                      }`}
                                    >
                                      {emoji}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={newEmojiInput[addon.id] || ''}
                                  onChange={(e) =>
                                    setNewEmojiInput((prev) => ({
                                      ...prev,
                                      [addon.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="إيموجي مخصص..."
                                  className="w-36 h-8 px-2.5 rounded bg-[#121520] border border-white/10 text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const e = (newEmojiInput[addon.id] || '').trim();
                                    if (!e) return;
                                    toggleReaction(addon, e);
                                    setNewEmojiInput((prev) => ({ ...prev, [addon.id]: '' }));
                                  }}
                                  className="h-8 px-3 rounded bg-white/10 text-xs text-white"
                                >
                                  إضافة
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Live Discord Room Preview Column (5 cols) */}
          <div
            className={`${
              mobilePane === 'preview' ? 'flex' : 'hidden'
            } lg:flex lg:col-span-5 flex-col min-h-0 bg-[#313338]`}
          >
            <div className="px-4 py-3 bg-[#2B2D31] border-b border-black/25 flex items-center justify-between shrink-0" dir="ltr">
              <div className="flex items-center gap-1.5 min-w-0">
                {isVoice ? (
                  <Volume2 className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <Hash className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="text-sm font-semibold text-white truncate font-latin">
                  {draft.emoji ? `${draft.emoji}・` : ''}
                  {draft.name}
                </span>
                {draft.nsfw && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold">
                    18+
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-400 shrink-0">معاينة حية</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {draft.topic && (
                <div className="text-xs text-slate-300 bg-[#2B2D31]/70 border border-white/5 rounded-lg p-3 leading-relaxed">
                  {draft.topic}
                </div>
              )}

              <div className="flex flex-wrap gap-2 text-[11px] text-slate-300">
                <span className="px-2 py-0.5 rounded bg-[#232428] border border-white/10">
                  {draft.isPrivate ? 'خاصة 🔒' : 'عامة'}
                </span>
                {!isVoice && draft.readOnly && (
                  <span className="px-2 py-0.5 rounded bg-[#232428] border border-white/10">
                    قراءة فقط
                  </span>
                )}
                {!isVoice && draft.slowmodeSeconds ? (
                  <span className="px-2 py-0.5 rounded bg-[#232428] border border-white/10 tabular-nums">
                    Slowmode: {draft.slowmodeSeconds}ث
                  </span>
                ) : null}
                {isVoice && draft.userLimit ? (
                  <span className="px-2 py-0.5 rounded bg-[#232428] border border-white/10 tabular-nums">
                    الحد: {draft.userLimit} أعضاء
                  </span>
                ) : null}
              </div>

              {isVoice ? (
                <div className="rounded-xl bg-[#2B2D31] border border-white/5 p-6 text-center space-y-2">
                  <Volume2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="text-sm font-semibold text-white">غرفة صوتية</div>
                  <p className="text-xs text-slate-400">
                    {draft.userLimit
                      ? `تستوعب حتى ${draft.userLimit} أعضاء في نفس الوقت.`
                      : 'مفتوحة لعدد غير محدود من الأعضاء.'}
                  </p>
                </div>
              ) : (
                <>
                  <ChannelExtrasPreview
                    serverName={serverName}
                    welcomeCard={draft.welcomeCard}
                    addons={draft.addons}
                    previewMemberAvatar={previewAvatar}
                  />
                  {!draft.welcomeCard?.enabled && (draft.addons || []).length === 0 && (
                    <div className="rounded-xl bg-[#2B2D31] border border-dashed border-white/10 p-6 text-center text-xs text-slate-400 leading-relaxed">
                      فعّل <strong>رسالة الترحيب والصورة</strong> أو أضف بطاقة / زر / تفاعلات تلقائية لرؤية شكلها الحقيقي داخل الغرفة هنا فوراً.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-[#161A28] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs text-slate-300 hover:bg-white/5"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="btn-brand-gradient px-6 py-2.5 rounded-xl text-xs font-semibold text-white"
          >
            حفظ إعدادات الغرفة
          </button>
        </div>
      </div>
    </div>
  );
}
