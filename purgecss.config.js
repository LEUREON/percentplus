module.exports = {
  content: ['apps/web/app/**/*.tsx', 'apps/web/app/**/*.ts', 'packages/**/*.tsx', 'packages/**/*.ts'],
  css: ['apps/web/app/globals.css'],
  output: 'apps/web/app/globals.purged.css',
  safelist: [/^ui-/, /^is-/, "html", "body", "dialog", "svg", "path", "circle"]
}
