import { describe,expect,it } from "vitest";
import { addressComplete,orderStage,parcelComplete,pirateShipEligible,shipmentComplete,shippingCsvHeadings,shippingCsvRow } from "@/lib/keep-fulfillment-workflow";
import type { Fulfillment,Purchase } from "@/lib/keep-commerce-client";

const keep={recipient_token:"token",published_at:"2026-12-04T12:00:00Z"};
const p={id:"p",status:"approved",paid_at:"2026-12-04",keep_id:"k"} as Purchase;
const row={purchase_id:"p",order_reference:"KEEP-TEST",engraving_approved:true,engraved:false,nfc_written:false,nfc_tested:false,packed:false,shipped:false,issue_flag:false,card_quality_checked:false} as Fulfillment;
const reviewed={...row,artwork_reviewed_at:keep.published_at,artwork_revision:keep.published_at};
const packed={...reviewed,engraved:true,card_quality_checked:true,nfc_written:true,nfc_tested:true,packed:true,shipping_name:"Test Person",shipping_address1:"10 Example Lane",shipping_city:"Test City",shipping_region:"MI",shipping_country:"US",shipping_postal_code:"01234",parcel_weight_oz:3,parcel_length_in:6,parcel_width_in:4,parcel_height_in:1};
describe("Keep fulfillment workflow",()=>{
  it("holds unpaid, unapproved and unpublished orders outside production",()=>{
    expect(orderStage(row,{...p,status:"refunded"},keep)).toBe("inactive");
    expect(orderStage(row,{...p,paid_at:null},keep)).toBe("inactive");
    expect(orderStage(row,{...p,status:"reserved"},keep)).toBe("waiting");
    expect(orderStage({...row,engraving_approved:false},p,keep)).toBe("waiting");
    expect(orderStage(row,p)).toBe("waiting");
    expect(orderStage({...row,issue_flag:true},p,keep)).toBe("hold");
  });
  it("requires a fresh artwork review and every checkpoint in sequence",()=>{
    expect(orderStage(row,p,keep)).toBe("artwork");
    expect(orderStage(reviewed,p,keep)).toBe("engrave");
    expect(orderStage({...reviewed,engraved:true},p,keep)).toBe("quality");
    expect(orderStage({...reviewed,engraved:true,card_quality_checked:true},p,keep)).toBe("program");
    expect(orderStage({...packed,nfc_tested:false},p,keep)).toBe("test");
    expect(orderStage({...packed,packed:false},p,keep)).toBe("pack");
    expect(orderStage(packed,p,keep)).toBe("ship");
    expect(orderStage({...packed,shipped:true},{...p,status:"shipped"},keep)).toBe("shipped");
    expect(orderStage(packed,p,{...keep,published_at:"2026-12-04T13:00:00Z"})).toBe("artwork");
  });
  it("only exports packed, checked orders with complete measurements and no existing tracking",()=>{
    expect(addressComplete(packed)).toBe(true);
    expect(addressComplete({...packed,shipping_region:""})).toBe(false);
    expect(parcelComplete({...packed,parcel_weight_oz:0})).toBe(false);
    expect(pirateShipEligible(packed,"ship")).toBe(true);
    expect(pirateShipEligible(packed,"hold")).toBe(false);
    expect(pirateShipEligible({...packed,tracking_number:"123"},"ship")).toBe(false);
    expect(shipmentComplete(packed)).toBe(false);
    expect(shipmentComplete({...packed,shipping_carrier:"USPS",tracking_number:"123"})).toBe(true);
    expect(shippingCsvHeadings).toEqual(["Name","Address Line 1","Address Line 2","City","State","ZIP","Country","Order ID"]);
    expect(shippingCsvRow({...packed,card_url:"private",shipping_email:"private",admin_notes:"private"})).toEqual(["Test Person","10 Example Lane",undefined,"Test City","MI","01234","US","KEEP-TEST"]);
  });
});
