import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { KeepLibraryCard } from "@/components/keep-library-card";
import { KeepMyKeepsCollection } from "@/components/keep-my-keeps-collection";
import { productionOrders } from "@/lib/keep-production-orders";
const keep={id:"keep-1",recipient_name:"Crew",published_at:"2026-12-07",status:"ready",recipient_token:"owner-token",productionStatus:"awaiting" as const};
const handlers={onToggle:vi.fn(),onCopy:vi.fn(),onDelete:vi.fn()};
afterEach(cleanup);
describe("Deferred production",()=>{
  it("only maps verified purchases in the current environment",()=>{
    const purchase={keep_id:"a",status:"reserved",paid_at:"2026-12-07",stripe_checkout_session_id:"cs_live_123"};
    expect(productionOrders([purchase,{...purchase,keep_id:"b",stripe_checkout_session_id:"cs_test_123"},{...purchase,keep_id:"c",paid_at:null},{...purchase,keep_id:"d",status:"approved"},{...purchase,keep_id:"e",status:"cancelled"}],"cs_live_")).toEqual({a:"awaiting",d:"approved"});
  });
  it("shows production and secondary view actions without expanding the home card",()=>{
    render(<KeepLibraryCard keep={keep} expanded={false} copied={false} deleting={false} {...handlers}/>);
    const primary=screen.getByRole("link",{name:"Send to production"});
    expect(primary).toHaveAttribute("href","/checkout?keep=keep-1&production=1");
    expect(screen.getByRole("link",{name:"Preview Keep"})).toBeInTheDocument();
    expect(primary.compareDocumentPosition(screen.getByRole("link",{name:"Preview Keep"}))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("keeps the approval action visible in My Keeps and removes it after approval",()=>{
    const props={thumbnails:{},expandedId:null,copiedId:null,deletingId:null,...handlers};
    const {rerender}=render(<KeepMyKeepsCollection keeps={[keep]} {...props}/>);
    expect(screen.getByRole("link",{name:"Send to production"})).toBeInTheDocument();
    rerender(<KeepMyKeepsCollection keeps={[{...keep,productionStatus:"approved"}]} {...props}/>);
    expect(screen.queryByRole("link",{name:"Send to production"})).toBeNull();
    expect(screen.getByText("In production")).toBeInTheDocument();
  });
});
