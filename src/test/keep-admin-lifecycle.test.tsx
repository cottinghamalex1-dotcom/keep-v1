import { describe, expect, it } from "vitest";
import { render, screen, within, cleanup } from "@testing-library/react";
import { lifecycleProgress, type LifecycleRecord } from "@/lib/keep-admin-lifecycle";
import { KeepLifecycleDiagram } from "@/components/keep-admin-lifecycle";

const revision="2026-12-05T12:00:00Z";
const record=():LifecycleRecord=>({
  purchase:{id:"p",status:"paid",paid_at:revision,approved_at:null,package_tier:"basic"},
  fulfillment:{order_reference:"K100",engraving_approved:false,approved_revision:null,approved_svg_saved:false,artwork_reviewed_at:null,artwork_revision:null,engraved:false,card_quality_checked:false,nfc_written:false,nfc_tested:false,packed:false,shipped:false,issue_flag:false,shipping_carrier:null,tracking_number:null},
  keep:null,emails:{paid:"pending",invitation:"sent",ready:null,shipped:null},
});
function publish(r:LifecycleRecord) {
  r.purchase!.status="reserved";
  r.keep={id:"k",recipient_name:"Sample Keep",status:"ready",published_at:revision,has_viewing_token:true,stage:"success",saved_at:revision};
}
function approve(r:LifecycleRecord) {
  publish(r);
  r.purchase!.status="approved";r.purchase!.approved_at=revision;
  Object.assign(r.fulfillment!,{engraving_approved:true,approved_revision:revision,approved_svg_saved:true});
  r.emails!.ready="sent";
}
describe("existing Keep lifecycle, shown read-only",()=>{
  it("shows the exact purchase and invitation email records independently of the creation stage",()=>{
    const r=record();const flow=lifecycleProgress(r);
    expect(flow.current).toBe(3);expect(flow.steps[0].state).toBe("complete");
    expect(flow.steps[1].description).toContain("Your notification: Queued");
    expect(flow.steps[1].description).toContain("Customer invitation: Sent");
    expect(flow.steps[1].state).not.toBe("complete");
    r.emails!.paid="failed";expect(lifecycleProgress(r).steps[1].state).toBe("attention");
  });
  it("shows the saved draft stage, then review, without inventing a separate review event",()=>{
    const r=record();r.keep={id:"k",recipient_name:"",status:"draft",published_at:null,has_viewing_token:false,stage:"interview",saved_at:revision};
    expect(lifecycleProgress(r).steps[2].description).toBe("Story interview");
    publish(r);const flow=lifecycleProgress(r);
    expect(flow.current).toBe(4);expect(flow.steps[4].state).toBe("upcoming");
  });
  it("requires saved approved artwork to show approval complete, and rolls back the visual progress if returned",()=>{
    const r=record();approve(r);expect(lifecycleProgress(r).current).toBe(7);
    expect(lifecycleProgress(r).steps[4].description).toBe("Exact approved SVG retained");
    r.fulfillment!.approved_svg_saved=false;expect(lifecycleProgress(r).current).toBe(4);
    r.fulfillment!.approved_svg_saved=true;r.purchase!.status="reserved";r.purchase!.approved_at=null;r.fulfillment!.engraving_approved=false;
    expect(lifecycleProgress(r).steps[5].state).not.toBe("complete");expect(lifecycleProgress(r).current).toBe(4);
  });
  it("reuses each of the seven production stages, including holds and shipping",()=>{
    const r=record();approve(r);const f=r.fulfillment!;
    expect(lifecycleProgress(r).production[0].state).toBe("current");
    Object.assign(f,{artwork_reviewed_at:revision,artwork_revision:revision});
    expect(lifecycleProgress(r).production[1].state).toBe("current");
    const fields=["engraved","card_quality_checked","nfc_written","nfc_tested","packed"] as const;
    fields.forEach((field,i)=>{f[field]=true;expect(lifecycleProgress(r).production[i+2].state).toBe("current");});
    f.issue_flag=true;expect(lifecycleProgress(r).status).toBe("Order on hold");expect(lifecycleProgress(r).production[6].state).toBe("attention");
    f.issue_flag=false;f.shipped=true;r.purchase!.status="shipped";r.emails!.shipped="retry";
    expect(lifecycleProgress(r).current).toBe(8);expect(lifecycleProgress(r).production.every(x=>x.state==="complete")).toBe(true);
    r.emails!.shipped="sent";expect(lifecycleProgress(r).current).toBeNull();
  });
  it("does not present a canceled order as active or an internal Keep as a customer order",()=>{
    const r=record();r.purchase!.status="refunded";expect(lifecycleProgress(r).current).toBeNull();expect(lifecycleProgress(r).status).toContain("locked");
    publish(r);r.purchase=null;r.fulfillment=null;r.emails=null;
    render(<KeepLifecycleDiagram record={r}/>);
    expect(screen.getByText(/Internal \/ legacy test/)).toBeTruthy();
    expect(screen.queryByRole("list",{name:"Order lifecycle steps"})).toBeNull();cleanup();
  });
  it("renders all eight labeled steps and links from a Keep to the exact order",()=>{
    const r=record();approve(r);render(<KeepLifecycleDiagram record={r} showOrderLink/>);
    const list=screen.getByRole("list",{name:"Order lifecycle steps"});
    expect(within(list).getAllByRole("listitem")).toHaveLength(8);
    expect(list.querySelector('[aria-current="step"]')).toHaveTextContent("Manufacture & ship");
    expect(screen.getByRole("link",{name:"Open order"})).toHaveAttribute("href","/admin?order=p");cleanup();
  });
});
