/** Determine whether the home entry needs a personal draft restore.
 * Normal visits to "/" belong to the dashboard, not the film editor.
 */
export function getKeepEntryIntent(search: string) {
  const params = new URLSearchParams(search);
  const editId = params.get("edit") || null;
  const resumeRequested = params.get("resume") === "1" || !!editId;
  const createRequested = params.get("create") === "1";
  const collaborationFinishRequested = !!editId && params.get("collaboration") === "finish";
  const finalTouchesRequested = !!editId && params.get("final") === "1";
  return {
    editId,
    collaborationFinishRequested,
    finalTouchesRequested,
    editorRequested: !!editId && !collaborationFinishRequested && !finalTouchesRequested,
    resumeRequested,
    createRequested,
    // Do not restore photos, voice or cloud drafts just to open Home.
    redirectToDashboard: !resumeRequested && !createRequested,
  };
}


/** Return directly to the final personalization of a specific saved Keep. */
export const keepFinalTouchesPath = (id: string) => "/?edit=" + encodeURIComponent(id) + "&final=1";


/** Exact owner-scoped draft handoff (no contributor token in the editor URL). */
export const keepCollaborationFinishPath = (id: string) => "/?edit=" + encodeURIComponent(id) + "&collaboration=finish";
export const COLLABORATION_SIGN_IN_TOKEN = "keep-collaboration-sign-in-token";

/** A refresh or copied creator URL must always reopen this particular Keep. */
export const keepResumePath = (id: string) => "/?resume=1&local=" + encodeURIComponent(id);

/** Carry only creator-route parameters across sign-in; never accept arbitrary redirect URLs. */
export function keepSignInPath(search:string):string {
  return "/app?next=keep&resumeSearch="+encodeURIComponent(search);
}
export function keepSignInReturn(search:string):string|null {
  const params=new URLSearchParams(search);
  if(params.get("next")!=="keep")return null;
  const requested=new URLSearchParams(params.get("resumeSearch")??"");
  const edit=requested.get("edit");
  if(edit) {
    if(requested.get("collaboration")==="finish")return keepCollaborationFinishPath(edit);
    if(requested.get("final")==="1")return keepFinalTouchesPath(edit);
    return "/?edit="+encodeURIComponent(edit);
  }
  const id=requested.get("local");
  if(requested.get("resume")==="1")return id?keepResumePath(id):"/?resume=1";
  if(requested.get("create")==="1") {const receipt=requested.get("session_id");return "/?create=1"+(receipt&&/^cs_(test_|live_)[A-Za-z0-9]+$/.test(receipt)?"&session_id="+encodeURIComponent(receipt)+(receipt.startsWith("cs_test_")&&requested.get("start")==="1"?"&start=1":""):"");}
  return null;
}
