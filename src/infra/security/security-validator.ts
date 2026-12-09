import { APP_MESSAGES } from '../../constants/messages.constants';

const SCRIPT_BLOCK_REGEX = /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi;
const HTML_TAG_REGEX = /<\/?[^>]+(>|$)/g;
const CONTROL_CHARS_SINGLE_LINE_REGEX = /[\u0000-\u001F\u007F]/g;
const CONTROL_CHARS_MULTILINE_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

export interface SanitizeTextOptions {
  maxLength?: number;
  allowNewlines?: boolean;
}

/**
 * Sanitiza entradas de texto de usuario o documentos remotos para prevenir
 * inyección HTML/XSS, caracteres de control y desbordamiento de longitud.
 */
export const sanitizeText = (
  input: string,
  options: SanitizeTextOptions = {}
): string => {
  const { maxLength = 200, allowNewlines = false } = options;

  const cleaned = input
    .replace(SCRIPT_BLOCK_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(
      allowNewlines ? CONTROL_CHARS_MULTILINE_REGEX : CONTROL_CHARS_SINGLE_LINE_REGEX,
      ''
    )
    .trim();

  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
};

/**
 * Exige transporte HTTPS seguro conforme a OWASP MASVS / Mobile Top 10 (M5).
 * Solo permite HTTP plano cuando allowLocalhost es true y el host es loopback local o emulador Android (10.0.2.2).
 */
export const assertSecureHttpsUrl = (
  rawUrl: string,
  options: { allowLocalhost?: boolean } = {}
): string => {
  const { allowLocalhost = false } = options;
  let parsed: URL;

  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(APP_MESSAGES.SECURITY.INSECURE_URL);
  }

  if (parsed.protocol === 'https:') {
    return parsed.toString();
  }

  if (
    allowLocalhost &&
    parsed.protocol === 'http:' &&
    LOCAL_DEV_HOSTS.has(parsed.hostname.toLowerCase())
  ) {
    return parsed.toString();
  }

  throw new Error(APP_MESSAGES.SECURITY.INSECURE_URL);
};

export const validateEmail = (email: string): { valid: boolean; error?: string } => {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalized)) {
    return { valid: false, error: APP_MESSAGES.SECURITY.EMAIL_INVALID };
  }
  return { valid: true };
};

/**
 * Política de contraseña fuerte para autenticación en nube:
 * mínimo 8 caracteres, al menos 1 mayúscula, 1 minúscula y 1 dígito.
 */
export const validateStrongPassword = (
  password: string
): { valid: boolean; error?: string } => {
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);

  if (!hasMinLength || !hasUpper || !hasLower || !hasDigit) {
    return { valid: false, error: APP_MESSAGES.SECURITY.PASSWORD_WEAK };
  }

  return { valid: true };
};
