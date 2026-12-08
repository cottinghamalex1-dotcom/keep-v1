import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compose, type Event } from "../../supabase/functions/keep-email/messages";
const message=(kind:Event["kind"])=>compose({id:"x",kind,recipient:"customer@example.com",customer_email:null,reference:"550e8400-e29b-41d4-a716-446655440000",detail:null,subject:null},"Keep <hello@example.com>","support@example.com","Keep Admin <admin@example.com>","owner@example.com");
describe("Launch notification and artwork policy",()=>{
 it("sends two distinct operator milestones to the configured operator with direct order links",()=>{
  const paid=message("order_paid")!,ready=message("order_ready")!;
  expect(paid.to).toEqual(["owner@example.com"]);
  expect(ready.to).toEqual(["owner@example.com"]);
  expect(paid.subject).not.toEqual(ready.subject);
  expect(ready.html).toContain("https://admin.mykeepcard.com/admin?order=550e8400-e29b-41d4-a716-446655440000");
  expect(paid.reply_to).toBe("support@example.com");
 });
 it("sends the production confirmation to the customer, not the operator",()=>{
  const m=message("production_started")!;
  expect(m.to).toEqual(["customer@example.com"]);
  expect(m.subject).toBe("Your Keep is officially in production");
  expect(m.html).toContain("tracking");
  expect(m.reply_to).toBe("support@example.com");
 });
 it("does not send creative micro-milestones",()=>{
  for(const kind of ["creation_started","words_ready","voice_saved"] as const)expect(message(kind)).toBeNull();
 });
 it("invites paid customers to resume via their account",()=>{
  for(const kind of ["purchase","resume_24","resume_48","resume_72"] as const){
   const m=message(kind)!;expect(m.to).toEqual(["customer@example.com"]);expect(m.html).toContain("https://app.mykeepcard.com/app");
  }
 });
 it("uses the identical browser and edge SVG renderer and card layout",()=>{
  const browser=readFileSync("src/lib/keep-engraving-svg.ts","utf8");
  const edge=readFileSync("supabase/functions/keep-production/renderer.ts","utf8").replace('"npm:opentype.js@1.3.4"','"opentype.js"').replace('"./keep-card-engraving.ts"','"./keep-card-engraving"');
  expect(edge).toBe(browser);
  expect(readFileSync("supabase/functions/keep-production/keep-card-engraving.ts","utf8")).toBe(readFileSync("src/lib/keep-card-engraving.ts","utf8"));
 });
});
