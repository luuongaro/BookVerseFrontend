export const PROFILE_AVATARS = [
  { src: '/assets/avatars/magic.webp', name: 'Magia' },
  { src: '/assets/avatars/fantasy.webp', name: 'Fantasía' },
  { src: '/assets/avatars/romance.webp', name: 'Romance' },
  { src: '/assets/avatars/adventure.webp', name: 'Aventura' },
  { src: '/assets/avatars/reader.webp', name: 'Lectura' },
  { src: '/assets/avatars/mystery.webp', name: 'Misterio' },
] as const;

export function profileAvatar(index: unknown) {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return null;
  const avatar = PROFILE_AVATARS[index];
  return typeof avatar?.src === 'string' && avatar.src.trim() ? avatar : null;
}
