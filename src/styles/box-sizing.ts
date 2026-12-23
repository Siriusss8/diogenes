/** The page's box sizing rule doesn't reach into shadow DOM, so each component includes it. */
export const BOX_SIZING = `
    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }
`;
