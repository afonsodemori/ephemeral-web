// Session shape: { user: { githubId, login, avatarUrl } }. See docs/specs/mvp.md (Auth).
declare module '#auth-utils' {
  interface User {
    githubId: number;
    login: string;
    avatarUrl: string | null;
  }
}

export {};
