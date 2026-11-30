export function getCoverPaletteIndex(groupId: string): number {
  let hash = 0;

  for (let i = 0; i < groupId.length; i++) {
    hash = (Math.imul(hash, 31) + groupId.charCodeAt(i)) | 0;
  }

  return (hash >>> 0) % 4;
}
