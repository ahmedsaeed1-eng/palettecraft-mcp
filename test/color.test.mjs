import test from "node:test";
import assert from "node:assert/strict";
import { hex, hsl, fromHsl, luminance, contrast, adjustForeground } from "../dist/color.js";
import { generate, MOODS, asCss, asTailwind, asDart, pairReport } from "../dist/palette.js";

test("WCAG 2 luminance and exact contrast against reference colors",()=>{
  assert.equal(luminance("#000000"),0);
  assert.equal(luminance("#FFFFFF"),1);
  assert.equal(contrast("#000000","#FFFFFF"),21);
  assert.equal(contrast("#ffffff","#ffffff"),1);
  assert(Math.abs(contrast("#FF0000","#FFFFFF")-3.99847677)<1e-6);
  assert(contrast("#777777","#FFFFFF")<4.5);
  assert(contrast("#767676","#FFFFFF")>=4.5);
  assert.equal(contrast("#123456","#ABCDEF"),contrast("#ABCDEF","#123456"));
});

test("hex validation, normalization and HSL round-trip",()=>{
  for(const value of ["#000000","#FFFFFF","#123456","#FF00FF","#FFFF00","#FEFEFE","#0A0B0C","#808080"])
    assert.equal(fromHsl(...hsl(value)),value);
  assert.equal(hex("#aBcDeF"),"#ABCDEF");
  for(const value of ["abc","#abc","#AABBCCDD","red","url(x)","#ZZZZZZ","#123456\n"])
    assert.throws(()=>hex(value));
  assert.throws(()=>hex(null));
  assert.throws(()=>fromHsl(Number.NaN,50,50));
  assert.throws(()=>fromHsl(20,Number.POSITIVE_INFINITY,30));
});

test("foreground adjustment preserves passing color and measures its result",()=>{
  assert.deepEqual(adjustForeground("#000000",["#FFFFFF"]),{color:"#000000",ratio:21,passes:true,changed:false});
  const improved=adjustForeground("#888888",["#FFFFFF"],4.5);
  assert.equal(improved.passes,true);
  assert.equal(improved.changed,true);
  assert.equal(improved.ratio,contrast(improved.color,"#FFFFFF"));
  assert(improved.ratio>=4.5);
  const impossible=adjustForeground("#AAAAAA",["#777777"],7);
  assert.equal(impossible.passes,false);
  assert(impossible.ratio<7);
  const multi=adjustForeground("#D0D0D0",["#FFFFFF","#F0F0F0"],4.5);
  assert(multi.passes);
  assert(contrast(multi.color,"#FFFFFF")>=4.5 && contrast(multi.color,"#F0F0F0")>=4.5);
  assert.throws(()=>adjustForeground("#FFFFFF",[],4.5));
  assert.throws(()=>adjustForeground("#FFFFFF",["#000000"],5));
});

test("five moods and varied seeds generate deterministic, verified semantic color pairs",()=>{
  for(const seed of ["#000000","#FFFFFF","#777777","#0000FF","#FFFF00","#FF0000","#0EA5E9","#34D399","#D946EF"])
    for(const mood of MOODS){
      const result=generate(seed,mood);
      assert.deepEqual(result,generate(seed,mood));
      for(const mode of ["light","dark"]){
        const {tokens,contrastChecks,summary}=result[mode];
        assert.equal(Object.keys(tokens).length,14);
        assert.equal(contrastChecks.length,29);
        assert.equal(summary.total,29);
        assert.equal(summary.allPass,true,JSON.stringify({seed,mood,mode}));
        for(const check of contrastChecks){
          const actual=contrast(tokens[check.foreground],tokens[check.background]);
          assert.equal(check.passes,actual>=check.threshold);
          assert.equal(check.ratio,Number(actual.toFixed(3)));
          assert.equal(check.exactRatio,actual);
        }
      }
      assert.notEqual(result.light.tokens.background,result.dark.tokens.background);
    }
  assert.notDeepEqual(generate("#22AAFF","neutral").light.tokens,generate("#22AAFF","vibrant").light.tokens);
});

test("CSS, Tailwind and Dart exports consistently use the generated tokens",()=>{
  const p=generate("#0F766E","calm");
  const css=asCss(p),tw=asTailwind(p),dart=asDart(p);
  for(const mode of ["light","dark"])for(const [key,value] of Object.entries(p[mode].tokens)){
    const name=key.replace(/[A-Z]/g,x=>"-"+x.toLowerCase());
    assert(css.includes("--pc-"+name+": "+value));
    assert(tw.includes("--color-pc-"+name+": var(--pc-"+name+")"));
  }
  assert(css.includes('[data-theme="dark"]'));
  assert(tw.includes("@theme inline"));
  assert(dart.includes("ColorScheme.light(") && dart.includes("ColorScheme.dark("));
  assert(dart.includes("Color(0xFF"+p.dark.tokens.primary.slice(1)+")"));
  const measured=pairReport("#777777","#FFFFFF",4.5);
  assert.equal(measured.passes,false);
  assert.equal(measured.suggested.passes,true);
  assert.equal(measured.exactRatio,contrast(measured.foreground,measured.background));
  assert.equal(measured.suggested.exactRatio,contrast(measured.suggested.foreground,measured.background));
  for(const [mode,block] of [["light",dart.split("final paletteCraftDark")[0]],["dark",dart.split("final paletteCraftDark")[1]]]){
    const color=block.match(/onError: Color\(0xFF([A-F0-9]{6})\)/)?.[1];
    assert(color);
    assert(contrast("#"+color,p[mode].tokens.error)>=4.5);
  }
});

test("additional deterministic seed samples preserve all advertised pairs",()=>{
  let state=0x51c0ffee;
  for(let i=0;i<50;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const seed="#"+(state&0xffffff).toString(16).padStart(6,"0");
    for(const mood of MOODS) {
      const p=generate(seed,mood);
      assert(p.light.summary.allPass && p.dark.summary.allPass,JSON.stringify({seed,mood}));
    }
  }
});

test("system dark preference only changes roots without an explicit theme",()=>{
  const p=generate("#0F766E");
  const css=asCss(p);
  const [explicit,automatic]=css.split("@media (prefers-color-scheme: dark)");
  assert.match(explicit,/\[data-theme="light"\]/);
  assert.match(explicit,/\[data-theme="dark"\]/);
  assert.match(automatic,/:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\)/);
  assert(automatic.includes("--pc-background: "+p.dark.tokens.background));
  assert(asTailwind(p).includes(automatic));
});
