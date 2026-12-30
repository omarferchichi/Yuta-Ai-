import type {
  ChannelAddonItem,
  ChannelAddonType,
  ChannelWelcomeCard,
  DiscordChannel,
} from '../types/discord.js';

export const SLOWMODE_PRESETS: Array<{ seconds: number; label: string }> = [
  { seconds: 0, label: 'إيقاف' },
  { seconds: 5, label: '5 ث' },
  { seconds: 10, label: '10 ث' },
  { seconds: 30, label: '30 ث' },
  { seconds: 60, label: '1 د' },
  { seconds: 300, label: '5 د' },
];

export const QUICK_REACTION_EMOJIS = ['✅', '❌', '👍', '❤️', '🔥', '🎉', '⭐', '🎫'];

export const WELCOME_CARD_GRADIENTS: Array<{ id: string; label: string; color: string }> = [
  { id: 'discord', label: 'أزرق Discord', color: '#5865F2' },
  { id: 'violet', label: 'بنفسجي ملكي', color: '#7C3AED' },
  { id: 'emerald', label: 'أخضر زمردي', color: '#10B981' },
  { id: 'amber', label: 'ذهبي دافئ', color: '#F59E0B' },
  { id: 'rose', label: 'وردي عصري', color: '#EC4899' },
  { id: 'cyan', label: 'سماوي مضيء', color: '#06B6D4' },
];

export function sanitizeMediaUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.slice(0, 1500);
  // Allow only raster image data URLs (block SVG/HTML/JS URIs)
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.slice(0, 180_000);
  }
  return '';
}

export function sanitizeExternalUrl(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.slice(0, 500);
  return '';
}

export function formatTemplateText(
  text: string,
  ctx: { userName: string; serverName: string; memberCount?: number },
): string {
  const safeCount = ctx.memberCount ?? 128;
  return text
    .replaceAll('{user}', `@${ctx.userName}`)
    .replaceAll('{server}', ctx.serverName)
    .replaceAll('{memberCount}', String(safeCount));
}

export function createDefaultWelcomeCard(
  serverName: string,
  fallbackMessage?: string,
  accentColor = '#5865F2',
): ChannelWelcomeCard {
  return {
    enabled: true,
    title: `أهلاً بك في ${serverName}!`,
    message:
      fallbackMessage?.trim() ||
      'يسعدنا انضمامك إلينا يا {user} في {server}! أنت العضو رقم {memberCount}. اقرأ القوانين واختر رتبك للبدء.',
    accentColor,
    showMemberAvatar: true,
    backgroundImageUrl: '',
    footerText: 'نتمنى لك وقتاً ممتعاً داخل السيرفر',
  };
}

export function createDefaultAddon(type: ChannelAddonType): ChannelAddonItem {
  const id = `addon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'embed':
      return {
        id,
        type: 'embed',
        title: 'عنوان البطاقة التوضيحية',
        content: 'اكتب هنا شرحاً مرتباً للأعضاء مثل القوانين أو معلومات المتجر أو طريقة التواصل.',
        color: '#5865F2',
        imageUrl: '',
        footerText: 'فريق الإدارة',
      };
    case 'button_link':
      return {
        id,
        type: 'button_link',
        title: 'وصول سريع للأعضاء',
        content: 'اضغط على الزر أدناه لفتح التذكرة أو الانتقال إلى الصفحة المطلوبة.',
        buttonLabel: 'افتح تذكرة دعم',
        buttonUrl: '',
        buttonStyle: 'primary',
      };
    case 'auto_react':
      return {
        id,
        type: 'auto_react',
        content: 'يتفاعل البوت تلقائياً بهذه الرموز مع كل رسالة جديدة داخل هذه الغرفة.',
        reactions: ['✅', '❌'],
      };
    case 'message':
    default:
      return {
        id,
        type: 'message',
        content: 'مرحباً {user}! هذه رسالة مثبتة من إدارة {server}.',
      };
  }
}

export function countChannelCustomizations(channel: DiscordChannel): number {
  let count = 0;
  if (channel.welcomeCard?.enabled) count += 1;
  if (Array.isArray(channel.addons)) count += channel.addons.length;
  return count;
}

export function sanitizeWelcomeCard(
  raw: ChannelWelcomeCard | undefined,
): ChannelWelcomeCard | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const bg = sanitizeMediaUrl(raw.backgroundImageUrl);
  const accent =
    typeof raw.accentColor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw.accentColor.trim())
      ? raw.accentColor.trim().toUpperCase()
      : '#5865F2';
  return {
    enabled: Boolean(raw.enabled),
    title: String(raw.title || '').slice(0, 140),
    message: String(raw.message || '').slice(0, 1200),
    accentColor: accent,
    showMemberAvatar: raw.showMemberAvatar !== false,
    backgroundImageUrl: bg || undefined,
    footerText: raw.footerText ? String(raw.footerText).slice(0, 140) : undefined,
  };
}

export function sanitizeChannelAddons(
  raw: ChannelAddonItem[] | undefined,
): ChannelAddonItem[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const validTypes = new Set<ChannelAddonType>(['embed', 'message', 'button_link', 'auto_react']);
  const validBtnStyles = new Set(['primary', 'secondary', 'success']);

  const cleaned: ChannelAddonItem[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || !validTypes.has(item.type)) continue;
    const img = sanitizeMediaUrl(item.imageUrl);
    const btnUrl = sanitizeExternalUrl(item.buttonUrl);
    const color =
      typeof item.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(item.color.trim())
        ? item.color.trim().toUpperCase()
        : undefined;
    cleaned.push({
      id: item.id || `addon-${cleaned.length + 1}`,
      type: item.type,
      title: item.title ? String(item.title).slice(0, 140) : undefined,
      content: String(item.content || '').slice(0, 1500),
      color,
      imageUrl: img || undefined,
      footerText: item.footerText ? String(item.footerText).slice(0, 140) : undefined,
      buttonLabel: item.buttonLabel ? String(item.buttonLabel).slice(0, 80) : undefined,
      buttonUrl: btnUrl || undefined,
      buttonStyle:
        item.buttonStyle && validBtnStyles.has(item.buttonStyle)
          ? item.buttonStyle
          : 'primary',
      reactions: Array.isArray(item.reactions)
        ? item.reactions.map((e) => String(e).slice(0, 8)).filter(Boolean).slice(0, 8)
        : undefined,
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}
