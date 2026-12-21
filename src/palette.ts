import { adjustForeground, contrast, hex, hsl, fromHsl, roundedRatio, type Hex, type Threshold } from "./color.js";

export const MOODS = ["balanced", "calm", "vibrant", "warm", "neutral"] as const;
export type Mood = typeof MOODS[number];
export const MODES = ["light", "dark"] as const;
export type Mode = typeof MODES[number];
const settings: Record<Mood,{saturation:number;surfaceSaturation:number;secondaryShift:number}> = {
  balanced:{saturation:64,surfaceSaturation:15,secondaryShift:44},
  calm:{saturation:38,surfaceSaturation:11,secondaryShift:28},
  vibrant:{saturation:86,surfaceSaturation:24,secondaryShift:66},
  warm:{saturation:65,surfaceSaturation:21,secondaryShift:-32},
  neutral:{saturation:20,surfaceSaturation:5,secondaryShift:18}
};
export type TokenName = "background"|"surface"|"surfaceVariant"|"text"|"textMuted"|"primary"|"onPrimary"|"secondary"|"onSecondary"|"success"|"warning"|"error"|"outline"|"focus";
export type Tokens = Record<TokenName,Hex>;
type ContrastCheck = {foreground:TokenName;background:TokenName;ratio:number;exactRatio:number;threshold:Threshold;passes:boolean;usage:string};
const names: TokenName[] = ["background","surface","surfaceVariant","text","textMuted","primary","onPrimary","secondary","onSecondary","success","warning","error","outline","focus"];
const backgrounds: TokenName[] = ["background","surface","surfaceVariant"];
function makeMode(seed:Hex,mood:Mood,mode:Mode) {
  const [seedHue,seedSat] = hsl(seed);
  const cfg = settings[mood], dark = mode === "dark";
  const hue = seedSat === 0 ? (mood === "warm" ? 25 : 220) : seedHue;
  const saturation = cfg.saturation * 0.65 + seedSat * 0.35;
  const bg = fromHsl(hue,cfg.surfaceSaturation,dark?7:98);
  const surface = fromHsl(hue,cfg.surfaceSaturation,dark?12:100);
  const variant = fromHsl(hue,cfg.surfaceSaturation,dark?17:94);
  const surfaces = [bg,surface,variant];
  const textFor = (candidate:Hex,minimum:Threshold = 4.5) => adjustForeground(candidate,surfaces,minimum).color;
  const primary = textFor(fromHsl(hue,saturation,dark?69:44));
  const secondary = textFor(fromHsl(hue+cfg.secondaryShift,saturation*.82,dark?67:43));
  const on = (background:Hex) => adjustForeground(fromHsl(hue,8,dark?8:98),[background],4.5).color;
  const tokens:Tokens = {
    background:bg,surface,surfaceVariant:variant,
    text:textFor(fromHsl(hue,12,dark?94:12)),
    textMuted:textFor(fromHsl(hue,12,dark?66:44)),
    primary,onPrimary:on(primary),secondary,onSecondary:on(secondary),
    success:textFor(fromHsl(148,54,dark?67:32)),
    warning:textFor(fromHsl(38,82,dark?70:32)),
    error:textFor(fromHsl(2,68,dark?73:40)),
    outline:textFor(fromHsl(hue,12,dark?48:66),3),
    focus:textFor(fromHsl(hue,saturation,dark?72:42),3)
  };
  const contrastChecks:ContrastCheck[] = [];
  const pair = (foreground:TokenName,background:TokenName,threshold:Threshold,usage:string) => {
    const exact = contrast(tokens[foreground],tokens[background]);
    contrastChecks.push({foreground,background,ratio:roundedRatio(exact),exactRatio:exact,threshold,passes:exact>=threshold,usage});
  };
  for (const name of ["text","textMuted","primary","secondary","success","warning","error"] as const)
    for (const background of backgrounds) pair(name,background,4.5,"Normal text (WCAG AA)");
  for (const name of ["outline","focus"] as const)
    for (const background of backgrounds) pair(name,background,3,"Non-text contrast");
  pair("onPrimary","primary",4.5,"Button label"); pair("onSecondary","secondary",4.5,"Button label");
  return {tokens,contrastChecks,summary:{passed:contrastChecks.filter(check=>check.passes).length,total:contrastChecks.length,allPass:contrastChecks.every(check=>check.passes)}};
}
export function generate(seedInput:string,mood:Mood="balanced") {
  const seed = hex(seedInput);
  if (!MOODS.includes(mood)) throw new Error("Unsupported mood.");
  return {schemaVersion:1,seed,mood,light:makeMode(seed,mood,"light"),dark:makeMode(seed,mood,"dark"),notes:[
    "Colors are opaque sRGB. Pass/fail uses the unrounded WCAG contrast ratio; the displayed number is rounded to three decimals.",
    "Checks assess the listed static color pairs, not full WCAG conformance. Test rendered UI, focus states, sizes and interactive behavior.",
    "Semantic status colors must be accompanied by labels or other cues; do not rely on hue alone."
  ]};
}
export type Palette = ReturnType<typeof generate>;
const cssName = (name:TokenName) => name.replace(/[A-Z]/g,x=>"-"+x.toLowerCase());
export function asCss(palette:Palette) {
  const block = (selector:string,tokens:Tokens) => selector+" {\n"+names.map(name=>"  --pc-"+cssName(name)+": "+tokens[name]+";").join("\n")+"\n}";
  return [block(":root, [data-theme=\"light\"]",palette.light.tokens),block("[data-theme=\"dark\"]",palette.dark.tokens),
    "@media (prefers-color-scheme: dark) {\n"+block(":root:not([data-theme=\"light\"]):not([data-theme=\"dark\"])",palette.dark.tokens).split("\n").map(line=>"  "+line).join("\n")+"\n}"
  ].join("\n\n")+"\n";
}
export function asTailwind(palette:Palette) {
  return '@import "tailwindcss";\n\n'+asCss(palette)+'\n@theme inline {\n'+names.map(name=>"  --color-pc-"+cssName(name)+": var(--pc-"+cssName(name)+");").join("\n")+'\n}\n';
}
export function asDart(palette:Palette) {
  const color = (value:Hex) => "Color(0xFF"+value.slice(1)+")";
  const scheme = (mode:Mode) => {
    const t = palette[mode].tokens;
    // Use an explicit ColorScheme constructor for each checked semantic pair.
    // Other Material roles retain framework defaults and need independent assessment.
    return "final paletteCraft"+mode[0]!.toUpperCase()+mode.slice(1)+" = ThemeData(\n"+
      "  useMaterial3: true,\n  brightness: Brightness."+mode+",\n"+
      "  scaffoldBackgroundColor: "+color(t.background)+",\n"+
      "  colorScheme: ColorScheme."+mode+"(\n"+
      ["primary","onPrimary","secondary","onSecondary","surface","outline"].map(name=>"    "+name+": "+color(t[name as TokenName])+",").join("\n")+"\n"+
      "    onSurface: "+color(t.text)+",\n    surfaceContainerHighest: "+color(t.surfaceVariant)+",\n"+
      "    onSurfaceVariant: "+color(t.textMuted)+",\n    error: "+color(t.error)+",\n"+
      "    onError: "+color(adjustForeground(mode==="dark"?"#000000":"#FFFFFF",[t.error],4.5).color)+",\n  ),\n);";
  };
  return "import 'package:flutter/material.dart';\n\n// Generated core Material color roles. Review other theme roles separately.\n"+scheme("light")+"\n\n"+scheme("dark")+"\n";
}
export function pairReport(foreground:string,background:string,threshold:Threshold) {
  const fg = hex(foreground),bg=hex(background),actual=contrast(fg,bg),candidate=adjustForeground(fg,[bg],threshold);
  return {foreground:fg,background:bg,ratio:roundedRatio(actual),exactRatio:actual,threshold,passes:actual>=threshold,suggested:{foreground:candidate.color,ratio:roundedRatio(candidate.ratio),exactRatio:candidate.ratio,passes:candidate.passes,changed:candidate.changed},note:"A suggestion is not guaranteed for every threshold/background; use its passes flag."};
}
