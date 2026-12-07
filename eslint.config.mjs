// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs';

export default withNuxt(
  {
    rules: {
      // Formatting belongs to Prettier, which writes void elements as `<img />`.
      'vue/html-self-closing': 'off',
    },
  },
  {
    // The legal texts (app/legal/<code>/Terms.vue, Privacy.vue): imported by their page, never
    // registered as components, so their names can't clash with HTML elements. Like pages.
    files: ['app/legal/**/*.vue'],
    rules: { 'vue/multi-word-component-names': 'off' },
  },
);
