import { describe, expect, it } from "vitest";
import { captionCoverageGaps } from "@/lib/keep-caption-coverage";

const before = "I remember all the wonderful things we shared together through all seasons";
const missing = "you always made each person feel like they mattered so much";
const after = "and I hope you know how proud we all are";
const script = [before, missing, after].join(" ");
const words = [
  ...before.split(" ").map((word,i) => ({word,start:i*0.5,end:i*0.5+0.25})),
  ...after.split(" ").map((word,i) => ({word,start:15+i*0.5,end:15+i*0.5+0.25})),
];

describe("caption coverage audit", () => {
  it("detects a missing passage even when all returned timestamps are valid", () => {
    expect(captionCoverageGaps(script, words)).toEqual([{start:5.75,end:15,missingWords:11}]);
  });
  it("does not flag a real pause when the neighboring script is complete", () => {
    expect(captionCoverageGaps(before+" "+after, words)).toEqual([]);
  });
  it("accepts independently recovered text without shifting existing anchors", () => {
    const recovered = missing.split(" ").map((word,i) => ({word,start:6.0+i*0.5,end:6.25+i*0.5}));
    expect(captionCoverageGaps(script,[...words.slice(0,12),...recovered,...words.slice(12)])).toEqual([]);
  });
  it("supports indivisible phrase timestamps", () => {
    expect(captionCoverageGaps(script,[{word:before,start:0,end:5.75},{word:after,start:15,end:19}])).toEqual([{start:5.75,end:15,missingWords:11}]);
  });
  it("detects missing opening speech before the first timestamp", () => {
    const opening = "You always showed me how to care";
    const later = [...before.split(" "),...after.split(" ")].map((word,i)=>({word,start:3+i*.5,end:3+i*.5+.25}));
    expect(captionCoverageGaps(opening+" "+before+" "+after,later,20)).toEqual([{start:0,end:3,missingWords:7}]);
  });
  it("detects a missing final passage using the original audio duration", () => {
    const spoken = [...before.split(" "),...after.split(" ")].map((word,i)=>({word,start:i*.5,end:i*.5+.25}));
    expect(captionCoverageGaps(before+" "+after+" we will always be here for you",spoken,15)).toEqual([{start:10.75,end:15,missingWords:7}]);
  });
  it("does not flag a heavily improvised recording solely because its script differs", () => {
    expect(captionCoverageGaps("completely different words never spoken",words)).toEqual([]);
  });
});
