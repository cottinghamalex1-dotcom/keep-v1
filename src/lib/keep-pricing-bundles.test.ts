import {describe,expect,it} from "vitest";
import {selectedKeepOrder,KEEP_TIERS,keepOrderQuote} from "./keep-pricing";
describe("Flat extra-card pricing (no bundles)",()=>{
 it("uses the same card rate for every package and quantity",()=>{
  for(const tier of ["basic","signature","deluxe"] as const)for(const extraCards of [1,2,3,4,5,9,100])expect(keepOrderQuote({...selectedKeepOrder(tier),extraCards},1).totalCents).toBe(KEEP_TIERS[tier].price+3900*extraCards);
 });
 it("quotes Deluxe instead of per-contributor charges",()=>{expect(keepOrderQuote({...selectedKeepOrder("signature"),extraCards:2},4).totalCents).toBe(20700);});
});
