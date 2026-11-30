const fonts = `${__dirname}/../../public/fonts`;

function latin(family, weights, file) {
  return `/* latin */
@font-face {
  font-family: '${family}';
  font-style: normal;
  font-weight: ${weights};
  font-display: swap;
  src: url(${fonts}/${file}) format('woff2');
}`;
}

module.exports = {
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;400;500;600;700&display=swap":
    latin("Cormorant Garamond", "300 700", "workspace-display.woff2"),
  "https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap":
    latin("Inter", "100 900", "workspace-body.woff2"),
};
