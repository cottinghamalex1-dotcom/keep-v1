import { useEffect, useState } from "react";
import { activeKeepSession } from "@/lib/keep-cloud";
import { keepCommerceRequest } from "@/lib/keep-commerce-client";

const endpoint = "https://lwkzhpwugtosbidxvdcr.supabase.co";
const receiptPrefix = endpoint.includes("vhpnckeagwgbyvvzyjla") ? "cs_test_" : "cs_live_";
export type ProductionOrderStatus = "awaiting" | "approved" | "shipped";
type Order = {keep_id:string|null;status:string;paid_at:string|null;stripe_checkout_session_id:string|null};
export function productionOrders(rows:readonly Order[], prefix=receiptPrefix):Record<string,ProductionOrderStatus> {
  const result:Record<string,ProductionOrderStatus>={};
  for(const row of rows){
    if(!row.keep_id||!row.paid_at||!row.stripe_checkout_session_id?.startsWith(prefix))continue;
    const status = row.status==="reserved"?"awaiting":row.status==="shipped"?"shipped":["approved","in_production"].includes(row.status)?"approved":undefined;
    if(status)result[row.keep_id]=status;
  }
  return result;
}
/** One read for the entire collection; the authoritative review checks all
 * order and media details again before customer approval. */
export function useKeepProductionOrders(accountId?:string){
  const [snapshot,setSnapshot]=useState<{accountId:string;orders:Record<string,ProductionOrderStatus>}>();
  useEffect(()=>{
    if(!accountId)return;
    let active=true;
    let sequence=0;
    const load=async()=>{
      const request=++sequence;
      try{
        const session=await activeKeepSession();
        if(!session||session.user.id!==accountId)return;
        const rows=await keepCommerceRequest<Order[]>("/rest/v1/keep_purchases?select=keep_id,status,paid_at,stripe_checkout_session_id&owner_id=eq."+encodeURIComponent(accountId)+"&keep_id=not.is.null",session,{cache:"no-store"});
        if(active&&request===sequence)setSnapshot({accountId,orders:productionOrders(rows)});
      }catch{if(active&&request===sequence)setSnapshot(undefined);}
    };
    void load();
    window.addEventListener("focus",load);window.addEventListener("pageshow",load);
    return()=>{active=false;window.removeEventListener("focus",load);window.removeEventListener("pageshow",load);};
  },[accountId]);
  return snapshot?.accountId===accountId?snapshot?.orders??{}:{};
}
export const productionStatusLabel=(status?:ProductionOrderStatus)=>status==="awaiting"?"Ready for production":status==="approved"?"In production":status==="shipped"?"Shipped":undefined;
