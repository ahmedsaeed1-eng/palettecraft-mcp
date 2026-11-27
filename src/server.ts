#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { generate, asCss, asDart, asTailwind, pairReport, MOODS } from "./palette.js";
import { HEX_PATTERN } from "./color.js";
const server = new McpServer({name:"palettecraft-mcp",version:"0.1.0"});
const hexSchema = z.string().regex(HEX_PATTERN,"Use #RRGGBB.");
const annotations = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
server.registerTool("generate_palette",{
  title:"Generate accessible semantic design tokens",
  description:"Generate deterministic light/dark tokens from a seed color and mood; validate documented color pairs and export JSON, CSS variables, Tailwind v4 or Flutter Dart.",
  inputSchema:{seed:hexSchema,mood:z.enum(MOODS).default("balanced"),format:z.enum(["json","css","tailwind","dart","all"]).default("json")},
  annotations
},({seed,mood,format})=>{
  const palette=generate(seed,mood);
  const exports:Record<string,string>={};
  if(format==="css"||format==="all") exports.css=asCss(palette);
  if(format==="tailwind"||format==="all") exports.tailwind=asTailwind(palette);
  if(format==="dart"||format==="all") exports.dart=asDart(palette);
  const result={...palette,exports};
  return {content:[{type:"text",text:JSON.stringify(result,null,2)}],structuredContent:result};
});
server.registerTool("check_contrast",{
  title:"Check and adjust a text color",
  description:"Calculate WCAG 2 contrast for two opaque sRGB hex colors and suggest a foreground shade at the requested minimum if possible.",
  inputSchema:{foreground:hexSchema,background:hexSchema,threshold:z.union([z.literal(3),z.literal(4.5),z.literal(7)]).default(4.5)},
  annotations
},({foreground,background,threshold})=>{
  const result=pairReport(foreground,background,threshold);
  return {content:[{type:"text",text:JSON.stringify(result,null,2)}],structuredContent:result};
});
await server.connect(new StdioServerTransport());
