import { useSettings } from '../../data/hooks';
import { fillTemplate, mailtoHref, smsHref, telHref, toInternational, whatsappHref } from '../../domain/contact';
import { maskEmail, maskPhone } from '../../lib/format';
import { Icon } from '../../ui/kit';
import { useToast } from '../../ui/Toast';

/**
 * A phone number or email address with the ways to reach the person, one tap away.
 *  - Call: `tel:` — opens whatever calling app this device has (the phone's dialler, or Phone Link / FaceTime / Teams / Skype on a laptop).
 *  - WhatsApp: opens the person's chat (WhatsApp app, or WhatsApp Web on a laptop). WhatsApp has no link that *starts a call*; the call button is one tap inside the chat.
 *  - When "Hide candidate phone, email and pay" is on and the contact is not revealed, nothing here works until you press Reveal.
 */
function useCopy() {
  const toast = useToast();
  return async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast.ok(`${what} copied`); } catch { toast.error('Could not copy — select it and press Ctrl+C'); }
  };
}

export function PhoneContact({ number, name, masked }: { number: string | null; name: string; masked?: boolean }) {
  const { settings } = useSettings(); const copy = useCopy();
  if (!number) return <>—</>;
  const cc = settings.defaultCountryCode; const intl = toInternational(number, cc);
  const text = masked ? maskPhone(number) : number;
  if (masked) return <span className="contact"><span className="contact-num">{text}</span><span className="muted tiny"> · reveal to call or message</span></span>;
  const call = telHref(number, cc), sms = smsHref(number, cc), wa = whatsappHref(number, cc, fillTemplate(settings.whatsappGreeting, name));
  if (!intl.ok) return <span className="contact"><span className="contact-num">{text}</span><span className="chip amber tiny" title="Digits only, 8–15 of them, with an optional country code such as +91">Cannot dial — check the number</span></span>;
  const click = settings.numberClickOpens === 'whatsapp' ? { href: wa!, target: '_blank', rel: 'noopener noreferrer' } : { href: call! };
  return (
    <span className="contact">
      <a className="contact-num" {...click} title={settings.numberClickOpens === 'whatsapp' ? `Open WhatsApp chat with ${name}` : `Call ${name}`}>{text}</a>
      <span className="contact-acts">
        <a className="btn xs" href={call!} aria-label={`Call ${name} on ${number}`} title={`Call ${intl.e164}${intl.assumedCountry ? ` (country code +${intl.digits.slice(0, cc.length)} assumed — change it in Settings)` : ''}`}><Icon n="phone" size={13} /> Call</a>
        <a className="btn xs wa" href={wa!} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${name} on ${number}`} title="Open the WhatsApp chat (then tap the call icon there to call on WhatsApp)"><Icon n="chat" size={13} /> WhatsApp</a>
        <a className="btn xs" href={sms!} aria-label={`Send ${name} an SMS`} title="Send an SMS"><Icon n="chat" size={13} /> SMS</a>
        <button type="button" className="btn xs" onClick={() => copy(number, 'Number')} aria-label={`Copy ${name}'s number`} title="Copy the number"><Icon n="copy" size={13} /> Copy</button>
      </span>
    </span>
  );
}

export function EmailContact({ email, name, masked }: { email: string | null; name: string; masked?: boolean }) {
  const copy = useCopy();
  if (!email) return <>—</>;
  if (masked) return <span className="contact"><span className="contact-num">{maskEmail(email)}</span><span className="muted tiny"> · reveal to email</span></span>;
  const href = mailtoHref(email);
  return (
    <span className="contact">
      {href ? <a className="contact-num" href={href} title={`Write to ${name}`}>{email}</a> : <span className="contact-num">{email}</span>}
      <span className="contact-acts">
        {href && <a className="btn xs" href={href} aria-label={`Email ${name} at ${email}`} title="Open your email app"><Icon n="mail" size={13} /> Email</a>}
        <button type="button" className="btn xs" onClick={() => copy(email, 'Email address')} aria-label={`Copy ${name}'s email address`} title="Copy the address"><Icon n="copy" size={13} /> Copy</button>
      </span>
    </span>
  );
}
