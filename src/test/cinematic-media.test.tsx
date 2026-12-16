import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CinematicMedia } from '../components/cinematic-media';
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('pauses and resumes an existing video when playback changes', () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const item = { url: '/clip.mp4', kind: 'video' as const };
  const { rerender } = render(<CinematicMedia item={item} playing={false} />);
  expect(pause).toHaveBeenCalledTimes(1);
  rerender(<CinematicMedia item={item} playing />);
  expect(play).toHaveBeenCalledTimes(1);
  rerender(<CinematicMedia item={item} playing={false} />);
  expect(pause).toHaveBeenCalledTimes(2);
});
it('updates framing and visual style without remounting the image', () => {
  const item = { url: '/photo.jpg', kind: 'image' as const, focusX: 50, zoom: 1 };
  const { rerender, container } = render(<CinematicMedia item={item} playing={false} sceneElapsed={0} />);
  const image = container.querySelector('img[decoding="async"]');
  expect(image).not.toBeNull();
  // The cinematic image is decorative: alt="" is deliberate.
  rerender(<CinematicMedia item={{ ...item, focusX: 25, zoom: 1.3 }} playing={false} sceneElapsed={0} imageClassName="editor-image-warm" />);
  expect(container.querySelector('img[decoding="async"]')).toBe(image);
  expect(image!.style.objectPosition).toBe('25% 50%');
  expect(image!.style.transform).toContain('scale(1.3)');
  expect(image!.className).toContain('editor-image-warm');
});

it("does not loop a recorded selfie when the narration outlasts the video take",()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const {container}=render(<CinematicMedia item={{url:"/selfie.mp4",kind:"video",isSelfie:true}} playing />);
  const video=container.querySelector("video");
  expect(video).not.toBeNull();
  expect(video!.muted).toBe(true);
  expect(video!.loop).toBe(false);
});
it("waits for an actual decoded frame before declaring the opening video ready",()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const ready=vi.fn();
  const {container}=render(<CinematicMedia item={{url:"/intro.mp4",kind:"video"}} onFirstFrameReady={ready} />);
  const video=container.querySelector("video")!;
  expect(ready).not.toHaveBeenCalled();
  fireEvent.loadedData(video);
  expect(ready).toHaveBeenCalledOnce();
  fireEvent.loadedData(video);
  expect(ready).toHaveBeenCalledOnce();
});
it("does not reveal the opening selfie outro frame at the wrong part of its recording",()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const ready=vi.fn();
  const {container}=render(<CinematicMedia item={{url:"/selfie.mp4",kind:"video",isSelfie:true,videoStartSec:25}} onFirstFrameReady={ready}/>);
  const video=container.querySelector("video")!;
  Object.defineProperty(video,"currentTime",{value:0,writable:true,configurable:true});
  fireEvent.loadedData(video);
  expect(ready).not.toHaveBeenCalled();
  video.currentTime=25;
  fireEvent.seeked(video);
  expect(ready).toHaveBeenCalledOnce();
});
it("preserves the outgoing image until the incoming image is ready to dissolve",()=>{
  const {container,rerender}=render(<CinematicMedia item={{url:"/one.jpg",kind:"image"}} sceneKey={0}/>);
  rerender(<CinematicMedia item={{url:"/two.jpg",kind:"image"}} sceneKey={1}/>);
  expect([...container.querySelectorAll('img[decoding="async"]')].map(node=>node.getAttribute("src"))).toEqual(["/one.jpg","/two.jpg"]);
  const layers=container.querySelectorAll('div[style*="opacity"]');
  expect(layers.length).toBeGreaterThanOrEqual(2);
});

it("never plays a hidden incoming video while the outgoing video is still visible",()=>{
  const play = vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const pause = vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const first={url:"/first-video.mp4",kind:"video" as const};
  const {container,rerender}=render(<CinematicMedia item={first} sceneKey={0} playing />);
  const visible=container.querySelector("video")!;
  expect(play.mock.instances).toContain(visible);
  rerender(<CinematicMedia item={{url:"/next-video.mp4",kind:"video"}} sceneKey={1} playing />);
  const videos=[...container.querySelectorAll("video")];
  expect(videos).toHaveLength(2);
  const hidden=videos.find(video=>video!==visible)!;
  expect(play.mock.instances).not.toContain(hidden);
  expect(pause.mock.instances).toContain(hidden);
  expect(hidden.autoplay).toBe(false);
});

it("loops short videos naturally without repeatedly seeking to their final frame",()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const {container,rerender}=render(<CinematicMedia
    item={{url:"/five-second-clip.mp4",kind:"video"}} sceneKey={0} sceneElapsed={12} playing />);
  const video=container.querySelector("video")!;
  Object.defineProperty(video,"readyState",{configurable:true,value:4});
  Object.defineProperty(video,"duration",{configurable:true,value:5});
  video.currentTime=2.2;
  rerender(<CinematicMedia item={{url:"/five-second-clip.mp4",kind:"video"}}
    sceneKey={0} sceneElapsed={12.1} playing />);
  expect(video.currentTime).toBeCloseTo(2.2,3);
  expect(video.loop).toBe(true);
});

it("retains a real previous photograph as poster while the next clip is loading",()=>{
  vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const photo={url:"/last-good-photo.jpg",kind:"image" as const};
  const {container,rerender}=render(<CinematicMedia item={photo} sceneKey={0} />);
  const still=container.querySelector("img")!;
  fireEvent.load(still);
  rerender(<CinematicMedia item={{url:"/slow-clip.mp4",kind:"video"}} sceneKey={1} />);
  const photos=[...container.querySelectorAll("img")].map(img=>img.getAttribute("src"));
  expect(photos).toContain("/last-good-photo.jpg");
  expect(container.querySelector("video")).not.toBeNull();
});

it("holds the first live photo at its authored pose, then caps motion when the audio clock jumps", () => {
  vi.useFakeTimers();
  try {
    const photo = {url:"/opening.jpg",kind:"image" as const,zoom:1.2,motion:"in" as const};
    const {container,rerender} = render(<CinematicMedia item={photo} sceneKey={0} duration={2} playing smoothMotion sceneElapsed={0} />);
    const image = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    const scale = () => Number(image.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    const start = scale();
    rerender(<CinematicMedia item={photo} sceneKey={0} duration={2} playing smoothMotion sceneElapsed={0.6} />);
    vi.advanceTimersByTime(500);
    expect(scale()).toBe(start);
    // Simulate an unusually large narration-time correction on a short legacy scene.
    rerender(<CinematicMedia item={photo} sceneKey={0} duration={2} playing smoothMotion sceneElapsed={20} />);
    expect(scale()).toBe(start);
    vi.advanceTimersByTime(100);
    expect(scale()).toBeGreaterThan(start);
    expect(scale()-start).toBeLessThan(0.002);
    const beforePause=image.style.transform;
    rerender(<CinematicMedia item={photo} sceneKey={0} duration={2} playing={false} smoothMotion sceneElapsed={20} />);
    vi.advanceTimersByTime(1000);
    expect(image.style.transform).toBe(beforePause);
    rerender(<CinematicMedia item={photo} sceneKey={0} duration={2} playing smoothMotion sceneElapsed={20} />);
    expect(image.style.transform).toBe(beforePause);
  } finally { vi.useRealTimers(); }
});

it("continues the outgoing camera while the next photo decodes without a jump during the dissolve", async () => {
  vi.useFakeTimers();
  try {
    const photo = {url:"/first.jpg",kind:"image" as const,zoom:1.2,motion:"in" as const};
    const next = {url:"/second.jpg",kind:"image" as const,zoom:1.08,motion:"out" as const};
    const {container,rerender} = render(<CinematicMedia item={photo} sceneKey={0} duration={4} playing smoothMotion sceneElapsed={0} />);
    const first=container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    rerender(<CinematicMedia item={photo} sceneKey={0} duration={4} playing smoothMotion sceneElapsed={2} />);
    vi.advanceTimersByTime(300);
    const outgoing=first.style.transform;
    rerender(<CinematicMedia item={next} sceneKey={1} motionIndex={1} duration={4} playing smoothMotion sceneElapsed={2} />);
    const second=[...container.querySelectorAll<HTMLImageElement>('img[decoding="async"]')].find(image=>image!==first)!;
    const incoming=second.style.transform;
    expect(first.style.transform).toBe(outgoing);
    vi.advanceTimersByTime(1500);
    expect(first.style.transform).not.toBe(outgoing);
    const beforeReveal = first.style.transform;
    expect(second.style.transform).toBe(incoming);
    await act(async () => { fireEvent.load(second); });
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(second.parentElement?.style.opacity).toBe("1");
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(first.style.transform).not.toBe(outgoing);
    const zoom = (value: string) => Number(value.match(/scale\(([^)]+)\)/)?.[1]);
    expect(Math.abs(zoom(first.style.transform)-zoom(beforeReveal))).toBeLessThan(.003);
  } finally { vi.useRealTimers(); }
});

it.each([4, 8, 16, 60])("keeps both editor and live photo motion advancing for the full %is scene", (duration) => {
  vi.useFakeTimers();
  try {
    for (const transition of ["fade", "dissolve"] as const) {
      for (const smoothMotion of [true, false]) {
        const photo = {url:"/long-photo.jpg",kind:"image" as const,zoom:1.2,motion:"in" as const,displayDurationSec:duration,transition};
        const next = {url:"/next-photo.jpg",kind:"image" as const};
        const props = {item:photo,nextItem:next,sceneKey:1,motionIndex:1,playing:true,smoothMotion};
        const {container,rerender,unmount} = render(<CinematicMedia {...props} sceneElapsed={0} />);
        const image = container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
        const scales:number[] = [];
        for (let elapsed=.25;elapsed<=duration;elapsed+=.25) {
          rerender(<CinematicMedia {...props} sceneElapsed={elapsed} />);
          act(()=>{vi.advanceTimersByTime(250);});
          scales.push(Number(image.style.transform.match(/scale\(([^)]+)\)/)?.[1]));
        }
        expect(scales.at(-1)).toBeGreaterThan(scales.at(-5)!);
        expect(scales.at(-2)).toBeGreaterThan(scales.at(-3)!);
        expect(image.style.animation).toBe("none");
        unmount();
      }
    }
  } finally { vi.useRealTimers(); }
});

it("cancels a late first-transition decode when a creator jumps back to the original photo", async () => {
  vi.useFakeTimers();
  try {
    const one = {url:"/opening.jpg",kind:"image" as const,displayDurationSec:4};
    const two = {url:"/second.jpg",kind:"image" as const,displayDurationSec:4};
    const {container,rerender}=render(<CinematicMedia item={one} sceneKey={0} sceneElapsed={3.9} playing={false}/>);
    const first=container.querySelector<HTMLImageElement>('img[decoding="async"]')!;
    fireEvent.load(first);
    rerender(<CinematicMedia item={two} sceneKey={1} sceneElapsed={0.1} playing={false}/>);
    const second=container.querySelector<HTMLImageElement>('img[src="/second.jpg"]')!;
    rerender(<CinematicMedia item={one} sceneKey={0} sceneElapsed={0} playing={false}/>);
    fireEvent.load(second);
    await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
    expect(container.querySelector('img[decoding="async"]')).toBe(first);
    expect(container.querySelector('img[src="/second.jpg"]')).toBeNull();
    expect(first.parentElement?.style.opacity).toBe("1");
  } finally { vi.useRealTimers(); }
});

it("does not promote the wrong photo when another transition replaces a pending decode", async () => {
  vi.useFakeTimers();
  try {
    const items=["/a.jpg","/b.jpg","/c.jpg"].map(url=>({url,kind:"image" as const,displayDurationSec:4}));
    const {container,rerender}=render(<CinematicMedia item={items[0]!} sceneKey={0} sceneElapsed={3.99} smoothMotion/>);
    rerender(<CinematicMedia item={items[1]!} sceneKey={1} sceneElapsed={.01} smoothMotion/>);
    const second=container.querySelector<HTMLImageElement>('img[src="/b.jpg"]')!;
    fireEvent.load(second);
    rerender(<CinematicMedia item={items[2]!} sceneKey={2} sceneElapsed={.01} smoothMotion/>);
    await act(async()=>{await vi.advanceTimersByTimeAsync(100);});
    const third=container.querySelector<HTMLImageElement>('img[src="/c.jpg"]')!;
    expect(third.parentElement?.style.opacity).toBe("0");
    expect(container.querySelector('img[src="/a.jpg"]')).not.toBeNull();
    fireEvent.load(third);
    await act(async()=>{await vi.advanceTimersByTimeAsync(50);});
    await act(async()=>{await vi.advanceTimersByTimeAsync(1800);});
    expect(third.parentElement?.style.opacity).toBe("1");
    expect(container.querySelector('img[src="/a.jpg"]')).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("preloads a trimmed upcoming clip without playing, then keeps that decoder at the scene boundary", () => {
  const play = vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const photo = {url:"/warm-photo.jpg",kind:"image" as const};
  const video = {url:"/trimmed.mov",kind:"video" as const,videoStartSec:26.45,videoEndSec:29.45};
  const second = {url:"/short.mp4",kind:"video" as const,videoStartSec:3.16,videoEndSec:7.48};
  const {container,rerender}=render(<CinematicMedia item={photo} nextItem={video} sceneKey={4} playing sceneElapsed={1} />);
  const queued = container.querySelector<HTMLVideoElement>('video[src="/trimmed.mov"]')!;
  expect(queued).not.toBeNull();
  expect(queued.parentElement?.style.opacity).toBe("0");
  expect(play.mock.instances).not.toContain(queued);
  Object.defineProperty(queued,"duration",{configurable:true,value:39.47});
  Object.defineProperty(queued,"readyState",{configurable:true,value:2});
  fireEvent.loadedMetadata(queued);
  expect(queued.currentTime).toBeCloseTo(26.45);
  fireEvent.seeked(queued);
  expect(play.mock.instances).not.toContain(queued);
  rerender(<CinematicMedia item={video} nextItem={second} sceneKey={5} playing sceneElapsed={0.08} />);
  expect(container.querySelector('video[src="/trimmed.mov"]')).toBe(queued);
  expect(queued.parentElement?.style.opacity).toBe("1");
  expect(play.mock.instances).toContain(queued);
});

it("requests muted video playback when its scene starts even if decoding is delayed until play", async () => {
  vi.useFakeTimers();
  try {
    const play = vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
    const photo = {url:"/previous-still.jpg",kind:"image" as const};
    const clip = {url:"/quicktime-trim.mov",kind:"video" as const,videoStartSec:26.45,videoEndSec:29.45};
    const {container,rerender}=render(<CinematicMedia item={photo} nextItem={clip} sceneKey={4} playing sceneElapsed={1} />);
    const video = container.querySelector<HTMLVideoElement>("video")!;
    Object.defineProperty(video,"duration",{configurable:true,value:39.47});
    Object.defineProperty(video,"readyState",{configurable:true,value:1});
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBeCloseTo(26.45);
    expect(play.mock.instances).not.toContain(video);
    rerender(<CinematicMedia item={clip} sceneKey={5} playing sceneElapsed={0.01} />);
    expect(video.parentElement?.style.opacity).toBe("0");
    expect(video.muted).toBe(true);
    expect(play.mock.instances).toContain(video);
    Object.defineProperty(video,"readyState",{configurable:true,value:2});
    await act(async () => { fireEvent.playing(video); await vi.advanceTimersByTimeAsync(50); });
    expect(video.parentElement?.style.opacity).toBe("1");
  } finally { vi.useRealTimers(); }
});

it("pauses the outgoing video before priming a consecutive trimmed scene",()=>{
  const play=vi.spyOn(HTMLMediaElement.prototype,"play").mockResolvedValue();
  const pause=vi.spyOn(HTMLMediaElement.prototype,"pause").mockImplementation(()=>{});
  const first={url:"/outgoing.mov",kind:"video" as const,videoStartSec:26.45,videoEndSec:29.45};
  const second={url:"/incoming.mov",kind:"video" as const,videoStartSec:3.16,videoEndSec:7.48};
  const {container,rerender}=render(<CinematicMedia item={first} nextItem={second} sceneKey={5} playing />);
  const outgoing=container.querySelector<HTMLVideoElement>('video[src="/outgoing.mov"]')!;
  const incoming=container.querySelector<HTMLVideoElement>('video[src="/incoming.mov"]')!;
  expect(play.mock.instances).toContain(outgoing);
  expect(play.mock.instances).not.toContain(incoming);
  Object.defineProperty(incoming,"duration",{configurable:true,value:9.225});
  Object.defineProperty(incoming,"readyState",{configurable:true,value:1});
  fireEvent.loadedMetadata(incoming);
  expect(incoming.currentTime).toBeCloseTo(3.16);
  rerender(<CinematicMedia item={second} sceneKey={6} playing sceneElapsed={0.01} />);
  const stop=pause.mock.instances.lastIndexOf(outgoing);
  const start=play.mock.instances.lastIndexOf(incoming);
  expect(stop).toBeGreaterThanOrEqual(0);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(pause.mock.invocationCallOrder[stop]!).toBeLessThan(play.mock.invocationCallOrder[start]!);
});
