import { generate, asCss, asTailwind, asDart } from "../dist/palette.js";
const palette=generate("#0F766E","calm");
console.log(JSON.stringify({...palette,exports:{css:asCss(palette),tailwind:asTailwind(palette),dart:asDart(palette)}},null,2));
