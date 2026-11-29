import { describe,expect,it } from "vitest";
import { remoteMomentGuide, remoteContributionCount } from "@/lib/keep-remote-moment-guide";

describe("remote contributor photo/video targets",()=>{
  it("splits the creator's default 21–35 moments across two remote voices",()=>{
    expect(remoteMomentGuide(0,2)).toMatchObject({people:2,totalMin:21,totalMax:35,min:11,max:18});
  });
  it("splits the same target across three voices instead of giving everyone the total",()=>{
    expect(remoteMomentGuide(0,3)).toMatchObject({people:3,totalMin:21,totalMax:35,min:7,max:12});
  });
  it("uses the real message length to match creator photo guidance",()=>{
    const guide=remoteMomentGuide(390,3);
    expect(guide.totalMin).toBe(Math.ceil(Math.round(390*60/195)/5));
    expect(guide.totalMax).toBe(Math.ceil(Math.round(390*60/195)/3));
    expect(guide.min).toBe(Math.ceil(guide.totalMin/3));
    expect(guide.max).toBe(Math.ceil(guide.totalMax/3));
  });
  it("never asks a guest to exceed the existing private upload limit",()=>{
    const guide=remoteMomentGuide(700,1);
    expect(guide.max).toBe(25);
    expect(guide.min).toBeLessThanOrEqual(25);
  });
});

it("uses the intended group size before anyone has speaking parts",()=>{
  expect(remoteContributionCount({parts:[],contributorCount:1,collaboration:{people:[{}, {}, {}]}})).toBe(3);
  expect(remoteContributionCount({parts:[],contributorCount:1})).toBe(2);
  expect(remoteContributionCount({parts:[{}],contributorCount:4})).toBe(4);
});
