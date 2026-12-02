import { describe, expect, it } from "vitest";
import { captionCoverageGaps } from "@/lib/keep-caption-coverage";

const before = "I remember all the wonderful things we shared together";
const missing = "you always made each person feel like they mattered so much";
const after = "and I hope you know how proud we all are";
const script = [before, missing, after].join(" ");
const words = [
  ...before.split(" ").map((word,i) => ({word,start:i*0.4,end:i*0.4+0.3})),
  ...after.split(" ").map((word,i) => ({word,start:15+i*0.4,end:15+i*0.4+0.3})),
];

describe("caption coverage audit", () => {
  it("detects a missing passage even when all returned timestamps are valid", () => {
    expect(captionCoverageGaps(script, words)).toEqual([{start:3.9,end:15,missingWords:11}]);
  });
  it("does not flag a real pause when the neighboring script is complete", () => {
    expect(captionCoverageGaps(before+" "+after, words)).toEqual([]);
  });
  it("accepts independently recovered text without shifting existing anchors", () => {
    const recovered = missing.split(" ").map((word,i) => ({word,start:4.3+i*0.5,end:4.6+i*0.5}));
    expect(captionCoverageGaps(script,[...words.slice(0,10),...recovered,...words.slice(10)])).toEqual([]);
  });
  it("supports indivisible phrase timestamps", () => {
    expect(captionCoverageGaps(script,[{word:before,start:0,end:3.9},{word:after,start:15,end:19}])).toEqual([{start:3.9,end:15,missingWords:11}]);
  });
  it("does not flag a heavily improvised recording solely because its script differs", () => {
    expect(captionCoverageGaps("completely different words never spoken",words)).toEqual([]);
  });
});
