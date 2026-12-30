import { ExternalLink } from 'lucide-react';
import type { ChannelAddonItem, ChannelWelcomeCard } from '../types/discord';
import { formatTemplateText, sanitizeExternalUrl, sanitizeMediaUrl } from '../lib/channelSettings';

interface ChannelExtrasPreviewProps {
  serverName: string;
  welcomeCard?: ChannelWelcomeCard;
  addons?: ChannelAddonItem[];
  previewMemberName?: string;
  previewMemberAvatar?: string;
}

export function ChannelExtrasPreview({
  serverName,
  welcomeCard,
  addons,
  previewMemberName = 'Ahmed',
  previewMemberAvatar,
}: ChannelExtrasPreviewProps) {
  const ctx = {
    userName: previewMemberName,
    serverName,
    memberCount: 142,
  };

  const hasWelcome = Boolean(welcomeCard?.enabled);
  const safeAddons = addons || [];

  if (!hasWelcome && safeAddons.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* Custom Welcome Card */}
      {hasWelcome && welcomeCard && (
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-[#5865F2] flex items-center justify-center text-xs font-bold text-white shrink-0">
            AI
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-white">Welcome Bot</span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#5865F2] text-white uppercase">
                APP
              </span>
              <span className="text-slate-400">اليوم</span>
            </div>

            <div
              className="rounded-lg bg-[#2B2D31] overflow-hidden border border-white/5"
              style={{ borderRight: `4px solid ${welcomeCard.accentColor || '#5865F2'}` }}
            >
              {/* Banner image / visual backdrop */}
              {sanitizeMediaUrl(welcomeCard.backgroundImageUrl) ? (
                <div className="relative h-32 sm:h-40 w-full bg-[#1E1F22] overflow-hidden">
                  <img
                    src={sanitizeMediaUrl(welcomeCard.backgroundImageUrl)}
                    alt="خلفية الترحيب"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#2B2D31] via-[#2B2D31]/30 to-transparent" />
                </div>
              ) : null}

              <div className="p-4 space-y-2.5">
                <div className="flex items-center gap-3">
                  {welcomeCard.showMemberAvatar && (
                    <div
                      className="w-12 h-12 rounded-full shrink-0 overflow-hidden flex items-center justify-center text-sm font-bold text-white ring-2"
                      style={{
                        backgroundColor: welcomeCard.accentColor || '#5865F2',
                        boxShadow: `0 0 0 2px ${welcomeCard.accentColor || '#5865F2'}66`,
                      }}
                    >
                      {previewMemberAvatar ? (
                        <img
                          src={previewMemberAvatar}
                          alt="صورة العضو"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{previewMemberName.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-white leading-snug">
                      {formatTemplateText(welcomeCard.title || 'أهلاً بك!', ctx)}
                    </h4>
                    {welcomeCard.showMemberAvatar && (
                      <div className="text-[11px] text-slate-400">
                        انضم{' '}
                        <span dir="ltr" className="inline-block text-indigo-300 font-medium">
                          @{previewMemberName}
                        </span>{' '}
                        للتو
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {formatTemplateText(welcomeCard.message || '', ctx)}
                </p>

                {welcomeCard.footerText && (
                  <div className="pt-1 text-[11px] text-slate-400 border-t border-white/5">
                    {formatTemplateText(welcomeCard.footerText, ctx)}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Room Add-ons */}
      {safeAddons.map((addon) => {
        if (addon.type === 'embed') {
          const safeImg = sanitizeMediaUrl(addon.imageUrl);
          return (
            <div key={addon.id} className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#5865F2] flex items-center justify-center text-xs font-bold text-white shrink-0">
                AI
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-white">Server Bot</span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#5865F2] text-white uppercase">
                    APP
                  </span>
                </div>
                <div
                  className="rounded-lg bg-[#2B2D31] p-4 space-y-2 border border-white/5"
                  style={{ borderRight: `4px solid ${addon.color || '#5865F2'}` }}
                >
                  {addon.title && (
                    <h4 className="text-sm font-bold text-white">
                      {formatTemplateText(addon.title, ctx)}
                    </h4>
                  )}
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                    {formatTemplateText(addon.content, ctx)}
                  </p>
                  {safeImg && (
                    <img
                      src={safeImg}
                      alt={addon.title || 'صورة البطاقة'}
                      className="mt-2 rounded-lg max-h-48 w-full object-cover border border-white/5"
                    />
                  )}
                  {addon.footerText && (
                    <div className="pt-1 text-[11px] text-slate-400">
                      {formatTemplateText(addon.footerText, ctx)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        }

        if (addon.type === 'button_link') {
          const btnClass =
            addon.buttonStyle === 'success'
              ? 'bg-[#248046] hover:bg-[#1A6334]'
              : addon.buttonStyle === 'secondary'
                ? 'bg-[#4E5058] hover:bg-[#6D6F78]'
                : 'bg-[#5865F2] hover:bg-[#4752C4]';
          const safeUrl = sanitizeExternalUrl(addon.buttonUrl);
          return (
            <div key={addon.id} className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-[#5865F2] flex items-center justify-center text-xs font-bold text-white shrink-0">
                AI
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-white">Server Bot</span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#5865F2] text-white uppercase">
                    APP
                  </span>
                </div>
                <div className="rounded-lg bg-[#2B2D31] p-3.5 border border-white/5 space-y-1">
                  {addon.title && (
                    <div className="text-xs font-bold text-white">
                      {formatTemplateText(addon.title, ctx)}
                    </div>
                  )}
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {formatTemplateText(addon.content, ctx)}
                  </p>
                </div>
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold text-white ${btnClass}`}
                  >
                    <span>{addon.buttonLabel || 'زر تفاعلي'}</span>
                    {safeUrl && <ExternalLink className="w-3 h-3 opacity-80" />}
                  </span>
                </div>
              </div>
            </div>
          );
        }

        if (addon.type === 'auto_react') {
          return (
            <div
              key={addon.id}
              className="rounded-lg bg-[#2B2D31] p-3.5 border border-white/5 space-y-2"
            >
              <div className="text-[11px] font-semibold text-emerald-300">
                تفاعلات تلقائية عند إرسال أي رسالة
              </div>
              {addon.content && (
                <p className="text-xs text-slate-300 leading-relaxed">{addon.content}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(addon.reactions || ['✅', '❌']).map((emoji, i) => (
                  <span
                    key={`${emoji}-${i}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1E1F22] border border-[#5865F2]/40 text-xs text-slate-100"
                  >
                    <span>{emoji}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">1</span>
                  </span>
                ))}
              </div>
            </div>
          );
        }

        // Plain bot message
        return (
          <div key={addon.id} className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-[#5865F2] flex items-center justify-center text-xs font-bold text-white shrink-0">
              AI
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-white">Server Bot</span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#5865F2] text-white uppercase">
                  APP
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {formatTemplateText(addon.content, ctx)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
