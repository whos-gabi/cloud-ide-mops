/** The public page of a shared project (US19). */
export const buildShareUrl = (shareToken: string) =>
  `${window.location.origin}/share/${encodeURIComponent(shareToken)}`
