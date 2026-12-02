import {describe,it,expect} from "vitest";
import {ownRecordingUnlocked,selfDraftDecision,parseSelfDraft,contributionComplete,assembleFromSources,removeSegments,personalLengthGuide} from "../../supabase/functions/keep-remote-voices/independent";
const invite={id:"i",contributor_id:"a",script_parts:[{index:0,text:"I love you."}],script_review_required:true,script_approved_at:"date",self_drafted_at:"date",creative_story:{completed:true}};
describe("independent contributions",()=>{
 it("allows own approved recording without a shared draft and locks unapproved words",()=>{expect(ownRecordingUnlocked(invite,[])).toBe(true);expect(ownRecordingUnlocked({...invite,script_approved_at:null},[])).toBe(false);});
 it("never replaces approved or recorded text",()=>{expect(selfDraftDecision(invite,[{index:0,text:"Different"}],true,false)).toBe("locked");expect(selfDraftDecision(invite,invite.script_parts,true,false)).toBe("unchanged");});
 it("rejects unshaped or oversized drafts without truncation",()=>{expect(parseSelfDraft([{text:"Q: What? A: Yes"}])).toBeNull();expect(parseSelfDraft([{text:"x".repeat(6501)}])).toBeNull();});
 it("requires an exact contributor-local recording",()=>{expect(contributionComplete(invite,[{invite_id:"other",paragraph_index:0,text_fingerprint:"I love you."}])).toBe(false);expect(contributionComplete(invite,[{invite_id:"i",paragraph_index:0,text_fingerprint:"I love you."}])).toBe(true);});
 it("orders only immutable source recordings and never silently drops one",()=>{const a={contributorId:"a",index:0,text:"A",audioRef:"a.wav",durationSec:3},b={contributorId:"b",index:0,text:"B",audioRef:"b.wav",durationSec:4};expect(assembleFromSources([a,b],{order:[{contributorId:"b",index:0},{contributorId:"b",index:0},{contributorId:"unknown",index:9}]})).toEqual([b,a]);expect(removeSegments([a,b],[{contributorId:"a",index:0}])).toEqual([b]);});
 it("allows 30–40 seconds per speaker in a five-person group",()=>{expect(personalLengthGuide(5)).toEqual({minSeconds:30,maxSeconds:40});});
});
