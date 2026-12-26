// Persisted chat history is untrusted. A media src can be a composer-local
// blob or an inline raster. A link out of chat must be an actual web page.
export function publicMediaLink(value?: string | null) {
  if (!value || !/^https?:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? value : undefined;
  } catch {
    return undefined;
  }
}

export function mediaSource(value?: string | null) {
  if (!value) return undefined;
  if (
    /^(?:\/(?![\\/])|blob:|data:(?:image\/(?:png|jpeg|jpg|gif|webp|avif)|video\/(?:mp4|webm|quicktime));base64,)/i.test(
      value,
    )
  )
    return value;
  return publicMediaLink(value);
}
