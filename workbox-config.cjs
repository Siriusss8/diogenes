module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,css,js,wasm}'],
  globIgnores: ['**/node_modules/**'],
  swSrc: 'dist/sw.js',
  swDest: 'dist/sw.js',
  injectionPoint: 'self.__WB_MANIFEST',
}
