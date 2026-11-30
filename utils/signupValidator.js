// utils/signupValidator.js — sign-up email + password check (same rules as frontend src/utils/signupFormRules.js)
// Only these personal mail providers can create a NEW account.
// Existing users (any domain) are not affected — login is never checked.
export const ALLOWED_EMAIL_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.in",
  "outlook.com",
  "outlook.in",
  "hotmail.com",
  "live.com",
];

const EMAIL_RE =
  /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_%+-])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/;

const editDistance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
};

// "gmial.com" → "gmail.com" (only when it is a likely typo)
const suggestDomain = (domain) => {
  let best = null;
  let bestD = 3;
  for (const ok of ALLOWED_EMAIL_DOMAINS) {
    const dd = editDistance(domain, ok);
    if (dd < bestD) {
      bestD = dd;
      best = ok;
    }
  }
  return bestD <= 2 ? best : null;
};

// Returns { ok, email, message }
// email = cleaned value (trimmed, lowercase) to save when ok.
export const validateSignupEmail = (raw) => {
  const email = String(raw || "").trim().toLowerCase();

  if (!email) return { ok: false, email, message: "Please enter your email address." };
  if (/\s/.test(email))
    return { ok: false, email, message: "Email address cannot contain spaces." };
  if ((email.match(/@/g) || []).length !== 1)
    return { ok: false, email, message: "Email address must contain one @ symbol." };
  if (email.length > 254 || email.includes("..") || !EMAIL_RE.test(email))
    return { ok: false, email, message: "Please enter a valid email address, for example name@gmail.com." };

  const [local, domain] = email.split("@");

  if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) {
    const s = suggestDomain(domain);
    if (s)
      return {
        ok: false,
        email,
        message: `Did you mean ${local}@${s}? Please check the spelling of your email address.`,
      };
    return {
      ok: false,
      email,
      message:
        "Please sign up with a personal email address from Gmail, Yahoo, Outlook or Hotmail. Company or organisation email addresses are not accepted.",
    };
  }

  return { ok: true, email, message: "" };
};

// ── Sign-up password rule (NEW accounts only — login is never checked,
// so existing users keep logging in with whatever password they have) ──
// Returns { ok, message }
export const validateSignupPassword = (raw) => {
  const password = String(raw || "");
  if (!password) return { ok: false, message: "Please enter a password." };
  if (password.length < 8)
    return { ok: false, message: "Password must be at least 8 characters." };
  if (password.length > 64)
    return { ok: false, message: "Password must be 64 characters or fewer." };
  if (!/[A-Za-z]/.test(password))
    return { ok: false, message: "Password must include at least one letter." };
  if (!/[0-9]/.test(password))
    return { ok: false, message: "Password must include at least one number." };
  if (!/[^A-Za-z0-9\s]/.test(password))
    return {
      ok: false,
      message: "Password must include at least one special character, for example @ # $ ! &.",
    };
  return { ok: true, message: "" };
};
