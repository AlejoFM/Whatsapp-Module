const time = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })
const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'short' })
const shortDate = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })
const longDay = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
const dateTime = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)
const daysAgo = (ts: number) => Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 86_400_000)

/** "14:32", "ayer", "mar." o "12/03/26", como en la lista de chats de WhatsApp. */
export const chatTime = (ts: number | null): string => {
  if (!ts) return ''
  const days = daysAgo(ts)
  if (days === 0) return time.format(ts)
  if (days === 1) return 'ayer'
  if (days < 7) return weekday.format(ts)
  return shortDate.format(ts)
}

export const messageTime = (ts: number): string => time.format(ts)

/** Separador de día dentro de una conversación. */
export const dayLabel = (ts: number): string => {
  const days = daysAgo(ts)
  if (days === 0) return 'Hoy'
  if (days === 1) return 'Ayer'
  const label = longDay.format(ts)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export const sameDay = (a: number, b: number): boolean => startOfDay(a) === startOfDay(b)

export const fullDate = (ts: number | null): string => (ts ? dateTime.format(ts) : '—')

/** Iniciales de un nombre; si es solo un número no hay iniciales con sentido. */
export const initials = (name: string): string =>
  /\p{L}/u.test(name)
    ? name.replace(/[^\p{L}\s]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toUpperCase()
    : '#'

/** "5491148231907" → "+54 9 11 4823-1907" para números argentinos; el resto, con "+". Si ya viene formateado, se respeta. */
export const prettyPhone = (digits: string | null): string => {
  if (!digits) return ''
  if (!/^\d+$/.test(digits)) return digits
  const ar = digits.match(/^54(9)(\d{2})(\d{4})(\d{4})$/)
  if (ar) return `+54 ${ar[1]} ${ar[2]} ${ar[3]}-${ar[4]}`
  return `+${digits}`
}

/** Convierte lo que tipea el usuario en un JID de WhatsApp, o null si no parece un número. */
export const phoneToJid = (input: string): string | null => {
  const digits = input.replace(/\D/g, '')
  return digits.length >= 8 && /^[\d\s+()-]+$/.test(input.trim()) ? `${digits}@s.whatsapp.net` : null
}
