import { describe,expect,it } from "vitest";
import { remoteMomentGuide, remoteContributionCount, remoteMomentWordCount } from "@/lib/keep-remote-moment-guide";

describe("remote contributor photo/video targets",()=>{
  it("splits the creator's adaptive default across two remote voices",()=>{
    expect(remoteMomentGuide(0,2)).toMatchObject({people:2,totalMin:12,totalMax:24,min:6,max:12});
  });
  it("scales the target across three voices instead of giving everyone the total",()=>{
    expect(remoteMomentGuide(0,3)).toMatchObject({people:3,totalMin:14,totalMax:28,min:5,max:9});
  });
  it("uses the real message length to match creator photo guidance",()=>{
    const guide=remoteMomentGuide(390,3);
    expect(guide.totalMin).toBe(Math.ceil(Math.round(390*60/200)/10));
    expect(guide.totalMax).toBe(Math.floor(Math.round(390*60/200)/5));
    expect(guide.min).toBe(Math.ceil(guide.totalMin/3));
    expect(guide.max).toBe(Math.floor(guide.totalMax/3));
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

it("scales a four-person Keep and does not divide an independent contributor's script twice",()=>{
  expect(remoteMomentGuide(0,4)).toMatchObject({people:4,totalMin:16,totalMax:32,min:4,max:8});
  const ownWords = Array(100).fill("memory").join(" ");
  const invite = {independentContributions:true,contributorCount:4,totalWordCount:100,parts:[{text:ownWords}]};
  expect(remoteMomentWordCount(invite)).toBe(400);
  expect(remoteMomentGuide(remoteMomentWordCount(invite),4)).toMatchObject({min:3,max:6});
  expect(remoteMomentWordCount({...invite,independentContributions:false})).toBe(100);
});
