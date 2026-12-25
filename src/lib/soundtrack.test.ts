import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SCORE_DURATION,
  SCORE_SECTIONS,
  SCORE_TRACKS,
  SCORE_URL,
  cueForSection,
  formatScoreTime,
  nextTrackIndex,
  sectionAtTime,
  trackIndexForSection,
} from "./soundtrack";

describe("soundtrack", () => {
  it("décrit les cinq morceaux libres et originaux de la playlist", () => {
    expect(SCORE_TRACKS.length).toBe(5);
    expect(SCORE_TRACKS.map((track) => track.id)).toEqual([
      "sub-clair-trap",
      "sub-clair-disco",
      "miles-lueur",
      "bombinsound-retro-funky",
      "miles-nuit-douce",
    ]);
    expect(SCORE_URL).toBe("/assets/audio/sub_clair-trap-instrumental.mp3");
    expect(SCORE_DURATION).toBe(SCORE_TRACKS[0].duration);
    for (const track of SCORE_TRACKS) {
      expect(track.url.startsWith("/assets/audio/")).toBe(true);
      expect(track.duration).toBeGreaterThan(60);
      expect(track.start).toBeGreaterThanOrEqual(0);
      expect(track.start).toBeLessThan(track.duration);
      const file = path.resolve(process.cwd(), "public", track.url.replace(/^\//, ""));
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(1_000_000);
    }
  });

  it("associe chaque section de page à une piste et à un repère", () => {
    expect(SCORE_SECTIONS.length).toBe(8);
    expect(trackIndexForSection("intro")).toBe(0);
    expect(trackIndexForSection("idees")).toBe(0);
    expect(trackIndexForSection("createurs")).toBe(0);
    expect(trackIndexForSection("box")).toBe(1);
    expect(trackIndexForSection("box-film")).toBe(1);
    expect(trackIndexForSection("ecosysteme")).toBe(2);
    expect(trackIndexForSection("ensemble")).toBe(3);
    expect(trackIndexForSection("outro")).toBe(4);
    expect(trackIndexForSection("inconnue")).toBe(0);
    expect(cueForSection("intro")).toBe(0);
    expect(cueForSection("idees")).toBe(40);
    expect(cueForSection("box")).toBe(0);
    expect(cueForSection("ecosysteme")).toBe(0);
    expect(cueForSection("ensemble")).toBe(0);
    expect(cueForSection("outro")).toBe(0);
    expect(cueForSection("inconnue")).toBe(0);
    for (const section of SCORE_SECTIONS) {
      expect(section.track).toBeGreaterThanOrEqual(0);
      expect(section.track).toBeLessThan(SCORE_TRACKS.length);
      expect(section.start).toBeLessThan(SCORE_TRACKS[section.track].duration);
    }
  });

  it("retrouve la section active à un instant donné d'une piste", () => {
    expect(sectionAtTime(0, 0).id).toBe("intro");
    expect(sectionAtTime(39.9, 0).id).toBe("intro");
    expect(sectionAtTime(40, 0).id).toBe("idees");
    expect(sectionAtTime(84, 0).id).toBe("createurs");
    expect(sectionAtTime(0, 1).id).toBe("box");
    expect(sectionAtTime(27.9, 1).id).toBe("box");
    expect(sectionAtTime(28, 1).id).toBe("box-film");
    expect(sectionAtTime(140, 1).id).toBe("box-film");
    expect(sectionAtTime(0, 2).id).toBe("ecosysteme");
    expect(sectionAtTime(95, 2).id).toBe("ecosysteme");
    expect(sectionAtTime(0, 3).id).toBe("ensemble");
    expect(sectionAtTime(63, 3).id).toBe("ensemble");
    expect(sectionAtTime(0, 4).id).toBe("outro");
    expect(sectionAtTime(999, 4).id).toBe("outro");
  });

  it("enchaîne les morceaux en playlist et reboucle le morceau courant autrement", () => {
    expect(nextTrackIndex("playlist", 0)).toBe(1);
    expect(nextTrackIndex("playlist", 1)).toBe(2);
    expect(nextTrackIndex("playlist", 2)).toBe(3);
    expect(nextTrackIndex("playlist", 3)).toBe(4);
    expect(nextTrackIndex("playlist", 4)).toBe(0);
    expect(nextTrackIndex("playlist", 7, 3)).toBe(2);
    expect(nextTrackIndex("sections", 1)).toBe(1);
    expect(nextTrackIndex("single", 2)).toBe(2);
    expect(nextTrackIndex("override", -1, 3)).toBe(2);
    expect(nextTrackIndex("playlist", 0, 1)).toBe(0);
  });

  it("formate les temps en m:ss", () => {
    expect(formatScoreTime(0)).toBe("0:00");
    expect(formatScoreTime(24)).toBe("0:24");
    expect(formatScoreTime(120)).toBe("2:00");
    expect(formatScoreTime(246)).toBe("4:06");
    expect(formatScoreTime(Number.NaN)).toBe("0:00");
  });
});
