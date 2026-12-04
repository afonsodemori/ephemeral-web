// Test-only: starts a session in the shape used before #54 ({ githubId, login, avatarUrl }),
// as a still validly sealed cookie from the GitHub login era would carry.
export default defineEventHandler(async (event) => {
  await setUserSession(event, { user: { githubId: 4, login: 'old', avatarUrl: null } as never });
  return null;
});
