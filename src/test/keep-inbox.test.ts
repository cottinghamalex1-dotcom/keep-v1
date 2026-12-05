import { describe, expect, it } from "vitest";
import { address, recipientMatches, plainBody, replySubject, safeAttachmentUrl, verifyWebhook } from "../../supabase/functions/keep-inbox/protocol";
describe("Keep mailbox security",()=>{
  it("uses the actual receiving envelope address before display recipients",()=>{
    expect(recipientMatches(["support@abc.resend.app"],["support@mykeepcard.com"],"support@abc.resend.app")).toBe(true);
    expect(recipientMatches(["other@abc.resend.app"],["support@abc.resend.app"],"support@abc.resend.app")).toBe(false);
    expect(recipientMatches([],["Keep <SUPPORT@abc.resend.app>"],"support@abc.resend.app")).toBe(true);
  });
  it("extracts only a single valid reply address without header injection",()=>{
    expect(address("Supplier <sales@example.com>")).toBe("sales@example.com");
    expect(address("sales@example.com\r\nBcc: other@example.com")).toBeNull();
    expect(address("sales@example.com,other@example.com")).toBeNull();
  });
  it("reads text first and converts HTML into inert plain text",()=>{
    expect(plainBody("Original plain text","<b>Different</b>")).toBe("Original plain text");
    expect(plainBody(null,"<head><title>hidden</title></head><p>Quote &amp; pricing</p><script>evil()</script><p>500 cards</p>")).toBe("Quote & pricing\n500 cards");
    expect(replySubject("Re: Quote")).toBe("Re: Quote");
    expect(replySubject("Quote\r\n")).toBe("Re: Quote");
  });
  it("only downloads from the documented attachment CDN",()=>{
    expect(safeAttachmentUrl("https://cdn.resend.app/message/attachment?signature=abc")).toBe(true);
    expect(safeAttachmentUrl("https://cdn.resend.app.evil.example/file")).toBe(false);
    expect(safeAttachmentUrl("http://cdn.resend.app/file")).toBe(false);
  });
  it("verifies raw signed payload, rejects mutation, replay outside tolerance and wrong key",async()=>{
    const raw='{"type":"email.received"}',id="msg_test",seconds=Math.floor(Date.now()/1000),secret="whsec_"+btoa("test-key-for-inbox-webhook");
    const key=await crypto.subtle.importKey("raw",new TextEncoder().encode("test-key-for-inbox-webhook"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(id+"."+seconds+"."+raw)));
    const headers=new Headers({"svix-id":id,"svix-timestamp":String(seconds),"svix-signature":"v1,"+btoa(String.fromCharCode(...sig))});
    expect(await verifyWebhook(raw,headers,secret,seconds*1000)).toBe(true);
    expect(await verifyWebhook(raw+" ",headers,secret,seconds*1000)).toBe(false);
    expect(await verifyWebhook(raw,headers,secret,(seconds+301)*1000)).toBe(false);
    expect(await verifyWebhook(raw,headers,"whsec_"+btoa("other-key"),seconds*1000)).toBe(false);
    expect(await verifyWebhook(raw,new Headers(),secret,seconds*1000)).toBe(false);
  });
});
