import { PRODUCT_NAME } from '@/constants/brand';
import type { AppLocale } from '@/lib/locales';
import { EMAIL_FONT_STACK, EMAIL_FOOTER, renderEmailCta, renderEmailShell } from './layout';

interface MailCopy {
  subject: string;
  title: string;
  /** One paragraph each. HTML of ours, never of a customer. */
  paragraphs: string[];
  cta: string;
  /** Quiet line under the button. */
  note: string;
}

// Written like the ones of the product. `{product}` keeps the name in one
// place, `{days}` the promise in step with the link.
const VERIFICATION: Record<AppLocale, MailCopy> = {
  fr: {
    subject: 'Activez votre compte {product}',
    title: 'Activez votre compte',
    paragraphs: ['Merci de vous être inscrit ! Pour commencer à utiliser {product} et organiser les repas maison de votre chien ou chat, veuillez activer votre compte en cliquant sur le bouton ci-dessous.'],
    cta: 'Activer mon compte',
    note: 'Ce lien expire dans <strong>{days} jours</strong>.',
  },
  en: {
    subject: 'Activate your {product} account',
    title: 'Activate your account',
    paragraphs: ["Thank you for signing up! To start using {product} and organize your dog's or cat's home-made meals, please activate your account by clicking the button below."],
    cta: 'Activate my account',
    note: 'This link expires in <strong>{days} days</strong>.',
  },
  es: {
    subject: 'Activa tu cuenta de {product}',
    title: 'Activa tu cuenta',
    paragraphs: ['¡Gracias por registrarte! Para empezar a usar {product} y organizar las comidas caseras de tu perro o gato, activa tu cuenta haciendo clic en el botón de abajo.'],
    cta: 'Activar mi cuenta',
    note: 'Este enlace caduca en <strong>{days} días</strong>.',
  },
  it: {
    subject: 'Attiva il tuo account {product}',
    title: 'Attiva il tuo account',
    paragraphs: ['Grazie per esserti iscritto! Per iniziare a usare {product} e organizzare i pasti fatti in casa del tuo cane o gatto, attiva il tuo account cliccando sul pulsante qui sotto.'],
    cta: 'Attiva il mio account',
    note: 'Questo link scade tra <strong>{days} giorni</strong>.',
  },
  pt: {
    subject: 'Ative a sua conta {product}',
    title: 'Ative a sua conta',
    paragraphs: ['Obrigado por se ter registado! Para começar a utilizar {product} e organizar as refeições caseiras do seu cão ou gato, ative a sua conta clicando no botão abaixo.'],
    cta: 'Ativar a minha conta',
    note: 'Esta ligação expira em <strong>{days} dias</strong>.',
  },
};

const ACCOUNT_EXISTS: Record<AppLocale, MailCopy> = {
  fr: {
    subject: 'Tentative de création de compte - {product}',
    title: 'Tentative de création de compte',
    paragraphs: [
      'Quelqu’un a tenté de créer un compte {product} avec votre adresse email.',
      '<strong>Si c’était vous :</strong> vous avez déjà un compte. Connectez-vous.',
    ],
    cta: 'Se connecter',
    note: '<strong>Si ce n’était pas vous :</strong> ignorez simplement cet email. Votre compte est en sécurité, aucune action n’est requise.',
  },
  en: {
    subject: 'Account creation attempt - {product}',
    title: 'Account creation attempt',
    paragraphs: [
      'Someone tried to create an account on {product} with your email address.',
      '<strong>If it was you:</strong> you already have an account. Sign in.',
    ],
    cta: 'Sign in',
    note: "<strong>If it wasn't you:</strong> simply ignore this email. Your account is secure, no action is required.",
  },
  es: {
    subject: 'Intento de creación de cuenta - {product}',
    title: 'Intento de creación de cuenta',
    paragraphs: [
      'Alguien ha intentado crear una cuenta de {product} con tu dirección de correo.',
      '<strong>Si fuiste tú:</strong> ya tienes una cuenta. Inicia sesión.',
    ],
    cta: 'Iniciar sesión',
    note: '<strong>Si no fuiste tú:</strong> simplemente ignora este correo. Tu cuenta está segura y no hace falta hacer nada.',
  },
  it: {
    subject: 'Tentativo di creazione account - {product}',
    title: 'Tentativo di creazione account',
    paragraphs: [
      'Qualcuno ha tentato di creare un account {product} con il tuo indirizzo email.',
      '<strong>Se sei stato tu:</strong> hai già un account. Accedi.',
    ],
    cta: 'Accedi',
    note: '<strong>Se non sei stato tu:</strong> ignora semplicemente questa email. Il tuo account è al sicuro, non è richiesta alcuna azione.',
  },
  pt: {
    subject: 'Tentativa de criação de conta - {product}',
    title: 'Tentativa de criação de conta',
    paragraphs: [
      'Alguém tentou criar uma conta {product} com o seu endereço de email.',
      '<strong>Se foi você:</strong> já tem uma conta. Inicie sessão.',
    ],
    cta: 'Iniciar sessão',
    note: '<strong>Se não foi você:</strong> ignore simplesmente este email. A sua conta está segura, não é necessária qualquer ação.',
  },
};

// The button does not work in every mail client: the same link again, plain.
const PLAIN_LINK: Record<AppLocale, string> = {
  fr: 'Ouvrir le lien dans votre navigateur',
  en: 'Open the link in your browser',
  es: 'Abrir el enlace en tu navegador',
  it: 'Apri il link nel browser',
  pt: 'Abrir a ligação no navegador',
};

function render(copy: MailCopy, lang: AppLocale, url: string, days: number): { subject: string; html: string } {
  const fill = (text: string) => text.replaceAll('{product}', PRODUCT_NAME).replaceAll('{days}', String(days));
  const quiet = `color: #6b7280; font-family: ${EMAIL_FONT_STACK}; font-size: 13px; line-height: 1.6;`;
  return {
    subject: fill(copy.subject),
    html: renderEmailShell({
      lang,
      title: fill(copy.title),
      bodyHtml: `
              <h1 style="margin: 0 0 12px 0; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 21px; font-weight: 650; letter-spacing: -0.2px;">
                ${fill(copy.title)}
              </h1>
              ${copy.paragraphs.map((text) => `
              <p style="margin: 0 0 10px 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${fill(text)}</p>`).join('')}
              ${renderEmailCta(url, copy.cta)}
              <p style="margin: 18px 0 0 0; ${quiet}">${fill(copy.note)}</p>`,
      smallPrintHtml: `<a href="${url}" style="${quiet} text-decoration: underline;">${PLAIN_LINK[lang]}</a>`,
      footerLines: [
        `${EMAIL_FOOTER[lang].sentBy} <strong style="color: #6b7280;">${PRODUCT_NAME}</strong>`,
        EMAIL_FOOTER[lang].rights,
      ],
    }),
  };
}

export const renderVerificationMail = (lang: AppLocale, url: string, days: number) => render(VERIFICATION[lang], lang, url, days);
export const renderAccountExistsMail = (lang: AppLocale, url: string) => render(ACCOUNT_EXISTS[lang], lang, url, 0);
