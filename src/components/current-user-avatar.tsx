'use client';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useCurrentUserAvatar } from '@/hooks/useCurrentUserAvatar';
import { cn } from '@/lib/utils';

type Props = {
  size?: number;
  className?: string;
  /** The person's name as the page knows it; its initials stand in until the session answers. */
  fallbackName?: string | null;
};

/** The session's initials; until it answers ('?'), the initials of the name the page knows. */
export function pickInitials(fromSession: string, fallbackName?: string | null): string {
  if (fromSession !== '?' || !fallbackName) return fromSession;
  const initials = fallbackName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  return initials || '?';
}

export function CurrentUserAvatar({ size = 40, className, fallbackName }: Props) {
  const { avatarUrl, initials: fromSession } = useCurrentUserAvatar();
  const initials = pickInitials(fromSession, fallbackName);

  return (
    <Avatar className={cn(className)} style={{ width: size, height: size }}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={initials} /> : null}
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}
