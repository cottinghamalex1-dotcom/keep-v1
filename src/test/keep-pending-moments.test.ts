import { afterEach, describe, expect, it, vi } from "vitest";

/** A minimal transaction model: no staged value becomes visible until the
 * read/write transaction completes. Simulates interruption/quota failure. */
function deviceStore() {
  const values = new Map<string, unknown>();
  let failAt: string | undefined;
  const db = {
    close() {},
    transaction() {
      const staged = new Map(values);
      let aborted = false;
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
        onabort: undefined as (() => void) | undefined,
        abort() { aborted = true; tx.onabort?.(); },
        objectStore() {
          return {
            put(value: unknown, key: string) {
              if (key === failAt) throw new Error("interrupted");
              staged.set(key, value);
              return {result:key};
            },
            get(key: string) { return {result:staged.get(key)}; },
            delete(key:string) { staged.delete(key); },
          };
        },
      };
      queueMicrotask(() => {
        if (aborted) return;
        values.clear();
        staged.forEach((value,key)=>values.set(key,value));
        tx.oncomplete?.();
      });
      return tx;
    },
  };
  vi.stubGlobal("indexedDB", {
    open() {
      const request = {result:db, onsuccess:undefined as (()=>void)|undefined};
      queueMicrotask(()=>request.onsuccess?.());
      return request;
    },
  });
  return {failOn:(id:string)=>{failAt=id;}};
}
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});

const files = () => [new File(["photo1"],"one.jpg",{type:"image/jpeg"}),new File(["photo2"],"two.jpg",{type:"image/jpeg"})];
const batch = {owner:"owner-a",keepId:"keep-a",files:[{id:"one",name:"one.jpg",type:"image/jpeg"},{id:"two",name:"two.jpg",type:"image/jpeg"}]};
describe("interruption-safe media import queue",()=>{
  it("preserves the entire selection before processing and scopes its recovery to this account and Keep",async()=>{
    deviceStore();
    const store=await import("@/lib/keep-media-store");
    const selected=files();
    expect(await store.storePendingMoments(batch,selected)).toBe(true);
    expect(await store.loadPendingMoments("owner-a","keep-a")).toEqual(batch);
    expect(await store.loadPendingMoments("owner-b","keep-a")).toBeNull();
    expect(await store.loadPendingMoments("owner-a","keep-b")).toBeNull();
    expect(await store.getBlob("one")).toBe(selected[0]);
    expect(await store.getBlob("two")).toBe(selected[1]);
    expect(await store.finishPendingMoments(batch,["two"])).toBe(true);
    expect(await store.loadPendingMoments("owner-a","keep-a")).toBeNull();
    expect(await store.getBlob("one")).toBe(selected[0]);
    expect(await store.getBlob("two")).toBeNull();
  });
  it("retains the chosen contributor for every recovered photo, including an explicit shared assignment",async()=>{
    deviceStore();
    const store=await import("@/lib/keep-media-store");
    for(const contributorId of ["mark",""]) {
      const assigned={...batch,contributorId};
      expect(await store.storePendingMoments(assigned,files())).toBe(true);
      expect(await store.loadPendingMoments("owner-a","keep-a")).toEqual(assigned);
      expect(await store.finishPendingMoments(assigned,[])).toBe(true);
    }
  });
  it("does not report a partial batch as backed up if storage is interrupted",async()=>{
    const device=deviceStore();
    device.failOn("two");
    const store=await import("@/lib/keep-media-store");
    expect(await store.storePendingMoments(batch,files())).toBe(false);
    expect(await store.loadPendingMoments("owner-a","keep-a")).toBeNull();
    expect(await store.getBlob("one")).toBeNull();
  });
});
