// Pages for signed-in users only. Server routes check the session (and ban) with requireUser().
export default defineNuxtRouteMiddleware(() => {
  const { loggedIn } = useUserSession();
  if (!loggedIn.value) return navigateTo('/');
});
