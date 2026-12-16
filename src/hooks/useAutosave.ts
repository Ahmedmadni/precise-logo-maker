import {useEffect} from "react";
import {autosavePayload,loadLargeAutosave,preferLargeSnapshot,nextAutosaveTimestamp,readLocalSnapshot,saveAutosave,saveLargeAutosave} from "../objects/project";
import {useStudio,type StudioState,type DocumentState} from "../store/studioStore";

const DEBOUNCE_MS=800;
const RETRY_MS=5000;
const MAX_RETRIES=3;

/** Restore a clean session, persist changed documents and report only
 * the latest save attempt. A failed write stays dirty for a later retry. */
export function useAutosave():void{
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    let cancelled=false,edited=false,applyingRestore=false;
    let revision=0;
    let retries=0;
    const status=(value:StudioState["autosaveStatus"])=>{if(!cancelled)useStudio.setState({autosaveStatus:value});};
    status("checking");
    const local=readLocalSnapshot();
    let lastStamp=local?.savedAt;
    let pendingStamp:string|undefined;
    if(local)useStudio.getState().restoreAutosave(local.document,"Restored autosave");
    const initial=useStudio.getState().doc;
    let lastPersisted:DocumentState|null=local?.partial?null:initial;
    let dirty=false;
    const retry=()=>{
      if(!cancelled&&retries<MAX_RETRIES){retries++;timer=setTimeout(persist,RETRY_MS);}
    };
    const persist=()=>{
      if(timer){clearTimeout(timer);timer=undefined;}
      if(!dirty)return;
      const current=useStudio.getState().doc;
      if(current===lastPersisted){dirty=false;return;}
      const attempt=++revision;
      let payload:string;
      // A retry is the same revision, not a newer edit. Keep its original
      // timestamp even if recovery discovers a newer saved snapshot meanwhile.
      if(!pendingStamp){pendingStamp=nextAutosaveTimestamp(lastStamp);lastStamp=pendingStamp;}
      const stamp=pendingStamp;
      try{payload=autosavePayload(current,stamp);}
      catch{lastPersisted=null;status("failed");return;}
      dirty=false;
      const quality=saveAutosave(current,payload,stamp);
      if(quality==="full"){lastPersisted=current;status("saved");}
      else {lastPersisted=null;status("pending");}
      void saveLargeAutosave(current,payload).catch(()=>false).then(ok=>{
        if(cancelled||attempt!==revision||useStudio.getState().doc!==current)return;
        if(ok||quality==="full"){lastPersisted=current;dirty=false;retries=0;status("saved");}
        else{lastPersisted=null;dirty=true;status(quality==="drawing-only"?"partial":"failed");retry();}
      });
    };
    const unsubscribe=useStudio.subscribe((state,prev)=>{
      if(state.doc===prev.doc||applyingRestore)return;
      edited=true;dirty=true;revision++;retries=0;pendingStamp=undefined;
      // Even an undo back to the original document must replace a newer save.
      lastPersisted=null;status("pending");
      if(timer)clearTimeout(timer);
      timer=setTimeout(persist,DEBOUNCE_MS);
    });
    void loadLargeAutosave().catch(()=>null).then(large=>{
      if (large && Number.isFinite(Date.parse(large.savedAt)) &&
          (!lastStamp || !Number.isFinite(Date.parse(lastStamp)) || Date.parse(large.savedAt)>Date.parse(lastStamp))) {
        lastStamp=large.savedAt;
      }
      if(cancelled||edited||dirty||useStudio.getState().doc!==initial)return;
      if(large&&preferLargeSnapshot(local,large)){
        applyingRestore=true;
        try{useStudio.getState().restoreAutosave(large.document,"Restored large project");}
        finally{applyingRestore=false;}
        lastPersisted=large.partial?null:large.document;
        dirty=false;status(large.partial?"partial":"saved");
      }else status(local?local.partial?"partial":"saved":"idle");
    });
    const onVisibility=()=>{if(document.visibilityState==="hidden")persist();};
    // Flush before a Chromium page is frozen; timers may stop until resume.
    // A restored back-forward cache page can retry a previously dirty save.
    const onPageShow=(event:PageTransitionEvent)=>{
      if(event.persisted&&dirty){retries=0;persist();}
    };
    // Try the synchronous local snapshot before letting the page close.
    // A pending IndexedDB write may not finish once the page is discarded.
    const onBeforeUnload=(event:BeforeUnloadEvent)=>{
      persist();
      const state=useStudio.getState().autosaveStatus;
      if(state==="pending"||state==="failed"||state==="partial"){event.preventDefault();event.returnValue="";}
    };
    window.addEventListener("beforeunload",onBeforeUnload);
    window.addEventListener("pagehide",persist);
    window.addEventListener("pageshow",onPageShow);
    document.addEventListener("visibilitychange",onVisibility);
    document.addEventListener("freeze",persist);
    return ()=>{
      unsubscribe();
      persist();cancelled=true;
      if(timer)clearTimeout(timer);
      window.removeEventListener("beforeunload",onBeforeUnload);
      window.removeEventListener("pagehide",persist);
      window.removeEventListener("pageshow",onPageShow);
      document.removeEventListener("visibilitychange",onVisibility);
      document.removeEventListener("freeze",persist);
    };
  },[]);
}
