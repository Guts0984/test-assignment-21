/**
 * Opens a post over the feed. The feed stays mounted and scrolled as it was, so going back
 * returns to the very same place without asking the server for anything. The address changes,
 * and loading it directly shows the post's own page.
 */
export const openPost = (id: string): void => {
  window.history.pushState(null, '', `/p/${id}`);
};

export const closePost = (): void => {
  window.history.back();
};
