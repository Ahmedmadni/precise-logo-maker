import {afterEach,describe,expect,it,vi} from "vitest";
import {downloadPng,downloadSvg,renderPng} from "./export";
import type {DocumentState} from "../store/studioStore";

const doc={artboard:{width:800,height:400,unit:"px",background:"#fff"},objects:[],grids:[],lettering:[]} as DocumentState;
type Mode="success"|"decode-error"|"src-throw"|"decode-timeout"|"context-error"|"draw-error"|"encode-error"|"encode-timeout";

function setup(mode:Mode="success",clickFails=false){
  vi.useFakeTimers();
  const createObjectURL=vi.fn(()=> "blob:test");
  const revokeObjectURL=vi.fn();
  vi.stubGlobal("URL",{createObjectURL,revokeObjectURL});
  const png=new Blob(["png"],{type:"image/png"});
  const drawImage=vi.fn(()=>{if(mode==="draw-error")throw new Error("draw failed");});
  const canvas={
    width:0,height:0,
    getContext:vi.fn(()=>mode==="context-error"?null:{drawImage}),
    toBlob:vi.fn((callback:(blob:Blob|null)=>void)=>{
      if(mode==="encode-timeout")return;
      callback(mode==="encode-error"?null:png);
    }),
  };
  const click=vi.fn(()=>{if(clickFails)throw new Error("download failed");});
  vi.stubGlobal("document",{createElement:vi.fn((tag:string)=>tag==="canvas"?canvas:{click})});
  let image:FakeImage|undefined;
  class FakeImage {
    decoding="";
    onload:(()=>void)|null=null;
    onerror:(()=>void)|null=null;
    srcValue="";
    constructor(){image=this;}
    set src(url:string){
      this.srcValue=url;
      if(!url)return;
      if(mode==="src-throw")throw new Error("src failed");
      if(mode==="decode-timeout")return;
      if(mode==="decode-error")this.onerror?.();else this.onload?.();
    }
    get src(){return this.srcValue;}
  }
  vi.stubGlobal("Image",FakeImage);
  return {canvas,png,drawImage,createObjectURL,revokeObjectURL,click,getImage:()=>image};
}
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

describe("PNG export resource lifetime",()=>{
  it("releases the high-resolution canvas and SVG URL after successful encoding",async()=>{
    const m=setup();
    await expect(renderPng(doc,4096,{background:false})).resolves.toBe(m.png);
    expect(m.drawImage).toHaveBeenCalledWith(expect.anything(),0,0,4096,2048);
    expect(m.canvas.width).toBe(0);
    expect(m.canvas.height).toBe(0);
    expect(m.getImage()?.src).toBe("");
    expect(m.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["decode-error","src-throw","context-error","draw-error","encode-error"] as const)("cleans up after %s",async(mode)=>{
    const m=setup(mode);
    await expect(renderPng(doc,1024)).rejects.toThrow();
    expect(m.canvas.width).toBe(0);
    expect(m.canvas.height).toBe(0);
    expect(m.getImage()?.onload).toBeNull();
    expect(m.getImage()?.onerror).toBeNull();
    expect(m.getImage()?.src).toBe("");
    expect(m.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["decode-timeout","encode-timeout"] as const)("releases resources after %s",async(mode)=>{
    const m=setup(mode);
    const result=expect(renderPng(doc,1024)).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(30000);
    await result;
    expect(m.canvas.width).toBe(0);
    expect(m.canvas.height).toBe(0);
    expect(m.getImage()?.src).toBe("");
    expect(m.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not allocate an image URL for an unsupported resolution",async()=>{
    const m=setup();
    await expect(renderPng(doc,8192)).rejects.toThrow(/supported limits/);
    expect(m.createObjectURL).not.toHaveBeenCalled();
  });
  it("releases the SVG download URL even if the download fails",()=>{
    const m=setup("success",true);
    expect(()=>downloadSvg(doc)).toThrow("download failed");
    vi.advanceTimersByTime(1000);
    expect(m.revokeObjectURL).toHaveBeenCalledTimes(1);
  });
  it("releases both PNG and source SVG URLs when the download fails",async()=>{
    const m=setup("success",true);
    await expect(downloadPng(doc)).rejects.toThrow("download failed");
    vi.advanceTimersByTime(1000);
    expect(m.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
});
