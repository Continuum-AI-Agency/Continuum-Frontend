import { createDefaultOnboardingState, type OnboardingState } from '@/lib/onboarding/state';

/** The "no name yet" name (m_992d3dcc44) in every language, since it is stored in one of them. */
const UNTITLED = new Set(['Untitled brand', 'Marca sin nombre', 'Marca sem nome']);

/** A name we filled in when the brand was created, not one anybody gave it. */
export function isPlaceholderBrandName(name: string, emails: readonly string[]): boolean {
  return (
    !name.trim() ||
    UNTITLED.has(name) ||
    emails.some(
      (email) => createDefaultOnboardingState({ id: '', email, role: 'owner' }).brand.name === name,
    )
  );
}

/** The brand's name, or null while nobody has said or found what it is called. */
export function knownBrandName(
  { brand, correctedFields, members }: OnboardingState,
  accountEmail: string | null,
): string | null {
  if (correctedFields.includes('name')) return brand.name || null;
  const emails = [accountEmail, ...members.map((member) => member.email)].filter(
    (email): email is string => Boolean(email),
  );
  return isPlaceholderBrandName(brand.name, emails) ? null : brand.name;
}
