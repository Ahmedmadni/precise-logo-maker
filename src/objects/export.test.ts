import {describe,it,expect} from "vitest";
import {pngDimensions,buildSvgDocument,hasExportLiveText,hasExportArtwork} from "./export";
import type {DocumentState} from "../store/studioStore";
import {geometryToPathData,geometryToExportPathData,geometryToGridPathData} from "./render";
const doc={artboard:{width:800,height:400,unit:"px",background:"#fff"},objects:[],grids:[],lettering:[]} as DocumentState;
describe("export safety",()=>{
  it("preserves aspect ratio and guards raster allocation",()=>{
    expect(pngDimensions(doc.artboard,2048)).toEqual({width:2048,height:1024});
    expect(pngDimensions({width:400,height:800},2048)).toEqual({width:2048,height:4096});
    expect(pngDimensions({width:400,height:800},4096)).toBeNull();
    expect(pngDimensions({width:0,height:800},1024)).toBeNull();
    expect(pngDimensions(doc.artboard,Infinity)).toBeNull();
  });
  it("keeps the original SVG viewBox while setting raster viewport size",()=>{
    const svg=buildSvgDocument(doc,{background:false},{width:2048,height:1024});
    expect(svg).toContain('width="2048" height="1024" viewBox="0 0 800 400"');
    expect(svg).not.toContain("<rect");
    expect(buildSvgDocument(doc)).toContain('<rect width="800" height="400"');
  });
  it("rejects invalid artboard dimensions",()=>{
    expect(()=>buildSvgDocument({...doc,artboard:{...doc.artboard,width:NaN}})).toThrow();
  });
  it("flags visible live text only",()=>{
    const item={id:"text",kind:"text" as const,x:100,y:100,size:50,rotation:0,color:"#fff",text:"خط"};
    expect(hasExportLiveText({...doc,lettering:[item]})).toBe(true);
    expect(hasExportLiveText({...doc,lettering:[{...item,hidden:true}]})).toBe(false);
    expect(hasExportLiveText(doc)).toBe(false);
  });
});

describe("export artwork and viewport validation",()=>{
  it("excludes hidden lettering and blank live text",()=>{
    const item={id:"t",kind:"text" as const,x:0,y:0,size:40,rotation:0,color:"#000",text:"خط"};
    expect(hasExportArtwork({...doc,lettering:[item]})).toBe(true);
    expect(hasExportArtwork({...doc,lettering:[{...item,hidden:true}]})).toBe(false);
    expect(hasExportArtwork({...doc,lettering:[{...item,text:"  "}]})).toBe(false);
  });
  it("rejects direct raster viewport requests outside supported allocation",()=>{
    for(const viewport of [{width:4097,height:1},{width:0,height:100},{width:1.5,height:100},{width:100,height:Infinity}]){
      expect(()=>buildSvgDocument(doc,{background:false},viewport)).toThrow();
    }
  });
});

describe("SVG text and metadata fidelity",()=>{
  it("exports the entire Arabic title without truncation or broken supplementary characters",()=>{
    const text="سَلَامٌ ".repeat(60)+"𞸀 خاتمة";
    const item={id:"long",kind:"text" as const,x:100,y:100,size:50,rotation:0,color:"#123456",text};
    const svg=buildSvgDocument({...doc,lettering:[item]},{background:false});
    expect(text.length).toBeGreaterThan(300);
    expect(svg).toContain(text);
    expect(svg).toContain("𞸀 خاتمة</text>");
  });
  it("replaces invalid XML characters without removing valid Arabic marks or emoji",()=>{
    const item={id:"t",kind:"text" as const,x:0,y:0,size:40,rotation:0,color:"#000",text:"خَطّ\u0000\u000B\uD800 & <نص> 🖋️"};
    const svg=buildSvgDocument({...doc,lettering:[item]});
    expect(svg).toContain("خَطّ��� &amp; &lt;نص&gt; 🖋️");
    expect(svg).not.toContain("\u0000");
    expect(svg).not.toContain("\u000B");
    expect(svg).not.toContain("\uD800");
  });
  it("escapes metadata while preserving opacity, compound path fill and a transparent background",()=>{
    const object:DocumentState["objects"][number]={
      id:"id\u0000",name:"نص & \"اسم\"\u000B",type:"path",
      geometry:{kind:"path",points:[{x:0,y:0},{x:30,y:0},{x:30,y:30}],closed:true,holes:[[{x:4,y:4},{x:8,y:4},{x:8,y:8}]]},
      transform:{x:0,y:0,rotation:0,scaleX:1,scaleY:1},
      style:{stroke:"#123456",strokeWidth:2,fill:"#abcdef",fillOpacity:.4,opacity:.7},
      layerId:"layer",visible:true,locked:false,
    };
    const svg=buildSvgDocument({...doc,objects:[object]},{background:false});
    expect(svg).toContain('id="id�"');
    expect(svg).toContain('data-name="نص &amp; &quot;اسم&quot;�"');
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain('fill="#abcdef"');
    expect(svg).toContain('fill-opacity="0.4"');
    expect(svg).toContain('opacity="0.7"');
    expect(svg).not.toContain("<rect");
  });
});

describe("SVG coordinate precision",()=>{
  it("preserves distinct subpixel endpoints and cubic control coordinates",()=>{
    const object:DocumentState["objects"][number]={
      id:"precision",name:"Curve",type:"path",layerId:"layer",visible:true,locked:false,
      geometry:{kind:"path",closed:false,points:[{x:0.000001,y:0},{x:10.000001,y:20.000002}],
        cubicSegments:[{control1:{x:0.123456789,y:-0.00000001},control2:{x:9.987654321,y:20.000001}}]},
      transform:{x:0,y:0,rotation:0,scaleX:1,scaleY:1},
      style:{stroke:"#000",strokeWidth:1,fill:"none"},
    };
    const svg=buildSvgDocument({...doc,objects:[object]},{background:false});
    expect(svg).toContain('d="M 0.000001 0 C 0.123456789 -1e-8 9.987654321 20.000001 10.000001 20.000002"');
    const preview=geometryToPathData(object.geometry);
    expect(preview).toBe(geometryToExportPathData(object.geometry));
    expect(svg).toContain('d="'+preview+'"');
    expect([object.geometry,object.geometry].map(geometryToPathData)).toEqual([preview,preview]);
    const grid=geometryToGridPathData(object.geometry);
    expect(grid).toContain("M 0.0000 0");
    expect([object.geometry,object.geometry].map(geometryToGridPathData)).toEqual([grid,grid]);
  });
  it("preserves small circles, full-circle arcs and compound inner rings",()=>{
    const radius=0.0000123456789;
    const circle={kind:"circle" as const,center:{x:0,y:0},radius};
    const arc={kind:"arc" as const,center:circle.center,radius,startAngle:0,endAngle:360};
    const path={kind:"path" as const,closed:true,points:[{x:0,y:0},{x:1,y:0},{x:1,y:1}],
      holes:[[{x:0.123456789,y:0.1},{x:0.2,y:0.1},{x:0.2,y:0.2}]]};
    expect(geometryToExportPathData(circle)).toContain("A 0.0000123456789 0.0000123456789");
    expect(geometryToExportPathData(arc)).toBe(geometryToExportPathData(circle));
    expect(geometryToExportPathData(path)).toContain("M 0.123456789 0.1000");
    for(const geometry of [circle,arc,path]) expect(geometryToPathData(geometry)).toBe(geometryToExportPathData(geometry));
  });
});

describe("P16 professional export gaps",()=>{
  const object=(id:string,name:string):DocumentState["objects"][number]=>({
    id,name,type:"path",
    geometry:{kind:"path",points:[{x:0,y:0},{x:10,y:0},{x:10,y:10}],closed:true},
    transform:{x:0,y:0,rotation:0,scaleX:1,scaleY:1},
    style:{stroke:"#000",strokeWidth:1,fill:"#abc"},
    layerId:"layer",visible:true,locked:false,
  });
  it("exports only the selected objects and lettering",()=>{
    const item={id:"g1",kind:"text" as const,x:0,y:0,size:40,rotation:0,color:"#000",text:"أ"};
    const item2={...item,id:"g2",text:"ب"};
    const full={...doc,objects:[object("o1","أول"),object("o2","ثان")],lettering:[item,item2]};
    const svg=buildSvgDocument(full,{background:false,selection:{objectIds:["o2"],letteringIds:["g1"]}});
    expect(svg).toContain('data-name="ثان"');
    expect(svg).not.toContain('data-name="أول"');
    expect(svg).toContain(">أ</text>");
    expect(svg).not.toContain(">ب</text>");
    expect(hasExportArtwork(full,{objectIds:[],letteringIds:[]})).toBe(false);
    expect(hasExportArtwork(full,{objectIds:["o1"],letteringIds:[]})).toBe(true);
  });
  it("embeds the project name as SVG title and export filename", async ()=>{
    const {exportFilename}=await import("./export");
    const named={...doc,name:"شعار <الأسطول>"};
    expect(buildSvgDocument(named,{background:false})).toContain("<title>شعار &lt;الأسطول&gt;</title>");
    expect(exportFilename({...doc,name:"شعار الأسطول"},"svg")).toBe("شعار الأسطول.svg");
    expect(exportFilename(doc,"png","logo-2048")).toBe("logo-2048.png");
    expect(exportFilename({...doc,name:"a/b"},"pdf")).toBe("a-b.pdf");
  });
});
