import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import { KeepPhotosEditor } from "@/components/keep-photos-editor";
import type { MediaItem } from "@/lib/keep-project";
afterEach(cleanup);

it("stages new media until placement and timing changes are explicitly confirmed",()=>{
  const place=vi.fn(),trim=vi.fn();
  const first:MediaItem={id:"old",kind:"image",source:"upload",url:"/old.jpg",displayDurationSec:11};
  const photo:MediaItem={id:"new",kind:"image",source:"upload",url:"/new.jpg",name:"Camp.jpg",stagedForFilm:true,excludedFromAutoFilm:true};
  const clip:MediaItem={id:"clip",kind:"video",source:"upload",url:"/clip.mov",name:"Clip.mov",videoDurationSec:39,stagedForFilm:true,excludedFromAutoFilm:true};
  render(<KeepPhotosEditor moments={[first]} selectedIndex={0} stagedMoments={[photo,clip]} onPlaceStaged={place} onReviewStaged={trim}
    onClose={vi.fn()} onSelect={vi.fn()} onAdd={vi.fn()} onReplace={vi.fn()} onMove={vi.fn()} onTransition={vi.fn()} onRemove={vi.fn()}/>);
  expect(screen.getByRole("region",{name:"Saved outside the film"})).toBeInTheDocument();
  expect(screen.queryByRole("button",{name:"Place Clip.mov in film"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Review trim"}));
  expect(trim).toHaveBeenCalledWith("clip");
  fireEvent.click(screen.getByRole("button",{name:"Place Camp.jpg in film"}));
  expect(screen.getByText(/moments already in the film will have less time on screen/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Keep saved"}));
  expect(place).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Place Camp.jpg in film"}));
  fireEvent.click(screen.getByRole("button",{name:"Add and adjust timing"}));
  expect(place).toHaveBeenCalledExactlyOnceWith("new");
});
