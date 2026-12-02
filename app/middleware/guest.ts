// Pages for signed-out visitors: a signed-in user goes to the dashboard.
export default defineNuxtRouteMiddleware(() => {
  const { loggedIn } = useUserSession();
  if (loggedIn.value) return navigateTo('/dashboard');
});
