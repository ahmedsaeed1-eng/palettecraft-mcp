import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("actual MCP stdio tools validate inputs and return deterministic palette and contrast", {timeout:15000}, async()=>{
  const client = new Client({name:"palettecraft-integration",version:"1.0.0"});
 try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:["dist/server.js"],env:{...process.env},stderr:"inherit"}));
    const {tools}=await client.listTools();
    assert.deepEqual(tools.map(x=>x.name).sort(),["check_contrast","generate_palette"]);
    const generated=await client.callTool({name:"generate_palette",arguments:{seed:"#7C3AED",mood:"vibrant",format:"all"}});
    assert.equal(generated.isError,undefined,JSON.stringify(generated));
    const p=generated.structuredContent;
    assert.equal(p.seed,"#7C3AED");
    assert.equal(p.light.summary.allPass,true);
    assert.equal(p.dark.summary.allPass,true);
    assert(p.exports.css && p.exports.tailwind && p.exports.dart);
    const defaults=await client.callTool({name:"generate_palette",arguments:{seed:"#0F766E"}});
    assert.equal(defaults.structuredContent.mood,"balanced");
    assert.deepEqual(defaults.structuredContent.exports,{});
    const contrast=await client.callTool({name:"check_contrast",arguments:{foreground:"#777777",background:"#FFFFFF"}});
    assert.equal(contrast.structuredContent.passes,false);
    assert.equal(contrast.structuredContent.suggested.passes,true);
    assert(contrast.structuredContent.exactRatio<4.5);
    const impossible=await client.callTool({name:"check_contrast",arguments:{foreground:"#AAAAAA",background:"#777777",threshold:7}});
    assert.equal(impossible.structuredContent.suggested.passes,false);
    assert(impossible.structuredContent.suggested.exactRatio<7);
    const rejected=await client.callTool({name:"generate_palette",arguments:{seed:"red"}});
    assert.equal(rejected.isError,true);
    const invalid=await client.callTool({name:"check_contrast",arguments:{foreground:"#FFFFFF",background:"#000000",threshold:5}});
    assert.equal(invalid.isError,true);
  }finally{await client.close();}
});
