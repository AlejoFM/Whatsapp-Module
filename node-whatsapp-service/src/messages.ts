import {
  getContentType,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isJidStatusBroadcast,
  isLidUser,
  isPnUser,
  jidNormalizedUser,
  normalizeMessageContent,
  type WAMessage,
  type WAMessageKey
} from 'baileys';

/** Chats que no mostramos: estados, canales y listas de difusión. */
export const isIgnoredJid = (jid: string | null | undefined): boolean =>
  !jid || isJidStatusBroadcast(jid) || Boolean(isJidNewsletter(jid)) || Boolean(isJidBroadcast(jid));

/**
 * Identidad estable del chat. WhatsApp ahora puede direccionar a una persona por LID (@lid) o por número
 * (@s.whatsapp.net); si conocemos el número lo preferimos, para no duplicar el mismo chat.
 */
export const canonicalJid = (key: WAMessageKey, pnForLid: (lid: string) => string | undefined): string | null => {
  const jid = key.remoteJid;
  if (!jid) return null;
  if (isJidGroup(jid)) return jid;
  if (isLidUser(jid)) {
    const pn = isPnUser(key.remoteJidAlt) ? key.remoteJidAlt : pnForLid(jidNormalizedUser(jid));
    return jidNormalizedUser(pn ?? jid);
  }
  return jidNormalizedUser(jid);
};

/** Acepta un JID completo o un número con cualquier formato ("+54 9 11 4823-1907"). */
export const toJid = (to: string): string | null => {
  const value = to.trim();
  if (value.includes('@')) return value;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 ? `${digits}@s.whatsapp.net` : null;
};

const MEDIA_LABEL: Record<string, string> = {
  imageMessage: 'Imagen',
  videoMessage: 'Video',
  audioMessage: 'Audio',
  stickerMessage: 'Sticker',
  documentMessage: 'Documento',
  documentWithCaptionMessage: 'Documento',
  locationMessage: 'Ubicación',
  liveLocationMessage: 'Ubicación en vivo',
  contactMessage: 'Contacto',
  contactsArrayMessage: 'Contactos',
  pollCreationMessage: 'Encuesta',
  pollCreationMessageV2: 'Encuesta',
  pollCreationMessageV3: 'Encuesta'
};

/** Tipos que no son mensajes visibles (reacciones, acuses, cambios de protocolo, etc.). */
const SILENT_TYPES = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage', 'messageContextInfo', 'keepInChatMessage', 'encReactionMessage']);

/** Texto legible y tipo del mensaje, o null si no hay que mostrarlo. */
export const describeMessage = (msg: WAMessage): { body: string; type: string } | null => {
  const content = normalizeMessageContent(msg.message);
  const type = getContentType(content);
  if (!content || !type || SILENT_TYPES.has(type)) return null;

  if (type === 'conversation') return { body: content.conversation ?? '', type: 'text' };
  if (type === 'extendedTextMessage') return { body: content.extendedTextMessage?.text ?? '', type: 'text' };

  const label = MEDIA_LABEL[type];
  if (!label) return { body: 'Mensaje no compatible', type: 'unknown' };

  const caption = content.imageMessage?.caption
    ?? content.videoMessage?.caption
    ?? content.documentMessage?.caption
    ?? content.documentMessage?.fileName
    ?? content.contactMessage?.displayName
    ?? content.pollCreationMessage?.name
    ?? content.pollCreationMessageV3?.name
    ?? content.locationMessage?.name
    ?? '';
  return { body: caption ? `${label}: ${caption}` : label, type: type.replace(/Message(V\d)?$/, '') };
};

/** messageTimestamp viene en segundos y puede ser un Long de protobuf. */
export const timestampMs = (msg: WAMessage): number => {
  const ts = msg.messageTimestamp;
  const seconds = typeof ts === 'number' ? ts : ts ? Number(ts.toString()) : 0;
  return seconds > 0 ? seconds * 1000 : Date.now();
};
