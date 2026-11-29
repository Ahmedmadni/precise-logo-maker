import {describe,expect,it} from "vitest";
import {editOutlineNode,moveOutlineNodeWithHandles,outlineNodes,smoothOutlineAnchor} from "./pathEditor";

const d="M0.1234567 0.7654321 C1.2345678 2.3456789 3.4567891 4.5678912 5.6789123 6.7891234 C7.8912345 8.9123456 9.1234567 10.2345678 11.3456789 12.4567891 Z M20.00001 20 L20.00002 20 L20.00002 21 Z";
describe("outline node precision",()=>{
  it("changes only the selected node in free editing",()=>{
    const before=outlineNodes(d);
    const after=outlineNodes(editOutlineNode(d,2,3.123456789,4.987654321)!);
    expect(after).toEqual(before.map(n=>n.id===2?{...n,x:3.123456789,y:4.987654321}:n));
  });
  it("keeps unrelated controls and detached contours unchanged during linked anchor movement",()=>{
    const before=outlineNodes(d);
    const after=outlineNodes(moveOutlineNodeWithHandles(d,3,6.123456789,7.987654321)!);
    expect(after[3]).toMatchObject({x:6.123456789,y:7.987654321});
    for(const i of [0,1,5,6,7,8,9])expect(after[i]).toEqual(before[i]);
  });
  it("smooths the outgoing tangent without rounding any other nodes",()=>{
    const before=outlineNodes(d);
    const after=outlineNodes(smoothOutlineAnchor(d,3)!);
    expect(after[4]).not.toEqual(before[4]);
    expect(after.filter(n=>n.id!==4)).toEqual(before.filter(n=>n.id!==4));
  });
});
