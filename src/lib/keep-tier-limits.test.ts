import {describe,expect,it} from "vitest";
import {activeTier,finishedKeepSeconds,keepTierIssue,narrationBudget} from "./keep-tier-limits";
import {selectedKeepOrder,defaultKeepOrder} from "./keep-pricing";
describe("Keep film and contributor limits",()=>{
 it("preserves old unversioned drafts",()=>expect(activeTier(defaultKeepOrder())).toBe(null));
 it("requires Signature for a second contributor and Deluxe for a third",()=>{
  expect(keepTierIssue("basic",2)).toEqual({reason:"contributors",target:"signature"});
  expect(keepTierIssue("signature",3)).toEqual({reason:"contributors",target:"deluxe"});
  expect(keepTierIssue("deluxe",1000)).toBe(null);
 });
 it.each(["basic","signature"] as const)("enforces total film duration for %s",tier=>{
  const opening="A story worth keeping";
  const budget=narrationBudget(tier,opening);
  expect(keepTierIssue(tier,1,budget,opening)).toBe(null);
  expect(keepTierIssue(tier,1,budget+0.01,opening)?.reason).toBe("duration");
  expect(finishedKeepSeconds(budget,opening)).toBeCloseTo(tier==="basic"?60:180);
 });
 it("upgrades a longer Basic film to Deluxe when Signature cannot fit",()=>expect(keepTierIssue("basic",1,180)?.target).toBe("deluxe"));
 it("has no package duration cap in Deluxe",()=>expect(keepTierIssue(activeTier(selectedKeepOrder("deluxe")),500,99999)).toBe(null));
});
