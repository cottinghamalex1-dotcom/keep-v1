import { checkKeepVideo, KEEP_REMOTE_VIDEO_MAX_BYTES, readKeepVideoDuration } from "./keep-video-upload";
import { optimizeKeepPhoto, shouldOptimizeKeepPhoto } from "./keep-photo-optimization";

const PHOTO_LIMIT=15*1024*1024;
export const REMOTE_MEDIA_LIMIT=25;
export type PreparedRemoteMoment={file:File;kind:"image"|"video";durationSec?:number};

/** Re-encode a large decodable photo on the contributor's phone before upload.
 * The source file remains on their device. We never transcode SVG or animated GIF.
 */
export async function prepareRemotePhoto(file:File):Promise<File> {
  const ext=file.name.split(".").at(-1)?.toLowerCase()??"";
  const mime=file.type.split(";")[0].toLowerCase()||({
    heic:"image/heic",heif:"image/heif",jpg:"image/jpeg",jpeg:"image/jpeg",
    png:"image/png",webp:"image/webp"
  } as Record<string,string>)[ext];
  if(!["image/jpeg","image/png","image/webp","image/heic","image/heif"].includes(mime??""))
    throw new Error("Please choose a JPG, PNG, WebP or iPhone photo.");
  // Preserve originals within the contributor upload cap. For oversized photos,
  // use only the shared quality guard; never fall back to a visibly smaller JPEG.
  if(file.size<=PHOTO_LIMIT)return file;
  if(shouldOptimizeKeepPhoto(file)) {
    const optimized=await optimizeKeepPhoto(file,{name:file.name});
    if(optimized && optimized.size>100 && optimized.size<=PHOTO_LIMIT) {
      const extension=optimized.type==="image/webp"?"webp":"jpg";
      return new File([optimized],file.name.replace(/\.[^.]*$/,"")+"."+extension,
        {type:optimized.type,lastModified:Date.now()});
    }
  }
  throw new Error("That photo exceeds 15 MB. Choose a smaller original without reducing its resolution.");
}
export async function prepareRemoteMoment(file:File,onStatus?: (status:string)=>void):Promise<PreparedRemoteMoment> {
  const ext=file.name.split(".").at(-1)?.toLowerCase()??"";
  const kind=file.type.startsWith("video/")||["mov","mp4","webm"].includes(ext)?"video":"image";
  if(kind==="image") {
    onStatus?.("Preparing photo…");
    return {file:await prepareRemotePhoto(file),kind};
  }
  if(file.size>KEEP_REMOTE_VIDEO_MAX_BYTES)throw new Error("That video is too large. Trim it in Photos first.");
  onStatus?.("Checking video length…");
  const durationSec=await readKeepVideoDuration(file);
  if(durationSec>90.5)throw new Error("Trim your video to 90 seconds or less. Short clips under 10 seconds are ideal.");
  const issue=checkKeepVideo(file.size,durationSec,KEEP_REMOTE_VIDEO_MAX_BYTES);
  if(issue)throw new Error(issue);
  return {file,kind,durationSec};
}
