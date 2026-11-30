import { describe, expect, it } from "vitest";
import { soundtrackSegments, soundtrackSourceTime } from "@/lib/keep-music-loop";
import { MUSIC_FILES, soundtrackPath, soundtrackDurationMatches, soundtrackDuration, soundtrackIntegrity, SOUNDTRACK_SHA256 } from "../../supabase/functions/keep-render/soundtrack";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

describe("Keep original soundtrack integrity", () => {
  it("uses one uninterrupted original for standard-length Keeps", () => {
    for (const length of [59, 90, 120, 155, 179]) {
      expect(soundtrackSegments(180, length)).toEqual([{start:0,length,trim:0}]);
    }
    expect(soundtrackSegments(300, 250)).toEqual([{start:0,length:250,trim:0}]);
  });
  it("repeats only at the natural file ending, with no overlap between different chords", () => {
    expect(soundtrackSegments(180, 440)).toEqual([
      {start:0,length:180,trim:0},{start:180,length:180,trim:0},{start:360,length:80,trim:0},
    ]);
    expect(soundtrackSegments(300, 310)).toEqual([{start:0,length:300,trim:0},{start:300,length:10,trim:0}]);
    expect(soundtrackSourceTime(164,180)).toBe(164);
    expect(soundtrackSourceTime(179.5,180)).toBe(179.5);
    expect(soundtrackSourceTime(180,180)).toBe(0);
    expect(soundtrackSourceTime(205,180)).toBe(25);
  });
  it("rejects invalid metadata and does not substitute an unrelated track", () => {
    expect(soundtrackSegments(NaN,120)).toEqual([]);
    expect(soundtrackSegments(Infinity,120)).toEqual([]);
    expect(soundtrackPath("unknown")).toBeUndefined();
    expect(soundtrackPath("constructor")).toBeUndefined();
    expect(soundtrackPath("Worth Keeping")).toBe(soundtrackPath("Intentional"));
    for (const mood of Object.keys(MUSIC_FILES)) {
      expect(soundtrackDurationMatches(mood,soundtrackDuration(mood)!)).toBe(true);
      expect(soundtrackDurationMatches(mood,100)).toBe(false);
    }
  });
  it("protects the exact original bytes of all ten published soundtracks", () => {
    const sha256: Record<string,string> = {
      "acoustic.mp3":"d31235ea334b522b3d35abbb8d26aba41cb0834aa9ba758cd515da480973ddd7",
      "cinematic.mp3":"bf8a7558b52989c5a8f8a8eb97c6ccea8dc044e69282e682d4b46c1a17eef54a",
      "hopeful.mp3":"365ace5ed5e4bf4b34e4ab3d142aa32ae40256f77c02cee840e63eb49e88c75f",
      "intentional.mp3":"e65e0fcbdafa40867fb1bb1734b0f8396af43f893e85377e800f3577ef5613bb",
      "joyful.mp3":"7f47694c8166f6e6c609a2537cda5b48bc07596ec29857f0c6e053d99efa2e4d",
      "piano.mp3":"42d1b338a088f8efec4ff3f179291063c9aa8629bc01642ad108052b08f9250d",
      "playful.mp3":"844d4894d2e4d8f6388e163ecd7ab3cac3caf4bbb213119cd58f7164877ddd4a",
      "reflective.mp3":"4a56068dbd5fbdac651b1fd55474aa876071e617eadc23362b81cbd540ecc9e0",
      "romantic.mp3":"224cb89d1b114e4f9fc70a699526a8ae14a79ba04916d7ec6eecc3d620866031",
      "warm-nostalgic.mp3":"d2faf548b9599e70ee77aca264062ac24be3088597f7c676a00ce0762bdf51f0",
    };
    expect(SOUNDTRACK_SHA256).toEqual(sha256);
    for (const [mood, asset] of Object.entries(MUSIC_FILES)) {
      const name = asset.split("/").at(-1)!;
      const bytes = readFileSync(process.cwd() + "/public" + asset);
      expect(createHash("sha256").update(bytes).digest("hex"),"Unapproved change to " + name).toBe(sha256[name]);
      expect(soundtrackIntegrity(mood)).toBe("sha256-" + createHash("sha256").update(bytes).digest("base64"));
    }
  });
});
