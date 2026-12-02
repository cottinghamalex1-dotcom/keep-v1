import type {KeepSession} from "./keep-cloud";
import {keepCommerceRequest} from "./keep-commerce-client";
import type {KeepTier} from "./keep-pricing";
export function tierCommerce<T>(session:KeepSession,body:Record<string,unknown>){
 return keepCommerceRequest<T>("/functions/v1/keep-stripe-commerce",session,{method:"POST",body:JSON.stringify(body)});
}
export type TierPurchase={package_tier:KeepTier;pricing_version?:string|null;status:string;extra_logo_cards:number;extra_engraved_cards:number};
export type PaidCheckout={paid:boolean;cart:{tier:KeepTier;extraCards:number};keepId?:string|null};
export function validCheckoutId(value:unknown):value is string{return typeof value==="string"&&/^cs_(test_|live_)[A-Za-z0-9]+$/.test(value);}
