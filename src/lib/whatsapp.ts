import { waDigits } from "./phone";
import type { Language, TemplateKey } from "@/db/schema";

/**
 * WhatsApp click-to-chat. No API, no per-message cost: a link opens WhatsApp
 * with the message typed, and the person taps send.
 *   wa.me/<number>?text=…  → chat with one person
 *   wa.me/?text=…          → pick any contact (sharing the booking page)
 */

export function waLink(text: string, phoneE164?: string | null): string {
  const base = phoneE164 ? `https://wa.me/${waDigits(phoneE164)}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

export type TemplateVars = Partial<
  Record<
    | "name"
    | "business"
    | "service"
    | "date"
    | "time"
    | "link"
    | "code"
    | "amount"
    | "payment_link",
    string
  >
>;

/** Replaces [tag] placeholders. Unknown or empty tags are left as written. */
export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\[([a-z_]+)\]/g, (whole, key: string) => {
    const value = vars[key as keyof TemplateVars];
    return value ? value : whole;
  });
}

export const TEMPLATE_LABELS: Record<TemplateKey, { label: string; who: string }> = {
  share_page: { label: "Share your booking page", who: "You → any contact" },
  client_question: { label: "Client asks a question", who: "Client → you" },
  client_booked: { label: "Client just booked", who: "Client → you" },
  owner_confirm: { label: "Confirm a new booking", who: "You → client" },
  reminder: { label: "Reminder (evening before)", who: "You → client" },
  payment_due: { label: "Payment due", who: "You → client" },
  client_reschedule: { label: "Client wants to reschedule", who: "Client → you" },
  rebook: { label: "Rebook nudge", who: "You → client" },
  review_request: { label: "Ask for a review", who: "You → client" },
  invoice: { label: "Send an invoice", who: "You → client" },
};

export const TEMPLATE_TAGS = [
  "name",
  "business",
  "service",
  "date",
  "time",
  "link",
  "code",
  "amount",
  "payment_link",
] as const;

export const DEFAULT_TEMPLATES: Record<Language, Record<TemplateKey, string>> = {
  en: {
    share_page: "Book your appointment with [business]: [link]",
    client_question: "Hi, I have a question about [service]",
    client_booked: "Hi, I just booked [service] on [date] at [time]. Booking #[code]",
    owner_confirm: "Hi [name], your [service] is confirmed for [date] at [time]. Change it here: [link]",
    reminder: "Reminder: [service] tomorrow at [time]. Reply 1 to confirm, or reschedule: [link]",
    payment_due: "Please pay the [amount] deposit here: [payment_link]",
    client_reschedule: "I need to reschedule booking #[code]",
    rebook: "Time for your next visit? Book here: [link]",
    review_request: "Thanks for coming, [name]! How was your [service]? Leave a review here: [link]",
    invoice: "Hi [name], here is your invoice for [service]: [link]",
  },
  roman_ur: {
    share_page: "[business] ke saath appointment book karein: [link]",
    client_question: "Assalam o Alaikum, mujhe [service] ke baare mein poochna hai",
    client_booked: "Assalam o Alaikum, maine [date] ko [time] baje [service] book kiya hai. Booking #[code]",
    owner_confirm:
      "Assalam o Alaikum [name], aap ka [service] [date] ko [time] baje confirm hai. Tabdeeli ke liye: [link]",
    reminder: "Yaad-dehani: kal [time] baje [service]. Confirm karne ke liye 1 likhein, ya waqt badlein: [link]",
    payment_due: "Meharbani kar ke [amount] deposit yahan ada karein: [payment_link]",
    client_reschedule: "Mujhe booking #[code] ka waqt badalna hai",
    rebook: "Agli visit ka waqt ho gaya? Yahan book karein: [link]",
    review_request: "Aane ka shukriya, [name]! Aap ka [service] kaisa raha? Yahan apni raaye dein: [link]",
    invoice: "Assalam o Alaikum [name], [service] ki invoice yahan hai: [link]",
  },
  ur: {
    share_page: "[business] کے ساتھ اپائنٹمنٹ بُک کریں: [link]",
    client_question: "السلام علیکم، مجھے [service] کے بارے میں پوچھنا ہے",
    client_booked: "السلام علیکم، میں نے [date] کو [time] بجے [service] بُک کیا ہے۔ بکنگ #[code]",
    owner_confirm:
      "السلام علیکم [name]، آپ کا [service] [date] کو [time] بجے کنفرم ہے۔ تبدیلی کے لیے: [link]",
    reminder: "یاد دہانی: کل [time] بجے [service]۔ کنفرم کرنے کے لیے 1 لکھیں، یا وقت بدلیں: [link]",
    payment_due: "براہ کرم [amount] ڈپازٹ یہاں ادا کریں: [payment_link]",
    client_reschedule: "مجھے بکنگ #[code] کا وقت بدلنا ہے",
    rebook: "اگلی وزٹ کا وقت ہو گیا؟ یہاں بُک کریں: [link]",
    review_request: "آنے کا شکریہ، [name]! آپ کا [service] کیسا رہا؟ یہاں اپنی رائے دیں: [link]",
    invoice: "السلام علیکم [name]، [service] کی انوائس یہاں ہے: [link]",
  },
  ar: {
    share_page: "احجز موعدك مع [business]: [link]",
    client_question: "مرحباً، لدي سؤال عن [service]",
    client_booked: "مرحباً، حجزت [service] يوم [date] الساعة [time]. رقم الحجز #[code]",
    owner_confirm: "مرحباً [name]، تم تأكيد [service] يوم [date] الساعة [time]. للتعديل: [link]",
    reminder: "تذكير: [service] غداً الساعة [time]. أرسل 1 للتأكيد، أو غيّر الموعد: [link]",
    payment_due: "يرجى دفع العربون [amount] هنا: [payment_link]",
    client_reschedule: "أحتاج إلى تغيير موعد الحجز #[code]",
    rebook: "حان موعد زيارتك القادمة؟ احجز هنا: [link]",
    review_request: "شكراً لزيارتك، [name]! كيف كانت تجربتك مع [service]؟ اترك تقييمك هنا: [link]",
    invoice: "مرحباً [name]، هذه فاتورة [service]: [link]",
  },
  es: {
    share_page: "Reserva tu cita con [business]: [link]",
    client_question: "Hola, tengo una pregunta sobre [service]",
    client_booked: "Hola, acabo de reservar [service] el [date] a las [time]. Reserva #[code]",
    owner_confirm: "Hola [name], tu [service] está confirmado para el [date] a las [time]. Cámbialo aquí: [link]",
    reminder: "Recordatorio: [service] mañana a las [time]. Responde 1 para confirmar, o cambia la hora: [link]",
    payment_due: "Por favor, paga el depósito de [amount] aquí: [payment_link]",
    client_reschedule: "Necesito cambiar la reserva #[code]",
    rebook: "¿Lista tu próxima visita? Reserva aquí: [link]",
    review_request: "¡Gracias por venir, [name]! ¿Qué tal tu [service]? Deja tu reseña aquí: [link]",
    invoice: "Hola [name], aquí tienes la factura de [service]: [link]",
  },
  fr: {
    share_page: "Prenez rendez-vous avec [business] : [link]",
    client_question: "Bonjour, j'ai une question sur [service]",
    client_booked: "Bonjour, je viens de réserver [service] le [date] à [time]. Réservation n°[code]",
    owner_confirm: "Bonjour [name], votre [service] est confirmé le [date] à [time]. Pour modifier : [link]",
    reminder: "Rappel : [service] demain à [time]. Répondez 1 pour confirmer, ou changez l'horaire : [link]",
    payment_due: "Merci de régler l'acompte de [amount] ici : [payment_link]",
    client_reschedule: "Je dois déplacer la réservation n°[code]",
    rebook: "C'est l'heure de votre prochaine visite ? Réservez ici : [link]",
    review_request: "Merci de votre visite, [name] ! Comment s'est passé votre [service] ? Laissez un avis ici : [link]",
    invoice: "Bonjour [name], voici votre facture pour [service] : [link]",
  },
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  ar: "العربية",
  ur: "اردو",
  roman_ur: "Roman Urdu",
};

export const RTL_LANGUAGES: Language[] = ["ar", "ur"];

/** Picks the owner's saved template, or the default for that language. */
export function resolveTemplate(
  key: TemplateKey,
  language: Language,
  saved: { key: TemplateKey; language: Language; body: string }[],
): string {
  return (
    saved.find((t) => t.key === key && t.language === language)?.body ??
    DEFAULT_TEMPLATES[language][key]
  );
}
