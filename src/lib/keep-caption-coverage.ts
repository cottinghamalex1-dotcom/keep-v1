/** An approved script is only an omission detector, never a source of invented captions. */
type TimedText = {word: string; start: number; end: number};
export type CaptionCoverageGap = {start: number; end: number; missingWords: number};
const tokens = (s: string) => (s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []).map(w => w.replace(/['’]/g, ""));
export function captionCoverageGaps(script: string, words: TimedText[], duration = 0): CaptionCoverageGap[] {
  const expected = tokens(script);
  const actual = words.flatMap(w => tokens(w.word).map(token => ({token, start:w.start, end:w.end})));
  // Bound memory and avoid making claims about heavily improvised recordings.
  if (!expected.length || !actual.length || expected.length > 2000 || actual.length > 2000) return [];
  const dp = Array.from({length:expected.length+1}, () => new Uint16Array(actual.length+1));
  for (let i=expected.length-1;i>=0;i--) for (let j=actual.length-1;j>=0;j--) {
    dp[i]![j] = expected[i] === actual[j]!.token ? dp[i+1]![j+1]!+1 : Math.max(dp[i+1]![j]!,dp[i]![j+1]!);
  }
  if (dp[0]![0]! < Math.max(expected.length,actual.length)*0.65) return [];
  const gaps: CaptionCoverageGap[] = [];
  let i=0,j=0, prior: {index:number; end:number} | undefined;
  while(i<expected.length && j<actual.length) {
    const w=actual[j]!;
    if (expected[i]===w.token) {
      if (!prior && i >= 5 && j === 0 && w.start >= 1.5 && Number.isFinite(w.start)) {
        gaps.push({start:0,end:w.start,missingWords:i});
      }
      if (prior && i-prior.index-1>=5 && w.start-prior.end>=2.5 && Number.isFinite(w.start) && Number.isFinite(prior.end)) {
        gaps.push({start:prior.end,end:w.start,missingWords:i-prior.index-1});
      }
      prior={index:i,end:w.end}; i++; j++;
    } else if(dp[i+1]![j]!>=dp[i]![j+1]!) i++; else j++;
  }
  if (prior && j === actual.length && expected.length - prior.index - 1 >= 5 &&
      Number.isFinite(duration) && duration - prior.end >= 2.5) {
    gaps.push({start:prior.end,end:duration,missingWords:expected.length-prior.index-1});
  }
  return gaps;
}
