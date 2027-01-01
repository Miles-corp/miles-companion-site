import { describe, expect, it } from "vitest";
import {
  OPENING_FILM_1080_MP4,
  OPENING_FILM_1440_MP4,
  OPENING_FILM_1440_WEBM,
  OPENING_FILM_720_MP4,
  pickOpeningFilmSources,
} from "./openingFilm";

describe("pickOpeningFilmSources", () => {
  it("choisit le 1080p MP4 léger sur desktop paysage", () => {
    expect(pickOpeningFilmSources({ width: 1440, portrait: false })).toEqual({
      webm: null,
      mp4: OPENING_FILM_1080_MP4,
    });
  });

  it("choisit le 720p MP4 seul sur mobile ou portrait", () => {
    expect(pickOpeningFilmSources({ width: 390, portrait: true })).toEqual({
      webm: null,
      mp4: OPENING_FILM_720_MP4,
    });
    expect(pickOpeningFilmSources({ width: 768, portrait: false })).toEqual({
      webm: null,
      mp4: OPENING_FILM_720_MP4,
    });
    expect(pickOpeningFilmSources({ width: 1280, portrait: true })).toEqual({
      webm: null,
      mp4: OPENING_FILM_720_MP4,
    });
  });

  it("expose des chemins publics stables", () => {
    expect(OPENING_FILM_1440_WEBM).toBe("/assets/video/miles-intro-v2-1440p.webm");
    expect(OPENING_FILM_1440_MP4).toBe("/assets/video/miles-intro-v2-1440p.mp4");
    expect(OPENING_FILM_1080_MP4).toBe("/assets/video/miles-intro-v2-1080p.mp4");
    expect(OPENING_FILM_720_MP4).toBe("/assets/video/miles-intro-v2-720p.mp4");
  });
});
