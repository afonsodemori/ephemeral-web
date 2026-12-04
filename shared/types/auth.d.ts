// Session shape: { user: { publicId, avatarUrl } }. See docs/specs/mvp.md (Auth).
// Never the internal users.id: the session reaches the browser.
declare module '#auth-utils' {
  interface User {
    publicId: string;
    avatarUrl: string | null;
  }
}

export {};
