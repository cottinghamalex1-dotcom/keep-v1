import { cleanup,fireEvent,render,screen,within,waitFor } from "@testing-library/react";
import { afterEach,describe,expect,it,vi } from "vitest";
import { KeepSaveAndPurchase } from "@/routes/checkout";
import { cardAdditionPaymentMatches } from "../../supabase/functions/keep-stripe-commerce/card-additions";
vi.mock("@/lib/keep-cloud",()=>({activeKeepSession:async()=>({access_token:"token",user:{id:"owner"}})}));
vi.mock("@/components/keep-published-experience",()=>({
 KeepPublishedExperience:({onReturnFromProductionPreview}:{onReturnFromProductionPreview:()=>void})=><button onClick={onReturnFromProductionPreview}>Finish preview</button>,
}));
const keep={id:"00000000-1111-2222-3333-444444444444",recipient_name:"Recipient",recipient_token:"private",published_at:"2026-12-07T23:00:00Z",published_project:{musicMood:"Intentional"}};
const shipping={name:"Original Recipient",address1:"1 Test Street",address2:null,city:"Test",region:"MI",postalCode:"49001",country:"US"};
const review={classification:"simulated_order",revision:keep.published_at,digest:"old-digest",approved:false,artworks:[{design:{variant:"signature"},quantity:3,artwork:{svg:"<svg></svg>",warnings:[]}}],shipping,canAddCards:true,cardStyle:"engraved",extraCardUnitCents:3900,maxAdditionalCards:10};
const response=(data:unknown)=>new Response(JSON.stringify(data));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("Final order review",()=>{
 it("keeps the preview on the same page and returns to the exact open review without approving",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(response(review)).mockResolvedValueOnce(response({project:{voiceUrl:"/fixture.wav",memories:[{url:"/fixture.jpg"}]}}));
  vi.stubGlobal("fetch",fetch);
  const address=window.location.href;
  render(<KeepSaveAndPurchase keep={keep} promptReview/>);
  const original=await screen.findByRole("dialog",{name:"One final look."});
  fireEvent.click(within(original).getByRole("checkbox"));
  const trigger=within(original).getByRole("button",{name:"Preview Keep"});
  trigger.focus();
  fireEvent.click(trigger);
  const preview=await screen.findByRole("dialog",{name:"Production film preview"});
  expect(within(preview).getByRole("button",{name:/Exit preview and go back to production review/i})).toBeEnabled();
  fireEvent.click(await within(preview).findByRole("button",{name:"Finish preview"}));
  await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Production film preview"})).not.toBeInTheDocument());
  expect(screen.getByRole("dialog",{name:"One final look."})).toBe(original);
  expect(within(original).getByRole("checkbox")).toBeChecked();
  await waitFor(()=>expect(trigger).toHaveFocus());
  expect(window.location.href).toBe(address);
  expect(fetch.mock.calls.map(call=>JSON.parse(call[1].body).action)).toEqual(["preview","resolve-owner"]);
 });
 it("retains paid quantity, quotes only additional cards, and blocks approval while selecting",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(response(review));vi.stubGlobal("fetch",fetch);
  render(<KeepSaveAndPurchase keep={keep} promptReview/>);
  await screen.findByRole("dialog");
  expect(screen.getByText("3 × Personalized card")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox"));expect(screen.getByRole("button",{name:"Confirm & send to production"})).toBeEnabled();
  fireEvent.click(screen.getByRole("button",{name:"Add additional cards"}));
  fireEvent.click(screen.getByRole("button",{name:"Add one extra card"}));
  expect(screen.getByText("$78.00")).toBeInTheDocument();
  expect(screen.getByText("3 × Personalized card")).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Confirm & send to production"})).toBeDisabled();
  expect(fetch).toHaveBeenCalledTimes(1);
 });
 it("saves only shipping address, refreshes server preview and requires renewed consent",async()=>{
  const updated={...shipping,name:"New Recipient",city:"New City"};
  const fetch=vi.fn().mockResolvedValueOnce(response(review)).mockResolvedValueOnce(response({updated:true})).mockResolvedValueOnce(response({...review,shipping:updated,digest:"updated-digest"}));
  vi.stubGlobal("fetch",fetch);render(<KeepSaveAndPurchase keep={keep} promptReview/>);
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button",{name:"Edit address"}));
  fireEvent.change(screen.getByRole("textbox",{name:"Recipient / full name"}),{target:{value:"New Recipient"}});
  fireEvent.change(screen.getByRole("textbox",{name:"City"}),{target:{value:"New City"}});
  fireEvent.click(screen.getByRole("button",{name:"Save delivery address"}));
  expect(await screen.findByText("Delivery address updated.")).toBeInTheDocument();
  expect(screen.getByText("New Recipient")).toBeInTheDocument();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByRole("button",{name:"Confirm & send to production"})).toBeDisabled();
  expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({action:"update-shipping",keepId:keep.id,shipping:updated,expectedShipping:shipping});
  expect(JSON.parse(fetch.mock.calls[2]![1].body).action).toBe("preview");
 });
 it("never approves while checkout is pending, then refreshes paid quantities",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(response({...review,pendingAddition:{quantity:2,state:"pending",checkoutCreated:true}})).mockResolvedValueOnce(response({pending:false,state:"paid"})).mockResolvedValueOnce(response({...review,artworks:[{...review.artworks[0],quantity:5}],digest:"paid-digest"}));
  vi.stubGlobal("fetch",fetch);render(<KeepSaveAndPurchase keep={keep} promptReview/>);
  await screen.findByRole("dialog");expect(screen.getByRole("checkbox")).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Check payment"}));
  expect(await screen.findByText("5 × Personalized card")).toBeInTheDocument();
  expect(screen.getByRole("checkbox")).toBeEnabled();expect(screen.getByRole("checkbox")).not.toBeChecked();
 });
});
describe("Supplemental Stripe payment verification",()=>{
 const attempt={quantity:2,unit_cents:3900};
 const session={id:"cs_test_example",livemode:false,mode:"payment",status:"complete",payment_status:"paid",currency:"usd",amount_subtotal:7800,amount_total:8000,total_details:{amount_tax:200},payment_intent:"pi_example"};
 const lines={has_more:false,data:[{price:{id:"price_test"},quantity:2}]};
 const matches=(s=session,l=lines,live=false)=>cardAdditionPaymentMatches(s,l,attempt,"price_test",live);
 it("accepts exact verified paid line items in matching environment",()=>expect(matches()).toBe(true));
 it("rejects unpaid, wrong amount, wrong quantity, wrong price and wrong environment",()=>{
  expect(matches({...session,payment_status:"unpaid"})).toBe(false);
  expect(matches({...session,amount_total:3900})).toBe(false);
  expect(matches(session,{...lines,data:[{price:{id:"price_test"},quantity:1}]})).toBe(false);
  expect(matches(session,{...lines,data:[{price:{id:"wrong"},quantity:2}]})).toBe(false);
  expect(matches(session,lines,true)).toBe(false);
 });
});
