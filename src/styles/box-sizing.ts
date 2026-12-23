/** The page's own rules don't reach into shadow DOM, so each component includes these. */
export const BOX_SIZING = `
    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }

    ::selection {
      color: var(--color-text);
      background: var(--color-selection);
    }
`;
